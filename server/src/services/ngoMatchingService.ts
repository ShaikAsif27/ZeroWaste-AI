import type {
  FoodCategory,
  NgoMatchCandidate,
  NgoProfileRecord,
  SystemSettingsRecord,
} from '../types/domain.js';

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

function parseHoursWindow(hoursStr: string): { startMin: number; endMin: number } | null {
  const match = hoursStr.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const startMin = Number(match[1]) * 60 + Number(match[2]);
  const endMin = Number(match[3]) * 60 + Number(match[4]);
  return { startMin, endMin };
}

export interface NgoMatchInput {
  providerLatitude?: number;
  providerLongitude?: number;
  category: FoodCategory;
  quantity: number;
  safeCollectionDeadline: string;
  ngos: NgoProfileRecord[];
  attemptedNgoIds?: string[];
  weights: SystemSettingsRecord['ngoScoringWeights'];
  now?: Date;
}

export interface NgoMatchResult {
  recommended: NgoMatchCandidate | null;
  alternatives: NgoMatchCandidate[];
  ineligible: Array<{ ngoId: string; ngoName: string; reasons: string[] }>;
}

export function matchAndRankNgos(input: NgoMatchInput): NgoMatchResult {
  const now = input.now || new Date();
  const attempted = new Set(input.attemptedNgoIds || []);
  const deadlineDate = new Date(input.safeCollectionDeadline);
  const dayCode = SHORT_DAYS[now.getDay()];
  const deadlineMinutes = deadlineDate.getHours() * 60 + deadlineDate.getMinutes();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const eligibleCandidates: NgoMatchCandidate[] = [];
  const ineligible: Array<{ ngoId: string; ngoName: string; reasons: string[] }> = [];

  for (const ngo of input.ngos) {
    const reasons: string[] = [];

    if (ngo.verificationStatus !== 'verified') {
      reasons.push(`Verification status is '${ngo.verificationStatus}' (must be verified).`);
    }
    if (!ngo.isAvailable) {
      reasons.push('NGO is currently marked unavailable for collections.');
    }
    if (attempted.has(ngo.id)) {
      reasons.push('NGO already attempted in this redistribution workflow.');
    }
    if (!ngo.acceptedFoodCategories.includes(input.category)) {
      reasons.push(`Does not accept category '${input.category}'.`);
    }
    const availableCapacity = Math.max(0, ngo.maxCollectionCapacity - ngo.activeReservedCapacity);
    if (availableCapacity < input.quantity) {
      reasons.push(
        `Available capacity (${availableCapacity}) is below required donation quantity (${input.quantity}).`
      );
    }
    if (ngo.availableDays.length > 0 && !ngo.availableDays.includes(dayCode)) {
      reasons.push(`Not scheduled to collect on ${dayCode}.`);
    }

    const hours = parseHoursWindow(ngo.operatingHours);
    if (hours && !Number.isNaN(deadlineDate.getTime())) {
      // Must be open before the collection deadline (unless operating overnight)
      if (hours.endMin >= hours.startMin) {
        const sameDay = deadlineDate.toDateString() === now.toDateString();
        if (sameDay && (deadlineMinutes < hours.startMin || nowMinutes > hours.endMin)) {
          reasons.push(
            `Operating hours (${ngo.operatingHours}) do not overlap remaining collection window.`
          );
        }
      }
    }

    if (reasons.length > 0) {
      ineligible.push({ ngoId: ngo.id, ngoName: ngo.name, reasons });
      continue;
    }

    const hasCoords =
      typeof input.providerLatitude === 'number' &&
      typeof input.providerLongitude === 'number' &&
      typeof ngo.latitude === 'number' &&
      typeof ngo.longitude === 'number';

    const distanceKm = hasCoords
      ? haversineDistanceKm(
          input.providerLatitude!,
          input.providerLongitude!,
          ngo.latitude,
          ngo.longitude
        )
      : 10;

    // Normalize sub-scores to 0..100
    const distanceScore = Math.max(0, Math.min(100, Math.round(100 - distanceKm * 3.5)));
    const capacityHeadroomRatio = availableCapacity / Math.max(1, input.quantity);
    const capacityScore = Math.min(100, Math.round(60 + Math.min(capacityHeadroomRatio - 1, 2) * 20));
    const hoursLeft = Math.max(0, (deadlineDate.getTime() - now.getTime()) / (1000 * 3600));
    const estimatedTravelHours = distanceKm / 25; // conservative urban speed 25 km/h
    const feasibilityRaw =
      hoursLeft >= estimatedTravelHours + 0.5
        ? 95
        : hoursLeft >= estimatedTravelHours
        ? 70
        : 35;
    const feasibilityScore = Math.max(0, Math.min(100, feasibilityRaw));
    const reliabilityScore = Math.round(Math.max(0, Math.min(1, ngo.reliabilityScore)) * 100);

    const wSum =
      input.weights.distance +
      input.weights.capacity +
      input.weights.feasibility +
      input.weights.reliability || 1;

    const totalScore = Math.round(
      ((distanceScore * input.weights.distance +
        capacityScore * input.weights.capacity +
        feasibilityScore * input.weights.feasibility +
        reliabilityScore * input.weights.reliability) /
        wSum) *
        10
    ) / 10;

    const matchReasons: string[] = [
      `Approximate straight-line distance: ${distanceKm} km`,
      `Available collection capacity: ${availableCapacity} portions (headroom ${Math.round(
        capacityHeadroomRatio * 100
      )}%)`,
      `Historical reliability rating: ${reliabilityScore}%`,
      `Accepts '${input.category}' and is verified & active`,
    ];

    eligibleCandidates.push({
      ngoId: ngo.id,
      ngoName: ngo.name,
      score: totalScore,
      distanceKm,
      isApproximateDistance: true,
      availableCapacity,
      reasons: matchReasons,
      breakdown: {
        distanceScore,
        capacityScore,
        feasibilityScore,
        reliabilityScore,
      },
    });
  }

  eligibleCandidates.sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm);

  return {
    recommended: eligibleCandidates[0] || null,
    alternatives: eligibleCandidates.slice(1),
    ineligible,
  };
}

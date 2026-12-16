import type {
  DemandForecastRecord,
  EventType,
  HistoricalSaleRecord,
} from '../types/domain.js';
import { generateId } from '../db/dataStore.js';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const DEFAULT_EVENT_MULTIPLIERS: Record<EventType, number> = {
  normal: 1.0,
  weekend: 0.92,
  exam: 0.85,
  holiday: 0.55,
  college_event: 1.25,
  special_event: 1.2,
};

export interface ForecastInput {
  organizationId: string;
  createdBy: string;
  forecastDate: string; // YYYY-MM-DD
  foodItem: string;
  foodItemId?: string;
  eventType?: EventType;
  expectedAttendancePercent?: number; // e.g. 78 -> 0.78
  maxPreparationCapacity?: number;
  safetyBufferPercent?: number;
  roundingRule?: 'nearest' | 'ceil' | 'floor';
  manualBaselineOverride?: number;
  historicalSales: HistoricalSaleRecord[];
  isDemo?: boolean;
}

function getDayOfWeek(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  return DAY_NAMES[d.getUTCDay()] || 'Monday';
}

function roundWithRule(val: number, rule: 'nearest' | 'ceil' | 'floor'): number {
  if (rule === 'ceil') return Math.ceil(val);
  if (rule === 'floor') return Math.floor(val);
  return Math.round(val);
}

export function calculateDemandForecast(input: ForecastInput): DemandForecastRecord {
  const now = new Date().toISOString();
  const eventType: EventType = input.eventType || 'normal';
  const attendancePct = input.expectedAttendancePercent ?? 100;
  const attendanceFactor = Math.max(0.1, Math.min(2.5, attendancePct / 100));
  const bufferPct = input.safetyBufferPercent ?? 8;
  const roundingRule = input.roundingRule || 'nearest';
  const dayOfWeek = getDayOfWeek(input.forecastDate);

  const matchingSales = input.historicalSales
    .filter(
      (s) =>
        s.foodItem.trim().toLowerCase() === input.foodItem.trim().toLowerCase() &&
        s.date <= input.forecastDate
    )
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const sampleCount = matchingSales.length;
  const factors: string[] = [];

  if (sampleCount < 3) {
    const fallbackAvg =
      sampleCount > 0
        ? matchingSales.reduce((sum, s) => sum + s.soldQuantity, 0) / sampleCount
        : input.manualBaselineOverride ?? 0;

    const baseDemand = Math.max(0, fallbackAvg);
    const eventMultiplier = DEFAULT_EVENT_MULTIPLIERS[eventType] ?? 1.0;
    let predicted = Math.round(baseDemand * eventMultiplier * attendanceFactor);
    if (input.maxPreparationCapacity && input.maxPreparationCapacity > 0) {
      predicted = Math.min(predicted, input.maxPreparationCapacity);
    }
    const recommended = roundWithRule(predicted * (1 + bufferPct / 100), roundingRule);
    const cappedRecommended =
      input.maxPreparationCapacity && input.maxPreparationCapacity > 0
        ? Math.min(recommended, input.maxPreparationCapacity)
        : recommended;

    factors.push(
      `Insufficient historical data (${sampleCount} record(s) found for "${input.foodItem}"). Using low-confidence estimate${
        input.manualBaselineOverride !== undefined ? ' with manual baseline input' : ''
      }.`
    );
    if (attendancePct !== 100) {
      factors.push(`Expected attendance adjustment applied: ${attendancePct}%.`);
    }
    if (eventType !== 'normal') {
      factors.push(`Event adjustment (${eventType}): ×${eventMultiplier.toFixed(2)}.`);
    }

    return {
      id: generateId('fct'),
      organizationId: input.organizationId,
      createdBy: input.createdBy,
      createdAt: now,
      updatedAt: now,
      status: 'generated',
      forecastDate: input.forecastDate,
      foodItem: input.foodItem,
      foodItemId: input.foodItemId,
      dayOfWeek,
      historicalSampleCount: sampleCount,
      historicalDayAvg: Math.round(baseDemand * 10) / 10,
      recentWeightedAvg: Math.round(baseDemand * 10) / 10,
      trendFactor: 1,
      eventAdjustmentFactor: eventMultiplier,
      attendanceAdjustmentFactor: attendanceFactor,
      predictedDemand: predicted,
      safetyBufferPercent: bufferPct,
      recommendedQuantity: cappedRecommended,
      previousAveragePreparation:
        sampleCount > 0
          ? Math.round(matchingSales.reduce((s, r) => s + r.preparedQuantity, 0) / sampleCount)
          : cappedRecommended,
      potentialExcessAvoided: 0,
      confidenceLevel: 'low',
      confidenceScore: sampleCount === 0 ? 15 : sampleCount * 15,
      factors,
      isDemo: input.isDemo,
    };
  }

  // 1. Day-of-week average
  const sameDaySales = matchingSales.filter((s) => getDayOfWeek(s.date) === dayOfWeek);
  const overallAvgSold = matchingSales.reduce((sum, s) => sum + s.soldQuantity, 0) / sampleCount;
  const dayAvg =
    sameDaySales.length > 0
      ? sameDaySales.reduce((sum, s) => sum + s.soldQuantity, 0) / sameDaySales.length
      : overallAvgSold;

  // 2. Weighted moving average over last 14 records
  const recentWindow = matchingSales.slice(-14);
  let weightedSum = 0;
  let weightTotal = 0;
  recentWindow.forEach((rec, idx) => {
    const weight = idx + 1;
    weightedSum += rec.soldQuantity * weight;
    weightTotal += weight;
  });
  const recentWeightedAvg = weightTotal > 0 ? weightedSum / weightTotal : overallAvgSold;

  // 3. Recent trend factor (last 7 vs preceding 14)
  const last7 = matchingSales.slice(-7);
  const prev14 = matchingSales.slice(-21, -7);
  let trendFactor = 1.0;
  if (prev14.length >= 3 && last7.length >= 3) {
    const avgLast7 = last7.reduce((s, r) => s + r.soldQuantity, 0) / last7.length;
    const avgPrev14 = prev14.reduce((s, r) => s + r.soldQuantity, 0) / prev14.length;
    if (avgPrev14 > 0) {
      trendFactor = Math.max(0.8, Math.min(1.25, avgLast7 / avgPrev14));
    }
  }

  // 4. Event / holiday / exam adjustment learned from history or calibrated baseline
  const normalSamples = matchingSales.filter((s) => s.eventType === 'normal');
  const eventSamples = matchingSales.filter((s) => s.eventType === eventType);
  let eventFactor = DEFAULT_EVENT_MULTIPLIERS[eventType] ?? 1.0;
  if (eventType !== 'normal' && eventSamples.length >= 2 && normalSamples.length >= 3) {
    const avgEvent = eventSamples.reduce((s, r) => s + r.soldQuantity, 0) / eventSamples.length;
    const avgNormal = normalSamples.reduce((s, r) => s + r.soldQuantity, 0) / normalSamples.length;
    if (avgNormal > 0) {
      eventFactor = Math.max(0.3, Math.min(1.8, avgEvent / avgNormal));
    }
  } else if (eventType === 'normal') {
    eventFactor = 1.0;
  }

  // Combine Day-of-week pattern (60%) + Weighted moving average (40%)
  const blendedBaseline =
    sameDaySales.length >= 2 ? 0.6 * dayAvg + 0.4 * recentWeightedAvg : recentWeightedAvg;

  let rawPredicted = blendedBaseline * trendFactor * eventFactor * attendanceFactor;
  if (input.maxPreparationCapacity && input.maxPreparationCapacity > 0) {
    rawPredicted = Math.min(rawPredicted, input.maxPreparationCapacity);
  }
  const predictedDemand = Math.max(0, Math.round(rawPredicted));

  let recommendedQuantity = Math.max(
    0,
    roundWithRule(predictedDemand * (1 + bufferPct / 100), roundingRule)
  );
  if (input.maxPreparationCapacity && input.maxPreparationCapacity > 0) {
    recommendedQuantity = Math.min(recommendedQuantity, input.maxPreparationCapacity);
  }

  // Previous average preparation on same day of week (or overall)
  const prepPool = sameDaySales.length > 0 ? sameDaySales : matchingSales;
  const previousAveragePreparation = Math.round(
    prepPool.reduce((sum, s) => sum + s.preparedQuantity, 0) / prepPool.length
  );
  const potentialExcessAvoided = Math.max(0, previousAveragePreparation - recommendedQuantity);

  // Confidence scoring
  const sampleScore = Math.min(55, sampleCount * 1.5);
  const daySampleScore = Math.min(25, sameDaySales.length * 4);
  const mean = overallAvgSold || 1;
  const variance =
    matchingSales.reduce((s, r) => s + Math.pow(r.soldQuantity - mean, 2), 0) / sampleCount;
  const cv = Math.sqrt(variance) / mean;
  const stabilityScore = Math.max(0, Math.min(20, Math.round(20 * (1 - Math.min(cv, 1)))));
  const confidenceScore = Math.min(98, Math.round(sampleScore + daySampleScore + stabilityScore));
  const confidenceLevel: 'high' | 'medium' | 'low' =
    confidenceScore >= 75 ? 'high' : confidenceScore >= 45 ? 'medium' : 'low';

  factors.push(
    `Historical ${dayOfWeek} average demand: ${Math.round(dayAvg)} ${
      sameDaySales.length > 0 ? `(${sameDaySales.length} matching ${dayOfWeek} records)` : '(overall fallback)'
    }.`
  );
  factors.push(`14-day weighted moving average: ${Math.round(recentWeightedAvg)}.`);
  if (Math.abs(trendFactor - 1) >= 0.02) {
    factors.push(
      `Recent 7-day demand trend: ${trendFactor > 1 ? '+' : ''}${Math.round((trendFactor - 1) * 100)}%.`
    );
  }
  if (eventType !== 'normal') {
    factors.push(`Event/calendar factor (${eventType}): ×${eventFactor.toFixed(2)}.`);
  }
  if (attendancePct !== 100) {
    factors.push(`Expected customer attendance adjustment: ${attendancePct}%.`);
  }
  factors.push(`Safety buffer applied: +${bufferPct}% (${roundingRule} rounding).`);
  if (potentialExcessAvoided > 0) {
    factors.push(
      `Prevents ~${potentialExcessAvoided} units of excess preparation compared to prior average (${previousAveragePreparation}).`
    );
  }

  return {
    id: generateId('fct'),
    organizationId: input.organizationId,
    createdBy: input.createdBy,
    createdAt: now,
    updatedAt: now,
    status: 'generated',
    forecastDate: input.forecastDate,
    foodItem: input.foodItem,
    foodItemId: input.foodItemId,
    dayOfWeek,
    historicalSampleCount: sampleCount,
    historicalDayAvg: Math.round(dayAvg * 10) / 10,
    recentWeightedAvg: Math.round(recentWeightedAvg * 10) / 10,
    trendFactor: Math.round(trendFactor * 1000) / 1000,
    eventAdjustmentFactor: Math.round(eventFactor * 1000) / 1000,
    attendanceAdjustmentFactor: Math.round(attendanceFactor * 1000) / 1000,
    predictedDemand,
    safetyBufferPercent: bufferPct,
    recommendedQuantity,
    previousAveragePreparation,
    potentialExcessAvoided,
    confidenceLevel,
    confidenceScore,
    factors,
    isDemo: input.isDemo,
  };
}

export function calculateForecastError(predictedDemand: number, actualSoldQuantity: number): {
  mae: number;
  wape: number;
} {
  const absError = Math.abs(actualSoldQuantity - predictedDemand);
  const mae = Math.round(absError * 100) / 100;
  const wape =
    actualSoldQuantity > 0
      ? Math.round((absError / actualSoldQuantity) * 10000) / 100
      : predictedDemand === 0
      ? 0
      : 100;
  return { mae, wape };
}

export interface CsvParseResult {
  validRows: Array<{
    date: string;
    foodItem: string;
    preparedQuantity: number;
    soldQuantity: number;
    pricePerUnit: number;
    eventType: EventType;
  }>;
  invalidRows: Array<{ rowNumber: number; raw: string; error: string }>;
  duplicateCount: number;
}

const VALID_EVENT_TYPES: EventType[] = [
  'normal',
  'weekend',
  'exam',
  'holiday',
  'college_event',
  'special_event',
];

export function parseHistoricalSalesCsv(
  csvText: string,
  existingKeys: Set<string>
): CsvParseResult {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const validRows: CsvParseResult['validRows'] = [];
  const invalidRows: CsvParseResult['invalidRows'] = [];
  let duplicateCount = 0;

  if (lines.length === 0) {
    return { validRows, invalidRows: [{ rowNumber: 1, raw: '', error: 'Empty CSV file' }], duplicateCount: 0 };
  }

  const header = lines[0].toLowerCase().replace(/\s+/g, '');
  const expectedHeader = 'date,food_item,prepared_quantity,sold_quantity,price_per_unit,event_type';
  const startIdx = header.startsWith('date,') ? 1 : 0;
  if (startIdx === 1 && header !== expectedHeader) {
    invalidRows.push({
      rowNumber: 1,
      raw: lines[0],
      error: `Invalid CSV header. Expected: ${expectedHeader}`,
    });
    return { validRows, invalidRows, duplicateCount: 0 };
  }

  const seenInFile = new Set<string>();

  for (let i = startIdx; i < lines.length; i++) {
    const raw = lines[i];
    const rowNumber = i + 1;
    const cols = raw.split(',').map((c) => c.trim());
    if (cols.length < 6) {
      invalidRows.push({ rowNumber, raw, error: 'Expected 6 comma-separated columns.' });
      continue;
    }

    const [date, foodItem, prepStr, soldStr, priceStr, eventRaw] = cols;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
      invalidRows.push({ rowNumber, raw, error: `Invalid date "${date}". Use YYYY-MM-DD.` });
      continue;
    }
    if (!foodItem) {
      invalidRows.push({ rowNumber, raw, error: 'Missing food_item.' });
      continue;
    }
    const preparedQuantity = Number(prepStr);
    const soldQuantity = Number(soldStr);
    const pricePerUnit = Number(priceStr);
    if (!Number.isFinite(preparedQuantity) || preparedQuantity < 0) {
      invalidRows.push({ rowNumber, raw, error: `Invalid prepared_quantity "${prepStr}".` });
      continue;
    }
    if (!Number.isFinite(soldQuantity) || soldQuantity < 0) {
      invalidRows.push({ rowNumber, raw, error: `Invalid sold_quantity "${soldStr}".` });
      continue;
    }
    if (soldQuantity > preparedQuantity) {
      invalidRows.push({
        rowNumber,
        raw,
        error: `sold_quantity (${soldQuantity}) cannot exceed prepared_quantity (${preparedQuantity}).`,
      });
      continue;
    }
    if (!Number.isFinite(pricePerUnit) || pricePerUnit < 0) {
      invalidRows.push({ rowNumber, raw, error: `Invalid price_per_unit "${priceStr}".` });
      continue;
    }

    const eventType = (eventRaw.toLowerCase() || 'normal') as EventType;
    if (!VALID_EVENT_TYPES.includes(eventType)) {
      invalidRows.push({
        rowNumber,
        raw,
        error: `Invalid event_type "${eventRaw}". Allowed: ${VALID_EVENT_TYPES.join(', ')}`,
      });
      continue;
    }

    const dedupeKey = `${date}::${foodItem.toLowerCase()}`;
    if (existingKeys.has(dedupeKey) || seenInFile.has(dedupeKey)) {
      duplicateCount++;
      continue;
    }
    seenInFile.add(dedupeKey);

    validRows.push({
      date,
      foodItem,
      preparedQuantity,
      soldQuantity,
      pricePerUnit,
      eventType,
    });
  }

  return { validRows, invalidRows, duplicateCount };
}

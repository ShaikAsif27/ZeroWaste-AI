import type { DailyOperationRecord } from '../types/domain.js';

export interface SurplusEvaluationInput {
  operation: DailyOperationRecord;
  now?: Date;
  expectedRemainingCustomersOverride?: number;
}

export interface SurplusEvaluationResult {
  availableUnsoldFood: number;
  availableUnreservedFood: number;
  expectedRemainingDemand: number;
  potentialSurplus: number;
  hoursRemaining: number;
  salesRatePerHour: number;
  explanation: string;
}

function parseMinutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function evaluateSurplus(input: SurplusEvaluationInput): SurplusEvaluationResult {
  const { operation } = input;
  const now = input.now || new Date();

  const availableUnsoldFood = Math.max(
    0,
    operation.actualPreparedQuantity -
      operation.soldQuantity -
      operation.collectedDonationQuantity -
      operation.discardedQuantity
  );

  const availableUnreservedFood = Math.max(
    0,
    availableUnsoldFood - operation.reservedDonationQuantity
  );

  const openMins = parseMinutesOfDay(operation.openingTime || '08:00');
  const closeMins = parseMinutesOfDay(operation.closingTime || '21:00');
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const effectiveElapsedHours = Math.max(0.5, (Math.max(nowMins, openMins) - openMins) / 60);
  const rawHoursRemaining = Math.max(0, (closeMins - nowMins) / 60);
  const hoursRemaining = Math.round(rawHoursRemaining * 100) / 100;

  const salesRatePerHour =
    operation.currentRatePerHour !== undefined
      ? Math.max(0, operation.currentRatePerHour)
      : Math.round((operation.soldQuantity / effectiveElapsedHours) * 100) / 100;

  let expectedRemainingDemand: number;
  if (input.expectedRemainingCustomersOverride !== undefined) {
    expectedRemainingDemand = Math.max(0, Math.round(input.expectedRemainingCustomersOverride));
  } else if (operation.expectedRemainingDemand !== undefined) {
    expectedRemainingDemand = Math.max(0, Math.round(operation.expectedRemainingDemand));
  } else if (operation.sessionState === 'closed' || rawHoursRemaining <= 0) {
    expectedRemainingDemand = 0;
  } else {
    // Blend recent rate projection with remaining planned demand
    const rateProjected = salesRatePerHour * rawHoursRemaining;
    const planGap = Math.max(0, operation.plannedQuantity - operation.soldQuantity);
    expectedRemainingDemand = Math.round(Math.min(availableUnreservedFood, 0.6 * rateProjected + 0.4 * planGap));
  }

  const potentialSurplus = Math.max(0, availableUnreservedFood - expectedRemainingDemand);

  const explanation =
    `Prepared: ${operation.actualPreparedQuantity}, Sold: ${operation.soldQuantity}, ` +
    `Collected: ${operation.collectedDonationQuantity}, Discarded: ${operation.discardedQuantity}, ` +
    `Reserved: ${operation.reservedDonationQuantity} => Available unreserved: ${availableUnreservedFood}. ` +
    `Expected remaining demand: ${expectedRemainingDemand} => Potential surplus: ${potentialSurplus}.`;

  return {
    availableUnsoldFood,
    availableUnreservedFood,
    expectedRemainingDemand,
    potentialSurplus,
    hoursRemaining,
    salesRatePerHour,
    explanation,
  };
}

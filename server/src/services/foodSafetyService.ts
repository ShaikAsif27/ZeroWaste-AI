import type {
  FoodCategory,
  FoodSafetyDeclarationRecord,
  SystemSettingsRecord,
} from '../types/domain.js';
import { generateId } from '../db/dataStore.js';

export interface SafetyValidationInput {
  surplusWorkflowId: string;
  organizationId: string;
  createdBy: string;
  foodName: string;
  preparationTime: string;
  quantity: number;
  foodCategory: FoodCategory;
  storageConditions: FoodSafetyDeclarationRecord['storageConditions'];
  temperatureCelsius?: number;
  packagingCondition: FoodSafetyDeclarationRecord['packagingCondition'];
  allergens: string[];
  previouslyServed: boolean;
  safeCollectionDeadline: string;
  responsibleStaffName: string;
  responsibleStaffConfirmed: boolean;
  rules: SystemSettingsRecord['foodSafetyRules'];
  now?: Date;
  isDemo?: boolean;
}

export function evaluateFoodSafety(input: SafetyValidationInput): FoodSafetyDeclarationRecord {
  const nowDate = input.now || new Date();
  const nowIso = nowDate.toISOString();
  const failureReasons: string[] = [];

  if (!input.foodName.trim()) {
    failureReasons.push('Food name is required.');
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    failureReasons.push('Donation quantity must be greater than zero.');
  }

  const prepMs = Date.parse(input.preparationTime);
  const deadlineMs = Date.parse(input.safeCollectionDeadline);

  if (Number.isNaN(prepMs)) {
    failureReasons.push('Valid preparation time is required.');
  }
  if (Number.isNaN(deadlineMs)) {
    failureReasons.push('Valid safe collection deadline is required.');
  } else if (deadlineMs <= nowDate.getTime()) {
    failureReasons.push('Safe collection deadline has already expired.');
  }

  if (!Number.isNaN(prepMs) && !Number.isNaN(deadlineMs)) {
    if (deadlineMs <= prepMs) {
      failureReasons.push('Safe collection deadline must be after preparation time.');
    }
    const hoursBetween = (deadlineMs - prepMs) / (1000 * 3600);
    if (
      input.foodCategory === 'cooked_meals' &&
      hoursBetween > input.rules.maxCookedHoursBeforeDeadline
    ) {
      failureReasons.push(
        `Cooked meals safe window (${Math.round(hoursBetween * 10) / 10}h) exceeds maximum allowed ${
          input.rules.maxCookedHoursBeforeDeadline
        }h from preparation.`
      );
    }
  }

  if (input.rules.disallowPreviouslyServed && input.previouslyServed) {
    failureReasons.push('Food that has already been served to customers cannot be donated.');
  }

  if (input.storageConditions === 'unsafe_uncontrolled') {
    failureReasons.push('Storage condition is marked unsafe/uncontrolled.');
  }

  if (input.temperatureCelsius !== undefined && Number.isFinite(input.temperatureCelsius)) {
    if (input.storageConditions === 'hot_holding_above_60c' && input.temperatureCelsius < 60) {
      failureReasons.push(
        `Hot-held food temperature (${input.temperatureCelsius}°C) is below the 60°C safe minimum.`
      );
    }
    if (input.storageConditions === 'chilled_below_5c' && input.temperatureCelsius > 5) {
      failureReasons.push(
        `Chilled food temperature (${input.temperatureCelsius}°C) exceeds the 5°C safe maximum.`
      );
    }
  }

  if (
    input.rules.requireSealedOrCoveredPackaging &&
    input.packagingCondition === 'damaged_or_exposed'
  ) {
    failureReasons.push('Packaging is damaged or exposed; sealed or covered food-grade packaging is required.');
  }

  if (input.rules.requireStaffConfirmation) {
    if (!input.responsibleStaffConfirmed || !input.responsibleStaffName.trim()) {
      failureReasons.push('Responsible staff member name and explicit safety confirmation are required.');
    }
  }

  const passed = failureReasons.length === 0;

  return {
    id: generateId('fsd'),
    organizationId: input.organizationId,
    createdBy: input.createdBy,
    createdAt: nowIso,
    updatedAt: nowIso,
    status: passed ? 'passed' : 'blocked',
    surplusWorkflowId: input.surplusWorkflowId,
    foodName: input.foodName.trim(),
    preparationTime: input.preparationTime,
    quantity: input.quantity,
    foodCategory: input.foodCategory,
    storageConditions: input.storageConditions,
    temperatureCelsius: input.temperatureCelsius,
    packagingCondition: input.packagingCondition,
    allergens: input.allergens,
    previouslyServed: input.previouslyServed,
    safeCollectionDeadline: input.safeCollectionDeadline,
    responsibleStaffName: input.responsibleStaffName.trim(),
    responsibleStaffConfirmed: input.responsibleStaffConfirmed,
    passed,
    failureReasons,
    isDemo: input.isDemo,
  };
}

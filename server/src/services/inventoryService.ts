import type {
  InventoryItemRecord,
  RecipeRecord,
} from '../types/domain.js';

const MASS_TO_GRAMS: Record<string, number> = {
  kg: 1000,
  g: 1,
  gram: 1,
  grams: 1,
};

const VOLUME_TO_ML: Record<string, number> = {
  l: 1000,
  liter: 1000,
  liters: 1000,
  ml: 1,
};

const COUNT_UNITS = new Set(['pcs', 'pc', 'piece', 'pieces', 'unit', 'units', 'pack', 'packs', 'loaf', 'loaves']);

export function normalizeUnit(unit: string): string {
  return unit.trim().toLowerCase();
}

export function areUnitsCompatible(unitA: string, unitB: string): boolean {
  const a = normalizeUnit(unitA);
  const b = normalizeUnit(unitB);
  if (a === b) return true;
  if (a in MASS_TO_GRAMS && b in MASS_TO_GRAMS) return true;
  if (a in VOLUME_TO_ML && b in VOLUME_TO_ML) return true;
  if (COUNT_UNITS.has(a) && COUNT_UNITS.has(b)) return true;
  return false;
}

export function convertQuantity(qty: number, fromUnit: string, toUnit: string): number {
  const from = normalizeUnit(fromUnit);
  const to = normalizeUnit(toUnit);
  if (from === to) return qty;

  if (from in MASS_TO_GRAMS && to in MASS_TO_GRAMS) {
    return (qty * MASS_TO_GRAMS[from]) / MASS_TO_GRAMS[to];
  }
  if (from in VOLUME_TO_ML && to in VOLUME_TO_ML) {
    return (qty * VOLUME_TO_ML[from]) / VOLUME_TO_ML[to];
  }
  if (COUNT_UNITS.has(from) && COUNT_UNITS.has(to)) {
    return qty;
  }

  throw new Error(`Incompatible measurement units: cannot convert '${fromUnit}' to '${toUnit}'.`);
}

export function evaluateInventoryAlerts(
  items: InventoryItemRecord[],
  referenceDate: Date = new Date()
): {
  lowStock: InventoryItemRecord[];
  expiringSoon: Array<InventoryItemRecord & { daysRemaining: number }>;
  expired: InventoryItemRecord[];
  fefoQueue: InventoryItemRecord[];
} {
  const refMs = referenceDate.getTime();
  const threeDaysMs = 3 * 24 * 3600 * 1000;

  const lowStock = items.filter((item) => item.quantity <= item.minimumStockLevel);
  const expired: InventoryItemRecord[] = [];
  const expiringSoon: Array<InventoryItemRecord & { daysRemaining: number }> = [];

  for (const item of items) {
    if (item.quantity <= 0) continue;
    const expMs = Date.parse(`${item.expiryDate}T23:59:59Z`);
    if (Number.isNaN(expMs)) continue;
    const diffMs = expMs - refMs;
    if (diffMs < 0) {
      expired.push(item);
    } else if (diffMs <= threeDaysMs) {
      expiringSoon.push({
        ...item,
        daysRemaining: Math.max(0, Math.ceil(diffMs / (24 * 3600 * 1000))),
      });
    }
  }

  // First-Expiring-First-Out queue (non-expired items with stock > 0 sorted by earliest expiryDate)
  const fefoQueue = items
    .filter((i) => {
      if (i.quantity <= 0) return false;
      const expMs = Date.parse(`${i.expiryDate}T23:59:59Z`);
      return Number.isNaN(expMs) || expMs >= refMs;
    })
    .sort((a, b) => (a.expiryDate < b.expiryDate ? -1 : a.expiryDate > b.expiryDate ? 1 : 0));

  return { lowStock, expiringSoon, expired, fefoQueue };
}

export interface IngredientRequirementItem {
  ingredientName: string;
  unit: string;
  requiredQuantity: number;
  availableQuantity: number;
  shortageQuantity: number;
  estimatedUnitCost: number;
  estimatedPurchaseCost: number;
  nearingExpiryAvailable: number;
  fefoBatchSuggestion: string[];
}

export interface IngredientRequirementPlan {
  foodItemName: string;
  plannedServings: number;
  requirements: IngredientRequirementItem[];
  shortages: IngredientRequirementItem[];
  totalEstimatedPurchaseCost: number;
}

export function calculateIngredientRequirements(params: {
  recipe: RecipeRecord;
  plannedServings: number;
  inventoryItems: InventoryItemRecord[];
  referenceDate?: Date;
}): IngredientRequirementPlan {
  const { recipe, plannedServings, inventoryItems } = params;
  const refDate = params.referenceDate || new Date();
  const refMs = refDate.getTime();
  const threeDaysMs = 3 * 24 * 3600 * 1000;

  if (plannedServings < 0) {
    throw new Error('Planned servings cannot be negative.');
  }

  const requirements: IngredientRequirementItem[] = [];

  for (const ing of recipe.ingredients) {
    const requiredQuantity = Math.round(ing.quantityPerServing * plannedServings * 1000) / 1000;

    // Match inventory items by ID or ingredient name (FEFO order, non-expired)
    const matchingBatches = inventoryItems
      .filter((inv) => {
        const nameMatch =
          inv.ingredientName.trim().toLowerCase() === ing.ingredientName.trim().toLowerCase();
        const idMatch = ing.inventoryItemId ? inv.id === ing.inventoryItemId : false;
        if (!nameMatch && !idMatch) return false;
        if (inv.quantity <= 0) return false;
        const expMs = Date.parse(`${inv.expiryDate}T23:59:59Z`);
        return Number.isNaN(expMs) || expMs >= refMs;
      })
      .sort((a, b) => (a.expiryDate < b.expiryDate ? -1 : a.expiryDate > b.expiryDate ? 1 : 0));

    let availableQuantity = 0;
    let nearingExpiryAvailable = 0;
    let totalCostWeighted = 0;
    let costQtySum = 0;
    const fefoBatchSuggestion: string[] = [];

    for (const batch of matchingBatches) {
      if (!areUnitsCompatible(batch.unit, ing.unit)) {
        throw new Error(
          `Incompatible unit for ingredient "${ing.ingredientName}": recipe uses '${ing.unit}', inventory batch '${batch.batchInfo}' uses '${batch.unit}'.`
        );
      }
      const converted = convertQuantity(batch.quantity, batch.unit, ing.unit);
      availableQuantity += converted;
      const expMs = Date.parse(`${batch.expiryDate}T23:59:59Z`);
      if (!Number.isNaN(expMs) && expMs - refMs <= threeDaysMs) {
        nearingExpiryAvailable += converted;
      }
      const unitCostInTargetUnit =
        batch.costPerUnit / convertQuantity(1, batch.unit, ing.unit);
      totalCostWeighted += unitCostInTargetUnit * converted;
      costQtySum += converted;
      fefoBatchSuggestion.push(
        `${batch.batchInfo} (${Math.round(converted * 100) / 100} ${ing.unit}, exp ${batch.expiryDate})`
      );
    }

    availableQuantity = Math.round(availableQuantity * 1000) / 1000;
    nearingExpiryAvailable = Math.round(nearingExpiryAvailable * 1000) / 1000;
    const shortageQuantity = Math.max(0, Math.round((requiredQuantity - availableQuantity) * 1000) / 1000);
    const estimatedUnitCost =
      costQtySum > 0 ? Math.round((totalCostWeighted / costQtySum) * 100) / 100 : 0;
    const estimatedPurchaseCost = Math.round(shortageQuantity * estimatedUnitCost * 100) / 100;

    requirements.push({
      ingredientName: ing.ingredientName,
      unit: ing.unit,
      requiredQuantity,
      availableQuantity,
      shortageQuantity,
      estimatedUnitCost,
      estimatedPurchaseCost,
      nearingExpiryAvailable,
      fefoBatchSuggestion,
    });
  }

  const shortages = requirements.filter((r) => r.shortageQuantity > 0);
  const totalEstimatedPurchaseCost =
    Math.round(shortages.reduce((sum, s) => sum + s.estimatedPurchaseCost, 0) * 100) / 100;

  return {
    foodItemName: recipe.foodItemName,
    plannedServings,
    requirements,
    shortages,
    totalEstimatedPurchaseCost,
  };
}

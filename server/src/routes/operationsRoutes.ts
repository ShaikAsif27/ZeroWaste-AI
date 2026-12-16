import { Router } from 'express';
import { z } from 'zod';
import { generateId, getDataStore } from '../db/dataStore.js';
import {
  authenticate,
  requireRole,
  resolveOrganizationScope,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';
import {
  calculateDemandForecast,
  calculateForecastError,
  parseHistoricalSalesCsv,
} from '../services/forecastingService.js';
import { explainForecastWithAi } from '../services/geminiAgentService.js';
import {
  areUnitsCompatible,
  calculateIngredientRequirements,
  evaluateInventoryAlerts,
} from '../services/inventoryService.js';
import { createNotification } from '../services/notificationService.js';
import { evaluateSurplus } from '../services/surplusService.js';
import type {
  DailyOperationRecord,
  FoodItemRecord,
  HistoricalSaleRecord,
  InventoryItemRecord,
  InventoryTransactionRecord,
  PreparationPlanRecord,
  RecipeRecord,
  SalesTransactionRecord,
} from '../types/domain.js';

export const operationsRoutes = Router();

operationsRoutes.use(authenticate);

// --- Historical Sales ---
operationsRoutes.get('/sales-history/template', (_req, res) => {
  const csv = [
    'date,food_item,prepared_quantity,sold_quantity,price_per_unit,event_type',
    '2026-12-01,Veg Biryani Meal,240,215,85,normal',
    '2026-12-06,Veg Biryani Meal,190,172,85,weekend',
    '2026-12-10,Veg Biryani Meal,280,268,85,college_event',
  ].join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="zerowaste_sales_template.csv"');
  res.send(csv);
});

operationsRoutes.get(
  '/sales-history',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const orgId = resolveOrganizationScope(req, req.query.organizationId as string | undefined);
    const store = getDataStore();
    let records = await store.list('historicalSales', {
      organizationId: orgId,
      orderBy: { field: 'date', direction: 'desc' },
    });

    const { startDate, endDate, foodItem } = req.query;
    if (typeof startDate === 'string' && startDate) {
      records = records.filter((r) => r.date >= startDate);
    }
    if (typeof endDate === 'string' && endDate) {
      records = records.filter((r) => r.date <= endDate);
    }
    if (typeof foodItem === 'string' && foodItem && foodItem !== 'all') {
      records = records.filter((r) => r.foodItem.toLowerCase() === foodItem.toLowerCase());
    }

    res.json({ records, total: records.length });
  }
);

operationsRoutes.post(
  '/sales-history',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      foodItem: z.string().min(1),
      preparedQuantity: z.number().min(0),
      soldQuantity: z.number().min(0),
      pricePerUnit: z.number().min(0),
      eventType: z.enum(['normal', 'weekend', 'exam', 'holiday', 'college_event', 'special_event']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sales entry', details: parsed.error.issues });
      return;
    }
    if (parsed.data.soldQuantity > parsed.data.preparedQuantity) {
      res.status(400).json({ error: 'Sold quantity cannot exceed prepared quantity.' });
      return;
    }

    const orgId = resolveOrganizationScope(req);
    const store = getDataStore();
    const existing = await store.list('historicalSales', { organizationId: orgId });
    const dup = existing.find(
      (s) =>
        s.date === parsed.data.date &&
        s.foodItem.toLowerCase() === parsed.data.foodItem.trim().toLowerCase()
    );
    if (dup) {
      res.status(409).json({
        error: `Duplicate entry: record for "${parsed.data.foodItem}" on ${parsed.data.date} already exists.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const record: HistoricalSaleRecord = {
      id: generateId('hist'),
      organizationId: orgId,
      createdBy: req.user!.id,
      createdAt: now,
      updatedAt: now,
      status: 'recorded',
      ...parsed.data,
      foodItem: parsed.data.foodItem.trim(),
      source: 'manual',
      isDemo: req.user!.isDemo,
    };
    await store.upsert('historicalSales', record.id, record);
    res.status(201).json({ record });
  }
);

operationsRoutes.post(
  '/sales-history/csv',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({ csvText: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'csvText is required.' });
      return;
    }

    const orgId = resolveOrganizationScope(req);
    const store = getDataStore();
    const existing = await store.list('historicalSales', { organizationId: orgId });
    const existingKeys = new Set(existing.map((s) => `${s.date}::${s.foodItem.toLowerCase()}`));

    const result = parseHistoricalSalesCsv(parsed.data.csvText, existingKeys);
    const now = new Date().toISOString();
    const inserted: HistoricalSaleRecord[] = [];

    for (const row of result.validRows) {
      const rec: HistoricalSaleRecord = {
        id: generateId('hist'),
        organizationId: orgId,
        createdBy: req.user!.id,
        createdAt: now,
        updatedAt: now,
        status: 'recorded',
        ...row,
        source: 'csv',
        isDemo: req.user!.isDemo,
      };
      await store.upsert('historicalSales', rec.id, rec);
      inserted.push(rec);
    }

    res.json({
      insertedCount: inserted.length,
      duplicateCount: result.duplicateCount,
      invalidRows: result.invalidRows,
      records: inserted,
    });
  }
);

operationsRoutes.patch(
  '/sales-history/:id',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      preparedQuantity: z.number().min(0).optional(),
      soldQuantity: z.number().min(0).optional(),
      pricePerUnit: z.number().min(0).optional(),
      eventType: z
        .enum(['normal', 'weekend', 'exam', 'holiday', 'college_event', 'special_event'])
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload', details: parsed.error.issues });
      return;
    }
    const store = getDataStore();
    const id = String(req.params.id);
    const existing = await store.getById('historicalSales', id);
    if (!existing) {
      res.status(404).json({ error: 'Historical sales record not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && existing.organizationId !== req.user!.organizationId) {
      res.status(403).json({ error: 'Forbidden: cross-organization edit denied.' });
      return;
    }
    const nextPrep = parsed.data.preparedQuantity ?? existing.preparedQuantity;
    const nextSold = parsed.data.soldQuantity ?? existing.soldQuantity;
    if (nextSold > nextPrep) {
      res.status(400).json({ error: 'Sold quantity cannot exceed prepared quantity.' });
      return;
    }
    const updated: HistoricalSaleRecord = {
      ...existing,
      preparedQuantity: nextPrep,
      soldQuantity: nextSold,
      pricePerUnit: parsed.data.pricePerUnit ?? existing.pricePerUnit,
      eventType: parsed.data.eventType ?? existing.eventType,
      updatedAt: new Date().toISOString(),
    };
    await store.upsert('historicalSales', updated.id, updated);
    res.json({ record: updated });
  }
);

operationsRoutes.delete(
  '/sales-history/:id',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const store = getDataStore();
    const id = String(req.params.id);
    const record = await store.getById('historicalSales', id);
    if (!record) {
      res.status(404).json({ error: 'Historical sales record not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && record.organizationId !== req.user!.organizationId) {
      res.status(403).json({ error: 'Forbidden: cross-organization deletion denied.' });
      return;
    }
    await store.delete('historicalSales', id);
    res.json({ deleted: true });
  }
);

// --- Food Items & Recipes ---
operationsRoutes.get('/food-items', requireRole('provider', 'admin'), async (req: AuthenticatedRequest, res) => {
  const orgId = resolveOrganizationScope(req, req.query.organizationId as string | undefined);
  const items = await getDataStore().list('foodItems', { organizationId: orgId });
  res.json({ items });
});

operationsRoutes.post('/food-items', requireRole('provider', 'admin'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    name: z.string().min(1),
    category: z.enum(['cooked_meals', 'bakery', 'produce', 'packaged_food', 'dairy', 'beverages']),
    unit: z.string().min(1),
    defaultPricePerUnit: z.number().min(0),
    shelfLifeHours: z.number().positive(),
    storageRequirement: z.string().min(1),
    allergens: z.array(z.string()).default([]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid food item', details: parsed.error.issues });
    return;
  }
  const orgId = resolveOrganizationScope(req);
  const now = new Date().toISOString();
  const item: FoodItemRecord = {
    id: generateId('food'),
    organizationId: orgId,
    createdBy: req.user!.id,
    createdAt: now,
    updatedAt: now,
    status: 'active',
    active: true,
    ...parsed.data,
    isDemo: req.user!.isDemo,
  };
  await getDataStore().upsert('foodItems', item.id, item);
  res.status(201).json({ item });
});

operationsRoutes.get('/recipes', requireRole('provider', 'admin'), async (req: AuthenticatedRequest, res) => {
  const orgId = resolveOrganizationScope(req, req.query.organizationId as string | undefined);
  const recipes = await getDataStore().list('recipes', { organizationId: orgId });
  res.json({ recipes });
});

operationsRoutes.post('/recipes', requireRole('provider', 'admin'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    foodItemId: z.string().optional(),
    foodItemName: z.string().min(1),
    yieldServings: z.number().positive().default(1),
    ingredients: z
      .array(
        z.object({
          inventoryItemId: z.string().optional(),
          ingredientName: z.string().min(1),
          quantityPerServing: z.number().positive(),
          unit: z.string().min(1),
        })
      )
      .min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid recipe', details: parsed.error.issues });
    return;
  }
  const orgId = resolveOrganizationScope(req);
  const now = new Date().toISOString();
  const recipe: RecipeRecord = {
    id: generateId('rcp'),
    organizationId: orgId,
    createdBy: req.user!.id,
    createdAt: now,
    updatedAt: now,
    status: 'active',
    foodItemId: parsed.data.foodItemId || generateId('food'),
    foodItemName: parsed.data.foodItemName.trim(),
    yieldServings: parsed.data.yieldServings,
    ingredients: parsed.data.ingredients,
    isDemo: req.user!.isDemo,
  };
  await getDataStore().upsert('recipes', recipe.id, recipe);
  res.status(201).json({ recipe });
});

operationsRoutes.delete('/recipes/:id', requireRole('provider', 'admin'), async (req: AuthenticatedRequest, res) => {
  const store = getDataStore();
  const id = String(req.params.id);
  const recipe = await store.getById('recipes', id);
  if (!recipe) {
    res.status(404).json({ error: 'Recipe not found.' });
    return;
  }
  if (req.user!.role !== 'admin' && recipe.organizationId !== req.user!.organizationId) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  await store.delete('recipes', id);
  res.json({ deleted: true });
});

// --- Inventory Management ---
operationsRoutes.get('/inventory', requireRole('provider', 'admin'), async (req: AuthenticatedRequest, res) => {
  const orgId = resolveOrganizationScope(req, req.query.organizationId as string | undefined);
  const store = getDataStore();
  let items = await store.list('inventoryItems', { organizationId: orgId });
  const alerts = evaluateInventoryAlerts(items);

  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const filterType = typeof req.query.filter === 'string' ? req.query.filter : 'all';

  if (search) {
    items = items.filter(
      (i) =>
        i.ingredientName.toLowerCase().includes(search) ||
        i.batchInfo.toLowerCase().includes(search) ||
        (i.supplierName || '').toLowerCase().includes(search)
    );
  }
  if (filterType === 'low_stock') {
    const ids = new Set(alerts.lowStock.map((i) => i.id));
    items = items.filter((i) => ids.has(i.id));
  } else if (filterType === 'expiring_soon') {
    const ids = new Set(alerts.expiringSoon.map((i) => i.id));
    items = items.filter((i) => ids.has(i.id));
  } else if (filterType === 'expired') {
    const ids = new Set(alerts.expired.map((i) => i.id));
    items = items.filter((i) => ids.has(i.id));
  }

  const transactions = await store.list('inventoryTransactions', {
    organizationId: orgId,
    orderBy: { field: 'createdAt', direction: 'desc' },
    limit: 50,
  });

  res.json({ items, alerts, transactions });
});

operationsRoutes.post('/inventory', requireRole('provider', 'admin'), async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    ingredientName: z.string().min(1),
    quantity: z.number().min(0),
    unit: z.string().min(1),
    purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    costPerUnit: z.number().min(0),
    minimumStockLevel: z.number().min(0),
    supplierName: z.string().optional(),
    batchInfo: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid inventory item', details: parsed.error.issues });
    return;
  }
  const orgId = resolveOrganizationScope(req);
  const store = getDataStore();
  const now = new Date().toISOString();
  const item: InventoryItemRecord = {
    id: generateId('inv'),
    organizationId: orgId,
    createdBy: req.user!.id,
    createdAt: now,
    updatedAt: now,
    status: 'active',
    ...parsed.data,
    isDemo: req.user!.isDemo,
  };
  await store.upsert('inventoryItems', item.id, item);

  const txRec: InventoryTransactionRecord = {
    id: generateId('itx'),
    organizationId: orgId,
    createdBy: req.user!.id,
    createdAt: now,
    updatedAt: now,
    status: 'recorded',
    inventoryItemId: item.id,
    ingredientName: item.ingredientName,
    type: 'stock_in',
    quantityChange: item.quantity,
    unit: item.unit,
    reason: `Initial batch ${item.batchInfo} added`,
    isDemo: req.user!.isDemo,
  };
  await store.upsert('inventoryTransactions', txRec.id, txRec);

  if (item.quantity <= item.minimumStockLevel) {
    await createNotification({
      targetOrganizationId: orgId,
      recipientRole: 'provider',
      type: 'low_stock',
      title: `Low Stock Alert: ${item.ingredientName}`,
      message: `Current quantity (${item.quantity} ${item.unit}) is at or below minimum stock (${item.minimumStockLevel} ${item.unit}).`,
      link: '/provider/inventory',
      relatedEntityId: item.id,
      createdBy: req.user!.id,
      isDemo: req.user!.isDemo,
    });
  }

  res.status(201).json({ item });
});

operationsRoutes.post(
  '/inventory/:id/transaction',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      type: z.enum(['stock_in', 'stock_out', 'adjustment']),
      quantity: z.number().positive(),
      unit: z.string().min(1),
      reason: z.string().min(2),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid inventory transaction', details: parsed.error.issues });
      return;
    }

    const store = getDataStore();
    const id = String(req.params.id);

    try {
      const updated = await store.runTransaction(async (tx) => {
        const item = await tx.get('inventoryItems', id);
        if (!item) {
          const err = new Error('Inventory item not found.');
          (err as any).statusCode = 404;
          throw err;
        }
        if (req.user!.role !== 'admin' && item.organizationId !== req.user!.organizationId) {
          const err = new Error('Forbidden: cross-organization inventory update denied.');
          (err as any).statusCode = 403;
          throw err;
        }
        if (!areUnitsCompatible(parsed.data.unit, item.unit)) {
          const err = new Error(
            `Incompatible unit '${parsed.data.unit}' for item tracked in '${item.unit}'.`
          );
          (err as any).statusCode = 400;
          throw err;
        }

        const delta =
          parsed.data.type === 'stock_out' ? -parsed.data.quantity : parsed.data.quantity;
        const nextQty = Math.round((item.quantity + delta) * 1000) / 1000;
        if (nextQty < 0) {
          const err = new Error(
            `Negative inventory prevented: available ${item.quantity} ${item.unit}, attempted deduction ${parsed.data.quantity}.`
          );
          (err as any).statusCode = 400;
          throw err;
        }

        const now = new Date().toISOString();
        const nextItem: InventoryItemRecord = {
          ...item,
          quantity: nextQty,
          updatedAt: now,
        };
        await tx.set('inventoryItems', item.id, nextItem);

        const txRecord: InventoryTransactionRecord = {
          id: generateId('itx'),
          organizationId: item.organizationId,
          createdBy: req.user!.id,
          createdAt: now,
          updatedAt: now,
          status: 'recorded',
          inventoryItemId: item.id,
          ingredientName: item.ingredientName,
          type: parsed.data.type,
          quantityChange: delta,
          unit: item.unit,
          reason: parsed.data.reason,
          isDemo: item.isDemo,
        };
        await tx.set('inventoryTransactions', txRecord.id, txRecord);
        return { item: nextItem, transaction: txRecord };
      });

      if (updated.item.quantity <= updated.item.minimumStockLevel) {
        await createNotification({
          targetOrganizationId: updated.item.organizationId,
          recipientRole: 'provider',
          type: 'low_stock',
          title: `Low Stock Alert: ${updated.item.ingredientName}`,
          message: `Remaining ${updated.item.quantity} ${updated.item.unit} (min ${updated.item.minimumStockLevel} ${updated.item.unit}).`,
          link: '/provider/inventory',
          relatedEntityId: updated.item.id,
          createdBy: req.user!.id,
          isDemo: updated.item.isDemo,
        });
      }

      res.json(updated);
    } catch (err: any) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  }
);

operationsRoutes.patch(
  '/inventory/:id',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      ingredientName: z.string().min(1).optional(),
      expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      costPerUnit: z.number().min(0).optional(),
      minimumStockLevel: z.number().min(0).optional(),
      supplierName: z.string().optional(),
      batchInfo: z.string().min(1).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid inventory update', details: parsed.error.issues });
      return;
    }
    const store = getDataStore();
    const id = String(req.params.id);
    const item = await store.getById('inventoryItems', id);
    if (!item) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && item.organizationId !== req.user!.organizationId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const updated: InventoryItemRecord = {
      ...item,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    await store.upsert('inventoryItems', updated.id, updated);
    res.json({ item: updated });
  }
);

operationsRoutes.delete('/inventory/:id', requireRole('provider', 'admin'), async (req: AuthenticatedRequest, res) => {
  const store = getDataStore();
  const id = String(req.params.id);
  const item = await store.getById('inventoryItems', id);
  if (!item) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }
  if (req.user!.role !== 'admin' && item.organizationId !== req.user!.organizationId) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  await store.delete('inventoryItems', id);
  res.json({ deleted: true });
});

operationsRoutes.post(
  '/inventory/requirements',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      recipeId: z.string().optional(),
      foodItemName: z.string().min(1),
      plannedServings: z.number().min(0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });
      return;
    }
    const orgId = resolveOrganizationScope(req);
    const store = getDataStore();
    const recipes = await store.list('recipes', { organizationId: orgId });
    const recipe = parsed.data.recipeId
      ? recipes.find((r) => r.id === parsed.data.recipeId)
      : recipes.find(
          (r) => r.foodItemName.toLowerCase() === parsed.data.foodItemName.trim().toLowerCase()
        );
    if (!recipe) {
      res.status(404).json({ error: `No recipe found for "${parsed.data.foodItemName}".` });
      return;
    }

    const inventory = await store.list('inventoryItems', { organizationId: orgId });
    try {
      const plan = calculateIngredientRequirements({
        recipe,
        plannedServings: parsed.data.plannedServings,
        inventoryItems: inventory,
      });
      res.json({ plan });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// --- Demand Forecasting ---
operationsRoutes.get('/forecasts', requireRole('provider', 'admin'), async (req: AuthenticatedRequest, res) => {
  const orgId = resolveOrganizationScope(req, req.query.organizationId as string | undefined);
  const forecasts = await getDataStore().list('demandForecasts', {
    organizationId: orgId,
    orderBy: { field: 'createdAt', direction: 'desc' },
  });
  res.json({ forecasts });
});

operationsRoutes.post(
  '/forecasts/generate',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      forecastDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      foodItem: z.string().min(1),
      eventType: z
        .enum(['normal', 'weekend', 'exam', 'holiday', 'college_event', 'special_event'])
        .optional(),
      expectedAttendancePercent: z.number().min(10).max(250).optional(),
      safetyBufferPercent: z.number().min(0).max(50).optional(),
      roundingRule: z.enum(['nearest', 'ceil', 'floor']).optional(),
      manualBaselineOverride: z.number().min(0).optional(),
      includeAiExplanation: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid forecast parameters', details: parsed.error.issues });
      return;
    }

    const orgId = resolveOrganizationScope(req);
    const store = getDataStore();
    const [sales, org] = await Promise.all([
      store.list('historicalSales', { organizationId: orgId }),
      store.getById('organizations', orgId),
    ]);

    let forecast = calculateDemandForecast({
      organizationId: orgId,
      createdBy: req.user!.id,
      forecastDate: parsed.data.forecastDate,
      foodItem: parsed.data.foodItem.trim(),
      eventType: parsed.data.eventType,
      expectedAttendancePercent: parsed.data.expectedAttendancePercent,
      safetyBufferPercent: parsed.data.safetyBufferPercent ?? 8,
      roundingRule: parsed.data.roundingRule || 'nearest',
      manualBaselineOverride: parsed.data.manualBaselineOverride,
      maxPreparationCapacity: org?.maxPreparationCapacity,
      historicalSales: sales,
      isDemo: req.user!.isDemo,
    });

    if (parsed.data.includeAiExplanation) {
      const explained = await explainForecastWithAi({ forecast, organizationId: orgId });
      forecast = {
        ...forecast,
        aiExplanation: explained.explanation,
        aiExplanationSource: explained.source,
      };
    }

    await store.upsert('demandForecasts', forecast.id, forecast);

    await createNotification({
      targetOrganizationId: orgId,
      recipientRole: 'provider',
      type: 'forecast_completed',
      title: `Demand Forecast Ready: ${forecast.foodItem}`,
      message: `Predicted ${forecast.predictedDemand}, recommended ${forecast.recommendedQuantity} (${forecast.confidenceLevel} confidence).`,
      link: '/provider/forecast',
      relatedEntityId: forecast.id,
      createdBy: req.user!.id,
      isDemo: req.user!.isDemo,
    });

    res.status(201).json({ forecast });
  }
);

operationsRoutes.post(
  '/forecasts/:id/explain',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const store = getDataStore();
    const id = String(req.params.id);
    const forecast = await store.getById('demandForecasts', id);
    if (!forecast) {
      res.status(404).json({ error: 'Forecast not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && forecast.organizationId !== req.user!.organizationId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const explained = await explainForecastWithAi({
      forecast,
      organizationId: forecast.organizationId,
    });
    const updated = {
      ...forecast,
      aiExplanation: explained.explanation,
      aiExplanationSource: explained.source,
      updatedAt: new Date().toISOString(),
    };
    await store.upsert('demandForecasts', updated.id, updated);
    res.json({ forecast: updated });
  }
);

operationsRoutes.post(
  '/forecasts/:id/actuals',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({ actualSoldQuantity: z.number().min(0) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'actualSoldQuantity must be >= 0.' });
      return;
    }
    const store = getDataStore();
    const id = String(req.params.id);
    const forecast = await store.getById('demandForecasts', id);
    if (!forecast) {
      res.status(404).json({ error: 'Forecast not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && forecast.organizationId !== req.user!.organizationId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const { mae, wape } = calculateForecastError(
      forecast.predictedDemand,
      parsed.data.actualSoldQuantity
    );
    const updated = {
      ...forecast,
      actualSoldQuantity: parsed.data.actualSoldQuantity,
      mae,
      wape,
      updatedAt: new Date().toISOString(),
    };
    await store.upsert('demandForecasts', updated.id, updated);
    res.json({ forecast: updated });
  }
);

// --- Preparation Plans ---
operationsRoutes.get(
  '/preparation-plans',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const orgId = resolveOrganizationScope(req, req.query.organizationId as string | undefined);
    const plans = await getDataStore().list('preparationPlans', {
      organizationId: orgId,
      orderBy: { field: 'createdAt', direction: 'desc' },
    });
    res.json({ plans });
  }
);

operationsRoutes.post(
  '/preparation-plans',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      forecastId: z.string().optional(),
      planDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      foodItem: z.string().min(1),
      recommendedQuantity: z.number().min(0),
      approvedQuantity: z.number().positive(),
      safetyBufferPercent: z.number().min(0).max(50).default(8),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid preparation plan', details: parsed.error.issues });
      return;
    }

    const orgId = resolveOrganizationScope(req);
    const store = getDataStore();
    const [recipes, inventory] = await Promise.all([
      store.list('recipes', { organizationId: orgId }),
      store.list('inventoryItems', { organizationId: orgId }),
    ]);

    const recipe = recipes.find(
      (r) => r.foodItemName.toLowerCase() === parsed.data.foodItem.trim().toLowerCase()
    );
    let ingredientPlan = null;
    if (recipe) {
      try {
        ingredientPlan = calculateIngredientRequirements({
          recipe,
          plannedServings: parsed.data.approvedQuantity,
          inventoryItems: inventory,
        });
      } catch {
        ingredientPlan = null;
      }
    }

    const now = new Date().toISOString();
    const plan: PreparationPlanRecord = {
      id: generateId('plan'),
      organizationId: orgId,
      createdBy: req.user!.id,
      createdAt: now,
      updatedAt: now,
      status: 'approved',
      forecastId: parsed.data.forecastId,
      planDate: parsed.data.planDate,
      foodItem: parsed.data.foodItem.trim(),
      recommendedQuantity: parsed.data.recommendedQuantity,
      approvedQuantity: parsed.data.approvedQuantity,
      safetyBufferPercent: parsed.data.safetyBufferPercent,
      approvedBy: req.user!.id,
      approvedAt: now,
      notes: parsed.data.notes,
      ingredientShortagesCount: ingredientPlan?.shortages.length ?? 0,
      estimatedPurchaseCost: ingredientPlan?.totalEstimatedPurchaseCost ?? 0,
      isDemo: req.user!.isDemo,
    };

    await store.upsert('preparationPlans', plan.id, plan);
    await recordAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'APPROVE_PREPARATION_PLAN',
      entityType: 'preparationPlan',
      entityId: plan.id,
      details: { foodItem: plan.foodItem, approvedQuantity: plan.approvedQuantity },
      isDemo: req.user!.isDemo,
    });

    res.status(201).json({ plan, ingredientPlan });
  }
);

operationsRoutes.post(
  '/preparation-plans/:id/approve-purchase',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const store = getDataStore();
    const id = String(req.params.id);
    const plan = await store.getById('preparationPlans', id);
    if (!plan) {
      res.status(404).json({ error: 'Preparation plan not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && plan.organizationId !== req.user!.organizationId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    await recordAuditLog({
      organizationId: plan.organizationId,
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'APPROVE_PURCHASING_RECOMMENDATION',
      entityType: 'preparationPlan',
      entityId: plan.id,
      details: {
        estimatedPurchaseCost: plan.estimatedPurchaseCost || 0,
        note: 'Internal purchasing plan approved; no external supplier order placed.',
      },
      isDemo: plan.isDemo,
    });
    res.json({
      approved: true,
      externalOrderPlaced: false,
      message: 'Internal purchasing recommendation approved and logged.',
    });
  }
);

// --- Daily Operations ---
operationsRoutes.get(
  '/daily-operations',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const orgId = resolveOrganizationScope(req, req.query.organizationId as string | undefined);
    const store = getDataStore();
    const operations = await store.list('dailyOperations', {
      organizationId: orgId,
      orderBy: { field: 'operationDate', direction: 'desc' },
    });
    const transactions = await store.list('salesTransactions', {
      organizationId: orgId,
      orderBy: { field: 'recordedAt', direction: 'desc' },
      limit: 50,
    });
    res.json({ operations, transactions });
  }
);

operationsRoutes.post(
  '/daily-operations',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      operationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      preparationPlanId: z.string().optional(),
      foodItem: z.string().min(1),
      category: z
        .enum(['cooked_meals', 'bakery', 'produce', 'packaged_food', 'dairy', 'beverages'])
        .default('cooked_meals'),
      plannedQuantity: z.number().min(0),
      actualPreparedQuantity: z.number().positive(),
      openingTime: z.string().default('08:00'),
      closingTime: z.string().default('21:30'),
      expectedRemainingDemand: z.number().min(0).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid daily operation', details: parsed.error.issues });
      return;
    }

    const orgId = resolveOrganizationScope(req);
    const store = getDataStore();
    const now = new Date().toISOString();

    const op: DailyOperationRecord = {
      id: generateId('op'),
      organizationId: orgId,
      createdBy: req.user!.id,
      createdAt: now,
      updatedAt: now,
      status: 'open',
      operationDate: parsed.data.operationDate,
      preparationPlanId: parsed.data.preparationPlanId,
      foodItem: parsed.data.foodItem.trim(),
      category: parsed.data.category,
      plannedQuantity: parsed.data.plannedQuantity,
      actualPreparedQuantity: parsed.data.actualPreparedQuantity,
      soldQuantity: 0,
      remainingQuantity: parsed.data.actualPreparedQuantity,
      reservedDonationQuantity: 0,
      collectedDonationQuantity: 0,
      discardedQuantity: 0,
      openingTime: parsed.data.openingTime,
      closingTime: parsed.data.closingTime,
      expectedRemainingDemand: parsed.data.expectedRemainingDemand,
      sessionState: 'open',
      adjustments: [],
      isDemo: req.user!.isDemo,
    };
    const surplusEval = evaluateSurplus({ operation: op });
    op.detectedSurplusQuantity = surplusEval.potentialSurplus;

    await store.upsert('dailyOperations', op.id, op);
    res.status(201).json({ operation: op, surplusEvaluation: surplusEval });
  }
);

operationsRoutes.post(
  '/daily-operations/:id/sales',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      quantity: z.number().positive(),
      unitPrice: z.number().min(0).default(85),
      expectedRemainingDemandOverride: z.number().min(0).optional(),
      note: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sales transaction', details: parsed.error.issues });
      return;
    }

    const store = getDataStore();
    const id = String(req.params.id);

    try {
      const result = await store.runTransaction(async (tx) => {
        const op = await tx.get('dailyOperations', id);
        if (!op) {
          const err = new Error('Daily operation not found.');
          (err as any).statusCode = 404;
          throw err;
        }
        if (req.user!.role !== 'admin' && op.organizationId !== req.user!.organizationId) {
          const err = new Error('Forbidden: cross-organization operation denied.');
          (err as any).statusCode = 403;
          throw err;
        }
        if (op.sessionState === 'closed') {
          const err = new Error('Cannot record sales: daily production session is closed.');
          (err as any).statusCode = 409;
          throw err;
        }

        const availableUnreserved = Math.max(
          0,
          op.actualPreparedQuantity -
            op.soldQuantity -
            op.collectedDonationQuantity -
            op.discardedQuantity -
            op.reservedDonationQuantity
        );

        if (parsed.data.quantity > availableUnreserved) {
          const err = new Error(
            `Sales quantity (${parsed.data.quantity}) exceeds available unreserved food (${availableUnreserved}).`
          );
          (err as any).statusCode = 400;
          throw err;
        }

        const now = new Date().toISOString();
        const nextSold = op.soldQuantity + parsed.data.quantity;
        const nextRemaining = Math.max(
          0,
          op.actualPreparedQuantity -
            nextSold -
            op.collectedDonationQuantity -
            op.discardedQuantity -
            op.reservedDonationQuantity
        );

        const nextOp: DailyOperationRecord = {
          ...op,
          soldQuantity: nextSold,
          remainingQuantity: nextRemaining,
          expectedRemainingDemand:
            parsed.data.expectedRemainingDemandOverride ?? op.expectedRemainingDemand,
          updatedAt: now,
        };
        const surplusEval = evaluateSurplus({
          operation: nextOp,
          expectedRemainingCustomersOverride: parsed.data.expectedRemainingDemandOverride,
        });
        nextOp.detectedSurplusQuantity = surplusEval.potentialSurplus;
        nextOp.expectedRemainingDemand = surplusEval.expectedRemainingDemand;

        const saleTx: SalesTransactionRecord = {
          id: generateId('stx'),
          organizationId: op.organizationId,
          createdBy: req.user!.id,
          createdAt: now,
          updatedAt: now,
          status: 'recorded',
          dailyOperationId: op.id,
          foodItem: op.foodItem,
          quantity: parsed.data.quantity,
          unitPrice: parsed.data.unitPrice,
          totalAmount: Math.round(parsed.data.quantity * parsed.data.unitPrice * 100) / 100,
          recordedAt: now,
          note: parsed.data.note,
          isDemo: op.isDemo,
        };

        await tx.set('dailyOperations', op.id, nextOp);
        await tx.set('salesTransactions', saleTx.id, saleTx);

        return { operation: nextOp, transaction: saleTx, surplusEvaluation: surplusEval };
      });

      res.status(201).json(result);
    } catch (err: any) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  }
);

operationsRoutes.post(
  '/daily-operations/:id/adjust',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      deltaPrepared: z.number(),
      reason: z.string().min(3),
      expectedRemainingDemand: z.number().min(0).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid adjustment', details: parsed.error.issues });
      return;
    }
    const store = getDataStore();
    const id = String(req.params.id);

    try {
      const updated = await store.runTransaction(async (tx) => {
        const op = await tx.get('dailyOperations', id);
        if (!op) {
          const err = new Error('Daily operation not found.');
          (err as any).statusCode = 404;
          throw err;
        }
        if (req.user!.role !== 'admin' && op.organizationId !== req.user!.organizationId) {
          const err = new Error('Forbidden.');
          (err as any).statusCode = 403;
          throw err;
        }
        const nextPrepared = op.actualPreparedQuantity + parsed.data.deltaPrepared;
        const minRequired =
          op.soldQuantity +
          op.reservedDonationQuantity +
          op.collectedDonationQuantity +
          op.discardedQuantity;
        if (nextPrepared < minRequired || nextPrepared < 0) {
          const err = new Error(
            `Adjustment invalid: prepared quantity (${nextPrepared}) cannot be below committed units (${minRequired}).`
          );
          (err as any).statusCode = 400;
          throw err;
        }
        const now = new Date().toISOString();
        const nextOp: DailyOperationRecord = {
          ...op,
          actualPreparedQuantity: nextPrepared,
          remainingQuantity: nextPrepared - minRequired,
          expectedRemainingDemand:
            parsed.data.expectedRemainingDemand ?? op.expectedRemainingDemand,
          adjustments: [
            ...op.adjustments,
            {
              delta: parsed.data.deltaPrepared,
              reason: parsed.data.reason,
              adjustedBy: req.user!.id,
              adjustedAt: now,
            },
          ],
          updatedAt: now,
        };
        const surplusEval = evaluateSurplus({ operation: nextOp });
        nextOp.detectedSurplusQuantity = surplusEval.potentialSurplus;
        await tx.set('dailyOperations', op.id, nextOp);
        return { operation: nextOp, surplusEvaluation: surplusEval };
      });
      res.json(updated);
    } catch (err: any) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  }
);

operationsRoutes.post(
  '/daily-operations/:id/discard',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      quantity: z.number().positive(),
      reason: z.string().min(3),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid discard request', details: parsed.error.issues });
      return;
    }

    const store = getDataStore();
    const id = String(req.params.id);
    try {
      const updated = await store.runTransaction(async (tx) => {
        const op = await tx.get('dailyOperations', id);
        if (!op) {
          const err = new Error('Daily operation not found.');
          (err as any).statusCode = 404;
          throw err;
        }
        if (req.user!.role !== 'admin' && op.organizationId !== req.user!.organizationId) {
          const err = new Error('Forbidden.');
          (err as any).statusCode = 403;
          throw err;
        }
        const availableUnreserved = Math.max(
          0,
          op.actualPreparedQuantity -
            op.soldQuantity -
            op.collectedDonationQuantity -
            op.discardedQuantity -
            op.reservedDonationQuantity
        );
        if (parsed.data.quantity > availableUnreserved) {
          const err = new Error(
            `Discard quantity (${parsed.data.quantity}) exceeds available unreserved food (${availableUnreserved}).`
          );
          (err as any).statusCode = 400;
          throw err;
        }
        const now = new Date().toISOString();
        const nextDiscarded = op.discardedQuantity + parsed.data.quantity;
        const nextOp: DailyOperationRecord = {
          ...op,
          discardedQuantity: nextDiscarded,
          remainingQuantity: availableUnreserved - parsed.data.quantity,
          adjustments: [
            ...op.adjustments,
            {
              delta: -parsed.data.quantity,
              reason: `Discarded: ${parsed.data.reason}`,
              adjustedBy: req.user!.id,
              adjustedAt: now,
            },
          ],
          updatedAt: now,
        };
        const surplusEval = evaluateSurplus({ operation: nextOp });
        nextOp.detectedSurplusQuantity = surplusEval.potentialSurplus;
        await tx.set('dailyOperations', op.id, nextOp);
        return { operation: nextOp };
      });
      res.json(updated);
    } catch (err: any) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  }
);

operationsRoutes.post(
  '/daily-operations/:id/close',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const store = getDataStore();
    const id = String(req.params.id);
    const op = await store.getById('dailyOperations', id);
    if (!op) {
      res.status(404).json({ error: 'Daily operation not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && op.organizationId !== req.user!.organizationId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const updated: DailyOperationRecord = {
      ...op,
      sessionState: 'closed',
      status: 'closed',
      expectedRemainingDemand: 0,
      updatedAt: new Date().toISOString(),
    };
    const surplusEval = evaluateSurplus({ operation: updated });
    updated.detectedSurplusQuantity = surplusEval.potentialSurplus;
    await store.upsert('dailyOperations', updated.id, updated);
    res.json({ operation: updated, surplusEvaluation: surplusEval });
  }
);

operationsRoutes.post(
  '/daily-operations/:id/evaluate-surplus',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const store = getDataStore();
    const id = String(req.params.id);
    const op = await store.getById('dailyOperations', id);
    if (!op) {
      res.status(404).json({ error: 'Daily operation not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && op.organizationId !== req.user!.organizationId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const override =
      typeof req.body?.expectedRemainingDemand === 'number'
        ? req.body.expectedRemainingDemand
        : undefined;
    const surplusEval = evaluateSurplus({
      operation: op,
      expectedRemainingCustomersOverride: override,
    });
    const updated = {
      ...op,
      expectedRemainingDemand: surplusEval.expectedRemainingDemand,
      detectedSurplusQuantity: surplusEval.potentialSurplus,
      remainingQuantity: surplusEval.availableUnreservedFood,
      updatedAt: new Date().toISOString(),
    };
    await store.upsert('dailyOperations', updated.id, updated);
    res.json({ operation: updated, surplusEvaluation: surplusEval });
  }
);

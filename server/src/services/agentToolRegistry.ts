import { z } from 'zod';
import {
  DEFAULT_SYSTEM_SETTINGS,
  generateId,
  getDataStore,
} from '../db/dataStore.js';
import type {
  AgentActionRecord,
  FoodCategory,
  SurplusWorkflowRecord,
  UserRecord,
} from '../types/domain.js';
import { generateImpactReport } from './analyticsService.js';
import { recordAuditLog } from './auditService.js';
import {
  approveAndDispatchDonation,
  respondToDonationRequest,
} from './donationWorkflowService.js';
import { calculateDemandForecast } from './forecastingService.js';
import {
  calculateIngredientRequirements,
  evaluateInventoryAlerts,
} from './inventoryService.js';
import { matchAndRankNgos } from './ngoMatchingService.js';
import { createNotification } from './notificationService.js';
import { evaluateSurplus } from './surplusService.js';

export interface ToolExecutionContext {
  user: UserRecord;
  agentWorkflowId: string;
  executionSource: 'gemini_tool_call' | 'deterministic_orchestrator';
}

export interface AgentToolDefinition<TInput = any> {
  name: string;
  description: string;
  allowedRoles: UserRecord['role'][];
  schema: z.ZodType<TInput>;
  geminiParameters: Record<string, unknown>;
  execute: (args: TInput, ctx: ToolExecutionContext) => Promise<Record<string, unknown>>;
}

async function logToolExecution(params: {
  ctx: ToolExecutionContext;
  toolName: string;
  inputArgs: Record<string, unknown>;
  outputResult: Record<string, unknown>;
  authorized: boolean;
  success: boolean;
  errorMessage?: string;
  durationMs: number;
}): Promise<AgentActionRecord> {
  const store = getDataStore();
  const now = new Date().toISOString();
  const action: AgentActionRecord = {
    id: generateId('act'),
    organizationId: params.ctx.user.organizationId,
    createdBy: params.ctx.user.id,
    createdAt: now,
    updatedAt: now,
    status: params.success ? 'completed' : 'failed',
    agentWorkflowId: params.ctx.agentWorkflowId,
    toolName: params.toolName,
    inputArgs: params.inputArgs,
    outputResult: params.outputResult,
    authorized: params.authorized,
    success: params.success,
    errorMessage: params.errorMessage,
    executionSource: params.ctx.executionSource,
    durationMs: params.durationMs,
    isDemo: params.ctx.user.isDemo,
  };
  await store.upsert('agentActions', action.id, action);
  return action;
}

export const AGENT_TOOLS: AgentToolDefinition[] = [
  {
    name: 'get_historical_sales',
    description: 'Retrieve historical food sales records for the current organization.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      foodItem: z.string().optional(),
      limit: z.number().int().min(1).max(200).optional(),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        foodItem: { type: 'STRING', description: 'Optional food item name filter' },
        limit: { type: 'INTEGER', description: 'Max records to return (default 30)' },
      },
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const sales = await store.list('historicalSales', {
        organizationId: ctx.user.organizationId,
        orderBy: { field: 'date', direction: 'desc' },
        limit: args.limit ?? 30,
      });
      const filtered = args.foodItem
        ? sales.filter((s) => s.foodItem.toLowerCase() === args.foodItem.toLowerCase())
        : sales;
      return {
        count: filtered.length,
        records: filtered.slice(0, 15).map((r) => ({
          date: r.date,
          foodItem: r.foodItem,
          prepared: r.preparedQuantity,
          sold: r.soldQuantity,
          eventType: r.eventType,
        })),
      };
    },
  },
  {
    name: 'calculate_demand_forecast',
    description: 'Run deterministic statistical demand forecast for a food item and date.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      forecastDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      foodItem: z.string().min(1),
      eventType: z.enum(['normal', 'weekend', 'exam', 'holiday', 'college_event', 'special_event']).optional(),
      expectedAttendancePercent: z.number().min(10).max(250).optional(),
      safetyBufferPercent: z.number().min(0).max(50).optional(),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        forecastDate: { type: 'STRING', description: 'Target date YYYY-MM-DD' },
        foodItem: { type: 'STRING', description: 'Food item name' },
        eventType: { type: 'STRING', description: 'normal | weekend | exam | holiday | college_event | special_event' },
        expectedAttendancePercent: { type: 'NUMBER', description: 'Expected attendance % (e.g. 78)' },
        safetyBufferPercent: { type: 'NUMBER', description: 'Buffer % (default 8)' },
      },
      required: ['forecastDate', 'foodItem'],
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const sales = await store.list('historicalSales', {
        organizationId: ctx.user.organizationId,
      });
      const org = await store.getById('organizations', ctx.user.organizationId);
      const forecast = calculateDemandForecast({
        organizationId: ctx.user.organizationId,
        createdBy: ctx.user.id,
        forecastDate: args.forecastDate,
        foodItem: args.foodItem,
        eventType: args.eventType,
        expectedAttendancePercent: args.expectedAttendancePercent,
        safetyBufferPercent: args.safetyBufferPercent ?? 8,
        maxPreparationCapacity: org?.maxPreparationCapacity,
        historicalSales: sales,
        isDemo: ctx.user.isDemo,
      });
      await store.upsert('demandForecasts', forecast.id, forecast);
      return {
        forecastId: forecast.id,
        predictedDemand: forecast.predictedDemand,
        recommendedQuantity: forecast.recommendedQuantity,
        confidenceLevel: forecast.confidenceLevel,
        factors: forecast.factors,
      };
    },
  },
  {
    name: 'get_inventory',
    description: 'Check current ingredient inventory, low-stock alerts, and expiry warnings.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({}),
    geminiParameters: { type: 'OBJECT', properties: {} },
    execute: async (_args, ctx) => {
      const store = getDataStore();
      const items = await store.list('inventoryItems', {
        organizationId: ctx.user.organizationId,
      });
      const alerts = evaluateInventoryAlerts(items);
      return {
        totalItems: items.length,
        lowStockCount: alerts.lowStock.length,
        expiringSoonCount: alerts.expiringSoon.length,
        expiredCount: alerts.expired.length,
        lowStockItems: alerts.lowStock.map((i) => ({ name: i.ingredientName, qty: i.quantity, unit: i.unit })),
        expiringSoonItems: alerts.expiringSoon.map((i) => ({
          name: i.ingredientName,
          qty: i.quantity,
          expiryDate: i.expiryDate,
          daysRemaining: i.daysRemaining,
        })),
      };
    },
  },
  {
    name: 'calculate_ingredient_requirements',
    description: 'Calculate required ingredients and shortages for a food item and planned servings.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      foodItemName: z.string().min(1),
      plannedServings: z.number().positive(),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        foodItemName: { type: 'STRING' },
        plannedServings: { type: 'NUMBER' },
      },
      required: ['foodItemName', 'plannedServings'],
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const recipes = await store.list('recipes', { organizationId: ctx.user.organizationId });
      const recipe = recipes.find(
        (r) => r.foodItemName.toLowerCase() === args.foodItemName.toLowerCase()
      );
      if (!recipe) {
        return { found: false, message: `No recipe found for "${args.foodItemName}".` };
      }
      const inventory = await store.list('inventoryItems', {
        organizationId: ctx.user.organizationId,
      });
      const plan = calculateIngredientRequirements({
        recipe,
        plannedServings: args.plannedServings,
        inventoryItems: inventory,
      });
      return {
        found: true,
        foodItemName: plan.foodItemName,
        plannedServings: plan.plannedServings,
        shortagesCount: plan.shortages.length,
        shortages: plan.shortages,
        totalEstimatedPurchaseCost: plan.totalEstimatedPurchaseCost,
      };
    },
  },
  {
    name: 'create_purchase_recommendation',
    description: 'Create an internal purchasing recommendation notification for ingredient shortages.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      foodItemName: z.string().min(1),
      summary: z.string().min(1),
      estimatedCost: z.number().min(0),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        foodItemName: { type: 'STRING' },
        summary: { type: 'STRING' },
        estimatedCost: { type: 'NUMBER' },
      },
      required: ['foodItemName', 'summary', 'estimatedCost'],
    },
    execute: async (args, ctx) => {
      const ntf = await createNotification({
        targetOrganizationId: ctx.user.organizationId,
        recipientRole: 'provider',
        type: 'low_stock',
        title: `Purchase Recommendation: ${args.foodItemName}`,
        message: `${args.summary} (Estimated cost: ${args.estimatedCost}). Requires manager approval; no external order placed.`,
        link: '/provider/inventory',
        createdBy: ctx.user.id,
        isDemo: ctx.user.isDemo,
      });
      return { recommendationId: ntf.id, requiresManagerApproval: true, externalOrderPlaced: false };
    },
  },
  {
    name: 'get_daily_operations',
    description: 'Retrieve today or recent daily production and sales operations for this organization.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      operationDate: z.string().optional(),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        operationDate: { type: 'STRING', description: 'Optional YYYY-MM-DD filter' },
      },
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const ops = await store.list('dailyOperations', {
        organizationId: ctx.user.organizationId,
        orderBy: { field: 'operationDate', direction: 'desc' },
      });
      const filtered = args.operationDate
        ? ops.filter((o) => o.operationDate === args.operationDate)
        : ops;
      return {
        count: filtered.length,
        operations: filtered.map((o) => ({
          id: o.id,
          operationDate: o.operationDate,
          foodItem: o.foodItem,
          category: o.category,
          actualPreparedQuantity: o.actualPreparedQuantity,
          soldQuantity: o.soldQuantity,
          reservedDonationQuantity: o.reservedDonationQuantity,
          collectedDonationQuantity: o.collectedDonationQuantity,
          discardedQuantity: o.discardedQuantity,
          expectedRemainingDemand: o.expectedRemainingDemand,
          sessionState: o.sessionState,
        })),
      };
    },
  },
  {
    name: 'detect_potential_surplus',
    description: 'Deterministically evaluate potential surplus for a specific daily operation.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      dailyOperationId: z.string().min(1),
      expectedRemainingCustomersOverride: z.number().min(0).optional(),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        dailyOperationId: { type: 'STRING' },
        expectedRemainingCustomersOverride: { type: 'NUMBER' },
      },
      required: ['dailyOperationId'],
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const op = await store.getById('dailyOperations', args.dailyOperationId);
      if (!op || op.organizationId !== ctx.user.organizationId) {
        return { found: false, error: 'Daily operation not found for your organization.' };
      }
      const evaluation = evaluateSurplus({
        operation: op,
        expectedRemainingCustomersOverride: args.expectedRemainingCustomersOverride,
      });
      await store.upsert('dailyOperations', op.id, {
        ...op,
        detectedSurplusQuantity: evaluation.potentialSurplus,
        expectedRemainingDemand: evaluation.expectedRemainingDemand,
        remainingQuantity: evaluation.availableUnreservedFood,
        updatedAt: new Date().toISOString(),
      });
      return {
        dailyOperationId: op.id,
        foodItem: op.foodItem,
        category: op.category,
        ...evaluation,
      };
    },
  },
  {
    name: 'create_surplus_workflow',
    description: 'Create or retrieve a persistent surplus workflow in AWAITING_SAFETY_REVIEW state.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      dailyOperationId: z.string().min(1),
      detectedSurplusQuantity: z.number().positive(),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        dailyOperationId: { type: 'STRING' },
        detectedSurplusQuantity: { type: 'NUMBER' },
      },
      required: ['dailyOperationId', 'detectedSurplusQuantity'],
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const op = await store.getById('dailyOperations', args.dailyOperationId);
      if (!op || op.organizationId !== ctx.user.organizationId) {
        return { created: false, error: 'Daily operation not found for your organization.' };
      }
      const existing = await store.list('surplusWorkflows', {
        organizationId: ctx.user.organizationId,
        where: [{ field: 'dailyOperationId', op: '==', value: op.id }],
      });
      const active = existing.find(
        (w) => !['COMPLETED', 'EXPIRED', 'CANCELLED'].includes(w.state)
      );
      if (active) {
        return {
          created: false,
          alreadyExists: true,
          surplusWorkflowId: active.id,
          state: active.state,
          safetyApproved: active.safetyApproved,
        };
      }
      const settings =
        (await store.getById('systemSettings', 'default')) || DEFAULT_SYSTEM_SETTINGS;
      const now = new Date();
      const deadline = new Date(now.getTime() + 3 * 3600 * 1000).toISOString();
      const wf: SurplusWorkflowRecord = {
        id: generateId('swf'),
        organizationId: ctx.user.organizationId,
        createdBy: ctx.user.id,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        status: 'AWAITING_SAFETY_REVIEW',
        dailyOperationId: op.id,
        foodItem: op.foodItem,
        category: op.category,
        detectedSurplusQuantity: args.detectedSurplusQuantity,
        confirmedDonationQuantity: 0,
        state: 'AWAITING_SAFETY_REVIEW',
        safeCollectionDeadline: deadline,
        safetyApproved: false,
        alternativeNgos: [],
        attemptedNgoIds: [],
        retryCount: 0,
        maxRetries: settings.maxNgoRetries,
        agentWorkflowId: ctx.agentWorkflowId,
        isDemo: op.isDemo,
      };
      await store.upsert('surplusWorkflows', wf.id, wf);
      await createNotification({
        targetOrganizationId: ctx.user.organizationId,
        recipientRole: 'provider',
        type: 'surplus_detected',
        title: `Surplus Detected: ${args.detectedSurplusQuantity} ${op.foodItem}`,
        message: 'Complete food safety declaration before manager approval.',
        link: '/provider/surplus',
        relatedEntityId: wf.id,
        createdBy: 'agent',
        isDemo: op.isDemo,
      });
      return {
        created: true,
        surplusWorkflowId: wf.id,
        state: wf.state,
        safetyApproved: wf.safetyApproved,
      };
    },
  },
  {
    name: 'check_food_safety_declaration',
    description: 'Inspect whether a surplus workflow has a passed food safety declaration.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      surplusWorkflowId: z.string().min(1),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: { surplusWorkflowId: { type: 'STRING' } },
      required: ['surplusWorkflowId'],
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const wf = await store.getById('surplusWorkflows', args.surplusWorkflowId);
      if (!wf || wf.organizationId !== ctx.user.organizationId) {
        return { found: false, error: 'Surplus workflow not found.' };
      }
      const decl = wf.safetyDeclarationId
        ? await store.getById('foodSafetyDeclarations', wf.safetyDeclarationId)
        : null;
      return {
        surplusWorkflowId: wf.id,
        state: wf.state,
        safetyApproved: wf.safetyApproved,
        safetyBlockReason: wf.safetyBlockReason,
        declarationStatus: decl ? decl.status : 'missing',
        note: 'Agent cannot certify food safety; manager must submit the safety declaration.',
      };
    },
  },
  {
    name: 'find_eligible_ngos',
    description: 'Find administrator-verified NGOs eligible for a surplus category and quantity.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      category: z.enum(['cooked_meals', 'bakery', 'produce', 'packaged_food', 'dairy', 'beverages']),
      quantity: z.number().positive(),
      safeCollectionDeadline: z.string().optional(),
      attemptedNgoIds: z.array(z.string()).optional(),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        category: { type: 'STRING' },
        quantity: { type: 'NUMBER' },
        safeCollectionDeadline: { type: 'STRING' },
      },
      required: ['category', 'quantity'],
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const org = await store.getById('organizations', ctx.user.organizationId);
      const ngos = await store.list('ngoProfiles');
      const settings =
        (await store.getById('systemSettings', 'default')) || DEFAULT_SYSTEM_SETTINGS;
      const deadline =
        args.safeCollectionDeadline || new Date(Date.now() + 3 * 3600 * 1000).toISOString();
      const result = matchAndRankNgos({
        providerLatitude: org?.latitude,
        providerLongitude: org?.longitude,
        category: args.category as FoodCategory,
        quantity: args.quantity,
        safeCollectionDeadline: deadline,
        ngos,
        attemptedNgoIds: args.attemptedNgoIds,
        weights: settings.ngoScoringWeights,
      });
      return {
        eligibleCount: (result.recommended ? 1 : 0) + result.alternatives.length,
        recommended: result.recommended,
        alternatives: result.alternatives,
        ineligibleCount: result.ineligible.length,
      };
    },
  },
  {
    name: 'rank_ngos',
    description: 'Rank eligible NGOs and persist the recommended partner onto a surplus workflow.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      surplusWorkflowId: z.string().min(1),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: { surplusWorkflowId: { type: 'STRING' } },
      required: ['surplusWorkflowId'],
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const wf = await store.getById('surplusWorkflows', args.surplusWorkflowId);
      if (!wf || wf.organizationId !== ctx.user.organizationId) {
        return { error: 'Surplus workflow not found.' };
      }
      const org = await store.getById('organizations', ctx.user.organizationId);
      const ngos = await store.list('ngoProfiles');
      const settings =
        (await store.getById('systemSettings', 'default')) || DEFAULT_SYSTEM_SETTINGS;
      const qty = wf.confirmedDonationQuantity > 0 ? wf.confirmedDonationQuantity : wf.detectedSurplusQuantity;
      const ranked = matchAndRankNgos({
        providerLatitude: org?.latitude,
        providerLongitude: org?.longitude,
        category: wf.category,
        quantity: qty,
        safeCollectionDeadline: wf.safeCollectionDeadline,
        ngos,
        attemptedNgoIds: wf.attemptedNgoIds,
        weights: settings.ngoScoringWeights,
      });
      await store.upsert('surplusWorkflows', wf.id, {
        ...wf,
        recommendedNgo: ranked.recommended || undefined,
        alternativeNgos: ranked.alternatives,
        updatedAt: new Date().toISOString(),
      });
      return {
        recommended: ranked.recommended,
        alternativesCount: ranked.alternatives.length,
      };
    },
  },
  {
    name: 'request_manager_approval',
    description: 'Send a manager approval request notification for a safety-verified surplus workflow.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      surplusWorkflowId: z.string().min(1),
      summary: z.string().min(1),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        surplusWorkflowId: { type: 'STRING' },
        summary: { type: 'STRING' },
      },
      required: ['surplusWorkflowId', 'summary'],
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const wf = await store.getById('surplusWorkflows', args.surplusWorkflowId);
      if (!wf || wf.organizationId !== ctx.user.organizationId) {
        return { error: 'Surplus workflow not found.' };
      }
      const ntf = await createNotification({
        targetOrganizationId: ctx.user.organizationId,
        recipientRole: 'provider',
        type: 'manager_approval_required',
        title: `Manager Approval Needed: ${wf.foodItem}`,
        message: args.summary,
        link: '/provider/donations',
        relatedEntityId: wf.id,
        createdBy: 'agent',
        isDemo: wf.isDemo,
      });
      return { notificationId: ntf.id, awaitingHumanApproval: true };
    },
  },
  {
    name: 'create_donation_request',
    description:
      'Execute donation dispatch ONLY if food safety passed AND explicit human manager approval is recorded.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      surplusWorkflowId: z.string().min(1),
      confirmedQuantity: z.number().positive(),
      selectedNgoId: z.string().optional(),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        surplusWorkflowId: { type: 'STRING' },
        confirmedQuantity: { type: 'NUMBER' },
        selectedNgoId: { type: 'STRING' },
      },
      required: ['surplusWorkflowId', 'confirmedQuantity'],
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const wf = await store.getById('surplusWorkflows', args.surplusWorkflowId);
      if (!wf || wf.organizationId !== ctx.user.organizationId) {
        return { dispatched: false, blocked: true, reason: 'Surplus workflow not found.' };
      }
      if (!wf.safetyApproved) {
        return {
          dispatched: false,
          blocked: true,
          reason: 'Policy block: food safety declaration has not passed.',
        };
      }
      if (!wf.managerApproval?.approved) {
        return {
          dispatched: false,
          blocked: true,
          reason:
            'Policy block: explicit manager approval is required before sending donation requests.',
        };
      }
      const dispatched = await approveAndDispatchDonation({
        surplusWorkflowId: wf.id,
        user: ctx.user,
        confirmedQuantity: args.confirmedQuantity,
        selectedNgoId: args.selectedNgoId,
      });
      return {
        dispatched: true,
        donationRequestId: dispatched.donationRequest.id,
        ngoName: dispatched.donationRequest.ngoName,
        state: dispatched.donationRequest.state,
      };
    },
  },
  {
    name: 'check_donation_status',
    description: 'Check current status of a donation request or surplus workflow.',
    allowedRoles: ['provider', 'ngo', 'admin'],
    schema: z.object({
      donationRequestId: z.string().optional(),
      surplusWorkflowId: z.string().optional(),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        donationRequestId: { type: 'STRING' },
        surplusWorkflowId: { type: 'STRING' },
      },
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      if (args.donationRequestId) {
        const dr = await store.getById('donationRequests', args.donationRequestId);
        if (
          !dr ||
          (ctx.user.role !== 'admin' &&
            dr.providerOrganizationId !== ctx.user.organizationId &&
            dr.ngoId !== ctx.user.organizationId)
        ) {
          return { found: false };
        }
        return {
          found: true,
          donationRequestId: dr.id,
          state: dr.state,
          ngoName: dr.ngoName,
          quantity: dr.quantity,
          responseDeadline: dr.responseDeadline,
        };
      }
      if (args.surplusWorkflowId) {
        const wf = await store.getById('surplusWorkflows', args.surplusWorkflowId);
        if (!wf || (ctx.user.role !== 'admin' && wf.organizationId !== ctx.user.organizationId)) {
          return { found: false };
        }
        return {
          found: true,
          surplusWorkflowId: wf.id,
          state: wf.state,
          activeDonationRequestId: wf.activeDonationRequestId,
          retryCount: wf.retryCount,
        };
      }
      return { found: false };
    },
  },
  {
    name: 'reassign_donation',
    description: 'Handle timeout or rejection of a pending donation request and reassign to next eligible NGO.',
    allowedRoles: ['provider', 'admin'],
    schema: z.object({
      donationRequestId: z.string().min(1),
      reason: z.string().min(1),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        donationRequestId: { type: 'STRING' },
        reason: { type: 'STRING' },
      },
      required: ['donationRequestId', 'reason'],
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const dr = await store.getById('donationRequests', args.donationRequestId);
      if (!dr || (ctx.user.role !== 'admin' && dr.providerOrganizationId !== ctx.user.organizationId)) {
        return { reassigned: false, error: 'Donation request not found or unauthorized.' };
      }
      const res = await respondToDonationRequest({
        donationRequestId: dr.id,
        user: { ...ctx.user, organizationId: dr.ngoId },
        decision: 'reject',
        rejectionReason: args.reason,
      });
      return {
        reassigned: Boolean(res.reassignedRequest),
        newDonationRequestId: res.reassignedRequest?.id,
        newNgoName: res.reassignedRequest?.ngoName,
        workflowState: res.workflow.state,
      };
    },
  },
  {
    name: 'create_notification',
    description: 'Create an in-app notification for the current organization.',
    allowedRoles: ['provider', 'ngo', 'admin'],
    schema: z.object({
      title: z.string().min(1),
      message: z.string().min(1),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        message: { type: 'STRING' },
      },
      required: ['title', 'message'],
    },
    execute: async (args, ctx) => {
      const ntf = await createNotification({
        targetOrganizationId: ctx.user.organizationId,
        recipientRole: ctx.user.role,
        type: 'surplus_detected',
        title: args.title,
        message: args.message,
        createdBy: 'agent',
        isDemo: ctx.user.isDemo,
      });
      return { notificationId: ntf.id };
    },
  },
  {
    name: 'record_agent_action',
    description: 'Record a structured audit note for the agent workflow.',
    allowedRoles: ['provider', 'ngo', 'admin'],
    schema: z.object({
      summary: z.string().min(1),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: { summary: { type: 'STRING' } },
      required: ['summary'],
    },
    execute: async (args, ctx) => {
      const audit = await recordAuditLog({
        organizationId: ctx.user.organizationId,
        actorId: 'agent',
        actorRole: 'agent',
        action: 'AGENT_WORKFLOW_NOTE',
        entityType: 'agentWorkflow',
        entityId: ctx.agentWorkflowId,
        details: { summary: args.summary },
        isDemo: ctx.user.isDemo,
      });
      return { auditId: audit.id, recorded: true };
    },
  },
  {
    name: 'generate_impact_report',
    description: 'Generate verified analytics and sustainability impact metrics for the organization.',
    allowedRoles: ['provider', 'ngo', 'admin'],
    schema: z.object({
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    }),
    geminiParameters: {
      type: 'OBJECT',
      properties: {
        startDate: { type: 'STRING' },
        endDate: { type: 'STRING' },
      },
    },
    execute: async (args, ctx) => {
      const store = getDataStore();
      const [
        operations,
        surplusWorkflows,
        donationRequests,
        forecasts,
        historicalSales,
        agentActions,
      ] = await Promise.all([
        store.list('dailyOperations'),
        store.list('surplusWorkflows'),
        store.list('donationRequests'),
        store.list('demandForecasts'),
        store.list('historicalSales'),
        store.list('agentActions'),
      ]);
      const report = generateImpactReport({
        operations,
        surplusWorkflows,
        donationRequests,
        forecasts,
        historicalSales,
        agentActions,
        filter: {
          startDate: args.startDate,
          endDate: args.endDate,
          organizationId: ctx.user.role === 'admin' ? undefined : ctx.user.organizationId,
        },
      });
      return report as unknown as Record<string, unknown>;
    },
  },
];

export async function executeAgentTool(
  toolName: string,
  rawArgs: unknown,
  ctx: ToolExecutionContext
): Promise<Record<string, unknown>> {
  const start = Date.now();
  const tool = AGENT_TOOLS.find((t) => t.name === toolName);
  if (!tool) {
    const output = { error: `Unknown tool '${toolName}'.` };
    await logToolExecution({
      ctx,
      toolName,
      inputArgs: (typeof rawArgs === 'object' && rawArgs !== null ? rawArgs : {}) as Record<
        string,
        unknown
      >,
      outputResult: output,
      authorized: false,
      success: false,
      errorMessage: output.error,
      durationMs: Date.now() - start,
    });
    return output;
  }

  if (!tool.allowedRoles.includes(ctx.user.role)) {
    const output = {
      error: `Authorization denied: role '${ctx.user.role}' cannot invoke '${toolName}'.`,
    };
    await logToolExecution({
      ctx,
      toolName,
      inputArgs: (typeof rawArgs === 'object' && rawArgs !== null ? rawArgs : {}) as Record<
        string,
        unknown
      >,
      outputResult: output,
      authorized: false,
      success: false,
      errorMessage: output.error,
      durationMs: Date.now() - start,
    });
    return output;
  }

  const parsed = tool.schema.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    const msg = `Invalid tool arguments for '${toolName}': ${parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ')}`;
    const output = { error: msg };
    await logToolExecution({
      ctx,
      toolName,
      inputArgs: (typeof rawArgs === 'object' && rawArgs !== null ? rawArgs : {}) as Record<
        string,
        unknown
      >,
      outputResult: output,
      authorized: true,
      success: false,
      errorMessage: msg,
      durationMs: Date.now() - start,
    });
    return output;
  }

  try {
    const result = await tool.execute(parsed.data, ctx);
    await logToolExecution({
      ctx,
      toolName,
      inputArgs: parsed.data as Record<string, unknown>,
      outputResult: result,
      authorized: true,
      success: true,
      durationMs: Date.now() - start,
    });
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Tool execution error';
    const output = { error: msg };
    await logToolExecution({
      ctx,
      toolName,
      inputArgs: parsed.data as Record<string, unknown>,
      outputResult: output,
      authorized: true,
      success: false,
      errorMessage: msg,
      durationMs: Date.now() - start,
    });
    return output;
  }
}

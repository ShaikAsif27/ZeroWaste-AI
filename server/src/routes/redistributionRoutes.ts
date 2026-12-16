import { Router } from 'express';
import { z } from 'zod';
import {
  DEFAULT_SYSTEM_SETTINGS,
  generateId,
  getDataStore,
} from '../db/dataStore.js';
import {
  authenticate,
  requireRole,
  resolveOrganizationScope,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import {
  approveAndDispatchDonation,
  respondToDonationRequest,
  submitSafetyDeclarationForWorkflow,
  updateDonationLifecycle,
} from '../services/donationWorkflowService.js';
import { matchAndRankNgos } from '../services/ngoMatchingService.js';
import { createNotification } from '../services/notificationService.js';
import type { SurplusWorkflowRecord } from '../types/domain.js';

export const redistributionRoutes = Router();

redistributionRoutes.use(authenticate);

// --- Surplus Workflows ---
redistributionRoutes.get(
  '/surplus-workflows',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const orgId =
      req.user!.role === 'admin' && !req.query.organizationId
        ? undefined
        : resolveOrganizationScope(req, req.query.organizationId as string | undefined);
    const store = getDataStore();
    const workflows = await store.list('surplusWorkflows', {
      organizationId: orgId,
      orderBy: { field: 'createdAt', direction: 'desc' },
    });
    const declarations = await store.list('foodSafetyDeclarations', {
      organizationId: orgId,
    });
    res.json({ workflows, declarations });
  }
);

redistributionRoutes.post(
  '/surplus-workflows',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      dailyOperationId: z.string().min(1),
      detectedSurplusQuantity: z.number().positive(),
      safeCollectionDeadline: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid surplus workflow payload', details: parsed.error.issues });
      return;
    }
    const store = getDataStore();
    const op = await store.getById('dailyOperations', parsed.data.dailyOperationId);
    if (!op) {
      res.status(404).json({ error: 'Daily operation not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && op.organizationId !== req.user!.organizationId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    const existing = await store.list('surplusWorkflows', {
      organizationId: op.organizationId,
      where: [{ field: 'dailyOperationId', op: '==', value: op.id }],
    });
    const active = existing.find((w) => !['COMPLETED', 'EXPIRED', 'CANCELLED'].includes(w.state));
    if (active) {
      res.json({ workflow: active, alreadyExisted: true });
      return;
    }

    const settings =
      (await store.getById('systemSettings', 'default')) || DEFAULT_SYSTEM_SETTINGS;
    const now = new Date();
    const deadline =
      parsed.data.safeCollectionDeadline || new Date(now.getTime() + 3 * 3600 * 1000).toISOString();

    const wf: SurplusWorkflowRecord = {
      id: generateId('swf'),
      organizationId: op.organizationId,
      createdBy: req.user!.id,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      status: 'AWAITING_SAFETY_REVIEW',
      dailyOperationId: op.id,
      foodItem: op.foodItem,
      category: op.category,
      detectedSurplusQuantity: parsed.data.detectedSurplusQuantity,
      confirmedDonationQuantity: 0,
      state: 'AWAITING_SAFETY_REVIEW',
      safeCollectionDeadline: deadline,
      safetyApproved: false,
      alternativeNgos: [],
      attemptedNgoIds: [],
      retryCount: 0,
      maxRetries: settings.maxNgoRetries,
      isDemo: op.isDemo,
    };

    await store.upsert('surplusWorkflows', wf.id, wf);
    await createNotification({
      targetOrganizationId: op.organizationId,
      recipientRole: 'provider',
      type: 'safety_review_required',
      title: `Safety Review Required: ${op.foodItem}`,
      message: `${parsed.data.detectedSurplusQuantity} surplus units detected. Complete food safety declaration.`,
      link: '/provider/surplus',
      relatedEntityId: wf.id,
      createdBy: req.user!.id,
      isDemo: op.isDemo,
    });

    res.status(201).json({ workflow: wf });
  }
);

redistributionRoutes.post(
  '/surplus-workflows/:id/safety-declaration',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      foodName: z.string().min(1),
      preparationTime: z.string().min(4),
      quantity: z.number().positive(),
      storageConditions: z.enum([
        'hot_holding_above_60c',
        'chilled_below_5c',
        'ambient_sealed',
        'unsafe_uncontrolled',
      ]),
      temperatureCelsius: z.number().optional(),
      packagingCondition: z.enum(['sealed_food_grade', 'covered_clean', 'damaged_or_exposed']),
      allergens: z.array(z.string()).default([]),
      previouslyServed: z.boolean(),
      safeCollectionDeadline: z.string().min(4),
      responsibleStaffName: z.string().min(1),
      responsibleStaffConfirmed: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid safety declaration', details: parsed.error.issues });
      return;
    }
    try {
      const result = await submitSafetyDeclarationForWorkflow({
        surplusWorkflowId: String(req.params.id),
        user: req.user!,
        declaration: parsed.data,
      });
      res.json(result);
    } catch (err: any) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  }
);

redistributionRoutes.get(
  '/surplus-workflows/:id/match-ngos',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const store = getDataStore();
    const wf = await store.getById('surplusWorkflows', String(req.params.id));
    if (!wf) {
      res.status(404).json({ error: 'Surplus workflow not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && wf.organizationId !== req.user!.organizationId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const [org, ngos, settings] = await Promise.all([
      store.getById('organizations', wf.organizationId),
      store.list('ngoProfiles'),
      store.getById('systemSettings', 'default'),
    ]);
    const activeSettings = settings || DEFAULT_SYSTEM_SETTINGS;
    const qty = wf.confirmedDonationQuantity > 0 ? wf.confirmedDonationQuantity : wf.detectedSurplusQuantity;
    const matches = matchAndRankNgos({
      providerLatitude: org?.latitude,
      providerLongitude: org?.longitude,
      category: wf.category,
      quantity: qty,
      safeCollectionDeadline: wf.safeCollectionDeadline,
      ngos,
      attemptedNgoIds: wf.attemptedNgoIds,
      weights: activeSettings.ngoScoringWeights,
    });
    res.json(matches);
  }
);

redistributionRoutes.post(
  '/surplus-workflows/:id/approve-donation',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      confirmedQuantity: z.number().positive(),
      selectedNgoId: z.string().optional(),
      idempotencyKey: z.string().optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid approval payload', details: parsed.error.issues });
      return;
    }
    try {
      const result = await approveAndDispatchDonation({
        surplusWorkflowId: String(req.params.id),
        user: req.user!,
        ...parsed.data,
      });
      res.status(201).json(result);
    } catch (err: any) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  }
);

redistributionRoutes.post(
  '/surplus-workflows/:id/close',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      reason: z.string().min(2).default('Closed safely by authorized manager/admin.'),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid close payload' });
      return;
    }
    const store = getDataStore();
    const id = String(req.params.id);
    const wf = await store.getById('surplusWorkflows', id);
    if (!wf) {
      res.status(404).json({ error: 'Surplus workflow not found.' });
      return;
    }
    if (req.user!.role !== 'admin' && wf.organizationId !== req.user!.organizationId) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const now = new Date().toISOString();
    const nextState = Date.parse(wf.safeCollectionDeadline) <= Date.now() ? 'EXPIRED' : 'CANCELLED';
    const updated = await store.runTransaction(async (tx) => {
      const freshWf = await tx.get('surplusWorkflows', wf.id);
      if (!freshWf) throw new Error('Workflow missing');
      const reqDoc = freshWf.activeDonationRequestId
        ? await tx.get('donationRequests', freshWf.activeDonationRequestId)
        : null;
      const ngo =
        reqDoc && reqDoc.state === 'REQUEST_SENT'
          ? await tx.get('ngoProfiles', reqDoc.ngoId)
          : null;
      const op =
        reqDoc && reqDoc.state === 'REQUEST_SENT'
          ? await tx.get('dailyOperations', freshWf.dailyOperationId)
          : null;

      if (reqDoc && reqDoc.state === 'REQUEST_SENT') {
        await tx.set('donationRequests', reqDoc.id, {
          ...reqDoc,
          state: nextState,
          status: nextState,
          updatedAt: now,
        });
        if (ngo) {
          await tx.set('ngoProfiles', ngo.id, {
            ...ngo,
            activeReservedCapacity: Math.max(0, ngo.activeReservedCapacity - reqDoc.quantity),
            updatedAt: now,
          });
        }
        if (op) {
          const nextReserved = Math.max(0, op.reservedDonationQuantity - reqDoc.quantity);
          await tx.set('dailyOperations', op.id, {
            ...op,
            reservedDonationQuantity: nextReserved,
            updatedAt: now,
          });
        }
      }
      const closedWf = {
        ...freshWf,
        state: nextState as SurplusWorkflowRecord['state'],
        status: nextState,
        exceptionReason: parsed.data.reason,
        updatedAt: now,
      };
      await tx.set('surplusWorkflows', closedWf.id, closedWf);
      return closedWf;
    });
    res.json({ workflow: updated });
  }
);

// --- Donations ---
redistributionRoutes.get('/donations', async (req: AuthenticatedRequest, res) => {
  const store = getDataStore();
  let donations = await store.list('donationRequests', {
    orderBy: { field: 'createdAt', direction: 'desc' },
  });

  if (req.user!.role === 'provider') {
    donations = donations.filter((d) => d.providerOrganizationId === req.user!.organizationId);
  } else if (req.user!.role === 'ngo') {
    donations = donations.filter((d) => d.ngoId === req.user!.organizationId);
  }

  const stateFilter = typeof req.query.state === 'string' ? req.query.state : '';
  if (stateFilter && stateFilter !== 'all') {
    donations = donations.filter((d) => d.state === stateFilter);
  }

  res.json({ donations });
});

redistributionRoutes.get('/donations/:id/events', async (req: AuthenticatedRequest, res) => {
  const store = getDataStore();
  const dr = await store.getById('donationRequests', String(req.params.id));
  if (!dr) {
    res.status(404).json({ error: 'Donation request not found.' });
    return;
  }
  if (
    req.user!.role !== 'admin' &&
    dr.providerOrganizationId !== req.user!.organizationId &&
    dr.ngoId !== req.user!.organizationId
  ) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  const events = await store.list('donationEvents', {
    where: [{ field: 'surplusWorkflowId', op: '==', value: dr.surplusWorkflowId }],
    orderBy: { field: 'createdAt', direction: 'asc' },
  });
  res.json({ events });
});

redistributionRoutes.post(
  '/donations/:id/respond',
  requireRole('ngo', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      decision: z.enum(['accept', 'reject']),
      rejectionReason: z.string().optional(),
      pickupScheduledFor: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid response payload', details: parsed.error.issues });
      return;
    }
    if (parsed.data.decision === 'reject' && !parsed.data.rejectionReason?.trim()) {
      res.status(400).json({ error: 'Rejection reason is required when declining a donation.' });
      return;
    }
    try {
      const result = await respondToDonationRequest({
        donationRequestId: String(req.params.id),
        user: req.user!,
        ...parsed.data,
      });
      res.json(result);
    } catch (err: any) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  }
);

redistributionRoutes.post(
  '/donations/:id/lifecycle',
  requireRole('ngo', 'provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      action: z.enum(['schedule_pickup', 'confirm_collection', 'confirm_completion']),
      pickupScheduledFor: z.string().optional(),
      collectedQuantity: z.number().positive().optional(),
      distributionNotes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid lifecycle update', details: parsed.error.issues });
      return;
    }
    try {
      const result = await updateDonationLifecycle({
        donationRequestId: String(req.params.id),
        user: req.user!,
        ...parsed.data,
      });
      res.json(result);
    } catch (err: any) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  }
);

redistributionRoutes.post(
  '/donations/check-expirations',
  requireRole('provider', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const store = getDataStore();
    const pending = await store.list('donationRequests', {
      where: [{ field: 'state', op: '==', value: 'REQUEST_SENT' }],
    });
    const nowMs = Date.now();
    let processed = 0;

    for (const dr of pending) {
      if (req.user!.role !== 'admin' && dr.providerOrganizationId !== req.user!.organizationId) {
        continue;
      }
      const respExpired = Date.parse(dr.responseDeadline) <= nowMs;
      const safeExpired = Date.parse(dr.safeCollectionDeadline) <= nowMs;
      if (respExpired || safeExpired) {
        try {
          await respondToDonationRequest({
            donationRequestId: dr.id,
            user: { ...req.user!, role: 'admin', organizationId: dr.ngoId },
            decision: 'reject',
            rejectionReason: safeExpired
              ? 'Food safe collection deadline expired.'
              : 'NGO response timeout elapsed.',
          });
          processed++;
        } catch {
          // ignore already processed
        }
      }
    }

    res.json({ checked: pending.length, processed });
  }
);

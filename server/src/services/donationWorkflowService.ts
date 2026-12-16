import {
  DEFAULT_SYSTEM_SETTINGS,
  generateId,
  getDataStore,
} from '../db/dataStore.js';
import type {
  DonationEventRecord,
  DonationRequestRecord,
  DonationWorkflowState,
  FoodSafetyDeclarationRecord,
  SurplusWorkflowRecord,
  UserRecord,
} from '../types/domain.js';
import { recordAuditLog } from './auditService.js';
import { evaluateFoodSafety } from './foodSafetyService.js';
import { matchAndRankNgos } from './ngoMatchingService.js';
import { createNotification } from './notificationService.js';

export const VALID_STATE_TRANSITIONS: Record<DonationWorkflowState, DonationWorkflowState[]> = {
  DETECTED: ['AWAITING_SAFETY_REVIEW', 'CANCELLED', 'EXPIRED'],
  AWAITING_SAFETY_REVIEW: ['AWAITING_MANAGER_APPROVAL', 'FAILED', 'CANCELLED', 'EXPIRED'],
  AWAITING_MANAGER_APPROVAL: ['APPROVED', 'CANCELLED', 'EXPIRED', 'FAILED'],
  APPROVED: ['PARTNER_MATCHED', 'REQUEST_SENT', 'FAILED', 'CANCELLED', 'EXPIRED'],
  PARTNER_MATCHED: ['REQUEST_SENT', 'FAILED', 'CANCELLED', 'EXPIRED'],
  REQUEST_SENT: ['ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'FAILED'],
  ACCEPTED: ['PICKUP_SCHEDULED', 'COLLECTED', 'CANCELLED', 'EXPIRED'],
  PICKUP_SCHEDULED: ['COLLECTED', 'CANCELLED', 'EXPIRED'],
  COLLECTED: ['COMPLETED'],
  COMPLETED: [],
  REJECTED: ['PARTNER_MATCHED', 'REQUEST_SENT', 'FAILED', 'EXPIRED', 'CANCELLED'],
  EXPIRED: [],
  CANCELLED: [],
  FAILED: ['AWAITING_SAFETY_REVIEW', 'AWAITING_MANAGER_APPROVAL', 'CANCELLED'],
};

export function assertValidTransition(
  fromState: DonationWorkflowState,
  toState: DonationWorkflowState
): void {
  const allowed = VALID_STATE_TRANSITIONS[fromState] || [];
  if (!allowed.includes(toState)) {
    const err = new Error(`Invalid workflow state transition from '${fromState}' to '${toState}'.`);
    (err as any).statusCode = 409;
    throw err;
  }
}

async function getSettings() {
  const store = getDataStore();
  return (await store.getById('systemSettings', 'default')) || DEFAULT_SYSTEM_SETTINGS;
}

async function recordDonationEvent(params: {
  organizationId: string;
  surplusWorkflowId: string;
  donationRequestId?: string;
  ngoId?: string;
  eventType: string;
  fromState?: DonationWorkflowState;
  toState: DonationWorkflowState;
  actorId: string;
  actorRole: UserRecord['role'] | 'agent' | 'system';
  message: string;
  isDemo?: boolean;
}) {
  const store = getDataStore();
  const now = new Date().toISOString();
  const ev: DonationEventRecord = {
    id: generateId('dev'),
    organizationId: params.organizationId,
    createdBy: params.actorId,
    createdAt: now,
    updatedAt: now,
    status: 'recorded',
    surplusWorkflowId: params.surplusWorkflowId,
    donationRequestId: params.donationRequestId,
    ngoId: params.ngoId,
    eventType: params.eventType,
    fromState: params.fromState,
    toState: params.toState,
    actorId: params.actorId,
    actorRole: params.actorRole,
    message: params.message,
    isDemo: params.isDemo,
  };
  await store.upsert('donationEvents', ev.id, ev);
}

export async function submitSafetyDeclarationForWorkflow(params: {
  surplusWorkflowId: string;
  user: UserRecord;
  declaration: {
    foodName: string;
    preparationTime: string;
    quantity: number;
    storageConditions: FoodSafetyDeclarationRecord['storageConditions'];
    temperatureCelsius?: number;
    packagingCondition: FoodSafetyDeclarationRecord['packagingCondition'];
    allergens: string[];
    previouslyServed: boolean;
    safeCollectionDeadline: string;
    responsibleStaffName: string;
    responsibleStaffConfirmed: boolean;
  };
}): Promise<{ declaration: FoodSafetyDeclarationRecord; workflow: SurplusWorkflowRecord }> {
  const store = getDataStore();
  const settings = await getSettings();

  const wf = await store.getById('surplusWorkflows', params.surplusWorkflowId);
  if (!wf) {
    const err = new Error('Surplus workflow not found.');
    (err as any).statusCode = 404;
    throw err;
  }
  if (params.user.role !== 'admin' && wf.organizationId !== params.user.organizationId) {
    const err = new Error('Forbidden: cross-organization workflow access denied.');
    (err as any).statusCode = 403;
    throw err;
  }

  const declaration = evaluateFoodSafety({
    surplusWorkflowId: wf.id,
    organizationId: wf.organizationId,
    createdBy: params.user.id,
    foodName: params.declaration.foodName,
    preparationTime: params.declaration.preparationTime,
    quantity: params.declaration.quantity,
    foodCategory: wf.category,
    storageConditions: params.declaration.storageConditions,
    temperatureCelsius: params.declaration.temperatureCelsius,
    packagingCondition: params.declaration.packagingCondition,
    allergens: params.declaration.allergens,
    previouslyServed: params.declaration.previouslyServed,
    safeCollectionDeadline: params.declaration.safeCollectionDeadline,
    responsibleStaffName: params.declaration.responsibleStaffName,
    responsibleStaffConfirmed: params.declaration.responsibleStaffConfirmed,
    rules: settings.foodSafetyRules,
    isDemo: wf.isDemo,
  });

  await store.upsert('foodSafetyDeclarations', declaration.id, declaration);

  const org = await store.getById('organizations', wf.organizationId);
  const allNgos = await store.list('ngoProfiles');
  const nextState: DonationWorkflowState = declaration.passed
    ? 'AWAITING_MANAGER_APPROVAL'
    : 'FAILED';

  assertValidTransition(wf.state, nextState);

  let recommendedNgo = wf.recommendedNgo;
  let alternativeNgos = wf.alternativeNgos;

  if (declaration.passed) {
    const matches = matchAndRankNgos({
      providerLatitude: org?.latitude,
      providerLongitude: org?.longitude,
      category: wf.category,
      quantity: declaration.quantity,
      safeCollectionDeadline: declaration.safeCollectionDeadline,
      ngos: allNgos,
      attemptedNgoIds: wf.attemptedNgoIds,
      weights: settings.ngoScoringWeights,
    });
    recommendedNgo = matches.recommended || undefined;
    alternativeNgos = matches.alternatives;
  }

  const now = new Date().toISOString();
  const updatedWf: SurplusWorkflowRecord = {
    ...wf,
    confirmedDonationQuantity: declaration.passed ? declaration.quantity : 0,
    safeCollectionDeadline: declaration.safeCollectionDeadline,
    safetyDeclarationId: declaration.id,
    safetyApproved: declaration.passed,
    safetyBlockReason: declaration.passed ? undefined : declaration.failureReasons.join(' '),
    state: nextState,
    status: nextState,
    recommendedNgo,
    alternativeNgos,
    exceptionReason:
      declaration.passed && !recommendedNgo
        ? 'No eligible verified NGO currently meets category, capacity, and deadline constraints.'
        : declaration.passed
        ? undefined
        : declaration.failureReasons.join(' '),
    updatedAt: now,
  };

  await store.upsert('surplusWorkflows', updatedWf.id, updatedWf);

  await recordDonationEvent({
    organizationId: wf.organizationId,
    surplusWorkflowId: wf.id,
    eventType: declaration.passed ? 'SAFETY_PASSED' : 'SAFETY_BLOCKED',
    fromState: wf.state,
    toState: nextState,
    actorId: params.user.id,
    actorRole: params.user.role,
    message: declaration.passed
      ? `Food safety declaration passed for ${declaration.quantity} portions. Awaiting manager approval.`
      : `Food safety check blocked donation: ${declaration.failureReasons.join(' ')}`,
    isDemo: wf.isDemo,
  });

  if (declaration.passed) {
    await createNotification({
      targetOrganizationId: wf.organizationId,
      recipientRole: 'provider',
      type: 'manager_approval_required',
      title: `Approval Required: ${wf.foodItem} (${declaration.quantity})`,
      message: recommendedNgo
        ? `Food safety verified. Recommended partner: ${recommendedNgo.ngoName} (Score ${recommendedNgo.score}, ~${recommendedNgo.distanceKm} km).`
        : 'Food safety verified, but no eligible NGO was automatically matched. Manual reassignment required.',
      link: '/provider/donations',
      relatedEntityId: wf.id,
      createdBy: params.user.id,
      isDemo: wf.isDemo,
    });
  } else {
    await createNotification({
      targetOrganizationId: wf.organizationId,
      recipientRole: 'provider',
      type: 'safety_review_required',
      title: `Donation Blocked by Safety Rules: ${wf.foodItem}`,
      message: declaration.failureReasons.join(' '),
      link: '/provider/surplus',
      relatedEntityId: wf.id,
      createdBy: params.user.id,
      isDemo: wf.isDemo,
    });
  }

  return { declaration, workflow: updatedWf };
}

export async function approveAndDispatchDonation(params: {
  surplusWorkflowId: string;
  user: UserRecord;
  confirmedQuantity: number;
  selectedNgoId?: string;
  idempotencyKey?: string;
  notes?: string;
}): Promise<{ workflow: SurplusWorkflowRecord; donationRequest: DonationRequestRecord }> {
  const store = getDataStore();
  const settings = await getSettings();
  const idempotencyKey =
    params.idempotencyKey || `approve_${params.surplusWorkflowId}_${params.confirmedQuantity}`;

  // Check duplicate idempotency key first
  const existingReqs = await store.list('donationRequests', {
    where: [{ field: 'idempotencyKey', op: '==', value: idempotencyKey }],
  });
  if (existingReqs.length > 0) {
    const wf = (await store.getById('surplusWorkflows', params.surplusWorkflowId))!;
    return { workflow: wf, donationRequest: existingReqs[0] };
  }

  const allNgos = await store.list('ngoProfiles');

  const result = await store.runTransaction(async (tx) => {
    const wf = await tx.get('surplusWorkflows', params.surplusWorkflowId);
    if (!wf) {
      const err = new Error('Surplus workflow not found.');
      (err as any).statusCode = 404;
      throw err;
    }
    if (params.user.role !== 'admin' && wf.organizationId !== params.user.organizationId) {
      const err = new Error('Forbidden: cross-organization approval denied.');
      (err as any).statusCode = 403;
      throw err;
    }
    if (!wf.safetyApproved || !wf.safetyDeclarationId) {
      const err = new Error('Cannot approve donation: food safety declaration has not passed.');
      (err as any).statusCode = 400;
      throw err;
    }
    if (wf.state !== 'AWAITING_MANAGER_APPROVAL' && wf.state !== 'FAILED') {
      const err = new Error(`Workflow is in state '${wf.state}' and cannot be approved again.`);
      (err as any).statusCode = 409;
      throw err;
    }
    if (Date.parse(wf.safeCollectionDeadline) <= Date.now()) {
      const err = new Error('Safe collection deadline has expired.');
      (err as any).statusCode = 400;
      throw err;
    }

    const op = await tx.get('dailyOperations', wf.dailyOperationId);
    if (!op) {
      const err = new Error('Linked daily operation record not found.');
      (err as any).statusCode = 404;
      throw err;
    }
    const availableUnsold = Math.max(
      0,
      op.actualPreparedQuantity -
        op.soldQuantity -
        op.collectedDonationQuantity -
        op.discardedQuantity
    );
    const availableUnreserved = Math.max(0, availableUnsold - op.reservedDonationQuantity);

    if (params.confirmedQuantity <= 0 || params.confirmedQuantity > availableUnreserved) {
      const err = new Error(
        `Confirmed donation quantity (${params.confirmedQuantity}) exceeds eligible unreserved surplus (${availableUnreserved}).`
      );
      (err as any).statusCode = 400;
      throw err;
    }

    const org = await tx.get('organizations', wf.organizationId);
    const matches = matchAndRankNgos({
      providerLatitude: org?.latitude,
      providerLongitude: org?.longitude,
      category: wf.category,
      quantity: params.confirmedQuantity,
      safeCollectionDeadline: wf.safeCollectionDeadline,
      ngos: allNgos,
      attemptedNgoIds: wf.attemptedNgoIds,
      weights: settings.ngoScoringWeights,
    });

    const chosenCandidate = params.selectedNgoId
      ? [matches.recommended, ...matches.alternatives].find((c) => c?.ngoId === params.selectedNgoId)
      : matches.recommended;

    if (!chosenCandidate) {
      const err = new Error('No eligible verified NGO is available for this donation.');
      (err as any).statusCode = 400;
      throw err;
    }

    const ngo = await tx.get('ngoProfiles', chosenCandidate.ngoId);
    if (!ngo || ngo.verificationStatus !== 'verified') {
      const err = new Error('Selected NGO is not verified.');
      (err as any).statusCode = 400;
      throw err;
    }
    if (ngo.maxCollectionCapacity - ngo.activeReservedCapacity < params.confirmedQuantity) {
      const err = new Error('Selected NGO no longer has sufficient available collection capacity.');
      (err as any).statusCode = 409;
      throw err;
    }

    const now = new Date().toISOString();
    const responseDeadline = new Date(
      Math.min(
        Date.parse(wf.safeCollectionDeadline),
        Date.now() + settings.defaultDonationResponseTimeoutMinutes * 60 * 1000
      )
    ).toISOString();

    const donationReq: DonationRequestRecord = {
      id: generateId('don'),
      organizationId: wf.organizationId,
      createdBy: params.user.id,
      createdAt: now,
      updatedAt: now,
      status: 'REQUEST_SENT',
      surplusWorkflowId: wf.id,
      providerOrganizationId: wf.organizationId,
      providerName: org?.name || 'Food Provider',
      providerAddress: org?.address || '',
      providerLatitude: org?.latitude,
      providerLongitude: org?.longitude,
      ngoId: ngo.id,
      ngoName: ngo.name,
      foodItem: wf.foodItem,
      category: wf.category,
      quantity: params.confirmedQuantity,
      safeCollectionDeadline: wf.safeCollectionDeadline,
      responseDeadline,
      state: 'REQUEST_SENT',
      idempotencyKey,
      managerApprovedBy: params.user.id,
      managerApprovedAt: now,
      matchScore: chosenCandidate.score,
      distanceKm: chosenCandidate.distanceKm,
      isApproximateDistance: true,
      matchReasons: chosenCandidate.reasons,
      attemptNumber: wf.attemptedNgoIds.length + 1,
      isDemo: wf.isDemo,
    };

    const updatedOp = {
      ...op,
      reservedDonationQuantity: op.reservedDonationQuantity + params.confirmedQuantity,
      remainingQuantity: Math.max(0, availableUnsold - (op.reservedDonationQuantity + params.confirmedQuantity)),
      updatedAt: now,
    };

    const updatedNgo = {
      ...ngo,
      activeReservedCapacity: ngo.activeReservedCapacity + params.confirmedQuantity,
      updatedAt: now,
    };

    const updatedWf: SurplusWorkflowRecord = {
      ...wf,
      confirmedDonationQuantity: params.confirmedQuantity,
      state: 'REQUEST_SENT',
      status: 'REQUEST_SENT',
      managerApproval: {
        approved: true,
        approvedBy: params.user.id,
        approvedAt: now,
        notes: params.notes,
      },
      recommendedNgo: chosenCandidate,
      alternativeNgos: matches.alternatives.filter((a) => a.ngoId !== chosenCandidate.ngoId),
      activeDonationRequestId: donationReq.id,
      attemptedNgoIds: [...wf.attemptedNgoIds, ngo.id],
      exceptionReason: undefined,
      updatedAt: now,
    };

    await tx.set('dailyOperations', op.id, updatedOp);
    await tx.set('ngoProfiles', ngo.id, updatedNgo);
    await tx.set('donationRequests', donationReq.id, donationReq);
    await tx.set('surplusWorkflows', updatedWf.id, updatedWf);

    return { workflow: updatedWf, donationRequest: donationReq };
  });

  await recordDonationEvent({
    organizationId: result.workflow.organizationId,
    surplusWorkflowId: result.workflow.id,
    donationRequestId: result.donationRequest.id,
    ngoId: result.donationRequest.ngoId,
    eventType: 'MANAGER_APPROVED_AND_REQUEST_SENT',
    fromState: 'AWAITING_MANAGER_APPROVAL',
    toState: 'REQUEST_SENT',
    actorId: params.user.id,
    actorRole: params.user.role,
    message: `Manager approved ${params.confirmedQuantity} portions. Request sent to ${result.donationRequest.ngoName}.`,
    isDemo: result.workflow.isDemo,
  });

  await recordAuditLog({
    organizationId: result.workflow.organizationId,
    actorId: params.user.id,
    actorRole: params.user.role,
    action: 'APPROVE_DONATION_REQUEST',
    entityType: 'donationRequest',
    entityId: result.donationRequest.id,
    details: { ngoId: result.donationRequest.ngoId, quantity: params.confirmedQuantity },
    isDemo: result.workflow.isDemo,
  });

  await createNotification({
    targetOrganizationId: result.donationRequest.ngoId,
    recipientRole: 'ngo',
    type: 'new_donation_request',
    title: `New Surplus Donation Request: ${result.donationRequest.foodItem}`,
    message: `${result.donationRequest.providerName} offered ${result.donationRequest.quantity} portions. Safe deadline: ${result.donationRequest.safeCollectionDeadline}.`,
    link: '/ngo/requests',
    relatedEntityId: result.donationRequest.id,
    createdBy: params.user.id,
    isDemo: result.workflow.isDemo,
    sendExternalEmail: true,
  });

  return result;
}

export async function respondToDonationRequest(params: {
  donationRequestId: string;
  user: UserRecord;
  decision: 'accept' | 'reject';
  rejectionReason?: string;
  pickupScheduledFor?: string;
}): Promise<{
  donationRequest: DonationRequestRecord;
  workflow: SurplusWorkflowRecord;
  reassignedRequest?: DonationRequestRecord;
}> {
  const store = getDataStore();
  const settings = await getSettings();
  const allNgos = await store.list('ngoProfiles');

  if (params.decision === 'accept') {
    const res = await store.runTransaction(async (tx) => {
      const req = await tx.get('donationRequests', params.donationRequestId);
      if (!req) {
        const err = new Error('Donation request not found.');
        (err as any).statusCode = 404;
        throw err;
      }
      if (params.user.role !== 'admin' && req.ngoId !== params.user.organizationId) {
        const err = new Error('Forbidden: this donation request is assigned to a different NGO.');
        (err as any).statusCode = 403;
        throw err;
      }
      assertValidTransition(req.state, 'ACCEPTED');
      if (Date.parse(req.safeCollectionDeadline) <= Date.now()) {
        const err = new Error('Cannot accept: food collection deadline has expired.');
        (err as any).statusCode = 409;
        throw err;
      }

      const wf = await tx.get('surplusWorkflows', req.surplusWorkflowId);
      if (!wf) {
        const err = new Error('Surplus workflow not found.');
        (err as any).statusCode = 404;
        throw err;
      }

      const now = new Date().toISOString();
      const nextState: DonationWorkflowState = params.pickupScheduledFor ? 'PICKUP_SCHEDULED' : 'ACCEPTED';
      const updatedReq: DonationRequestRecord = {
        ...req,
        state: nextState,
        status: nextState,
        acceptedAt: now,
        pickupScheduledFor: params.pickupScheduledFor,
        updatedAt: now,
      };
      const updatedWf: SurplusWorkflowRecord = {
        ...wf,
        state: nextState,
        status: nextState,
        updatedAt: now,
      };

      await tx.set('donationRequests', updatedReq.id, updatedReq);
      await tx.set('surplusWorkflows', updatedWf.id, updatedWf);
      return { donationRequest: updatedReq, workflow: updatedWf };
    });

    await recordDonationEvent({
      organizationId: res.workflow.organizationId,
      surplusWorkflowId: res.workflow.id,
      donationRequestId: res.donationRequest.id,
      ngoId: res.donationRequest.ngoId,
      eventType: res.donationRequest.state === 'PICKUP_SCHEDULED' ? 'ACCEPTED_AND_SCHEDULED' : 'NGO_ACCEPTED',
      fromState: 'REQUEST_SENT',
      toState: res.donationRequest.state,
      actorId: params.user.id,
      actorRole: params.user.role,
      message: `${res.donationRequest.ngoName} accepted the donation of ${res.donationRequest.quantity} portions.`,
      isDemo: res.workflow.isDemo,
    });

    await createNotification({
      targetOrganizationId: res.workflow.organizationId,
      recipientRole: 'provider',
      type: 'donation_accepted',
      title: `Donation Accepted by ${res.donationRequest.ngoName}`,
      message: `${res.donationRequest.quantity} portions of ${res.donationRequest.foodItem} accepted.${
        params.pickupScheduledFor ? ` Pickup scheduled for ${params.pickupScheduledFor}.` : ''
      }`,
      link: '/provider/donations',
      relatedEntityId: res.donationRequest.id,
      createdBy: params.user.id,
      isDemo: res.workflow.isDemo,
      sendExternalEmail: true,
    });

    return res;
  }

  // Rejection + automatic eligible NGO reassignment within policy & deadline
  const rejResult = await store.runTransaction(async (tx) => {
    const req = await tx.get('donationRequests', params.donationRequestId);
    if (!req) {
      const err = new Error('Donation request not found.');
      (err as any).statusCode = 404;
      throw err;
    }
    if (params.user.role !== 'admin' && req.ngoId !== params.user.organizationId) {
      const err = new Error('Forbidden: this donation request is assigned to a different NGO.');
      (err as any).statusCode = 403;
      throw err;
    }
    assertValidTransition(req.state, 'REJECTED');

    const wf = await tx.get('surplusWorkflows', req.surplusWorkflowId);
    const ngo = await tx.get('ngoProfiles', req.ngoId);
    const op = wf ? await tx.get('dailyOperations', wf.dailyOperationId) : null;
    if (!wf || !ngo || !op) {
      const err = new Error('Associated workflow, NGO, or operation record not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    const now = new Date().toISOString();
    const rejectedReq: DonationRequestRecord = {
      ...req,
      state: 'REJECTED',
      status: 'REJECTED',
      rejectedAt: now,
      rejectionReason: params.rejectionReason || 'Declined by NGO partner.',
      updatedAt: now,
    };

    const releasedNgo = {
      ...ngo,
      activeReservedCapacity: Math.max(0, ngo.activeReservedCapacity - req.quantity),
      totalRejectedDonations: ngo.totalRejectedDonations + 1,
      updatedAt: now,
    };

    const deadlineValid = Date.parse(wf.safeCollectionDeadline) > Date.now();
    const withinRetryLimit = wf.retryCount < wf.maxRetries;
    const managerApprovalValid = Boolean(wf.managerApproval?.approved && wf.safetyApproved);

    // Firestore transactions require ALL reads (tx.get) to execute BEFORE any writes (tx.set)
    const org =
      deadlineValid && withinRetryLimit && managerApprovalValid
        ? await tx.get('organizations', wf.organizationId)
        : null;
    const updatedNgoList = allNgos.map((item) => (item.id === releasedNgo.id ? releasedNgo : item));
    const nextMatches =
      deadlineValid && withinRetryLimit && managerApprovalValid
        ? matchAndRankNgos({
            providerLatitude: org?.latitude,
            providerLongitude: org?.longitude,
            category: wf.category,
            quantity: req.quantity,
            safeCollectionDeadline: wf.safeCollectionDeadline,
            ngos: updatedNgoList,
            attemptedNgoIds: wf.attemptedNgoIds,
            weights: settings.ngoScoringWeights,
          })
        : { recommended: null, alternatives: [], ineligible: [] };
    const nextNgo = nextMatches.recommended
      ? await tx.get('ngoProfiles', nextMatches.recommended.ngoId)
      : null;

    await tx.set('donationRequests', rejectedReq.id, rejectedReq);
    await tx.set('ngoProfiles', releasedNgo.id, releasedNgo);

    let reassignedReq: DonationRequestRecord | undefined;
    let finalWf: SurplusWorkflowRecord;

    if (
      deadlineValid &&
      withinRetryLimit &&
      managerApprovalValid &&
      nextMatches.recommended &&
      nextNgo &&
      nextNgo.verificationStatus === 'verified'
    ) {
      const responseDeadline = new Date(
        Math.min(
          Date.parse(wf.safeCollectionDeadline),
          Date.now() + settings.defaultDonationResponseTimeoutMinutes * 60 * 1000
        )
      ).toISOString();

      reassignedReq = {
        id: generateId('don'),
        organizationId: wf.organizationId,
        createdBy: 'agent',
        createdAt: now,
        updatedAt: now,
        status: 'REQUEST_SENT',
        surplusWorkflowId: wf.id,
        providerOrganizationId: wf.organizationId,
        providerName: org?.name || 'Food Provider',
        providerAddress: org?.address || '',
        providerLatitude: org?.latitude,
        providerLongitude: org?.longitude,
        ngoId: nextNgo.id,
        ngoName: nextNgo.name,
        foodItem: wf.foodItem,
        category: wf.category,
        quantity: req.quantity,
        safeCollectionDeadline: wf.safeCollectionDeadline,
        responseDeadline,
        state: 'REQUEST_SENT',
        idempotencyKey: `reassign_${wf.id}_attempt_${wf.attemptedNgoIds.length + 1}`,
        managerApprovedBy: wf.managerApproval!.approvedBy,
        managerApprovedAt: wf.managerApproval!.approvedAt,
        matchScore: nextMatches.recommended.score,
        distanceKm: nextMatches.recommended.distanceKm,
        isApproximateDistance: true,
        matchReasons: nextMatches.recommended.reasons,
        attemptNumber: wf.attemptedNgoIds.length + 1,
        isDemo: wf.isDemo,
      };

      await tx.set('ngoProfiles', nextNgo.id, {
        ...nextNgo,
        activeReservedCapacity: nextNgo.activeReservedCapacity + req.quantity,
        updatedAt: now,
      });
      await tx.set('donationRequests', reassignedReq.id, reassignedReq);

      finalWf = {
        ...wf,
        state: 'REQUEST_SENT',
        status: 'REQUEST_SENT',
        retryCount: wf.retryCount + 1,
        recommendedNgo: nextMatches.recommended,
        alternativeNgos: nextMatches.alternatives,
        activeDonationRequestId: reassignedReq.id,
        attemptedNgoIds: [...wf.attemptedNgoIds, nextNgo.id],
        updatedAt: now,
      };
      await tx.set('surplusWorkflows', finalWf.id, finalWf);

      return { donationRequest: rejectedReq, workflow: finalWf, reassignedRequest: reassignedReq };
    }

    // No eligible NGO left or expired/retry exhausted: release provider reservation
    const releasedAvailableUnsold = Math.max(
      0,
      op.actualPreparedQuantity -
        op.soldQuantity -
        op.collectedDonationQuantity -
        op.discardedQuantity
    );
    const nextReserved = Math.max(0, op.reservedDonationQuantity - req.quantity);
    await tx.set('dailyOperations', op.id, {
      ...op,
      reservedDonationQuantity: nextReserved,
      remainingQuantity: Math.max(0, releasedAvailableUnsold - nextReserved),
      updatedAt: now,
    });

    const terminalState: DonationWorkflowState = !deadlineValid ? 'EXPIRED' : 'FAILED';
    finalWf = {
      ...wf,
      state: terminalState,
      status: terminalState,
      activeDonationRequestId: undefined,
      exceptionReason: !deadlineValid
        ? 'Safe food collection deadline expired after rejection.'
        : !withinRetryLimit
        ? 'Maximum NGO reassignment retries reached.'
        : 'No remaining eligible verified NGO partners found.',
      updatedAt: now,
    };
    await tx.set('surplusWorkflows', finalWf.id, finalWf);

    return { donationRequest: rejectedReq, workflow: finalWf, reassignedRequest: undefined };
  });

  await recordDonationEvent({
    organizationId: rejResult.workflow.organizationId,
    surplusWorkflowId: rejResult.workflow.id,
    donationRequestId: rejResult.donationRequest.id,
    ngoId: rejResult.donationRequest.ngoId,
    eventType: 'NGO_REJECTED',
    fromState: 'REQUEST_SENT',
    toState: 'REJECTED',
    actorId: params.user.id,
    actorRole: params.user.role,
    message: `${rejResult.donationRequest.ngoName} rejected request: ${rejResult.donationRequest.rejectionReason}`,
    isDemo: rejResult.workflow.isDemo,
  });

  await createNotification({
    targetOrganizationId: rejResult.workflow.organizationId,
    recipientRole: 'provider',
    type: 'donation_rejected',
    title: `Donation Rejected by ${rejResult.donationRequest.ngoName}`,
    message: rejResult.donationRequest.rejectionReason || 'Partner declined the request.',
    link: '/provider/donations',
    relatedEntityId: rejResult.donationRequest.id,
    createdBy: params.user.id,
    isDemo: rejResult.workflow.isDemo,
  });

  if (rejResult.reassignedRequest) {
    await recordDonationEvent({
      organizationId: rejResult.workflow.organizationId,
      surplusWorkflowId: rejResult.workflow.id,
      donationRequestId: rejResult.reassignedRequest.id,
      ngoId: rejResult.reassignedRequest.ngoId,
      eventType: 'AUTO_REASSIGNED_NEXT_NGO',
      fromState: 'REJECTED',
      toState: 'REQUEST_SENT',
      actorId: 'agent',
      actorRole: 'agent',
      message: `Automatically matched and dispatched request to next eligible NGO: ${rejResult.reassignedRequest.ngoName} (Score ${rejResult.reassignedRequest.matchScore}).`,
      isDemo: rejResult.workflow.isDemo,
    });

    await createNotification({
      targetOrganizationId: rejResult.workflow.organizationId,
      recipientRole: 'provider',
      type: 'alternative_ngo_selected',
      title: `Alternative NGO Matched: ${rejResult.reassignedRequest.ngoName}`,
      message: `Reassigned ${rejResult.reassignedRequest.quantity} portions of ${rejResult.reassignedRequest.foodItem} automatically.`,
      link: '/provider/donations',
      relatedEntityId: rejResult.reassignedRequest.id,
      createdBy: 'agent',
      isDemo: rejResult.workflow.isDemo,
    });

    await createNotification({
      targetOrganizationId: rejResult.reassignedRequest.ngoId,
      recipientRole: 'ngo',
      type: 'new_donation_request',
      title: `New Surplus Donation Request: ${rejResult.reassignedRequest.foodItem}`,
      message: `${rejResult.reassignedRequest.providerName} offered ${rejResult.reassignedRequest.quantity} portions.`,
      link: '/ngo/requests',
      relatedEntityId: rejResult.reassignedRequest.id,
      createdBy: 'agent',
      isDemo: rejResult.workflow.isDemo,
    });
  } else {
    await createNotification({
      targetOrganizationId: rejResult.workflow.organizationId,
      recipientRole: 'provider',
      type: rejResult.workflow.state === 'EXPIRED' ? 'donation_expired' : 'workflow_failure',
      title: `Donation Redistribution ${rejResult.workflow.state}`,
      message: rejResult.workflow.exceptionReason || 'No alternative NGO available.',
      link: '/provider/donations',
      relatedEntityId: rejResult.workflow.id,
      createdBy: 'agent',
      isDemo: rejResult.workflow.isDemo,
    });
  }

  return rejResult;
}

export async function updateDonationLifecycle(params: {
  donationRequestId: string;
  user: UserRecord;
  action: 'schedule_pickup' | 'confirm_collection' | 'confirm_completion';
  pickupScheduledFor?: string;
  collectedQuantity?: number;
  distributionNotes?: string;
}): Promise<{ donationRequest: DonationRequestRecord; workflow: SurplusWorkflowRecord }> {
  const store = getDataStore();

  const result = await store.runTransaction(async (tx) => {
    const req = await tx.get('donationRequests', params.donationRequestId);
    if (!req) {
      const err = new Error('Donation request not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    const isAuthorizedParty =
      params.user.role === 'admin' ||
      req.ngoId === params.user.organizationId ||
      req.providerOrganizationId === params.user.organizationId;

    if (!isAuthorizedParty) {
      const err = new Error('Forbidden: not authorized for this donation.');
      (err as any).statusCode = 403;
      throw err;
    }

    const wf = await tx.get('surplusWorkflows', req.surplusWorkflowId);
    const op = wf ? await tx.get('dailyOperations', wf.dailyOperationId) : null;
    const ngo = await tx.get('ngoProfiles', req.ngoId);
    if (!wf || !op || !ngo) {
      const err = new Error('Linked workflow, operation, or NGO not found.');
      (err as any).statusCode = 404;
      throw err;
    }

    const now = new Date().toISOString();
    let nextState: DonationWorkflowState;
    const updatedReq = { ...req, updatedAt: now };

    if (params.action === 'schedule_pickup') {
      nextState = 'PICKUP_SCHEDULED';
      assertValidTransition(req.state, nextState);
      if (!params.pickupScheduledFor) {
        const err = new Error('pickupScheduledFor is required.');
        (err as any).statusCode = 400;
        throw err;
      }
      updatedReq.state = nextState;
      updatedReq.status = nextState;
      updatedReq.pickupScheduledFor = params.pickupScheduledFor;
    } else if (params.action === 'confirm_collection') {
      nextState = 'COLLECTED';
      assertValidTransition(req.state, nextState);
      const collectedQty = params.collectedQuantity ?? req.quantity;
      if (collectedQty <= 0 || collectedQty > req.quantity) {
        const err = new Error(`Collected quantity (${collectedQty}) must be between 1 and ${req.quantity}.`);
        (err as any).statusCode = 400;
        throw err;
      }
      updatedReq.state = nextState;
      updatedReq.status = nextState;
      updatedReq.collectedQuantity = collectedQty;
      updatedReq.collectedAt = now;

      // Update operation & release reservation
      const nextReserved = Math.max(0, op.reservedDonationQuantity - req.quantity);
      const nextCollected = op.collectedDonationQuantity + collectedQty;
      const availUnsold = Math.max(
        0,
        op.actualPreparedQuantity - op.soldQuantity - nextCollected - op.discardedQuantity
      );
      await tx.set('dailyOperations', op.id, {
        ...op,
        reservedDonationQuantity: nextReserved,
        collectedDonationQuantity: nextCollected,
        remainingQuantity: Math.max(0, availUnsold - nextReserved),
        updatedAt: now,
      });

      await tx.set('ngoProfiles', ngo.id, {
        ...ngo,
        activeReservedCapacity: Math.max(0, ngo.activeReservedCapacity - req.quantity),
        updatedAt: now,
      });
    } else {
      nextState = 'COMPLETED';
      assertValidTransition(req.state, nextState);
      updatedReq.state = nextState;
      updatedReq.status = nextState;
      updatedReq.completedAt = now;
      updatedReq.distributionNotes = params.distributionNotes;

      await tx.set('ngoProfiles', ngo.id, {
        ...ngo,
        totalCompletedDonations: ngo.totalCompletedDonations + 1,
        reliabilityScore: Math.min(1, Math.round((ngo.reliabilityScore + 0.01) * 100) / 100),
        updatedAt: now,
      });
    }

    const updatedWf: SurplusWorkflowRecord = {
      ...wf,
      state: nextState,
      status: nextState,
      updatedAt: now,
    };

    await tx.set('donationRequests', updatedReq.id, updatedReq);
    await tx.set('surplusWorkflows', updatedWf.id, updatedWf);

    return { donationRequest: updatedReq, workflow: updatedWf, fromState: req.state };
  });

  await recordDonationEvent({
    organizationId: result.workflow.organizationId,
    surplusWorkflowId: result.workflow.id,
    donationRequestId: result.donationRequest.id,
    ngoId: result.donationRequest.ngoId,
    eventType: params.action.toUpperCase(),
    fromState: result.fromState,
    toState: result.donationRequest.state,
    actorId: params.user.id,
    actorRole: params.user.role,
    message:
      params.action === 'schedule_pickup'
        ? `Pickup scheduled for ${result.donationRequest.pickupScheduledFor}.`
        : params.action === 'confirm_collection'
        ? `Collection confirmed for ${result.donationRequest.collectedQuantity} portions.`
        : `Donation distribution completed.`,
    isDemo: result.workflow.isDemo,
  });

  if (params.action === 'schedule_pickup') {
    await createNotification({
      targetOrganizationId: result.workflow.organizationId,
      recipientRole: 'provider',
      type: 'pickup_scheduled',
      title: `Pickup Scheduled: ${result.donationRequest.foodItem}`,
      message: `${result.donationRequest.ngoName} scheduled pickup at ${result.donationRequest.pickupScheduledFor}.`,
      link: '/provider/donations',
      relatedEntityId: result.donationRequest.id,
      createdBy: params.user.id,
      isDemo: result.workflow.isDemo,
    });
  } else if (params.action === 'confirm_collection') {
    await createNotification({
      targetOrganizationId: result.workflow.organizationId,
      recipientRole: 'provider',
      type: 'collection_confirmed',
      title: `Collection Confirmed: ${result.donationRequest.collectedQuantity} portions`,
      message: `${result.donationRequest.ngoName} collected ${result.donationRequest.collectedQuantity} portions of ${result.donationRequest.foodItem}.`,
      link: '/provider/donations',
      relatedEntityId: result.donationRequest.id,
      createdBy: params.user.id,
      isDemo: result.workflow.isDemo,
    });
  }

  return { donationRequest: result.donationRequest, workflow: result.workflow };
}

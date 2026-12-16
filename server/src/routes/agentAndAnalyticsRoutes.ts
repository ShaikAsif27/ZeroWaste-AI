import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import {
  DEFAULT_SYSTEM_SETTINGS,
  getDataStore,
} from '../db/dataStore.js';
import { initFirebaseAdmin } from '../db/firebase.js';
import {
  authenticate,
  requireRole,
  signLocalToken,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { generateImpactReport } from '../services/analyticsService.js';
import { recordAuditLog } from '../services/auditService.js';
import {
  DEMO_ACCOUNTS_SUMMARY,
  resetAndSeedDemoWorkspace,
} from '../services/demoSeedService.js';
import { runAgentWorkflow } from '../services/geminiAgentService.js';
import type { FoodCategory, VerificationStatus } from '../types/domain.js';

export const demoRoutes = Router();
export const agentAndAnalyticsRoutes = Router();

// --- Public/Dev Demo Endpoints (strictly gated; disabled in production Firebase mode) ---
demoRoutes.get('/status', async (_req, res) => {
  const store = getDataStore();
  const fb = initFirebaseAdmin();
  const settings = (await store.getById('systemSettings', 'default')) || DEFAULT_SYSTEM_SETTINGS;
  const allowDemo =
    env.allowDemoMode &&
    settings.demoModeEnabled &&
    !(env.nodeEnv === 'production' && fb.enabled);
  const accounts =
    env.nodeEnv === 'production'
      ? DEMO_ACCOUNTS_SUMMARY.filter((a) => a.role !== 'admin')
      : DEMO_ACCOUNTS_SUMMARY;
  res.json({
    demoModeEnabled: allowDemo,
    accounts: allowDemo ? accounts : [],
  });
});

demoRoutes.post('/reset', async (req, res) => {
  const store = getDataStore();
  const fb = initFirebaseAdmin();
  const settings = (await store.getById('systemSettings', 'default')) || DEFAULT_SYSTEM_SETTINGS;
  if (!env.allowDemoMode || !settings.demoModeEnabled) {
    res.status(403).json({ error: 'Demonstration mode is disabled.' });
    return;
  }
  // In production or Firebase mode, require authenticated admin verification before resetting demo data
  if (env.nodeEnv === 'production' || fb.enabled) {
    await new Promise<void>((resolve, reject) => {
      authenticate(req as AuthenticatedRequest, res, (err?: any) => {
        if (err) reject(err);
        else resolve();
      });
    });
    if (res.headersSent) return;
    if ((req as AuthenticatedRequest).user?.role !== 'admin') {
      res.status(403).json({ error: 'Administrator privileges required to reset demo data.' });
      return;
    }
  }
  const result = await resetAndSeedDemoWorkspace();
  res.json(result);
});

demoRoutes.post('/login', async (req, res) => {
  const store = getDataStore();
  const fb = initFirebaseAdmin();
  const settings = (await store.getById('systemSettings', 'default')) || DEFAULT_SYSTEM_SETTINGS;
  if (!env.allowDemoMode || !settings.demoModeEnabled) {
    res.status(403).json({ error: 'Demonstration mode is disabled.' });
    return;
  }
  // Never allow local demo login to bypass production Firebase Authentication
  if (fb.enabled && env.nodeEnv === 'production') {
    res.status(403).json({
      error: 'Demo token login is disabled in production Firebase mode. Sign in with Firebase Auth.',
    });
    return;
  }
  const schema = z.object({ email: z.string().email() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid demo account email required.' });
    return;
  }

  let users = await store.list('users', {
    where: [{ field: 'email', op: '==', value: parsed.data.email.trim().toLowerCase() }],
  });
  if (users.length === 0) {
    await resetAndSeedDemoWorkspace();
    users = await store.list('users', {
      where: [{ field: 'email', op: '==', value: parsed.data.email.trim().toLowerCase() }],
    });
  }

  const user = users[0];
  if (!user || !user.isDemo) {
    res.status(404).json({ error: 'Demo account not found.' });
    return;
  }
  if (env.nodeEnv === 'production' && user.role === 'admin') {
    res.status(403).json({ error: 'Demo administrator quick-login is disabled in production.' });
    return;
  }

  const token = signLocalToken(user);
  const org =
    user.role === 'ngo'
      ? await store.getById('ngoProfiles', user.organizationId)
      : await store.getById('organizations', user.organizationId);
  const { passwordHash: _ph, ...safeUser } = user;
  res.json({ user: safeUser, organization: org, token, authMode: 'local_session' });
});

// --- Protected Routes Below ---
agentAndAnalyticsRoutes.use(authenticate);

// --- AI Agent ---
agentAndAnalyticsRoutes.get('/agent/workflows', async (req: AuthenticatedRequest, res) => {
  const store = getDataStore();
  const workflows = await store.list('agentWorkflows', {
    organizationId: req.user!.role === 'admin' ? undefined : req.user!.organizationId,
    orderBy: { field: 'createdAt', direction: 'desc' },
    limit: 50,
  });
  res.json({ workflows });
});

agentAndAnalyticsRoutes.get('/agent/actions', async (req: AuthenticatedRequest, res) => {
  const store = getDataStore();
  const actions = await store.list('agentActions', {
    organizationId: req.user!.role === 'admin' ? undefined : req.user!.organizationId,
    orderBy: { field: 'createdAt', direction: 'desc' },
    limit: 100,
  });
  const wfId = typeof req.query.workflowId === 'string' ? req.query.workflowId : '';
  const filtered = wfId ? actions.filter((a) => a.agentWorkflowId === wfId) : actions;
  res.json({ actions: filtered });
});

agentAndAnalyticsRoutes.get('/agent/ai-usage', async (req: AuthenticatedRequest, res) => {
  const store = getDataStore();
  const logs = await store.list('aiUsageLogs', {
    organizationId: req.user!.role === 'admin' ? undefined : req.user!.organizationId,
    orderBy: { field: 'createdAt', direction: 'desc' },
    limit: 100,
  });
  res.json({ logs });
});

agentAndAnalyticsRoutes.post('/agent/run', async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    objective: z.string().min(5).max(500),
    forceDeterministic: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Objective (5-500 chars) is required.' });
    return;
  }

  const workflow = await runAgentWorkflow({
    user: req.user!,
    objective: parsed.data.objective,
    triggerType: 'manual',
    forceDeterministic: parsed.data.forceDeterministic,
  });
  const actions = await getDataStore().list('agentActions', {
    where: [{ field: 'agentWorkflowId', op: '==', value: workflow.id }],
    orderBy: { field: 'createdAt', direction: 'asc' },
  });
  res.status(201).json({ workflow, actions });
});

// --- Analytics & Exports ---
agentAndAnalyticsRoutes.get('/analytics/impact', async (req: AuthenticatedRequest, res) => {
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

  const requestedOrg =
    req.user!.role === 'admin'
      ? (req.query.organizationId as string | undefined)
      : req.user!.organizationId;

  const report = generateImpactReport({
    operations,
    surplusWorkflows,
    donationRequests,
    forecasts,
    historicalSales,
    agentActions,
    filter: {
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
      category:
        req.query.category && req.query.category !== 'all'
          ? (req.query.category as FoodCategory)
          : undefined,
      organizationId: requestedOrg,
      includeDemo: req.query.includeDemo !== 'false',
    },
  });

  res.json({ report });
});

agentAndAnalyticsRoutes.get('/analytics/export-csv', async (req: AuthenticatedRequest, res) => {
  const store = getDataStore();
  const [operations, surplusWorkflows, donationRequests, forecasts, historicalSales] =
    await Promise.all([
      store.list('dailyOperations'),
      store.list('surplusWorkflows'),
      store.list('donationRequests'),
      store.list('demandForecasts'),
      store.list('historicalSales'),
    ]);

  const report = generateImpactReport({
    operations,
    surplusWorkflows,
    donationRequests,
    forecasts,
    historicalSales,
    filter: {
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
      organizationId:
        req.user!.role === 'admin'
          ? (req.query.organizationId as string | undefined)
          : req.user!.organizationId,
    },
  });

  const rows = [
    'date,prepared,sold,redistributed,discarded,potential_surplus',
    ...report.dailyTrend.map(
      (d) =>
        `${d.date},${d.prepared},${d.sold},${d.redistributed},${d.discarded},${d.potentialSurplus}`
    ),
  ];

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="zerowaste_impact_report.csv"');
  res.send(rows.join('\n'));
});

agentAndAnalyticsRoutes.post('/analytics/export-sheets', async (req: AuthenticatedRequest, res) => {
  if (!env.appsScriptWebhookUrl) {
    res.status(400).json({
      configured: false,
      error:
        'Google Apps Script webhook is not configured (APPS_SCRIPT_WEBHOOK_URL). Export CSV or configure Apps Script first.',
    });
    return;
  }
  try {
    const resp = await fetch(env.appsScriptWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: env.appsScriptWebhookSecret || undefined,
        event: 'sheets_export',
        organizationId: req.user!.organizationId,
        payload: req.body,
        timestamp: new Date().toISOString(),
      }),
    });
    if (!resp.ok) {
      res.status(502).json({ exported: false, error: `Apps Script returned status ${resp.status}` });
      return;
    }
    res.json({ exported: true, message: 'Data sent to configured Google Apps Script endpoint.' });
  } catch (err) {
    res.status(502).json({
      exported: false,
      error: err instanceof Error ? err.message : 'Apps Script request failed.',
    });
  }
});

// --- Notifications ---
agentAndAnalyticsRoutes.get('/notifications', async (req: AuthenticatedRequest, res) => {
  const store = getDataStore();
  let notifications = await store.list('notifications', {
    orderBy: { field: 'createdAt', direction: 'desc' },
    limit: 100,
  });

  if (req.user!.role !== 'admin') {
    notifications = notifications.filter(
      (n) =>
        n.targetOrganizationId === req.user!.organizationId ||
        n.recipientUserId === req.user!.id
    );
  }

  res.json({
    notifications,
    unreadCount: notifications.filter((n) => !n.read).length,
  });
});

agentAndAnalyticsRoutes.patch('/notifications/:id/read', async (req: AuthenticatedRequest, res) => {
  const store = getDataStore();
  const ntf = await store.getById('notifications', String(req.params.id));
  if (!ntf) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  if (
    req.user!.role !== 'admin' &&
    ntf.targetOrganizationId !== req.user!.organizationId
  ) {
    res.status(403).json({ error: 'Forbidden.' });
    return;
  }
  const updated = { ...ntf, read: true, updatedAt: new Date().toISOString() };
  await store.upsert('notifications', updated.id, updated);
  res.json({ notification: updated });
});

agentAndAnalyticsRoutes.post('/notifications/mark-all-read', async (req: AuthenticatedRequest, res) => {
  const store = getDataStore();
  const all = await store.list('notifications');
  const now = new Date().toISOString();
  let updatedCount = 0;

  for (const n of all) {
    const belongs =
      req.user!.role === 'admin' || n.targetOrganizationId === req.user!.organizationId;
    if (belongs && !n.read) {
      await store.upsert('notifications', n.id, { ...n, read: true, updatedAt: now });
      updatedCount++;
    }
  }
  res.json({ updatedCount });
});

// --- Administrator Endpoints ---
agentAndAnalyticsRoutes.get(
  '/admin/overview',
  requireRole('admin'),
  async (_req, res) => {
    const store = getDataStore();
    const [organizations, ngos, users, donations, workflows, agentWorkflows, auditLogs, settings] =
      await Promise.all([
        store.list('organizations'),
        store.list('ngoProfiles'),
        store.list('users'),
        store.list('donationRequests', { orderBy: { field: 'createdAt', direction: 'desc' } }),
        store.list('surplusWorkflows'),
        store.list('agentWorkflows', { orderBy: { field: 'createdAt', direction: 'desc' } }),
        store.list('auditLogs', { orderBy: { field: 'createdAt', direction: 'desc' }, limit: 100 }),
        store.getById('systemSettings', 'default'),
      ]);

    res.json({
      organizations,
      ngos,
      users: users.map(({ passwordHash: _ph, ...u }) => u),
      donations,
      surplusWorkflows: workflows,
      agentWorkflows,
      auditLogs,
      settings: settings || DEFAULT_SYSTEM_SETTINGS,
    });
  }
);

agentAndAnalyticsRoutes.post(
  '/admin/verify',
  requireRole('admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      entityType: z.enum(['organization', 'ngo']),
      entityId: z.string().min(1),
      verificationStatus: z.enum(['verified', 'rejected', 'suspended', 'pending']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification request', details: parsed.error.issues });
      return;
    }

    const store = getDataStore();
    const now = new Date().toISOString();
    const col = parsed.data.entityType === 'ngo' ? 'ngoProfiles' : 'organizations';
    const record = await store.getById(col, parsed.data.entityId);
    if (!record) {
      res.status(404).json({ error: `${parsed.data.entityType} not found.` });
      return;
    }

    const updated = {
      ...record,
      verificationStatus: parsed.data.verificationStatus as VerificationStatus,
      status: parsed.data.verificationStatus === 'verified' ? 'active' : parsed.data.verificationStatus,
      updatedAt: now,
    };
    await store.upsert(col, record.id, updated as any);

    // Sync user verification status for that organization
    const orgUsers = await store.list('users', { organizationId: record.id });
    for (const u of orgUsers) {
      await store.upsert('users', u.id, {
        ...u,
        verificationStatus: parsed.data.verificationStatus as VerificationStatus,
        status: parsed.data.verificationStatus === 'suspended' ? 'suspended' : 'active',
        updatedAt: now,
      });
    }

    await recordAuditLog({
      organizationId: record.id,
      actorId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_VERIFY_ENTITY',
      entityType: parsed.data.entityType,
      entityId: record.id,
      details: { verificationStatus: parsed.data.verificationStatus },
    });

    res.json({ updated });
  }
);

agentAndAnalyticsRoutes.patch(
  '/admin/settings',
  requireRole('admin'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      demoModeEnabled: z.boolean().optional(),
      defaultSafetyBufferPercent: z.number().min(0).max(50).optional(),
      defaultDonationResponseTimeoutMinutes: z.number().min(5).max(240).optional(),
      maxNgoRetries: z.number().int().min(1).max(10).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings update', details: parsed.error.issues });
      return;
    }
    const store = getDataStore();
    const current = (await store.getById('systemSettings', 'default')) || DEFAULT_SYSTEM_SETTINGS;
    const updated = {
      ...current,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user!.id,
    };
    await store.upsert('systemSettings', 'default', updated);
    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorRole: 'admin',
      action: 'UPDATE_SYSTEM_SETTINGS',
      entityType: 'systemSettings',
      entityId: 'default',
      details: parsed.data,
    });
    res.json({ settings: updated });
  }
);

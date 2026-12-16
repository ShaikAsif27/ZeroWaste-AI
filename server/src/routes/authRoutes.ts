import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { generateId, getDataStore } from '../db/dataStore.js';
import { initFirebaseAdmin } from '../db/firebase.js';
import {
  authenticate,
  hashPassword,
  signLocalToken,
  verifyPassword,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';
import type {
  FoodCategory,
  NgoProfileRecord,
  OrganizationRecord,
  OrganizationType,
  UserRecord,
} from '../types/domain.js';

export const authRoutes = Router();

const FOOD_CATEGORIES: [FoodCategory, ...FoodCategory[]] = [
  'cooked_meals',
  'bakery',
  'produce',
  'packaged_food',
  'dairy',
  'beverages',
];

const ORG_TYPES: [OrganizationType, ...OrganizationType[]] = [
  'restaurant',
  'college_canteen',
  'hostel',
  'supermarket',
  'event_organizer',
];

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).optional(),
  firebaseIdToken: z.string().optional(),
  displayName: z.string().min(2),
  role: z.enum(['provider', 'ngo']), // Admin role NEVER allowed via self-registration
  phone: z.string().min(5),
  organizationName: z.string().min(2),
  address: z.string().min(4),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  operatingHours: z.string().min(3),
  // Provider specific
  organizationType: z.enum(ORG_TYPES).optional(),
  averageDailyCustomers: z.number().positive().optional(),
  maxPreparationCapacity: z.number().positive().optional(),
  preferredFoodCategories: z.array(z.enum(FOOD_CATEGORIES)).optional(),
  // NGO specific
  maxCollectionCapacity: z.number().positive().optional(),
  acceptedFoodCategories: z.array(z.enum(FOOD_CATEGORIES)).optional(),
  availableDays: z.array(z.string()).optional(),
  verificationReference: z.string().optional(),
});

authRoutes.get('/config', async (_req, res) => {
  const fb = initFirebaseAdmin();
  const store = getDataStore();
  const settings = await store.getById('systemSettings', 'default');

  res.json({
    authMode: fb.enabled ? 'firebase' : 'local_session',
    storageMode: store.mode,
    geminiConfigured: Boolean(env.geminiApiKey && env.geminiApiKey !== 'your_gemini_api_key'),
    geminiModel: env.geminiModel,
    demoModeEnabled: env.allowDemoMode && (settings?.demoModeEnabled ?? true),
    appsScriptConfigured: Boolean(env.appsScriptWebhookUrl),
  });
});

authRoutes.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Validation failed',
      details: parsed.error.issues,
    });
    return;
  }

  const data = parsed.data;
  const store = getDataStore();
  const fb = initFirebaseAdmin();
  const normalizedEmail = data.email.trim().toLowerCase();

  const existingUsers = await store.list('users', {
    where: [{ field: 'email', op: '==', value: normalizedEmail }],
  });
  if (existingUsers.length > 0) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  let uid = generateId('usr');
  if (fb.enabled && fb.auth && data.firebaseIdToken) {
    try {
      const decoded = await fb.auth.verifyIdToken(data.firebaseIdToken);
      uid = decoded.uid;
    } catch {
      res.status(401).json({ error: 'Invalid Firebase ID token during registration.' });
      return;
    }
  } else if (!data.password) {
    res.status(400).json({ error: 'Password is required.' });
    return;
  }

  const now = new Date().toISOString();
  const orgId = generateId(data.role === 'ngo' ? 'ngo' : 'org');

  if (data.role === 'provider') {
    const org: OrganizationRecord = {
      id: orgId,
      organizationId: orgId,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
      status: 'active',
      name: data.organizationName.trim(),
      type: data.organizationType || 'restaurant',
      contactPerson: data.displayName.trim(),
      email: normalizedEmail,
      phone: data.phone.trim(),
      address: data.address.trim(),
      latitude: data.latitude,
      longitude: data.longitude,
      operatingHours: data.operatingHours.trim(),
      averageDailyCustomers: data.averageDailyCustomers || 100,
      maxPreparationCapacity: data.maxPreparationCapacity || 200,
      preferredFoodCategories:
        data.preferredFoodCategories && data.preferredFoodCategories.length > 0
          ? data.preferredFoodCategories
          : ['cooked_meals'],
      verificationStatus: 'pending',
      isDemo: false,
    };
    await store.upsert('organizations', org.id, org);
  } else {
    if (typeof data.latitude !== 'number' || typeof data.longitude !== 'number') {
      res.status(400).json({
        error: 'NGO onboarding requires valid latitude and longitude coordinates for distance matching.',
      });
      return;
    }
    const ngo: NgoProfileRecord = {
      id: orgId,
      organizationId: orgId,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
      status: 'pending',
      name: data.organizationName.trim(),
      contactPerson: data.displayName.trim(),
      email: normalizedEmail,
      phone: data.phone.trim(),
      address: data.address.trim(),
      latitude: data.latitude,
      longitude: data.longitude,
      maxCollectionCapacity: data.maxCollectionCapacity || 50,
      activeReservedCapacity: 0,
      operatingHours: data.operatingHours.trim(),
      acceptedFoodCategories:
        data.acceptedFoodCategories && data.acceptedFoodCategories.length > 0
          ? data.acceptedFoodCategories
          : ['cooked_meals'],
      availableDays:
        data.availableDays && data.availableDays.length > 0
          ? data.availableDays
          : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      verificationReference: data.verificationReference?.trim() || 'PENDING-DOC',
      verificationStatus: 'pending', // New NGOs MUST remain unverified until admin approves
      isAvailable: true,
      reliabilityScore: 0.85,
      totalCompletedDonations: 0,
      totalRejectedDonations: 0,
      isDemo: false,
    };
    await store.upsert('ngoProfiles', ngo.id, ngo);
  }

  const user: UserRecord = {
    id: uid,
    organizationId: orgId,
    createdBy: uid,
    createdAt: now,
    updatedAt: now,
    status: 'active',
    email: normalizedEmail,
    displayName: data.displayName.trim(),
    role: data.role,
    phone: data.phone.trim(),
    verificationStatus: 'pending',
    passwordHash: data.password ? hashPassword(data.password) : undefined,
    isDemo: false,
  };
  await store.upsert('users', user.id, user);

  await recordAuditLog({
    organizationId: orgId,
    actorId: uid,
    actorRole: data.role,
    action: 'USER_REGISTERED',
    entityType: 'user',
    entityId: uid,
    details: { role: data.role, organizationName: data.organizationName },
  });

  const token = !fb.enabled ? signLocalToken(user) : undefined;
  const { passwordHash: _ph, ...safeUser } = user;
  res.status(201).json({
    user: safeUser,
    token,
    authMode: fb.enabled ? 'firebase' : 'local_session',
  });
});

authRoutes.post('/login', async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  const fb = initFirebaseAdmin();
  if (fb.enabled && env.nodeEnv === 'production') {
    res.status(400).json({
      error: 'Use Firebase Client SDK authentication in Firebase production mode.',
    });
    return;
  }

  const store = getDataStore();
  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const users = await store.list('users', {
    where: [{ field: 'email', op: '==', value: normalizedEmail }],
  });
  const user = users[0];

  if (!user || !user.passwordHash || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (user.status === 'suspended' || user.verificationStatus === 'suspended') {
    res.status(403).json({ error: 'This account has been suspended by an administrator.' });
    return;
  }

  const token = signLocalToken(user);
  const org =
    user.role === 'ngo'
      ? await store.getById('ngoProfiles', user.organizationId)
      : await store.getById('organizations', user.organizationId);

  const { passwordHash: _ph, ...safeUser } = user;
  res.json({
    user: safeUser,
    organization: org,
    token,
    authMode: 'local_session',
  });
});

authRoutes.post('/reset-password', async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    newPassword: z.string().min(6).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email is required.' });
    return;
  }

  const fb = initFirebaseAdmin();
  if (fb.enabled) {
    res.json({
      message: 'Use Firebase sendPasswordResetEmail from the client when Firebase Auth is enabled.',
    });
    return;
  }

  const store = getDataStore();
  const users = await store.list('users', {
    where: [{ field: 'email', op: '==', value: parsed.data.email.trim().toLowerCase() }],
  });
  if (users.length === 0) {
    // Do not leak user existence in password reset response
    res.json({
      message:
        'If an account exists for that email in local mode, follow the reset flow or supply a new password in development.',
    });
    return;
  }

  if (parsed.data.newPassword && env.nodeEnv !== 'production') {
    const user = users[0];
    await store.upsert('users', user.id, {
      ...user,
      passwordHash: hashPassword(parsed.data.newPassword),
      updatedAt: new Date().toISOString(),
    });
    res.json({ message: 'Local development password updated successfully.' });
    return;
  }

  res.json({
    message:
      'Local development mode: password reset confirmed. Enter a new password in the reset dialog to update your local credentials.',
  });
});

authRoutes.get('/me', authenticate, async (req: AuthenticatedRequest, res) => {
  const store = getDataStore();
  const user = req.user!;
  const org =
    user.role === 'ngo'
      ? await store.getById('ngoProfiles', user.organizationId)
      : await store.getById('organizations', user.organizationId);

  const { passwordHash: _ph, ...safeUser } = user;
  res.json({ user: safeUser, organization: org, authMode: req.authMode });
});

authRoutes.patch('/profile', authenticate, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const store = getDataStore();
  const now = new Date().toISOString();

  if (user.role === 'ngo') {
    const ngo = await store.getById('ngoProfiles', user.organizationId);
    if (!ngo) {
      res.status(404).json({ error: 'NGO profile not found.' });
      return;
    }
    const schema = z.object({
      contactPerson: z.string().min(2).optional(),
      phone: z.string().min(5).optional(),
      address: z.string().min(3).optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      maxCollectionCapacity: z.number().positive().optional(),
      operatingHours: z.string().min(3).optional(),
      acceptedFoodCategories: z.array(z.enum(FOOD_CATEGORIES)).min(1).optional(),
      availableDays: z.array(z.string()).min(1).optional(),
      isAvailable: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid NGO profile update', details: parsed.error.issues });
      return;
    }
    const updated: NgoProfileRecord = {
      ...ngo,
      ...parsed.data,
      updatedAt: now,
    };
    await store.upsert('ngoProfiles', ngo.id, updated);
    res.json({ organization: updated });
    return;
  }

  if (user.role === 'provider') {
    const org = await store.getById('organizations', user.organizationId);
    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }
    const schema = z.object({
      contactPerson: z.string().min(2).optional(),
      phone: z.string().min(5).optional(),
      address: z.string().min(3).optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      operatingHours: z.string().min(3).optional(),
      averageDailyCustomers: z.number().positive().optional(),
      maxPreparationCapacity: z.number().positive().optional(),
      preferredFoodCategories: z.array(z.enum(FOOD_CATEGORIES)).min(1).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid organization update', details: parsed.error.issues });
      return;
    }
    const updated: OrganizationRecord = {
      ...org,
      ...parsed.data,
      updatedAt: now,
    };
    await store.upsert('organizations', org.id, updated);
    res.json({ organization: updated });
    return;
  }

  res.status(400).json({ error: 'Admin profile has no organization settings.' });
});

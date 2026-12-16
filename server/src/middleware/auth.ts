import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env.js';
import { getDataStore } from '../db/dataStore.js';
import { initFirebaseAdmin } from '../db/firebase.js';
import type { UserRecord, UserRole } from '../types/domain.js';

export interface AuthenticatedRequest extends Request {
  user?: UserRecord;
  authMode?: 'firebase' | 'local_session';
}

interface LocalTokenPayload {
  uid: string;
  email: string;
  role: UserRole;
  organizationId: string;
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signLocalToken(user: UserRecord, ttlHours = 24): string {
  const payload: LocalTokenPayload = {
    uid: user.id,
    email: user.email,
    role: user.role,
    organizationId: user.organizationId,
    exp: Date.now() + ttlHours * 3600 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', env.localAuthSecret)
    .update(encoded)
    .digest('base64url');
  return `local.${encoded}.${sig}`;
}

export function verifyLocalToken(token: string): LocalTokenPayload | null {
  if (!token.startsWith('local.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', env.localAuthSecret)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as LocalTokenPayload;
    if (!payload.uid || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  const store = getDataStore();
  const fb = initFirebaseAdmin();

  if (fb.enabled && fb.auth && !token.startsWith('local.')) {
    try {
      const decoded = await fb.auth.verifyIdToken(token);
      const user = await store.getById('users', decoded.uid);
      if (!user) {
        res.status(403).json({ error: 'User profile not found. Complete onboarding first.' });
        return;
      }
      if (user.status === 'suspended' || user.verificationStatus === 'suspended') {
        res.status(403).json({ error: 'Account is suspended.' });
        return;
      }
      req.user = user;
      req.authMode = 'firebase';
      next();
      return;
    } catch {
      res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
      return;
    }
  }

  // Local fallback token verification when Firebase Admin is not configured or local mode is active
  if (fb.enabled && token.startsWith('local.') && env.nodeEnv === 'production') {
    res.status(401).json({ error: 'Local fallback tokens are disabled in Firebase production mode.' });
    return;
  }

  const payload = verifyLocalToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return;
  }

  const user = await store.getById('users', payload.uid);
  if (!user) {
    res.status(401).json({ error: 'User account no longer exists.' });
    return;
  }
  if (user.status === 'suspended' || user.verificationStatus === 'suspended') {
    res.status(403).json({ error: 'Account is suspended.' });
    return;
  }

  req.user = user;
  req.authMode = 'local_session';
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Forbidden: requires role [${allowedRoles.join(', ')}], current role is '${req.user.role}'.`,
      });
      return;
    }
    next();
  };
}

export function resolveOrganizationScope(req: AuthenticatedRequest, requestedOrgId?: string): string {
  if (!req.user) {
    throw new Error('Unauthenticated access');
  }
  if (req.user.role === 'admin' && requestedOrgId) {
    return requestedOrgId;
  }
  if (requestedOrgId && requestedOrgId !== req.user.organizationId && req.user.role !== 'admin') {
    const err = new Error('Forbidden: cross-organization access denied.');
    (err as any).statusCode = 403;
    throw err;
  }
  return req.user.organizationId;
}

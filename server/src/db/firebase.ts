import fs from 'fs';
import path from 'path';
import { cert, getApps, initializeApp, App } from 'firebase-admin/app';
import { getAuth, Auth } from 'firebase-admin/auth';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import { env } from '../config/env.js';

let firebaseApp: App | null = null;
let firestoreDb: Firestore | null = null;
let firebaseAuth: Auth | null = null;
let firebaseInitError: string | null = null;

function resolveServiceAccount(): Record<string, any> | null {
  // 1. Prefer inline JSON or base64 JSON environment variable (ideal for Render / cloud hosting)
  if (env.firebaseServiceAccountJson) {
    const raw = env.firebaseServiceAccountJson.trim();
    const jsonStr = raw.startsWith('{')
      ? raw
      : Buffer.from(raw, 'base64').toString('utf-8');
    return JSON.parse(jsonStr);
  }

  // 2. Individual credential env vars
  if (env.firebaseProjectId && env.firebaseClientEmail && env.firebasePrivateKey) {
    return {
      project_id: env.firebaseProjectId,
      client_email: env.firebaseClientEmail,
      private_key: env.firebasePrivateKey.replace(/\\n/g, '\n'),
    };
  }

  // 3. Local or mounted secret file path
  const credPath = env.googleApplicationCredentials
    ? path.resolve(process.cwd(), env.googleApplicationCredentials)
    : '';
  if (credPath && fs.existsSync(credPath)) {
    return JSON.parse(fs.readFileSync(credPath, 'utf-8'));
  }

  return null;
}

export function initFirebaseAdmin(): {
  enabled: boolean;
  db: Firestore | null;
  auth: Auth | null;
  error: string | null;
} {
  if (firebaseApp) {
    return {
      enabled: true,
      db: firestoreDb,
      auth: firebaseAuth,
      error: null,
    };
  }

  if (firebaseInitError) {
    return { enabled: false, db: null, auth: null, error: firebaseInitError };
  }

  try {
    const serviceAccount = resolveServiceAccount();
    const projectId = env.firebaseProjectId || serviceAccount?.project_id || '';

    if (!projectId || !serviceAccount) {
      firebaseInitError =
        'Firebase Admin credentials not configured; running with persistent local store & local dev auth fallback.';
      return { enabled: false, db: null, auth: null, error: firebaseInitError };
    }

    firebaseApp =
      getApps().length > 0
        ? getApps()[0]
        : initializeApp({
            credential: cert(serviceAccount),
            projectId,
          });
    firestoreDb = getFirestore(firebaseApp);
    firestoreDb.settings({ ignoreUndefinedProperties: true });
    firebaseAuth = getAuth(firebaseApp);
    return {
      enabled: true,
      db: firestoreDb,
      auth: firebaseAuth,
      error: null,
    };
  } catch (err) {
    firebaseInitError = err instanceof Error ? err.message : 'Failed to initialize Firebase Admin';
    return { enabled: false, db: null, auth: null, error: firebaseInitError };
  }
}

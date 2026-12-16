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

  const credPath = env.googleApplicationCredentials
    ? path.resolve(process.cwd(), env.googleApplicationCredentials)
    : '';

  if (!env.firebaseProjectId || !credPath || !fs.existsSync(credPath)) {
    firebaseInitError =
      'Firebase Admin credentials not configured; running with persistent local store & local dev auth fallback.';
    return { enabled: false, db: null, auth: null, error: firebaseInitError };
  }

  try {
    const serviceAccount = JSON.parse(fs.readFileSync(credPath, 'utf-8'));
    firebaseApp =
      getApps().length > 0
        ? getApps()[0]
        : initializeApp({
            credential: cert(serviceAccount),
            projectId: env.firebaseProjectId,
          });
    firestoreDb = getFirestore(firebaseApp);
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

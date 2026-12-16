import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || '',
  googleApplicationCredentials: process.env.GOOGLE_APPLICATION_CREDENTIALS || '',
  firebaseServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
  firebaseClientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
  firebasePrivateKey: process.env.FIREBASE_PRIVATE_KEY || '',
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim().replace(/^['"]|['"]$/g, ''),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  geminiMaxToolIterations: Number(process.env.GEMINI_MAX_TOOL_ITERATIONS || 6),
  geminiMaxConcurrentRequests: Number(process.env.GEMINI_MAX_CONCURRENT_REQUESTS || 2),
  geminiCacheTtlSeconds: Number(process.env.GEMINI_CACHE_TTL_SECONDS || 1800),
  localAuthSecret: process.env.LOCAL_AUTH_SECRET || 'zerowaste-local-dev-secret-change-in-prod',
  allowDemoMode: process.env.ALLOW_DEMO_MODE !== 'false',
  appsScriptWebhookUrl: process.env.APPS_SCRIPT_WEBHOOK_URL || '',
  appsScriptWebhookSecret: process.env.APPS_SCRIPT_WEBHOOK_SECRET || '',
};

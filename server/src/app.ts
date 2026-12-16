import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { getDataStore } from './db/dataStore.js';
import { initFirebaseAdmin } from './db/firebase.js';
import { authRoutes } from './routes/authRoutes.js';
import { operationsRoutes } from './routes/operationsRoutes.js';
import { redistributionRoutes } from './routes/redistributionRoutes.js';
import { agentAndAnalyticsRoutes, demoRoutes } from './routes/agentAndAnalyticsRoutes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  const allowedOrigins = env.clientOrigin
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, '');
        if (allowedOrigins.includes('*') || allowedOrigins.includes(normalized)) {
          return callback(null, true);
        }
        return callback(new Error(`CORS origin denied: ${origin}`));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: env.nodeEnv === 'production' ? 240 : 1000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again shortly.' },
  });

  const aiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: env.nodeEnv === 'production' ? 20 : 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'AI agent rate limit reached; please wait a moment.' },
  });

  app.use('/api', apiLimiter);
  app.use('/api/agent/run', aiLimiter);
  app.use('/api/forecasts/:id/explain', aiLimiter);

  app.get('/api/health', (_req, res) => {
    const fb = initFirebaseAdmin();
    const store = getDataStore();
    res.json({
      status: 'ok',
      service: 'zerowaste-ai-server',
      storageMode: store.mode,
      authMode: fb.enabled ? 'firebase' : 'local_session',
      geminiConfigured: Boolean(env.geminiApiKey && env.geminiApiKey !== 'your_gemini_api_key'),
      geminiModel: env.geminiModel,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/demo', demoRoutes);
  app.use('/api', operationsRoutes);
  app.use('/api', redistributionRoutes);
  app.use('/api', agentAndAnalyticsRoutes);

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = err?.statusCode || 500;
    const message =
      env.nodeEnv === 'production' && status === 500
        ? 'Internal server error'
        : err?.message || 'Internal server error';
    res.status(status).json({ error: message });
  });

  return app;
}

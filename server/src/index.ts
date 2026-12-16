import { env } from './config/env.js';
import { getDataStore } from './db/dataStore.js';
import { resetAndSeedDemoWorkspace } from './services/demoSeedService.js';
import { respondToDonationRequest } from './services/donationWorkflowService.js';
import { createApp } from './app.js';

async function bootstrap() {
  const store = getDataStore();

  // Auto-seed isolated demo workspace on first boot if demo mode is enabled and empty
  if (env.allowDemoMode) {
    const existingUsers = await store.list('users');
    if (existingUsers.length === 0) {
      await resetAndSeedDemoWorkspace();
      console.log('[ZeroWaste AI] Seeded initial isolated demo workspace.');
    }
  }

  const app = createApp();

  // Lightweight background expiration monitor (runs every 60s when backend worker is active)
  const monitorInterval = setInterval(async () => {
    try {
      const pending = await store.list('donationRequests', {
        where: [{ field: 'state', op: '==', value: 'REQUEST_SENT' }],
      });
      const nowMs = Date.now();
      for (const dr of pending) {
        if (Date.parse(dr.responseDeadline) <= nowMs || Date.parse(dr.safeCollectionDeadline) <= nowMs) {
          await respondToDonationRequest({
            donationRequestId: dr.id,
            user: {
              id: 'system_monitor',
              organizationId: dr.ngoId,
              createdBy: 'system',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              status: 'active',
              email: 'system@zerowaste.ai',
              displayName: 'System Monitor',
              role: 'admin',
              verificationStatus: 'verified',
            },
            decision: 'reject',
            rejectionReason:
              Date.parse(dr.safeCollectionDeadline) <= nowMs
                ? 'Safe collection deadline expired.'
                : 'NGO response timeout elapsed.',
          });
        }
      }
    } catch {
      // Background monitor should never crash server process
    }
  }, 60_000);

  const server = app.listen(env.port, '0.0.0.0', () => {
    console.log(
      `[ZeroWaste AI] Backend listening on http://0.0.0.0:${env.port} (storage=${store.mode})`
    );
  });

  process.on('SIGTERM', () => {
    clearInterval(monitorInterval);
    server.close();
  });
}

bootstrap().catch((err) => {
  console.error('[ZeroWaste AI] Failed to start server:', err);
  process.exit(1);
});

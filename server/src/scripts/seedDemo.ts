import { getDataStore } from '../db/dataStore.js';
import { initFirebaseAdmin } from '../db/firebase.js';
import {
  DEMO_IDS,
  resetAndSeedDemoWorkspace,
} from '../services/demoSeedService.js';

async function main() {
  const store = getDataStore();
  const fb = initFirebaseAdmin();
  console.log(`[ZeroWaste AI] Seeding demo workspace into store mode: ${store.mode}`);

  const result = await resetAndSeedDemoWorkspace();
  console.log(`[ZeroWaste AI] Seeded ${result.seededRecords} isolated demo records.`);

  if (fb.enabled && fb.auth) {
    const demoPassword = process.env.DEMO_ACCOUNT_PASSWORD || 'DemoPass@123';
    const adminPassword = process.env.ADMIN_DEMO_PASSWORD || demoPassword;
    const usersToEnsure = [
      { uid: DEMO_IDS.providerUserId, email: 'provider@demo.zerowaste.ai', displayName: 'Aarav Sharma (Canteen Manager)', password: demoPassword },
      { uid: DEMO_IDS.ngoAUserId, email: 'ngoa@demo.zerowaste.ai', displayName: 'Meera Nair (NGO A)', password: demoPassword },
      { uid: DEMO_IDS.ngoBUserId, email: 'ngob@demo.zerowaste.ai', displayName: 'Karthik Rao (NGO B)', password: demoPassword },
      { uid: DEMO_IDS.adminUserId, email: 'admin@demo.zerowaste.ai', displayName: 'System Administrator (Demo)', password: adminPassword },
    ];
    for (const u of usersToEnsure) {
      try {
        await fb.auth.getUser(u.uid);
        console.log(`[Firebase Auth] Demo user exists: ${u.email}`);
      } catch {
        await fb.auth.createUser({
          uid: u.uid,
          email: u.email,
          password: u.password,
          displayName: u.displayName,
          emailVerified: true,
        });
        console.log(`[Firebase Auth] Created demo user: ${u.email}`);
      }
    }
  } else {
    console.log('[ZeroWaste AI] Firebase Admin not configured; local persistent demo users seeded.');
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[ZeroWaste AI] Seed failed:', err);
    process.exit(1);
  });

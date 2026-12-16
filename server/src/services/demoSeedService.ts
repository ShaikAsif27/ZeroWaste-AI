import {
  DEFAULT_SYSTEM_SETTINGS,
  generateId,
  getDataStore,
} from '../db/dataStore.js';
import { hashPassword } from '../middleware/auth.js';
import type {
  DailyOperationRecord,
  EventType,
  FoodItemRecord,
  HistoricalSaleRecord,
  InventoryItemRecord,
  NgoProfileRecord,
  OrganizationRecord,
  RecipeRecord,
  UserRecord,
} from '../types/domain.js';

export const DEMO_IDS = {
  providerOrgId: 'demo_org_provider',
  providerUserId: 'demo_user_provider',
  ngoAId: 'demo_org_ngo_a',
  ngoAUserId: 'demo_user_ngo_a',
  ngoBId: 'demo_org_ngo_b',
  ngoBUserId: 'demo_user_ngo_b',
  ngoPendingId: 'demo_org_ngo_pending',
  ngoPendingUserId: 'demo_user_ngo_pending',
  adminOrgId: 'demo_org_admin',
  adminUserId: 'demo_user_admin',
};

export const DEMO_ACCOUNTS_SUMMARY = [
  {
    role: 'provider',
    label: 'Food Provider (GreenCampus Canteen)',
    email: 'provider@demo.zerowaste.ai',
    organizationId: DEMO_IDS.providerOrgId,
  },
  {
    role: 'ngo',
    label: 'NGO A (Demo Food Rescue NGO)',
    email: 'ngoa@demo.zerowaste.ai',
    organizationId: DEMO_IDS.ngoAId,
  },
  {
    role: 'ngo',
    label: 'NGO B (Asha Community Kitchen)',
    email: 'ngob@demo.zerowaste.ai',
    organizationId: DEMO_IDS.ngoBId,
  },
  {
    role: 'admin',
    label: 'Administrator',
    email: 'admin@demo.zerowaste.ai',
    organizationId: DEMO_IDS.adminOrgId,
  },
];

function formatDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function formatFutureDate(daysAhead: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

export async function resetAndSeedDemoWorkspace(): Promise<{
  seededRecords: number;
  accounts: typeof DEMO_ACCOUNTS_SUMMARY;
}> {
  const store = getDataStore();
  const collectionsToClean = [
    'users',
    'organizations',
    'ngoProfiles',
    'foodItems',
    'recipes',
    'inventoryItems',
    'inventoryTransactions',
    'historicalSales',
    'demandForecasts',
    'preparationPlans',
    'dailyOperations',
    'salesTransactions',
    'surplusWorkflows',
    'foodSafetyDeclarations',
    'donationRequests',
    'donationEvents',
    'agentWorkflows',
    'agentActions',
    'notifications',
    'auditLogs',
  ] as const;

  await Promise.all(
    collectionsToClean.map((col) =>
      store.deleteWhere(col, (item: any) => item.isDemo === true)
    )
  );

  const now = new Date().toISOString();
  const demoPassHash = hashPassword('DemoPass@123');
  let seededRecords = 0;

  // 1. Ensure system settings exist
  const existingSettings = await store.getById('systemSettings', 'default');
  if (!existingSettings) {
    await store.upsert('systemSettings', 'default', DEFAULT_SYSTEM_SETTINGS);
  }

  // 2. Provider Organization
  const providerOrg: OrganizationRecord = {
    id: DEMO_IDS.providerOrgId,
    organizationId: DEMO_IDS.providerOrgId,
    createdBy: DEMO_IDS.providerUserId,
    createdAt: now,
    updatedAt: now,
    status: 'active',
    name: 'GreenCampus Dining Hall (Demo)',
    type: 'college_canteen',
    contactPerson: 'Aarav Sharma',
    email: 'provider@demo.zerowaste.ai',
    phone: '+91-98450-11223',
    address: 'Block C, Tech University Campus, Bengaluru',
    latitude: 12.9716,
    longitude: 77.5946,
    operatingHours: '07:30-21:30',
    averageDailyCustomers: 280,
    maxPreparationCapacity: 400,
    preferredFoodCategories: ['cooked_meals', 'bakery'],
    verificationStatus: 'verified',
    isDemo: true,
  };
  await store.upsert('organizations', providerOrg.id, providerOrg);
  seededRecords++;

  // 3. NGO Profiles (NGO A closer & slightly lower capacity, NGO B backup, plus 1 pending NGO for admin verification)
  const ngoA: NgoProfileRecord = {
    id: DEMO_IDS.ngoAId,
    organizationId: DEMO_IDS.ngoAId,
    createdBy: DEMO_IDS.ngoAUserId,
    createdAt: now,
    updatedAt: now,
    status: 'active',
    name: 'Demo Food Rescue NGO',
    contactPerson: 'Meera Nair',
    email: 'ngoa@demo.zerowaste.ai',
    phone: '+91-98450-33445',
    address: 'Indiranagar 2nd Stage, Bengaluru',
    latitude: 12.9784,
    longitude: 77.6408,
    maxCollectionCapacity: 120,
    activeReservedCapacity: 0,
    operatingHours: '00:00-23:59',
    acceptedFoodCategories: ['cooked_meals', 'bakery', 'produce', 'packaged_food'],
    availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    verificationReference: 'NGO-REG-BLR-2024-019',
    verificationStatus: 'verified',
    isAvailable: true,
    reliabilityScore: 0.94,
    totalCompletedDonations: 18,
    totalRejectedDonations: 1,
    isDemo: true,
  };

  const ngoB: NgoProfileRecord = {
    id: DEMO_IDS.ngoBId,
    organizationId: DEMO_IDS.ngoBId,
    createdBy: DEMO_IDS.ngoBUserId,
    createdAt: now,
    updatedAt: now,
    status: 'active',
    name: 'Asha Community Kitchen (NGO B)',
    contactPerson: 'Karthik Rao',
    email: 'ngob@demo.zerowaste.ai',
    phone: '+91-98450-55667',
    address: 'Koramangala 4th Block, Bengaluru',
    latitude: 12.9352,
    longitude: 77.6245,
    maxCollectionCapacity: 180,
    activeReservedCapacity: 0,
    operatingHours: '00:00-23:59',
    acceptedFoodCategories: ['cooked_meals', 'bakery', 'packaged_food'],
    availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    verificationReference: 'NGO-REG-BLR-2023-084',
    verificationStatus: 'verified',
    isAvailable: true,
    reliabilityScore: 0.89,
    totalCompletedDonations: 12,
    totalRejectedDonations: 2,
    isDemo: true,
  };

  const ngoPending: NgoProfileRecord = {
    id: DEMO_IDS.ngoPendingId,
    organizationId: DEMO_IDS.ngoPendingId,
    createdBy: DEMO_IDS.ngoPendingUserId,
    createdAt: now,
    updatedAt: now,
    status: 'pending',
    name: 'Hope Shelter Initiative (Pending Verification)',
    contactPerson: 'Rohan Verma',
    email: 'pending.ngo@demo.zerowaste.ai',
    phone: '+91-98450-77889',
    address: 'Jayanagar 3rd Block, Bengaluru',
    latitude: 12.9299,
    longitude: 77.5838,
    maxCollectionCapacity: 90,
    activeReservedCapacity: 0,
    operatingHours: '08:00-21:00',
    acceptedFoodCategories: ['cooked_meals', 'produce'],
    availableDays: ['Mon', 'Wed', 'Fri', 'Sat'],
    verificationReference: 'NGO-REG-BLR-2026-412',
    verificationStatus: 'pending',
    isAvailable: true,
    reliabilityScore: 0.8,
    totalCompletedDonations: 0,
    totalRejectedDonations: 0,
    isDemo: true,
  };

  for (const ngo of [ngoA, ngoB, ngoPending]) {
    await store.upsert('ngoProfiles', ngo.id, ngo);
    seededRecords++;
  }

  // 4. Demo Users
  const demoUsers: UserRecord[] = [
    {
      id: DEMO_IDS.providerUserId,
      organizationId: DEMO_IDS.providerOrgId,
      createdBy: 'system',
      createdAt: now,
      updatedAt: now,
      status: 'active',
      email: 'provider@demo.zerowaste.ai',
      displayName: 'Aarav Sharma (Canteen Manager)',
      role: 'provider',
      phone: '+91-98450-11223',
      verificationStatus: 'verified',
      passwordHash: demoPassHash,
      isDemo: true,
    },
    {
      id: DEMO_IDS.ngoAUserId,
      organizationId: DEMO_IDS.ngoAId,
      createdBy: 'system',
      createdAt: now,
      updatedAt: now,
      status: 'active',
      email: 'ngoa@demo.zerowaste.ai',
      displayName: 'Meera Nair (NGO A)',
      role: 'ngo',
      phone: '+91-98450-33445',
      verificationStatus: 'verified',
      passwordHash: demoPassHash,
      isDemo: true,
    },
    {
      id: DEMO_IDS.ngoBUserId,
      organizationId: DEMO_IDS.ngoBId,
      createdBy: 'system',
      createdAt: now,
      updatedAt: now,
      status: 'active',
      email: 'ngob@demo.zerowaste.ai',
      displayName: 'Karthik Rao (NGO B)',
      role: 'ngo',
      phone: '+91-98450-55667',
      verificationStatus: 'verified',
      passwordHash: demoPassHash,
      isDemo: true,
    },
    {
      id: DEMO_IDS.adminUserId,
      organizationId: DEMO_IDS.adminOrgId,
      createdBy: 'system',
      createdAt: now,
      updatedAt: now,
      status: 'active',
      email: 'admin@demo.zerowaste.ai',
      displayName: 'System Administrator (Demo)',
      role: 'admin',
      phone: '+91-98450-00001',
      verificationStatus: 'verified',
      passwordHash: demoPassHash,
      isDemo: true,
    },
  ];
  for (const u of demoUsers) {
    await store.upsert('users', u.id, u);
    seededRecords++;
  }

  // 5. Food Items
  const foodItems: FoodItemRecord[] = [
    {
      id: 'demo_food_veg_biryani',
      organizationId: DEMO_IDS.providerOrgId,
      createdBy: DEMO_IDS.providerUserId,
      createdAt: now,
      updatedAt: now,
      status: 'active',
      name: 'Veg Biryani Meal',
      category: 'cooked_meals',
      unit: 'meals',
      defaultPricePerUnit: 85,
      shelfLifeHours: 4,
      storageRequirement: 'Hot holding >= 60°C',
      allergens: ['Dairy (Ghee/Curd)', 'Cashews'],
      active: true,
      isDemo: true,
    },
    {
      id: 'demo_food_paneer_bowl',
      organizationId: DEMO_IDS.providerOrgId,
      createdBy: DEMO_IDS.providerUserId,
      createdAt: now,
      updatedAt: now,
      status: 'active',
      name: 'Paneer Rice Bowl',
      category: 'cooked_meals',
      unit: 'meals',
      defaultPricePerUnit: 95,
      shelfLifeHours: 4,
      storageRequirement: 'Hot holding >= 60°C',
      allergens: ['Dairy'],
      active: true,
      isDemo: true,
    },
    {
      id: 'demo_food_sandwich',
      organizationId: DEMO_IDS.providerOrgId,
      createdBy: DEMO_IDS.providerUserId,
      createdAt: now,
      updatedAt: now,
      status: 'active',
      name: 'Whole Wheat Sandwich Pack',
      category: 'bakery',
      unit: 'packs',
      defaultPricePerUnit: 55,
      shelfLifeHours: 8,
      storageRequirement: 'Chilled <= 5°C',
      allergens: ['Gluten', 'Dairy'],
      active: true,
      isDemo: true,
    },
  ];
  for (const f of foodItems) {
    await store.upsert('foodItems', f.id, f);
    seededRecords++;
  }

  // 6. Inventory Items (including Rice at 20 kg so 210 meals needing 31.5 kg triggers shortage!)
  const inventory: InventoryItemRecord[] = [
    {
      id: 'demo_inv_rice',
      organizationId: DEMO_IDS.providerOrgId,
      createdBy: DEMO_IDS.providerUserId,
      createdAt: now,
      updatedAt: now,
      status: 'active',
      ingredientName: 'Basmati Rice',
      quantity: 20,
      unit: 'kg',
      purchaseDate: formatDateOffset(10),
      expiryDate: formatFutureDate(120),
      costPerUnit: 92,
      minimumStockLevel: 25,
      supplierName: 'Deccan Grains Co.',
      batchInfo: 'BATCH-RICE-201',
      isDemo: true,
    },
    {
      id: 'demo_inv_veg',
      organizationId: DEMO_IDS.providerOrgId,
      createdBy: DEMO_IDS.providerUserId,
      createdAt: now,
      updatedAt: now,
      status: 'active',
      ingredientName: 'Mixed Fresh Vegetables',
      quantity: 35,
      unit: 'kg',
      purchaseDate: formatDateOffset(2),
      expiryDate: formatFutureDate(2), // Expiring soon!
      costPerUnit: 54,
      minimumStockLevel: 12,
      supplierName: 'FreshHarvest Farms',
      batchInfo: 'BATCH-VEG-884',
      isDemo: true,
    },
    {
      id: 'demo_inv_paneer',
      organizationId: DEMO_IDS.providerOrgId,
      createdBy: DEMO_IDS.providerUserId,
      createdAt: now,
      updatedAt: now,
      status: 'active',
      ingredientName: 'Fresh Paneer',
      quantity: 14,
      unit: 'kg',
      purchaseDate: formatDateOffset(1),
      expiryDate: formatFutureDate(3), // Expiring soon!
      costPerUnit: 340,
      minimumStockLevel: 10,
      supplierName: 'Nandini Dairy',
      batchInfo: 'BATCH-PNR-412',
      isDemo: true,
    },
    {
      id: 'demo_inv_spices',
      organizationId: DEMO_IDS.providerOrgId,
      createdBy: DEMO_IDS.providerUserId,
      createdAt: now,
      updatedAt: now,
      status: 'active',
      ingredientName: 'Biryani Spice Blend',
      quantity: 8,
      unit: 'kg',
      purchaseDate: formatDateOffset(15),
      expiryDate: formatFutureDate(180),
      costPerUnit: 420,
      minimumStockLevel: 3,
      supplierName: 'Malabar Spices',
      batchInfo: 'BATCH-SPC-119',
      isDemo: true,
    },
  ];
  for (const inv of inventory) {
    await store.upsert('inventoryItems', inv.id, inv);
    seededRecords++;
  }

  // 7. Recipes (0.15 kg rice per meal => 200 meals = 30 kg, 210 meals = 31.5 kg)
  const recipes: RecipeRecord[] = [
    {
      id: 'demo_recipe_biryani',
      organizationId: DEMO_IDS.providerOrgId,
      createdBy: DEMO_IDS.providerUserId,
      createdAt: now,
      updatedAt: now,
      status: 'active',
      foodItemId: 'demo_food_veg_biryani',
      foodItemName: 'Veg Biryani Meal',
      yieldServings: 1,
      ingredients: [
        {
          inventoryItemId: 'demo_inv_rice',
          ingredientName: 'Basmati Rice',
          quantityPerServing: 0.15,
          unit: 'kg',
        },
        {
          inventoryItemId: 'demo_inv_veg',
          ingredientName: 'Mixed Fresh Vegetables',
          quantityPerServing: 0.12,
          unit: 'kg',
        },
        {
          inventoryItemId: 'demo_inv_spices',
          ingredientName: 'Biryani Spice Blend',
          quantityPerServing: 0.02,
          unit: 'kg',
        },
      ],
      isDemo: true,
    },
    {
      id: 'demo_recipe_paneer',
      organizationId: DEMO_IDS.providerOrgId,
      createdBy: DEMO_IDS.providerUserId,
      createdAt: now,
      updatedAt: now,
      status: 'active',
      foodItemId: 'demo_food_paneer_bowl',
      foodItemName: 'Paneer Rice Bowl',
      yieldServings: 1,
      ingredients: [
        {
          inventoryItemId: 'demo_inv_rice',
          ingredientName: 'Basmati Rice',
          quantityPerServing: 0.14,
          unit: 'kg',
        },
        {
          inventoryItemId: 'demo_inv_paneer',
          ingredientName: 'Fresh Paneer',
          quantityPerServing: 0.09,
          unit: 'kg',
        },
      ],
      isDemo: true,
    },
  ];
  for (const r of recipes) {
    await store.upsert('recipes', r.id, r);
    seededRecords++;
  }

  // 8. Historical Sales: 75 days across 2 items covering normal, weekend, exam, holiday, college_event
  const historicalRecords: HistoricalSaleRecord[] = [];
  for (let daysAgo = 75; daysAgo >= 1; daysAgo--) {
    const dateStr = formatDateOffset(daysAgo);
    const d = new Date(`${dateStr}T00:00:00Z`);
    const dow = d.getUTCDay();

    let eventType: EventType = 'normal';
    let demandFactor = 1.0;

    if (dow === 0 || dow === 6) {
      eventType = 'weekend';
      demandFactor = 0.82;
    } else if (daysAgo >= 20 && daysAgo <= 26) {
      eventType = 'exam';
      demandFactor = 0.84;
    } else if (daysAgo === 15 || daysAgo === 45) {
      eventType = 'holiday';
      demandFactor = 0.52;
    } else if (daysAgo === 10 || daysAgo === 38) {
      eventType = 'college_event';
      demandFactor = 1.28;
    }

    const trendBoost = 1 + ((75 - daysAgo) / 75) * 0.08;
    const dayBoost = dow === 5 ? 1.15 : dow === 3 ? 1.05 : 1.0;

    const biryaniSold = Math.round(215 * demandFactor * dayBoost * trendBoost);
    const biryaniPrep = Math.round(biryaniSold * 1.14);

    const paneerSold = Math.round(135 * demandFactor * trendBoost);
    const paneerPrep = Math.round(paneerSold * 1.12);

    const rows: Array<{
      foodItem: string;
      foodItemId: string;
      prep: number;
      sold: number;
      price: number;
    }> = [
      {
        foodItem: 'Veg Biryani Meal',
        foodItemId: 'demo_food_veg_biryani',
        prep: biryaniPrep,
        sold: biryaniSold,
        price: 85,
      },
      {
        foodItem: 'Paneer Rice Bowl',
        foodItemId: 'demo_food_paneer_bowl',
        prep: paneerPrep,
        sold: paneerSold,
        price: 95,
      },
    ];

    for (const row of rows) {
      historicalRecords.push({
        id: generateId('hist'),
        organizationId: DEMO_IDS.providerOrgId,
        createdBy: DEMO_IDS.providerUserId,
        createdAt: now,
        updatedAt: now,
        status: 'recorded',
        date: dateStr,
        foodItem: row.foodItem,
        foodItemId: row.foodItemId,
        preparedQuantity: row.prep,
        soldQuantity: row.sold,
        pricePerUnit: row.price,
        eventType,
        source: 'demo_seed',
        isDemo: true,
      });
    }
  }

  for (let i = 0; i < historicalRecords.length; i += 25) {
    const chunk = historicalRecords.slice(i, i + 25);
    await Promise.all(chunk.map((rec) => store.upsert('historicalSales', rec.id, rec)));
    seededRecords += chunk.length;
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const samplePlan = {
    id: 'demo_plan_today_biryani',
    organizationId: DEMO_IDS.providerOrgId,
    createdBy: DEMO_IDS.providerUserId,
    createdAt: now,
    updatedAt: now,
    status: 'approved',
    planDate: todayStr,
    foodItem: 'Veg Biryani Meal',
    recommendedQuantity: 210,
    approvedQuantity: 210,
    safetyBufferPercent: 8,
    approvedBy: DEMO_IDS.providerUserId,
    approvedAt: now,
    notes: 'Seeded baseline preparation plan for 210 meals (triggers Basmati Rice shortage check).',
    ingredientShortagesCount: 1,
    estimatedPurchaseCost: 1058,
    isDemo: true,
  };
  await store.upsert('preparationPlans', samplePlan.id, samplePlan);
  seededRecords++;

  // 9. Today's Daily Operation matching Section 23 guided scenario:
  // Prepared 210 meals, Sold 165 meals, Expected remaining demand 15 meals => 30 meals potential surplus!
  const todayOp: DailyOperationRecord = {
    id: 'demo_op_today_biryani',
    organizationId: DEMO_IDS.providerOrgId,
    createdBy: DEMO_IDS.providerUserId,
    createdAt: now,
    updatedAt: now,
    status: 'open',
    operationDate: todayStr,
    foodItem: 'Veg Biryani Meal',
    foodItemId: 'demo_food_veg_biryani',
    category: 'cooked_meals',
    plannedQuantity: 210,
    actualPreparedQuantity: 210,
    soldQuantity: 165,
    remainingQuantity: 45,
    reservedDonationQuantity: 0,
    collectedDonationQuantity: 0,
    discardedQuantity: 0,
    openingTime: '08:00',
    closingTime: '21:30',
    expectedRemainingDemand: 15,
    detectedSurplusQuantity: 30,
    sessionState: 'open',
    adjustments: [],
    isDemo: true,
  };
  await store.upsert('dailyOperations', todayOp.id, todayOp);
  seededRecords++;

  return { seededRecords, accounts: DEMO_ACCOUNTS_SUMMARY };
}

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type {
  AgentActionRecord,
  AgentWorkflowRecord,
  AiCacheEntry,
  AiUsageLogRecord,
  AuditLogRecord,
  DailyOperationRecord,
  DemandForecastRecord,
  DonationEventRecord,
  DonationRequestRecord,
  FoodItemRecord,
  FoodSafetyDeclarationRecord,
  HistoricalSaleRecord,
  InventoryItemRecord,
  InventoryTransactionRecord,
  NgoProfileRecord,
  NotificationRecord,
  OrganizationRecord,
  PreparationPlanRecord,
  RecipeRecord,
  SalesTransactionRecord,
  SurplusWorkflowRecord,
  SystemSettingsRecord,
  UserRecord,
} from '../types/domain.js';
import { initFirebaseAdmin } from './firebase.js';

export interface CollectionMap {
  users: UserRecord;
  organizations: OrganizationRecord;
  ngoProfiles: NgoProfileRecord;
  foodItems: FoodItemRecord;
  recipes: RecipeRecord;
  inventoryItems: InventoryItemRecord;
  inventoryTransactions: InventoryTransactionRecord;
  historicalSales: HistoricalSaleRecord;
  demandForecasts: DemandForecastRecord;
  preparationPlans: PreparationPlanRecord;
  dailyOperations: DailyOperationRecord;
  salesTransactions: SalesTransactionRecord;
  surplusWorkflows: SurplusWorkflowRecord;
  foodSafetyDeclarations: FoodSafetyDeclarationRecord;
  donationRequests: DonationRequestRecord;
  donationEvents: DonationEventRecord;
  agentWorkflows: AgentWorkflowRecord;
  agentActions: AgentActionRecord;
  notifications: NotificationRecord;
  auditLogs: AuditLogRecord;
  systemSettings: SystemSettingsRecord;
  aiUsageLogs: AiUsageLogRecord;
  aiResponseCache: AiCacheEntry;
}

export type CollectionName = keyof CollectionMap;

export const DEFAULT_SYSTEM_SETTINGS: SystemSettingsRecord = {
  id: 'default',
  demoModeEnabled: true,
  defaultSafetyBufferPercent: 8,
  defaultDonationResponseTimeoutMinutes: 30,
  maxNgoRetries: 3,
  ngoScoringWeights: {
    distance: 0.3,
    capacity: 0.3,
    feasibility: 0.25,
    reliability: 0.15,
  },
  foodSafetyRules: {
    maxCookedHoursBeforeDeadline: 4,
    disallowPreviouslyServed: true,
    requireSealedOrCoveredPackaging: true,
    requireStaffConfirmation: true,
  },
  updatedAt: new Date().toISOString(),
  updatedBy: 'system',
};

export interface QueryFilter<T> {
  organizationId?: string;
  where?: Array<{ field: keyof T & string; op: '==' | '>=' | '<=' | '!='; value: unknown }>;
  orderBy?: { field: keyof T & string; direction: 'asc' | 'desc' };
  limit?: number;
}

export interface TransactionContext {
  get<K extends CollectionName>(collection: K, id: string): Promise<CollectionMap[K] | null>;
  set<K extends CollectionName>(collection: K, id: string, data: CollectionMap[K]): Promise<void>;
  delete<K extends CollectionName>(collection: K, id: string): Promise<void>;
}

export interface DataStore {
  readonly mode: 'firestore' | 'local_file' | 'memory';
  getById<K extends CollectionName>(collection: K, id: string): Promise<CollectionMap[K] | null>;
  list<K extends CollectionName>(collection: K, filter?: QueryFilter<CollectionMap[K]>): Promise<CollectionMap[K][]>;
  upsert<K extends CollectionName>(collection: K, id: string, data: CollectionMap[K]): Promise<CollectionMap[K]>;
  delete<K extends CollectionName>(collection: K, id: string): Promise<boolean>;
  deleteWhere<K extends CollectionName>(
    collection: K,
    predicate: (item: CollectionMap[K]) => boolean
  ): Promise<number>;
  runTransaction<R>(fn: (tx: TransactionContext) => Promise<R>): Promise<R>;
}

export function generateId(prefix = ''): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return prefix ? `${prefix}_${rand}` : rand;
}

function applyFilterAndSort<T extends Record<string, any>>(items: T[], filter?: QueryFilter<T>): T[] {
  let result = items;

  if (filter?.organizationId) {
    result = result.filter((item) => item.organizationId === filter.organizationId);
  }

  if (filter?.where && filter.where.length > 0) {
    result = result.filter((item) =>
      filter.where!.every((cond) => {
        const val = item[cond.field];
        switch (cond.op) {
          case '==':
            return val === cond.value;
          case '!=':
            return val !== cond.value;
          case '>=':
            return (val as number | string) >= (cond.value as number | string);
          case '<=':
            return (val as number | string) <= (cond.value as number | string);
          default:
            return true;
        }
      })
    );
  }

  if (filter?.orderBy) {
    const { field, direction } = filter.orderBy;
    result = [...result].sort((a, b) => {
      const av = a[field];
      const bv = b[field];
      if (av === bv) return 0;
      const cmp = av > bv ? 1 : -1;
      return direction === 'asc' ? cmp : -cmp;
    });
  }

  if (filter?.limit && filter.limit > 0) {
    result = result.slice(0, filter.limit);
  }

  return result;
}

export class LocalDataStore implements DataStore {
  public readonly mode: 'local_file' | 'memory';
  private data: Record<string, Record<string, any>> = {};
  private filePath: string | null;
  private txChain: Promise<unknown> = Promise.resolve();

  constructor(options?: { filePath?: string; inMemory?: boolean }) {
    if (options?.inMemory) {
      this.mode = 'memory';
      this.filePath = null;
    } else {
      this.mode = 'local_file';
      this.filePath = options?.filePath || path.resolve(process.cwd(), 'data/store.json');
      this.loadFromDisk();
    }
    if (!this.data.systemSettings) {
      this.data.systemSettings = { default: { ...DEFAULT_SYSTEM_SETTINGS } };
    } else if (!this.data.systemSettings.default) {
      this.data.systemSettings.default = { ...DEFAULT_SYSTEM_SETTINGS };
    }
  }

  private loadFromDisk(): void {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        if (raw.trim()) {
          this.data = JSON.parse(raw);
        }
      }
    } catch {
      this.data = {};
    }
  }

  private saveToDisk(): void {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }

  private ensureCollection(collection: string): Record<string, any> {
    if (!this.data[collection]) {
      this.data[collection] = {};
    }
    return this.data[collection];
  }

  async getById<K extends CollectionName>(collection: K, id: string): Promise<CollectionMap[K] | null> {
    const col = this.ensureCollection(collection);
    return col[id] ? structuredClone(col[id]) : null;
  }

  async list<K extends CollectionName>(
    collection: K,
    filter?: QueryFilter<CollectionMap[K]>
  ): Promise<CollectionMap[K][]> {
    const col = this.ensureCollection(collection);
    const items = Object.values(col).map((v) => structuredClone(v));
    return applyFilterAndSort(items, filter);
  }

  async upsert<K extends CollectionName>(
    collection: K,
    id: string,
    data: CollectionMap[K]
  ): Promise<CollectionMap[K]> {
    const col = this.ensureCollection(collection);
    col[id] = structuredClone(data);
    this.saveToDisk();
    return structuredClone(col[id]);
  }

  async delete<K extends CollectionName>(collection: K, id: string): Promise<boolean> {
    const col = this.ensureCollection(collection);
    if (!col[id]) return false;
    delete col[id];
    this.saveToDisk();
    return true;
  }

  async deleteWhere<K extends CollectionName>(
    collection: K,
    predicate: (item: CollectionMap[K]) => boolean
  ): Promise<number> {
    const col = this.ensureCollection(collection);
    let removed = 0;
    for (const [id, item] of Object.entries(col)) {
      if (predicate(item)) {
        delete col[id];
        removed++;
      }
    }
    if (removed > 0) this.saveToDisk();
    return removed;
  }

  async runTransaction<R>(fn: (tx: TransactionContext) => Promise<R>): Promise<R> {
    const next = this.txChain.then(async () => {
      const snapshot = structuredClone(this.data);
      const tx: TransactionContext = {
        get: async (collection, id) => {
          const col = this.ensureCollection(collection);
          return col[id] ? structuredClone(col[id]) : null;
        },
        set: async (collection, id, data) => {
          const col = this.ensureCollection(collection);
          col[id] = structuredClone(data);
        },
        delete: async (collection, id) => {
          const col = this.ensureCollection(collection);
          delete col[id];
        },
      };
      try {
        const res = await fn(tx);
        this.saveToDisk();
        return res;
      } catch (err) {
        this.data = snapshot;
        throw err;
      }
    });
    this.txChain = next.catch(() => {});
    return next;
  }
}

export class FirestoreDataStore implements DataStore {
  public readonly mode = 'firestore' as const;
  private db: Firestore;

  constructor(db: Firestore) {
    this.db = db;
  }

  async getById<K extends CollectionName>(collection: K, id: string): Promise<CollectionMap[K] | null> {
    const doc = await this.db.collection(collection).doc(id).get();
    if (!doc.exists) return null;
    return doc.data() as CollectionMap[K];
  }

  async list<K extends CollectionName>(
    collection: K,
    filter?: QueryFilter<CollectionMap[K]>
  ): Promise<CollectionMap[K][]> {
    let query: FirebaseFirestore.Query = this.db.collection(collection);
    if (filter?.organizationId) {
      query = query.where('organizationId', '==', filter.organizationId);
    }
    if (filter?.where) {
      for (const cond of filter.where) {
        query = query.where(cond.field, cond.op, cond.value);
      }
    }
    const snap = await query.get();
    const items = snap.docs.map((d) => d.data() as CollectionMap[K]);
    return applyFilterAndSort(items, { orderBy: filter?.orderBy, limit: filter?.limit });
  }

  async upsert<K extends CollectionName>(
    collection: K,
    id: string,
    data: CollectionMap[K]
  ): Promise<CollectionMap[K]> {
    await this.db.collection(collection).doc(id).set(data);
    return data;
  }

  async delete<K extends CollectionName>(collection: K, id: string): Promise<boolean> {
    const ref = this.db.collection(collection).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    return true;
  }

  async deleteWhere<K extends CollectionName>(
    collection: K,
    predicate: (item: CollectionMap[K]) => boolean
  ): Promise<number> {
    const snap = await this.db.collection(collection).get();
    const batch = this.db.batch();
    let count = 0;
    for (const doc of snap.docs) {
      const data = doc.data() as CollectionMap[K];
      if (predicate(data)) {
        batch.delete(doc.ref);
        count++;
      }
    }
    if (count > 0) await batch.commit();
    return count;
  }

  async runTransaction<R>(fn: (tx: TransactionContext) => Promise<R>): Promise<R> {
    return this.db.runTransaction(async (fsTx) => {
      const tx: TransactionContext = {
        get: async (collection, id) => {
          const ref = this.db.collection(collection).doc(id);
          const snap = await fsTx.get(ref);
          return snap.exists ? (snap.data() as any) : null;
        },
        set: async (collection, id, data) => {
          const ref = this.db.collection(collection).doc(id);
          fsTx.set(ref, data);
        },
        delete: async (collection, id) => {
          const ref = this.db.collection(collection).doc(id);
          fsTx.delete(ref);
        },
      };
      return fn(tx);
    });
  }
}

let activeStore: DataStore | null = null;

export function getDataStore(): DataStore {
  if (activeStore) return activeStore;
  const fb = initFirebaseAdmin();
  if (fb.enabled && fb.db) {
    activeStore = new FirestoreDataStore(fb.db);
  } else {
    activeStore = new LocalDataStore();
  }
  return activeStore;
}

export function setDataStoreForTesting(store: DataStore): void {
  activeStore = store;
}

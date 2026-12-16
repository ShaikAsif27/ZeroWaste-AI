import { generateId, getDataStore } from '../db/dataStore.js';
import type { AuditLogRecord, UserRole } from '../types/domain.js';

export async function recordAuditLog(params: {
  organizationId: string;
  actorId: string;
  actorRole: UserRole | 'agent' | 'system';
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
  isDemo?: boolean;
}): Promise<AuditLogRecord> {
  const store = getDataStore();
  const now = new Date().toISOString();
  const record: AuditLogRecord = {
    id: generateId('aud'),
    organizationId: params.organizationId,
    createdBy: params.actorId,
    createdAt: now,
    updatedAt: now,
    status: 'recorded',
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    details: params.details || {},
    isDemo: params.isDemo,
  };
  return store.upsert('auditLogs', record.id, record);
}

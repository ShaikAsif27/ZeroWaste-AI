import { env } from '../config/env.js';
import { generateId, getDataStore } from '../db/dataStore.js';
import type { NotificationRecord, UserRole } from '../types/domain.js';

export async function createNotification(params: {
  targetOrganizationId: string;
  recipientRole: UserRole | 'all';
  recipientUserId?: string;
  type: NotificationRecord['type'];
  title: string;
  message: string;
  link?: string;
  relatedEntityId?: string;
  createdBy?: string;
  isDemo?: boolean;
  sendExternalEmail?: boolean;
}): Promise<NotificationRecord> {
  const store = getDataStore();
  const now = new Date().toISOString();
  let externalDeliveryStatus: NotificationRecord['externalDeliveryStatus'] = 'not_configured';

  if (params.sendExternalEmail && env.appsScriptWebhookUrl) {
    try {
      const resp = await fetch(env.appsScriptWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret: env.appsScriptWebhookSecret || undefined,
          event: 'notification',
          type: params.type,
          title: params.title,
          message: params.message,
          organizationId: params.targetOrganizationId,
          timestamp: now,
        }),
      });
      if (resp.ok) {
        externalDeliveryStatus = 'sent';
      } else {
        externalDeliveryStatus = 'failed';
      }
    } catch {
      externalDeliveryStatus = 'failed';
    }
  }

  const record: NotificationRecord = {
    id: generateId('ntf'),
    organizationId: params.targetOrganizationId,
    targetOrganizationId: params.targetOrganizationId,
    createdBy: params.createdBy || 'system',
    createdAt: now,
    updatedAt: now,
    status: 'active',
    recipientRole: params.recipientRole,
    recipientUserId: params.recipientUserId,
    type: params.type,
    title: params.title,
    message: params.message,
    read: false,
    link: params.link,
    relatedEntityId: params.relatedEntityId,
    externalDeliveryStatus,
    isDemo: params.isDemo,
  };

  return store.upsert('notifications', record.id, record);
}

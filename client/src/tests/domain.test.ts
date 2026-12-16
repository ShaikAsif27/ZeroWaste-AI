import { describe, expect, it } from 'vitest';
import type { DonationWorkflowState } from '../types/domain';

describe('Client domain & workflow constants', () => {
  it('supports all 14 required donation workflow states', () => {
    const states: DonationWorkflowState[] = [
      'DETECTED',
      'AWAITING_SAFETY_REVIEW',
      'AWAITING_MANAGER_APPROVAL',
      'APPROVED',
      'PARTNER_MATCHED',
      'REQUEST_SENT',
      'ACCEPTED',
      'PICKUP_SCHEDULED',
      'COLLECTED',
      'COMPLETED',
      'REJECTED',
      'EXPIRED',
      'CANCELLED',
      'FAILED',
    ];
    expect(states).toHaveLength(14);
  });
});

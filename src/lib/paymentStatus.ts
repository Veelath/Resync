// Telling a person what happened to their payment: which requests were decided since the app last looked.
import type { PaymentRequest, PaymentStatus } from '../services/api';

export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; color: string; background: string }> = {
  pending: { label: 'Pending', color: '#8a5a00', background: '#fff3db' },
  approved: { label: 'Approved', color: '#067a52', background: '#e3f8ef' },
  rejected: { label: 'Rejected', color: '#b42318', background: '#fdecec' },
  failed: { label: 'Not completed', color: '#5f5e72', background: '#f1f1f6' },
};

export const METHOD_LABEL: Record<PaymentRequest['method'], string> = { card: 'Card', gcash: 'GCash', bank_transfer: 'Bank transfer' };

export type SeenPayments = Record<string, PaymentStatus>;

export interface PaymentNotice { kind: 'success' | 'error'; title: string; message: string }

const credits = (n: number) => `${n} credit${n === 1 ? '' : 's'}`;

/** Notices for requests that were waiting (or never seen) and are now approved or rejected, and what to remember next.
 *  The first look at an account (`seen` null) only remembers, so old decisions are not announced again on a new device. */
export function paymentChanges(seen: SeenPayments | null, items: PaymentRequest[]): { notices: PaymentNotice[]; seen: SeenPayments } {
  const next: SeenPayments = {};
  const notices: PaymentNotice[] = [];
  for (const item of items) {
    next[item.pymt_txn_id] = item.status;
    if (!seen || (seen[item.pymt_txn_id] ?? 'pending') !== 'pending') continue;
    if (item.status === 'approved') notices.push({ kind: 'success', title: 'Payment approved', message: `${credits(item.credit_amount)} added to your balance (${item.reference}).` });
    if (item.status === 'rejected') notices.push({ kind: 'error', title: 'Payment rejected', message: `${item.reference}: ${item.reject_reason ?? 'No reason given.'} No credits were added.` });
  }
  return { notices, seen: next };
}

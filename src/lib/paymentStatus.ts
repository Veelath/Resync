// Telling a person what an administrator decided on their purchases since the app last looked.
import type { MyPayment } from '../services/api';

/** The review state last seen for each purchase. */
export type SeenPayments = Record<string, string>;

export interface PaymentNotice { kind: 'success' | 'error'; title: string; message: string }

const credits = (n: number) => `${n} credit${n === 1 ? '' : 's'}`;
/** The reference the person typed from their receipt, not the server's own. */
const ref = (item: MyPayment) => item.reference_number || item.reference;
const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/** Notices for purchases an administrator has just confirmed or rejected, and what to remember next. Credits are added at purchase,
 *  so only the review matters here. The first look at an account (`seen` null) only remembers, so old decisions are not announced again on a new device. */
export function paymentChanges(seen: SeenPayments | null, items: MyPayment[]): { notices: PaymentNotice[]; seen: SeenPayments } {
  const next: SeenPayments = {};
  const notices: PaymentNotice[] = [];
  for (const item of items) {
    next[item.pymt_txn_id] = item.review_state;
    if (!seen || (seen[item.pymt_txn_id] ?? 'unreviewed') !== 'unreviewed') continue;
    if (item.review_state === 'confirmed') notices.push({ kind: 'success', title: 'Payment confirmed', message: `${ref(item)}: ${credits(item.credit_amount)} in your balance.` });
    if (item.review_state === 'rejected') notices.push({ kind: 'error', title: 'Payment rejected', message: `${ref(item)}: ${sentence(item.reject_reason ?? 'No reason given')} ${item.credits_taken_back > 0 ? `${credits(item.credits_taken_back)} taken back.` : 'No credits were taken back.'}` });
  }
  // The pop-up shows only the newest notice, so rejections go last and are the one the person sees.
  notices.sort((a, b) => (a.kind === 'error' ? 1 : 0) - (b.kind === 'error' ? 1 : 0));
  return { notices, seen: next };
}

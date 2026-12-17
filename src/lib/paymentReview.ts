// Plain-language wording and small rules for purchases, shared by the student's history and the administrator page.
// No imports: this module is pure, so it can be tested without the app.

export const STATUS_WORDS: Record<string, string> = {
  pending: 'Pending',
  approved: 'Credits added',
  rejected: 'Rejected',
  failed: 'Not completed',
};

/** Simulated checkout purchases: the gateway status, as the student and the administrator see it. */
export const GATEWAY_WORDS: Record<string, string> = {
  pending: 'Pending',
  paid: 'Paid',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

/** Old receipt purchases only. */
export const REVIEW_WORDS: Record<string, string> = {
  unreviewed: 'Not reviewed',
  confirmed: 'Confirmed',
  rejected: 'Rejected by admin',
  not_required: 'No review needed',
};

export const AUDIT_WORDS: Record<string, string> = {
  submitted: 'Submitted',
  approved: 'Credits added',
  confirmed: 'Confirmed',
  rejected: 'Rejected',
  failed: 'Not completed',
};

export const METHOD_WORDS: Record<string, string> = {
  gcash: 'GCash',
  maya: 'Maya',
  card: 'Card',
  bank_transfer: 'Bank transfer',
};

/** Simulated checkout rows carry provider "simulated"; older rows have no provider and are receipts. */
export const isSimulated = (item: { provider?: string }) => item.provider === 'simulated';

export const statusWord = (status: string) => STATUS_WORDS[status] ?? status;
export const gatewayWord = (status: string | null | undefined) => (status ? GATEWAY_WORDS[status] ?? status : '—');
export const reviewWord = (state: string) => REVIEW_WORDS[state] ?? state;
export const methodWord = (method: string | null | undefined) => (method ? METHOD_WORDS[method] ?? method : '—');
export const providerWord = (provider: string | undefined) => (provider === 'simulated' ? 'Simulated checkout' : 'GCash receipt');

/** The one status word a row shows: the gateway status for simulated rows, the receipt status for old ones. */
export const rowStatusWord = (item: { provider?: string; gateway_status?: string | null; status: string }) =>
  isSimulated(item) ? gatewayWord(item.gateway_status) : statusWord(item.status);

export function formatAmount(amount: number): string {
  return `₱${Number(amount).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Filters for the admin list. `gatewayStatus` is for simulated checkouts; `reviewState` for old receipts. */
export interface PaymentFilters { status: string; reviewState: string; gatewayStatus: string; from: string; to: string; method?: string; source?: string; q?: string }

export const NO_FILTERS: PaymentFilters = { status: 'all', reviewState: '', gatewayStatus: '', from: '', to: '' };

/** The query string for GET /api/admin/payments. Empty filters are left out, so the server applies its defaults. */
export function paymentsQuery(filters: PaymentFilters, offset: number, limit = 50): string {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters.reviewState) params.set('review_state', filters.reviewState);
  if (filters.gatewayStatus) params.set('gateway_status', filters.gatewayStatus);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (filters.method) params.set('method', filters.method);
  if (filters.source) params.set('source', filters.source);
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  params.set('limit', String(limit));
  params.set('offset', String(offset));
  return params.toString();
}

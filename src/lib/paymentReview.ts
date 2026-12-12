// Plain-language wording and small rules for purchases, shared by the student's history and the administrator page.
// No imports: this module is pure, so it can be tested without the app.

export const STATUS_WORDS: Record<string, string> = {
  pending: 'Pending',
  approved: 'Credits added',
  rejected: 'Rejected',
  failed: 'Not completed',
};

export const REVIEW_WORDS: Record<string, string> = {
  unreviewed: 'Waiting for review',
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
  bank_transfer: 'Bank transfer',
  card: 'Card',
};

export const statusWord = (status: string) => STATUS_WORDS[status] ?? status;
export const reviewWord = (state: string) => REVIEW_WORDS[state] ?? state;
export const methodWord = (method: string) => METHOD_WORDS[method] ?? method;

export function formatAmount(amount: number): string {
  return `₱${Number(amount).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
}

export interface PaymentFilters { status: string; reviewState: string; from: string; to: string }

export const NO_FILTERS: PaymentFilters = { status: 'all', reviewState: '', from: '', to: '' };

/** The query string for GET /api/admin/payments. Empty filters are left out, so the server applies its defaults. */
export function paymentsQuery(filters: PaymentFilters, offset: number, limit = 50): string {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters.reviewState) params.set('review_state', filters.reviewState);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  params.set('limit', String(limit));
  params.set('offset', String(offset));
  return params.toString();
}

/** A plain-language problem with a rejection reason, or null when it can be sent. The server asks for 3 to 500 characters. */
export function rejectReasonProblem(reason: string): string | null {
  const length = reason.trim().length;
  if (length < 3) return 'Give a reason of at least 3 characters.';
  if (length > 500) return 'Keep the reason to 500 characters or fewer.';
  return null;
}

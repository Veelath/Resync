// Simulated checkout (test mode): the request and response shapes of /api/payments/* and the page addresses around them.
// No imports: this module is pure, so the mapping can be tested without the app.

export type CheckoutMethod = 'gcash' | 'maya' | 'card';
export type CheckoutStatus = 'pending' | 'paid' | 'cancelled' | 'expired';
export type ReturnTo = 'web' | 'app';

export const CHECKOUT_METHODS: { id: CheckoutMethod; label: string }[] = [
  { id: 'gcash', label: 'GCash' },
  { id: 'maya', label: 'Maya' },
  { id: 'card', label: 'Card' },
];

/** The answer to POST /api/payments/checkout. */
export interface CheckoutSession {
  session_id: string;
  checkout_url: string;
  status: CheckoutStatus;
  amount: number;
  credits: number;
  expires_at: string;
  return_to: ReturnTo;
}

/** The answer to GET, POST .../pay and POST .../cancel. `balance` is the owner's current balance. */
export interface CheckoutState {
  session_id: string;
  status: CheckoutStatus;
  amount: number;
  credits: number;
  method: CheckoutMethod | null;
  created_at: string;
  expires_at: string;
  paid_at: string | null;
  balance: number;
  return_to: ReturnTo;
}

/** The request body for POST /api/payments/checkout. The server takes the amount from its own package list. */
export function checkoutRequestBody(creditAmount: number, returnTo: ReturnTo): string {
  return JSON.stringify({ credit_amount: creditAmount, return_to: returnTo });
}

/** The request body for POST /api/payments/{session}/pay. */
export function payRequestBody(method: CheckoutMethod): string {
  return JSON.stringify({ method });
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : Number(value) || 0);
const returnTo = (value: unknown): ReturnTo => (value === 'app' ? 'app' : 'web');
const status = (value: unknown): CheckoutStatus => (value === 'paid' || value === 'cancelled' || value === 'expired' ? value : 'pending');
const method = (value: unknown): CheckoutMethod | null => (value === 'gcash' || value === 'maya' || value === 'card' ? value : null);

export function parseCheckoutSession(body: Record<string, unknown>): CheckoutSession {
  return {
    session_id: text(body.session_id),
    checkout_url: text(body.checkout_url),
    status: status(body.status),
    amount: number(body.amount),
    credits: number(body.credits),
    expires_at: text(body.expires_at),
    return_to: returnTo(body.return_to),
  };
}

export function parseCheckoutState(body: Record<string, unknown>): CheckoutState {
  return {
    session_id: text(body.session_id),
    status: status(body.status),
    amount: number(body.amount),
    credits: number(body.credits),
    method: method(body.method),
    created_at: text(body.created_at),
    expires_at: text(body.expires_at),
    paid_at: typeof body.paid_at === 'string' ? body.paid_at : null,
    balance: number(body.balance),
    return_to: returnTo(body.return_to),
  };
}

/** The checkout page address the server returns, built from the session id. */
export const checkoutPath = (sessionId: string) => `/pay/${encodeURIComponent(sessionId)}`;

/** The web return or cancelled page. With the app as the return target, the app's own marker is kept in the address. */
export function resultPath(kind: 'return' | 'cancelled', sessionId: string, app: boolean): string {
  const base = `/payment/${kind === 'return' ? 'return' : 'cancelled'}?session=${encodeURIComponent(sessionId)}`;
  return app ? `${base}&return_to=app` : base;
}

/** The deep link the Resync app listens for after a payment. */
export function appLink(kind: 'return' | 'cancelled', sessionId: string): string {
  return `com.resync.app://payment/${kind === 'return' ? 'return' : 'cancelled'}?session=${encodeURIComponent(sessionId)}`;
}

/** The status to show. A pending session past its expiry time is shown as expired, even before the server is asked again. */
export function checkoutPhase(state: Pick<CheckoutState, 'status' | 'expires_at'>, nowMs: number): CheckoutStatus {
  if (state.status === 'pending' && state.expires_at && Date.parse(state.expires_at) <= nowMs) return 'expired';
  return state.status;
}

/** Whole seconds left until expiry, never negative. */
export function secondsLeft(expiresAt: string, nowMs: number): number {
  const end = Date.parse(expiresAt);
  if (Number.isNaN(end)) return 0;
  return Math.max(0, Math.floor((end - nowMs) / 1000));
}

/** mm:ss for the countdown. */
export function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

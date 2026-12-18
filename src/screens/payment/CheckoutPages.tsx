import { useEffect, useRef, useState, type ReactNode } from 'react';
import { resultReturnFor } from '../../lib/payReturn';
import './checkout.css';
import { cancelCheckout, createCheckout, getCheckout, payCheckout } from '../../services/api';
import { Logo, LOGO_HEADER_CLASS } from '../../components/AppPrimitives';
import { CONTACT_EMAIL } from '../../data/legalText';
import {
  CHECKOUT_METHODS, appLink, checkoutPath, checkoutPhase, formatCountdown, resultPath, secondsLeft,
  type CheckoutMethod, type CheckoutState,
} from '../../lib/checkout';
import { announcePayment } from '../../lib/paymentProof';
import type { Screen } from '../../lib/appTypes';

// Resync's own test checkout and the pages after it. Nothing here takes real money: the server marks a session paid when it is paid in test mode.

type Navigate = (screen: Screen, asSample?: boolean, resultId?: string) => void;
type OpenPath = (path: string) => void;

const TEST_BANNER = 'Test mode: no real money is charged.';
const POLL_MS = 2000;
const POLL_LIMIT_MS = 30_000;

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const credits = (count: number) => `${count} ${count === 1 ? 'credit' : 'credits'}`;
const amountText = (amount: number) => amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PACKAGE_NAMES: Record<number, string> = { 1: 'Quick Scan', 5: 'Starter', 20: 'Standard', 50: 'Research Team' };
const packageName = (count: number) => PACKAGE_NAMES[count] ?? 'Credits';
const METHOD_LABEL: Record<CheckoutMethod, string> = { gcash: 'GCash', maya: 'Maya', card: 'Card' };
const METHOD_TAGS: Record<CheckoutMethod, [string, string]> = { gcash: ['E-WALLET', 'INSTANT'], maya: ['E-WALLET', 'INSTANT'], card: ['VISA', 'MC · JCB'] };
/** Whether the page was opened by the app (?return_to=app). The server's own return_to is checked as well. */
const openedByApp = () => new URLSearchParams(window.location.search).get('return_to') === 'app';

function CheckoutShell({ timer, children }: { timer?: string; children: ReactNode }) {
  return (
    <main className="pay">
      <div className="pay-bar">
        <Logo header className={LOGO_HEADER_CLASS} />
        <span className="pay-secure">Secure checkout</span>
        <div className="pay-chips">
          <span className="pay-chip" role="note">{TEST_BANNER}</span>
          {timer && <span className="pay-chip is-time" aria-label={`Expires in ${timer}`}>⏱ {timer}</span>}
        </div>
      </div>
      <div className="pay-main">{children}</div>
    </main>
  );
}

function BackLinks({ onNavigate, app, kind, sessionId }: { onNavigate: Navigate; app: boolean; kind: 'return' | 'cancelled'; sessionId: string }) {
  const resultId = resultReturnFor(sessionId);   // set when the buy window was opened from a report
  return (
    <div className="pay-actions">
      {resultId && <button type="button" className="pay-button" onClick={() => onNavigate('results', false, resultId)}>Back to the result screen</button>}
      <button type="button" className="pay-button is-ghost" onClick={() => onNavigate('dashboard')}>Back to dashboard</button>
      {app && <a className="pay-button is-ghost" href={appLink(kind, sessionId)}>Back to the app</a>}
    </div>
  );
}

const FAILED_WHY: Record<'cancelled' | 'expired' | 'waiting', [string, string]> = {
  cancelled: ['Checkout cancelled', 'This checkout was cancelled. Nothing was charged.'],
  expired: ['Checkout expired', 'This checkout has expired. Nothing was charged.'],
  waiting: ['Not received yet', 'We have not received the payment yet. Your credits appear once it is verified.'],
};

/** The page for a payment that did not go through: why, what was not charged, and what to do next. */
function NotCompleted({ reason, checkout, sessionId, app, onNavigate, onOpenPath, onCheckAgain }: {
  reason: keyof typeof FAILED_WHY; checkout: CheckoutState; sessionId: string; app: boolean;
  onNavigate: Navigate; onOpenPath?: OpenPath; onCheckAgain: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [label, why] = FAILED_WHY[reason];

  // A new checkout for the same package; the method is chosen on the page it opens.
  async function startAgain() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await createCheckout(checkout.credits, app ? 'app' : 'web');
      const path = checkoutPath(next.session_id);
      if (onOpenPath) onOpenPath(path);
      else window.location.assign(path);
    } catch (cause) {
      setError(errorText(cause, 'A new checkout could not be started. Try again.'));
      setBusy(false);
    }
  }

  return (
    <section className="pay-card pay-fail">
      <div className="pay-why">
        <span>{label}</span>
        <h1>Payment didn’t go through</h1>
        <p role="status">{why}</p>
        {reason !== 'waiting' && <div className="pay-safe"><b>You weren’t charged</b>₱0.00 taken · credits still at {checkout.balance}</div>}
      </div>
      <div className="pay-next">
        <h2>What would you like to do?</h2>
        {reason !== 'waiting' && (
          <button type="button" className="pay-option" disabled={busy} onClick={() => void startAgain()}>
            <span><b>Try again</b><small>Start a new checkout for the same package. You can switch method there.</small></span><i>→</i>
          </button>
        )}
        <button type="button" className="pay-option" onClick={onCheckAgain}>
          <span><b>Already paid?</b><small>Check the payment status again</small></span><i>→</i>
        </button>
        {error && <p role="alert" className="pay-error">{error}</p>}
        <dl className="pay-facts">
          <dt>Package</dt><dd>{packageName(checkout.credits)} · {credits(checkout.credits)}</dd>
          <dt>Amount</dt><dd>₱{amountText(checkout.amount)}</dd>
        </dl>
        <div className="pay-foot">
          <button type="button" className="pay-link" onClick={() => onNavigate('dashboard')}>← Back to dashboard</button>
          {app && <a className="pay-link" href={appLink('cancelled', sessionId)}>Back to the app</a>}
          <span>Need help? <a className="pay-link" href={`mailto:${CONTACT_EMAIL}`}>Contact support</a></span>
        </div>
      </div>
    </section>
  );
}

/** /pay/<session>: the test checkout. Pay and Cancel only while the session is pending; otherwise its state is shown. */
export function PayScreen({ sessionId, onNavigate, onOpenPath }: { sessionId: string; onNavigate: Navigate; onOpenPath: OpenPath }) {
  const [appRequested] = useState(openedByApp);
  const [checkout, setCheckout] = useState<CheckoutState | null>(null);
  const [loadError, setLoadError] = useState('');
  const [method, setMethod] = useState<CheckoutMethod>('gcash');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // a second click before the first request returns does nothing
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    getCheckout(sessionId)
      .then(data => { if (live) setCheckout(data); })
      .catch(error => { if (live) setLoadError(errorText(error, 'This checkout could not be loaded. Try again.')); });
    return () => { live = false; };
  }, [sessionId]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const phase = checkout ? checkoutPhase(checkout, now) : null;

  // The clock passed the end time while the page was open: ask the server once, so the page shows what it has recorded.
  useEffect(() => {
    if (!checkout || phase !== 'expired' || checkout.status !== 'pending') return;
    let live = true;
    getCheckout(sessionId).then(data => { if (live) setCheckout(data); }).catch(() => { /* the expired state is shown anyway */ });
    return () => { live = false; };
  }, [phase, checkout, sessionId]);

  async function refresh() {
    try { setCheckout(await getCheckout(sessionId)); } catch { /* keep what is shown */ }
  }

  async function pay() {
    if (busyRef.current || !checkout) return;
    busyRef.current = true;
    setBusy(true);
    setActionError('');
    try {
      const next = await payCheckout(sessionId, method);
      setCheckout(next);
      if (next.status === 'paid') onOpenPath(resultPath('return', sessionId, appRequested || next.return_to === 'app'));
      else setActionError('This checkout is no longer open. Its status is shown below.');
    } catch (error) {
      setActionError(errorText(error, 'The payment did not go through. Nothing was charged. Try again.'));
      await refresh();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function cancel() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setActionError('');
    try {
      const next = await cancelCheckout(sessionId);
      onOpenPath(resultPath('cancelled', sessionId, appRequested || next.return_to === 'app'));
    } catch (error) {
      setActionError(errorText(error, 'The checkout could not be cancelled. Try again.'));
      await refresh();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <CheckoutShell>
        <p role="alert" className="pay-error">{loadError}</p>
        <BackLinks onNavigate={onNavigate} app={false} kind="cancelled" sessionId={sessionId} />
      </CheckoutShell>
    );
  }
  if (!checkout || !phase) {
    return <CheckoutShell><p role="status">Loading checkout…</p></CheckoutShell>;
  }

  const app = appRequested || checkout.return_to === 'app';
  const pending = phase === 'pending';

  if (phase === 'cancelled' || phase === 'expired') {
    return (
      <CheckoutShell>
        <NotCompleted reason={phase} checkout={checkout} sessionId={sessionId} app={app} onNavigate={onNavigate} onOpenPath={onOpenPath} onCheckAgain={() => void refresh()} />
      </CheckoutShell>
    );
  }

  return (
    <CheckoutShell timer={pending ? formatCountdown(secondsLeft(checkout.expires_at, now)) : undefined}>
      <section className="pay-card">
        <div className="pay-bill">
          <b>Your bill</b>
          <span>{packageName(checkout.credits)}</span>
          <span>{credits(checkout.credits)} · never expires</span>
          <span className="pay-sum">₱{amountText(checkout.amount)}</span>
          {pending && <button type="button" className="pay-link" disabled={busy} onClick={() => onNavigate('dashboard')}>Change</button>}
        </div>

        {pending ? (
          <div className="pay-cols">
            <div>
              <h1>Select a payment method</h1>
              <p className="pay-lead">Pick how you’d like to pay. Credits are added the moment it goes through.</p>
              <div className="pay-methods" role="radiogroup" aria-label="How you pay">
                {CHECKOUT_METHODS.map(option => (
                  <button key={option.id} type="button" role="radio" aria-checked={method === option.id} disabled={busy} onClick={() => setMethod(option.id)} className="pay-method">
                    <span>{option.label}</span>
                    {METHOD_TAGS[option.id].map((tag, index) => <span key={tag} className={`pay-tag ${index ? 'is-green' : ''}`}>{tag}</span>)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className={`pay-face is-${method}`}>
                <em>{METHOD_LABEL[method]}</em>
                <strong>₱{amountText(checkout.amount)}</strong>
                <ol>
                  <li>Tap Pay below</li>
                  <li>The test payment is approved here; no app opens</li>
                  <li>Your credits are added</li>
                </ol>
              </div>
              {actionError && <p role="alert" className="pay-error">{actionError}</p>}
              <div className="pay-total">
                <p>Total · credits after payment {checkout.balance} → {checkout.balance + checkout.credits}<strong>₱{amountText(checkout.amount)}</strong></p>
                <button type="button" className="pay-button is-ghost" disabled={busy} aria-disabled={busy} onClick={() => void cancel()}>Cancel</button>
                <button type="button" className="pay-button" disabled={busy} aria-disabled={busy} onClick={() => void pay()}>Pay with {METHOD_LABEL[method]}</button>
              </div>
            </div>
          </div>
        ) : (
          <div role="status" className="pay-actions">
            <p>This checkout is already paid.</p>
            <button type="button" className="pay-button" onClick={() => onOpenPath(resultPath('return', sessionId, app))}>See the result</button>
          </div>
        )}
      </section>
      <p className="pay-note">Simulated payment in test mode. No card or wallet details are needed.</p>
      {!pending && <BackLinks onNavigate={onNavigate} app={app} kind="return" sessionId={sessionId} />}
    </CheckoutShell>
  );
}

/** /payment/return?session=: polls the checkout every 2 s for up to 30 s, then says what happened. */
export function PaymentReturnScreen({ sessionId, onNavigate }: { sessionId: string; onNavigate: Navigate }) {
  const [appRequested] = useState(openedByApp);
  const [checkout, setCheckout] = useState<CheckoutState | null>(null);
  const [error, setError] = useState(sessionId ? '' : 'This page needs a checkout to show. Open it from your dashboard.');
  const [waited, setWaited] = useState(false);
  const announced = useRef(false);
  const redirected = useRef(false);
  const [round, setRound] = useState(0); // "check again" starts another round of polling
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!sessionId) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const poll = async () => {
      try {
        const next = await getCheckout(sessionId);
        if (!live) return;
        setCheckout(next);
        if (checkoutPhase(next, Date.now()) !== 'pending') return;
        if (Date.now() - started >= POLL_LIMIT_MS) { setWaited(true); return; }
        timer = setTimeout(poll, POLL_MS);
      } catch (cause) {
        if (live) setError(errorText(cause, 'We could not check this payment. Try again.'));
      }
    };
    void poll();
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [sessionId, round]);

  const phase = checkout ? checkoutPhase(checkout, Date.now()) : null;
  const app = appRequested || checkout?.return_to === 'app';
  const settled = (phase !== null && phase !== 'pending') || waited;

  useEffect(() => {
    if (checkout && phase === 'paid' && !announced.current) {
      announced.current = true;
      announcePayment(checkout.credits, checkout.amount);
    }
  }, [checkout, phase]);

  useEffect(() => {
    if (app && settled && !redirected.current) {
      redirected.current = true;
      window.location.href = appLink('return', sessionId);
    }
  }, [app, settled, sessionId]);

  const checkAgain = () => { setWaited(false); setRound(current => current + 1); };
  const copy = () => { void navigator.clipboard?.writeText(sessionId).then(() => setCopied(true)).catch(() => { /* the number stays on screen */ }); };

  if (!error && checkout && phase === 'paid') {
    return (
      <CheckoutShell>
        <div className="pay-success">
          <div className="pay-printer" aria-hidden="true" />
          <div className="pay-slot">
            <div className="pay-receipt" role="group" aria-label="Payment receipt">
              <h2>RESYNC · PAYMENT RECEIPT</h2>
              <dl>
                <dt>Date</dt><dd>{checkout.paid_at ? new Date(checkout.paid_at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</dd>
                <dt>Method</dt><dd>{checkout.method ? METHOD_LABEL[checkout.method] : '—'}</dd>
                <dt className="pay-rule" />
                <dt>{packageName(checkout.credits)}</dt><dd>₱{amountText(checkout.amount)}</dd>
                <dt>Credits</dt><dd>+{checkout.credits}</dd>
                <dt className="pay-rule" />
                <dt>TOTAL</dt><dd>₱{amountText(checkout.amount)}</dd>
                <dt>New balance</dt><dd>{credits(checkout.balance)}</dd>
              </dl>
              <p>Test mode: no real money was charged.<br />THANK YOU · HAPPY WRITING!</p>
            </div>
          </div>
          <h1>Payment successful</h1>
          <p role="status">{`Payment received: ${credits(checkout.credits)} added. New balance: ${checkout.balance}.`}</p>
          <div className="pay-ref"><span>Reference</span><code>{sessionId}</code><button type="button" className="pay-link" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button></div>
          <p className="pay-note">Keep this number. Mention it if you ever need help with this payment.</p>
          <div className="pay-actions">
            <button type="button" className="pay-button is-ghost" onClick={() => window.print()}>Download receipt</button>
            <button type="button" className="pay-button" onClick={() => onNavigate('upload')}>Run a scan</button>
          </div>
        </div>
        <BackLinks onNavigate={onNavigate} app={app} kind="return" sessionId={sessionId} />
      </CheckoutShell>
    );
  }

  if (!error && checkout && (phase === 'cancelled' || phase === 'expired' || waited)) {
    return (
      <CheckoutShell>
        <NotCompleted reason={phase === 'cancelled' || phase === 'expired' ? phase : 'waiting'} checkout={checkout} sessionId={sessionId} app={app} onNavigate={onNavigate} onCheckAgain={checkAgain} />
      </CheckoutShell>
    );
  }

  return (
    <CheckoutShell>
      <section className="pay-card" style={{ maxWidth: 520 }}>
        {error ? <p role="alert" className="pay-error">{error}</p> : <p role="status">Checking your payment…</p>}
      </section>
      <BackLinks onNavigate={onNavigate} app={app} kind="return" sessionId={sessionId} />
    </CheckoutShell>
  );
}

/** /payment/cancelled?session=: nothing was charged. */
export function PaymentCancelledScreen({ sessionId, onNavigate }: { sessionId: string; onNavigate: Navigate }) {
  const [app, setApp] = useState(openedByApp);
  const [checkout, setCheckout] = useState<CheckoutState | null>(null);
  const redirected = useRef(false);

  // The server is asked for the package shown here, and for the return target.
  useEffect(() => {
    if (!sessionId) return;
    let live = true;
    getCheckout(sessionId)
      .then(data => {
        if (!live) return;
        setCheckout(data);
        if (data.return_to === 'app') setApp(true);
      })
      .catch(() => { /* the page address alone decides */ });
    return () => { live = false; };
  }, [sessionId]);

  useEffect(() => {
    if (app && sessionId && !redirected.current) {
      redirected.current = true;
      window.location.href = appLink('cancelled', sessionId);
    }
  }, [app, sessionId]);

  if (checkout?.status === 'cancelled') {
    return (
      <CheckoutShell>
        <NotCompleted reason="cancelled" checkout={checkout} sessionId={sessionId} app={app} onNavigate={onNavigate}
          onCheckAgain={() => { void getCheckout(sessionId).then(setCheckout).catch(() => { /* keep what is shown */ }); }} />
      </CheckoutShell>
    );
  }

  return (
    <CheckoutShell>
      <section className="pay-card" style={{ maxWidth: 520 }}>
        <h1>Payment cancelled</h1>
        <p role="status">Payment cancelled. Nothing was charged.</p>
      </section>
      <BackLinks onNavigate={onNavigate} app={app} kind="cancelled" sessionId={sessionId} />
    </CheckoutShell>
  );
}

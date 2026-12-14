import { useEffect, useRef, useState, type ReactNode } from 'react';
import '../upload-flow.css';
import { cancelCheckout, getCheckout, payCheckout } from '../../services/api';
import {
  CHECKOUT_METHODS, appLink, checkoutPhase, formatCountdown, resultPath, secondsLeft,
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
const amountText = (amount: number) => amount.toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
/** Whether the page was opened by the app (?return_to=app). The server's own return_to is checked as well. */
const openedByApp = () => new URLSearchParams(window.location.search).get('return_to') === 'app';

function CheckoutShell({ banner, children }: { banner?: boolean; children: ReactNode }) {
  return (
    <main className="uf" style={{ minHeight: '100vh', background: '#f8f9ff' }}>
      <div className="uf-wrap" style={{ paddingTop: 48, paddingBottom: 48, maxWidth: 560 }}>
        {banner && (
          <p role="note" style={{ background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', borderRadius: 12, padding: '10px 14px', fontSize: 14, fontWeight: 700, margin: '0 0 20px' }}>
            {TEST_BANNER}
          </p>
        )}
        {children}
      </div>
    </main>
  );
}

function BackLinks({ onNavigate, app, kind, sessionId }: { onNavigate: Navigate; app: boolean; kind: 'return' | 'cancelled'; sessionId: string }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginTop: 16 }}>
      <button type="button" className="uf-btn" onClick={() => onNavigate('dashboard')}>Back to the dashboard</button>
      {app && <a href={appLink(kind, sessionId)} style={{ fontWeight: 700, color: '#2b25c8' }}>Back to the app</a>}
    </div>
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
      <CheckoutShell banner>
        <p role="alert" style={{ color: '#b42318', fontSize: 14 }}>{loadError}</p>
        <BackLinks onNavigate={onNavigate} app={false} kind="cancelled" sessionId={sessionId} />
      </CheckoutShell>
    );
  }
  if (!checkout || !phase) {
    return <CheckoutShell banner><p role="status" style={{ color: '#7d7b9e', fontSize: 14 }}>Loading checkout…</p></CheckoutShell>;
  }

  const app = appRequested || checkout.return_to === 'app';
  const pending = phase === 'pending';
  return (
    <CheckoutShell banner>
      <h1 className="uf-h1">Checkout</h1>
      <div className="uf-card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 16px', margin: 0, fontSize: 14 }}>
          <dt style={{ color: '#7d7b9e' }}>Package</dt><dd style={{ margin: 0, fontWeight: 700 }}>{credits(checkout.credits)}</dd>
          <dt style={{ color: '#7d7b9e' }}>Amount</dt><dd style={{ margin: 0, fontWeight: 700 }}>PHP {amountText(checkout.amount)}</dd>
          {pending && <><dt style={{ color: '#7d7b9e' }}>Expires in</dt><dd style={{ margin: 0, fontWeight: 700 }}>{formatCountdown(secondsLeft(checkout.expires_at, now))}</dd></>}
        </dl>

        {pending ? (
          <>
            <div role="radiogroup" aria-label="How you pay" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {CHECKOUT_METHODS.map(option => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={method === option.id}
                  disabled={busy}
                  onClick={() => setMethod(option.id)}
                  className={`rounded-xl border px-2 py-2 text-xs font-bold cursor-pointer transition-colors ${method === option.id ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p style={{ fontSize: 12, color: '#7d7b9e', margin: 0 }}>Simulated: choose a method to finish the test payment. No card details are asked for.</p>
            {actionError && <p role="alert" style={{ color: '#b42318', fontSize: 13, margin: 0 }}>{actionError}</p>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button type="button" className="uf-btn" disabled={busy} aria-disabled={busy} onClick={() => void pay()}>Pay PHP {amountText(checkout.amount)}</button>
              <button type="button" className="uf-btn is-ghost" disabled={busy} aria-disabled={busy} onClick={() => void cancel()}>Cancel</button>
            </div>
          </>
        ) : (
          <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
            {phase === 'paid' && <p style={{ margin: 0 }}>This checkout is already paid.</p>}
            {phase === 'cancelled' && <p style={{ margin: 0 }}>This checkout was cancelled. Nothing was charged.</p>}
            {phase === 'expired' && <p style={{ margin: 0 }}>This checkout has expired. Nothing was charged. Start a new purchase from your dashboard.</p>}
            {phase === 'paid' && (
              <div><button type="button" className="uf-btn" onClick={() => onOpenPath(resultPath('return', sessionId, app))}>See the result</button></div>
            )}
          </div>
        )}
      </div>
      <BackLinks onNavigate={onNavigate} app={app && !pending} kind={phase === 'cancelled' ? 'cancelled' : 'return'} sessionId={sessionId} />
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
  }, [sessionId]);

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

  return (
    <CheckoutShell>
      <h1 className="uf-h1">Payment</h1>
      <div className="uf-card" style={{ padding: 24, fontSize: 15 }}>
        {error && <p role="alert" style={{ color: '#b42318', margin: 0 }}>{error}</p>}
        {!error && !checkout && <p role="status" style={{ margin: 0 }}>Checking your payment…</p>}
        {checkout && phase === 'paid' && (
          <p role="status" style={{ margin: 0, fontWeight: 700 }}>
            {`Payment received: ${credits(checkout.credits)} added. New balance: ${checkout.balance}.`}
          </p>
        )}
        {checkout && phase === 'cancelled' && <p role="status" style={{ margin: 0 }}>This payment was cancelled. Nothing was charged.</p>}
        {checkout && phase === 'expired' && <p role="status" style={{ margin: 0 }}>This checkout expired before it was paid. Nothing was charged. Start a new purchase from your dashboard.</p>}
        {checkout && phase === 'pending' && !waited && <p role="status" style={{ margin: 0 }}>Checking your payment…</p>}
        {checkout && phase === 'pending' && waited && (
          <p role="status" style={{ margin: 0 }}>We have not received the payment yet. Your credits appear once it is verified. Check your dashboard in a moment.</p>
        )}
      </div>
      <BackLinks onNavigate={onNavigate} app={app} kind="return" sessionId={sessionId} />
    </CheckoutShell>
  );
}

/** /payment/cancelled?session=: nothing was charged. */
export function PaymentCancelledScreen({ sessionId, onNavigate }: { sessionId: string; onNavigate: Navigate }) {
  const [app, setApp] = useState(openedByApp);
  const redirected = useRef(false);

  // The server knows the return target too; it is asked only to decide the app return.
  useEffect(() => {
    if (!sessionId) return;
    let live = true;
    getCheckout(sessionId)
      .then(data => { if (live && data.return_to === 'app') setApp(true); })
      .catch(() => { /* the page address alone decides */ });
    return () => { live = false; };
  }, [sessionId]);

  useEffect(() => {
    if (app && sessionId && !redirected.current) {
      redirected.current = true;
      window.location.href = appLink('cancelled', sessionId);
    }
  }, [app, sessionId]);

  return (
    <CheckoutShell>
      <h1 className="uf-h1">Payment cancelled</h1>
      <div className="uf-card" style={{ padding: 24 }}>
        <p role="status" style={{ margin: 0, fontSize: 15 }}>Payment cancelled. Nothing was charged.</p>
      </div>
      <BackLinks onNavigate={onNavigate} app={app} kind="cancelled" sessionId={sessionId} />
    </CheckoutShell>
  );
}

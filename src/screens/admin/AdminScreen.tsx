import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { approvePayment, getAdminPayments, rejectPayment, type AdminPayment } from '../../services/api';
import { METHOD_LABEL } from '../../lib/paymentStatus';
import { approveEach } from '../../lib/bulkApprove';
import { ProofViewer } from '../../components/ProofViewer';
import { Logo, LOGO_HEADER_CLASS } from '../../components/AppPrimitives';
import { StatusPill } from '../dashboard/PaymentHistory';
import { ProofThumb } from './ProofThumb';
import '../upload-flow.css';
import './admin.css';

type Filter = 'pending' | 'approved' | 'rejected' | 'all';
const FILTERS: { id: Filter; label: string }[] = [{ id: 'pending', label: 'Pending' }, { id: 'approved', label: 'Approved' }, { id: 'rejected', label: 'Rejected' }, { id: 'all', label: 'All' }];

const when = (value: string | null) => {
  const date = value ? new Date(value) : null;
  return !date || Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
};
const peso = (value: number) => `₱${value.toLocaleString('en-PH')}`;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

const REFRESH_ICON = <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 4v5h-5" /></svg>;
const INBOX_ICON = <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" /></svg>;

function Fact({ label, value }: { label: string; value: string }) {
  return <div className="adm-fact"><dt>{label}</dt><dd>{value}</dd></div>;
}

function PaymentCard({ payment, busy, selected, onSelect, onApprove, onReject, onProof }: { payment: AdminPayment; busy: boolean; selected: boolean; onSelect: (checked: boolean) => void; onApprove: () => void; onReject: (reason: string) => void; onProof: () => void }) {
  const [mode, setMode] = useState<'idle' | 'approve' | 'reject'>('idle');
  const [reason, setReason] = useState('');
  const credits = plural(payment.credit_amount, 'credit');
  const pending = payment.status === 'pending';
  return (
    <article className={`adm-card is-${payment.status}${selected ? ' is-picked' : ''}`} aria-label={`Payment ${payment.reference}`}>
      <div className="adm-main">
        <div className="adm-proof">
          {payment.has_proof ? <ProofThumb paymentId={payment.pymt_txn_id} reference={payment.reference} onOpen={onProof} />
            : <div className="adm-noproof">{payment.method === 'card' ? 'Card payment: no proof file. Check it with the payment provider.' : 'No proof file.'}</div>}
        </div>
        <div className="adm-body">
          <div className="adm-row">
            <div className="adm-who-row">
              {pending && <input type="checkbox" className="adm-card-check" checked={selected} disabled={busy} onChange={event => onSelect(event.target.checked)} aria-label={`Select payment ${payment.reference}`} />}
              <div style={{ minWidth: 0 }}>
                <h2 className="adm-name">{payment.user_name}</h2>
                <div className="adm-mail">{payment.user_email ?? 'No email'}<span className="adm-ref">{payment.reference}</span></div>
              </div>
            </div>
            <StatusPill status={payment.status} />
          </div>
          <div className="adm-price"><b>{peso(payment.amount)}</b><span>{credits} · {METHOD_LABEL[payment.method]}</span></div>
          <dl className="adm-facts" style={{ margin: 0 }}>
            <Fact label="Reference no." value={payment.reference_number ?? '—'} />
            <Fact label="Paid from" value={payment.payer_name ?? '—'} />
            <Fact label="Sent" value={when(payment.submitted_at)} />
          </dl>
          {!pending && <div className="adm-decided">{payment.status === 'approved' ? 'Approved' : 'Rejected'} by <b>{payment.reviewed_by ?? 'an admin'}</b> on {when(payment.reviewed_at)}.{payment.reject_reason ? ` Reason: ${payment.reject_reason}` : ''}</div>}
          <details className="adm-audit">
            <summary>Audit trail ({payment.audit.length})</summary>
            <ol>{payment.audit.map((step, index) => <li key={index}>{when(step.at)} · {step.action} by {step.by}{step.reason ? ` · ${step.reason}` : ''}</li>)}</ol>
          </details>
        </div>
      </div>
      {pending && (
        <div className="adm-foot">
          {mode === 'idle' && (
            <div className="adm-actions">
              <button type="button" onClick={() => setMode('approve')} disabled={busy} className="adm-btn is-sm">Approve</button>
              <button type="button" onClick={() => setMode('reject')} disabled={busy} className="adm-btn is-danger is-sm">Reject</button>
            </div>
          )}
          {mode === 'approve' && (
            <div role="group" aria-label="Confirm approval" className="adm-confirm">
              <span>Add {credits} to {payment.user_name}? This can't be undone.</span>
              <button type="button" onClick={onApprove} disabled={busy} className="adm-btn is-sm">{busy ? 'Approving…' : 'Yes, approve'}</button>
              <button type="button" onClick={() => setMode('idle')} disabled={busy} className="adm-btn is-ghost is-sm">Cancel</button>
            </div>
          )}
          {mode === 'reject' && (
            <form className="adm-reject" onSubmit={event => { event.preventDefault(); if (reason.trim().length >= 3) onReject(reason.trim()); }}>
              <label htmlFor={`reason-${payment.pymt_txn_id}`}>Reason for rejecting (the person will see it)</label>
              <textarea id={`reason-${payment.pymt_txn_id}`} value={reason} onChange={event => setReason(event.target.value)} maxLength={300} rows={2} required
                placeholder="e.g. The reference number does not match any payment we received." />
              <div className="adm-actions">
                <button type="submit" disabled={busy || reason.trim().length < 3} className="adm-btn is-danger-solid is-sm">{busy ? 'Rejecting…' : 'Reject payment'}</button>
                <button type="button" onClick={() => setMode('idle')} disabled={busy} className="adm-btn is-ghost is-sm">Cancel</button>
              </div>
            </form>
          )}
        </div>
      )}
    </article>
  );
}

/** Everything an administrator account sees: payment verification and signing out. The server checks the role on every request. */
export function AdminScreen({ email, onLogout }: { email?: string; onLogout: () => void }) {
  const [filter, setFilter] = useState<Filter>('pending');
  const [items, setItems] = useState<AdminPayment[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [bulkDone, setBulkDone] = useState<number | null>(null);   // how many of the bulk approval are finished, while it runs
  const [viewing, setViewing] = useState<AdminPayment | null>(null);
  const latest = useRef(0);

  // A quiet load (the automatic one) keeps the list on screen and says nothing if it fails.
  const load = useCallback(async (quiet = false) => {
    const request = ++latest.current;
    if (!quiet) setLoading(true);
    try {
      const data = await getAdminPayments(filter);
      if (request !== latest.current) return;
      setItems(data.items);
      setPendingCount(data.pending_count);
    } catch (problem) {
      if (request === latest.current && !quiet) setMessage({ kind: 'error', text: problem instanceof Error ? problem.message : 'Could not load the payments.' });
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [filter]);

  // New submissions appear by themselves: every 15 seconds and on returning to the tab.
  useEffect(() => {
    setItems([]);
    void load();
    const refresh = () => { if (!document.hidden) void load(true); };
    const timer = setInterval(refresh, 15_000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [load]);

  const waiting = items.filter(payment => payment.status === 'pending');
  const chosen = waiting.filter(payment => selected.includes(payment.pymt_txn_id));   // only what is on screen can be approved
  const chosenCredits = chosen.reduce((sum, payment) => sum + payment.credit_amount, 0);
  const chosenAmount = chosen.reduce((sum, payment) => sum + payment.amount, 0);
  const chosenNoProof = chosen.filter(payment => !payment.has_proof).length;
  const bulkRunning = bulkDone !== null;

  function choose(ids: string[]) {
    setSelected(ids);
    setConfirmBulk(false);
  }

  async function decide(payment: AdminPayment, action: () => Promise<unknown>, done: string) {
    setBusyId(payment.pymt_txn_id);
    setMessage(null);
    try {
      await action();
      setMessage({ kind: 'ok', text: done });
    } catch (problem) {
      setMessage({ kind: 'error', text: problem instanceof Error ? problem.message : 'The decision could not be saved.' });
    } finally {
      setBusyId('');
      await load(true);
    }
  }

  async function approveChosen() {
    setMessage(null);
    setBulkDone(0);
    const result = await approveEach<AdminPayment>(chosen,payment => approvePayment(payment.pymt_txn_id), setBulkDone);
    const added = result.approved.reduce((sum, payment) => sum + payment.credit_amount, 0);
    const failures = result.failed.map(entry => `${entry.item.reference}: ${entry.reason}`).join(' ');
    setMessage(result.failed.length
      ? { kind: 'error', text: `Approved ${result.approved.length} of ${chosen.length}. Not approved: ${failures}` }
      : { kind: 'ok', text: `Approved ${plural(result.approved.length, 'payment')}: ${plural(added, 'credit')} added.` });
    setBulkDone(null);
    choose([]);
    await load(true);
  }

  return (
    <div className="adm">
      <header className="adm-top">
        <Logo header className={LOGO_HEADER_CLASS} />
        <div className="adm-who">
          <span className="adm-avatar" aria-hidden="true">{(email ?? 'A')[0].toUpperCase()}</span>
          <span className="adm-who-text"><b>Admin</b>{email && <span>{email}</span>}</span>
          <button type="button" onClick={onLogout} className="adm-out">Log out</button>
        </div>
      </header>
      <main className="adm-wrap">
        <div className="adm-hero">
          <div>
            <div className="adm-eb">Administration</div>
            <h1 className="adm-h1">Payment verification</h1>
            <p className="adm-sub">Check each payment against its proof. Credits are added only when you approve.</p>
          </div>
          <div className="adm-stats" aria-label="Waiting for review">
            <div className="adm-stat is-hot"><b>{pendingCount}</b><span>Waiting</span></div>
            {filter === 'pending' && waiting.length > 0 && <>
              <div className="adm-stat"><b>{peso(waiting.reduce((sum, payment) => sum + payment.amount, 0))}</b><span>To check</span></div>
              <div className="adm-stat"><b>{waiting.reduce((sum, payment) => sum + payment.credit_amount, 0)}</b><span>Credits</span></div>
            </>}
          </div>
        </div>

        <div className="adm-bar">
          <div role="tablist" aria-label="Payment status" className="adm-tabs">
            {FILTERS.map(option => (
              <button key={option.id} type="button" role="tab" aria-selected={filter === option.id} disabled={bulkRunning}
                onClick={() => { setFilter(option.id); setMessage(null); choose([]); }} className="adm-tab">
                {option.label}{option.id === 'pending' && pendingCount > 0 && <span className="adm-badge">{pendingCount}</span>}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => void load()} disabled={loading || bulkRunning} className={`adm-refresh${loading ? ' is-spin' : ''}`}>{REFRESH_ICON}{loading ? 'Refreshing…' : 'Refresh'}</button>
        </div>

        {waiting.length > 0 && (
          <div className="adm-bulk">
            <label className="adm-check">
              <input type="checkbox" disabled={bulkRunning} checked={chosen.length === waiting.length} onChange={event => choose(event.target.checked ? waiting.map(payment => payment.pymt_txn_id) : [])} />
              Select all ({waiting.length})
              {chosen.length > 0 && <span className="adm-bulk-sum">· {chosen.length} selected, {peso(chosenAmount)}</span>}
            </label>
            <button type="button" onClick={() => setConfirmBulk(true)} disabled={chosen.length === 0 || confirmBulk || bulkRunning || Boolean(busyId)} className="adm-btn">
              {bulkRunning ? `Approving ${Math.min(bulkDone + 1, chosen.length)} of ${chosen.length}…` : `Approve selected (${chosen.length})`}
            </button>
            {confirmBulk && chosen.length > 0 && !bulkRunning && (
              <div role="group" aria-label="Confirm bulk approval" className="adm-note is-warn">
                <span>
                  Approve {plural(chosen.length, 'payment')} ({plural(chosenCredits, 'credit')}, {peso(chosenAmount)})? This can't be undone.
                  {chosenNoProof > 0 && <b className="warn">{chosenNoProof} of them {chosenNoProof === 1 ? 'has' : 'have'} no proof file.</b>}
                </span>
                <button type="button" onClick={() => void approveChosen()} className="adm-btn is-sm">Yes, approve {chosen.length}</button>
                <button type="button" onClick={() => setConfirmBulk(false)} className="adm-btn is-ghost is-sm">Cancel</button>
              </div>
            )}
          </div>
        )}

        {message && <div role={message.kind === 'error' ? 'alert' : 'status'} className={`adm-note ${message.kind === 'ok' ? 'is-ok' : 'is-bad'}`}>{message.text}</div>}
        {loading && items.length === 0 && <div className="adm-list" aria-hidden="true"><div className="adm-skel" /><div className="adm-skel" /></div>}
        {!loading && items.length === 0 && (
          <div className="adm-empty">
            <span className="adm-empty-ico">{INBOX_ICON}</span>
            <b>{filter === 'pending' ? 'No payments are waiting.' : 'Nothing to show.'}</b>
            <span>{filter === 'pending' ? 'New proofs show up here by themselves.' : 'Payments you decide on will be listed here.'}</span>
          </div>
        )}
        <div className="adm-list">
          {items.map(payment => (
            <Fragment key={`${payment.pymt_txn_id}-${payment.status}`}><PaymentCard payment={payment} busy={bulkRunning || busyId === payment.pymt_txn_id} onProof={() => setViewing(payment)}
              selected={selected.includes(payment.pymt_txn_id)}
              onSelect={checked => choose(checked ? [...selected, payment.pymt_txn_id] : selected.filter(id => id !== payment.pymt_txn_id))}
              onApprove={() => void decide(payment, () => approvePayment(payment.pymt_txn_id), `Approved ${payment.reference}: ${plural(payment.credit_amount, 'credit')} added to ${payment.user_name}.`)}
              onReject={reason => void decide(payment, () => rejectPayment(payment.pymt_txn_id, reason), `Rejected ${payment.reference}. No credits were added.`)} /></Fragment>
          ))}
        </div>
      </main>
      {viewing && <ProofViewer paymentId={viewing.pymt_txn_id} admin title={`Proof for ${viewing.reference} · ${peso(viewing.amount)}`} onClose={() => setViewing(null)} />}
    </div>
  );
}

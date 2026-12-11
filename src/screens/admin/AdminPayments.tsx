import { Fragment, useEffect, useState, type FormEvent } from 'react';
import {
  confirmAdminPayment, getAdminPayments, rejectAdminPayment, viewAdminReceipt,
  type AdminPayment, type AdminPaymentsPage,
} from '../../services/api';
import {
  AUDIT_WORDS, NO_FILTERS, REVIEW_WORDS, STATUS_WORDS, formatAmount, formatWhen, methodWord, paymentsQuery,
  rejectReasonProblem, reviewWord, statusWord, type PaymentFilters,
} from '../../lib/paymentReview';

const PAGE_SIZE = 50;
const cell = { padding: '10px 10px', verticalAlign: 'top' as const };
const smallButton = 'uf-btn is-ghost is-sm';
const dangerButton = { background: '#b42318', boxShadow: 'none' };

type Notice = { kind: 'ok' | 'error'; text: string } | null;

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const credits = (count: number) => `${count} ${count === 1 ? 'credit' : 'credits'}`;

/** The transactions table: filters, paging, details with the audit list, and the actions on unreviewed purchases. */
export function AdminPayments({ reloadKey, onChanged }: { reloadKey: number; onChanged: () => void }) {
  const [draft, setDraft] = useState<PaymentFilters>(NO_FILTERS);
  const [applied, setApplied] = useState<PaymentFilters>(NO_FILTERS);
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<AdminPaymentsPage | null>(null);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getAdminPayments(paymentsQuery(applied, offset, PAGE_SIZE))
      .then(data => { if (live) { setPage(data); setLoadError(''); } })
      .catch(error => { if (live) setLoadError(errorText(error, 'The transactions could not be loaded. Try again.')); });
    return () => { live = false; };
  }, [applied, offset, reloadKey]);

  function applyFilters(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    setOffset(0);
    setApplied(draft);
  }

  function clearFilters() {
    setNotice(null);
    setDraft(NO_FILTERS);
    setOffset(0);
    setApplied(NO_FILTERS);
  }

  async function confirm(payment: AdminPayment) {
    setBusyId(payment.pymt_txn_id);
    setNotice(null);
    try {
      const result = await confirmAdminPayment(payment.pymt_txn_id);
      setNotice({ kind: 'ok', text: result.changed ? `Confirmed ${payment.reference_number}. No credits were added.` : 'That payment was already confirmed.' });
      onChanged();
    } catch (error) {
      setNotice({ kind: 'error', text: errorText(error, 'The payment could not be confirmed. Try again.') });
    } finally {
      setBusyId(null);
    }
  }

  async function openReceipt(payment: AdminPayment) {
    setNotice(null);
    try {
      await viewAdminReceipt(payment.pymt_txn_id);
    } catch (error) {
      setNotice({ kind: 'error', text: errorText(error, 'The receipt could not be opened.') });
    }
  }

  const total = page?.total ?? 0;
  const first = page && total > 0 ? offset + 1 : 0;
  const last = Math.min(offset + PAGE_SIZE, total);
  const columns = 10;

  return (
    <section aria-labelledby="admin-transactions-title" style={{ background: '#fff', border: '1px solid #e7e6f7', borderRadius: 16, padding: '22px 24px' }}>
      <h2 id="admin-transactions-title" style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>All transactions</h2>

      <form onSubmit={applyFilters} aria-label="Filter transactions" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', margin: '16px 0' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label htmlFor="admin-filter-status" style={{ fontSize: 12, fontWeight: 700, color: '#6b6890' }}>Status</label>
          <select id="admin-filter-status" value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })} style={{ height: 36, borderRadius: 10, border: '1px solid #dad8f2', padding: '0 8px' }}>
            <option value="all">All statuses</option>
            {Object.keys(STATUS_WORDS).map(key => <option key={key} value={key}>{STATUS_WORDS[key]}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label htmlFor="admin-filter-review" style={{ fontSize: 12, fontWeight: 700, color: '#6b6890' }}>Review</label>
          <select id="admin-filter-review" value={draft.reviewState} onChange={e => setDraft({ ...draft, reviewState: e.target.value })} style={{ height: 36, borderRadius: 10, border: '1px solid #dad8f2', padding: '0 8px' }}>
            <option value="">Any review state</option>
            {Object.keys(REVIEW_WORDS).map(key => <option key={key} value={key}>{REVIEW_WORDS[key]}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label htmlFor="admin-filter-from" style={{ fontSize: 12, fontWeight: 700, color: '#6b6890' }}>From (Philippine date)</label>
          <input id="admin-filter-from" type="date" value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })} style={{ height: 36, borderRadius: 10, border: '1px solid #dad8f2', padding: '0 8px' }} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label htmlFor="admin-filter-to" style={{ fontSize: 12, fontWeight: 700, color: '#6b6890' }}>To (Philippine date)</label>
          <input id="admin-filter-to" type="date" value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })} style={{ height: 36, borderRadius: 10, border: '1px solid #dad8f2', padding: '0 8px' }} />
        </div>
        <button type="submit" className="uf-btn is-sm">Apply filters</button>
        <button type="button" onClick={clearFilters} className="uf-btn is-ghost is-sm">Clear</button>
      </form>

      {notice && <p role={notice.kind === 'error' ? 'alert' : 'status'} style={{ fontSize: 14, fontWeight: 600, color: notice.kind === 'error' ? '#b42318' : '#067647', margin: '0 0 12px' }}>{notice.text}</p>}
      {loadError && <p role="alert" style={{ color: '#b42318', fontSize: 14 }}>{loadError}</p>}
      {!page && !loadError && <p role="status" style={{ color: '#7d7b9e', fontSize: 14 }}>Loading transactions…</p>}

      {page && page.items.length === 0 && <p style={{ color: '#7d7b9e', fontSize: 14, padding: '16px 0' }}>No transactions match these filters.</p>}

      {page && page.items.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <caption className="sr-only">Credit purchases, newest first</caption>
            <thead>
              <tr style={{ textAlign: 'left', color: '#6b6890', fontSize: 12, borderBottom: '1px solid #e7e6f7' }}>
                <th scope="col" style={cell}>Student</th>
                <th scope="col" style={cell}>Date</th>
                <th scope="col" style={cell}>Credits</th>
                <th scope="col" style={cell}>Amount</th>
                <th scope="col" style={cell}>Method</th>
                <th scope="col" style={cell}>Reference</th>
                <th scope="col" style={cell}>Status</th>
                <th scope="col" style={cell}>Review</th>
                <th scope="col" style={cell}>Reviewer</th>
                <th scope="col" style={cell}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {page.items.map(payment => {
                const unreviewed = payment.review_state === 'unreviewed';
                const id = payment.pymt_txn_id;
                return (
                  <Fragment key={id}>
                    <PaymentRows payment={payment} unreviewed={unreviewed} columns={columns}
                      open={openId === id} rejecting={rejectingId === id} busy={busyId === id}
                      onToggleDetails={() => setOpenId(openId === id ? null : id)}
                      onConfirm={() => void confirm(payment)}
                      onStartReject={() => { setNotice(null); setRejectingId(id); }}
                      onCancelReject={() => setRejectingId(null)}
                      onViewReceipt={() => void openReceipt(payment)}
                      onRejected={text => { setRejectingId(null); setNotice({ kind: 'ok', text }); onChanged(); }} />
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {page && (
        <nav aria-label="Pages of transactions" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginTop: 16, fontSize: 13, color: '#6b6890' }}>
          <p style={{ margin: 0 }}>Showing {first}–{last} of {total.toLocaleString('en-PH')}</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className={smallButton} disabled={offset === 0} onClick={() => { setNotice(null); setOffset(Math.max(0, offset - PAGE_SIZE)); }}>Previous</button>
            <button type="button" className={smallButton} disabled={offset + PAGE_SIZE >= total} onClick={() => { setNotice(null); setOffset(offset + PAGE_SIZE); }}>Next</button>
          </div>
        </nav>
      )}
    </section>
  );
}

function PaymentRows({ payment, unreviewed, columns, open, rejecting, busy, onToggleDetails, onConfirm, onStartReject, onCancelReject, onViewReceipt, onRejected }: {
  payment: AdminPayment; unreviewed: boolean; columns: number; open: boolean; rejecting: boolean; busy: boolean;
  onToggleDetails: () => void; onConfirm: () => void; onStartReject: () => void; onCancelReject: () => void; onViewReceipt: () => void; onRejected: (text: string) => void;
}) {
  const reference = payment.reference_number || payment.pymt_txn_id;
  return (
    <>
      <tr style={{ borderTop: '1px solid #eeedfb', background: unreviewed ? '#fffbeb' : undefined }}>
        <td style={cell}>
          <b>{payment.user_name || '—'}</b>
          <span style={{ display: 'block', color: '#7d7b9e', fontSize: 12 }}>{payment.user_email}</span>
        </td>
        <td style={{ ...cell, whiteSpace: 'nowrap' }}>{formatWhen(payment.submitted_at)}</td>
        <td style={cell}>{payment.credit_amount}</td>
        <td style={{ ...cell, whiteSpace: 'nowrap' }}>{formatAmount(payment.amount)}</td>
        <td style={cell}>{methodWord(payment.method)}</td>
        <td style={{ ...cell, fontFamily: 'monospace' }}>{payment.reference_number || '—'}</td>
        <td style={cell}>{statusWord(payment.status)}</td>
        <td style={cell}><b>{reviewWord(payment.review_state)}</b></td>
        <td style={cell}>{payment.reviewed_by || '—'}</td>
        <td style={{ ...cell, whiteSpace: 'nowrap' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {payment.has_proof && <button type="button" className={smallButton} onClick={onViewReceipt}>View receipt<span className="sr-only"> for {reference}</span></button>}
            {unreviewed && !rejecting && (
              <>
                <button type="button" className="uf-btn is-sm" disabled={busy} onClick={onConfirm}>Confirm<span className="sr-only"> {reference}</span></button>
                <button type="button" className="uf-btn is-sm" style={dangerButton} disabled={busy} onClick={onStartReject}>Reject<span className="sr-only"> {reference}</span></button>
              </>
            )}
            <button type="button" className={smallButton} aria-expanded={open} onClick={onToggleDetails}>Details<span className="sr-only"> for {reference}</span></button>
          </div>
        </td>
      </tr>
      {rejecting && (
        <tr>
          <td colSpan={columns} style={{ padding: '0 10px 12px' }}>
            <RejectForm payment={payment} onCancel={onCancelReject} onRejected={onRejected} />
          </td>
        </tr>
      )}
      {open && (
        <tr>
          <td colSpan={columns} style={{ padding: '0 10px 14px' }}>
            <PaymentDetails payment={payment} />
          </td>
        </tr>
      )}
    </>
  );
}

function RejectForm({ payment, onCancel, onRejected }: { payment: AdminPayment; onCancel: () => void; onRejected: (text: string) => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const fieldId = `reject-reason-${payment.pymt_txn_id}`;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = rejectReasonProblem(reason);
    if (problem) { setError(problem); return; }
    setSending(true);
    setError('');
    try {
      const result = await rejectAdminPayment(payment.pymt_txn_id, reason.trim());
      // On success the row closes, so this form does not update its state again.
      onRejected(result.changed
        ? `Rejected ${payment.reference_number || payment.pymt_txn_id}. ${credits(result.credits_taken_back)} taken back. New balance: ${result.balance}.`
        : 'That payment was already rejected.');
    } catch (cause) {
      setError(errorText(cause, 'The payment could not be rejected. Try again.'));
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} aria-label={`Reject ${payment.reference_number || 'payment'}`} style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 560, background: '#fef3f2', border: '1px solid #fecdca', borderRadius: 12, padding: 14 }}>
      <label htmlFor={fieldId} style={{ fontSize: 13, fontWeight: 700, color: '#912018' }}>Reason for rejecting (3 to 500 characters)</label>
      <textarea id={fieldId} value={reason} onChange={e => setReason(e.target.value)} rows={3} maxLength={500} aria-invalid={error ? true : undefined}
        aria-describedby={`${fieldId}-help`} style={{ borderRadius: 10, border: '1px solid #d0d5dd', padding: 8, fontSize: 14 }} />
      <p id={`${fieldId}-help`} style={{ fontSize: 12, color: '#6b6890', margin: 0 }}>
        The student sees this reason. The unused credits of this purchase are taken back; credits already used are not.
      </p>
      {error && <p role="alert" style={{ color: '#b42318', fontSize: 13, margin: 0 }}>{error}</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" className="uf-btn is-sm" style={dangerButton} disabled={sending}>{sending ? 'Rejecting…' : 'Reject payment'}</button>
        <button type="button" className={smallButton} onClick={onCancel} disabled={sending}>Cancel</button>
      </div>
    </form>
  );
}

function PaymentDetails({ payment }: { payment: AdminPayment }) {
  const rows: [string, string | null | undefined][] = [
    ['Purchase ID', payment.pymt_txn_id],
    ['Checkout reference', payment.reference],
    ['Reference number', payment.reference_number],
    ['Name on the account', payment.payer_name],
    ['Submitted', formatWhen(payment.submitted_at)],
    ['Reviewed', payment.reviewed_at ? formatWhen(payment.reviewed_at) : null],
    ['Reviewed by', payment.reviewed_by],
    ['Reject reason', payment.reject_reason],
    ['Credits taken back', payment.status === 'rejected' ? String(payment.credits_taken_back) : null],
  ];
  return (
    <div style={{ background: '#f8f9ff', borderRadius: 12, padding: 14, fontSize: 13 }}>
      <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px 16px', margin: 0 }}>
        {rows.filter(([, value]) => value).map(([label, value]) => (
          <div key={label}><dt style={{ color: '#7d7b9e', fontSize: 12 }}>{label}</dt><dd style={{ margin: 0, wordBreak: 'break-all' }}>{value}</dd></div>
        ))}
      </dl>
      <h3 style={{ fontSize: 13, fontWeight: 800, margin: '14px 0 6px' }}>History</h3>
      {payment.audit.length === 0 ? <p style={{ margin: 0, color: '#7d7b9e' }}>No history yet.</p> : (
        <ol style={{ margin: 0, paddingLeft: 18 }}>
          {payment.audit.map((entry, index) => (
            <li key={`${entry.at}-${index}`} style={{ marginBottom: 4 }}>
              <b>{AUDIT_WORDS[entry.action] ?? entry.action}</b> · {formatWhen(entry.at)} · {entry.by || 'system'}
              {entry.reason && <> · reason: {entry.reason}</>}
              {entry.credits_taken_back != null && entry.credits_taken_back > 0 && <> · {credits(entry.credits_taken_back)} taken back</>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

import { Fragment, useEffect, useState } from 'react';
import { getAdminPayments, viewAdminReceipt, type AdminPayment, type AdminPaymentsPage } from '../../services/api';
import {
  AUDIT_WORDS, GATEWAY_WORDS, NO_FILTERS, formatAmount, formatWhen, isSimulated, methodWord,
  paymentsQuery, providerWord, reviewWord, rowStatusWord, type PaymentFilters,
} from '../../lib/paymentReview';

const PAGE_SIZE = 50;
const EXPORT_PAGE = 200;
const PACKAGE_NAMES: Record<number, string> = { 1: 'Quick Scan', 5: 'Starter', 20: 'Standard', 50: 'Research Team' };
const TABS: { id: string; label: string; filters: Partial<PaymentFilters> }[] = [
  { id: 'all', label: 'All', filters: {} },
  { id: 'paid', label: 'Paid', filters: { gatewayStatus: 'paid' } },
  { id: 'cancelled', label: 'Cancelled', filters: { gatewayStatus: 'cancelled' } },
  { id: 'receipts', label: 'Old receipts', filters: { source: 'receipt' } },
];

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const credits = (count: number) => `${count} ${count === 1 ? 'credit' : 'credits'}`;
const referenceOf = (payment: AdminPayment) => payment.reference || payment.reference_number || payment.pymt_txn_id;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase() || '?';

/** One CSV cell. A leading =, +, - or @ is quoted off, so a spreadsheet never runs a name as a formula. */
export const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

/** The transactions table, monitoring only: filters, paging, details with the history, export, and old receipts to view. Nothing here changes a purchase. */
export function AdminPayments() {
  const [tab, setTab] = useState('all');
  const [filters, setFilters] = useState<PaymentFilters>(NO_FILTERS);
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<AdminPaymentsPage | null>(null);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let live = true;
    getAdminPayments(paymentsQuery(filters, offset, PAGE_SIZE))
      .then(data => { if (live) { setPage(data); setLoadError(''); } })
      .catch(error => { if (live) setLoadError(errorText(error, 'The transactions could not be loaded. Try again.')); });
    return () => { live = false; };
  }, [filters, offset]);

  // The search runs shortly after typing stops.
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters(current => ((current.q ?? '') === search ? current : { ...current, q: search }));
      setOffset(0);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  function change(next: Partial<PaymentFilters>) {
    setNotice('');
    setOffset(0);
    setFilters(current => ({ ...current, ...next }));
  }

  function chooseTab(id: string) {
    setTab(id);
    change({ gatewayStatus: '', source: '', ...TABS.find(item => item.id === id)?.filters });
  }

  async function openReceipt(payment: AdminPayment) {
    setNotice('');
    try {
      await viewAdminReceipt(payment.pymt_txn_id);
    } catch (error) {
      setNotice(errorText(error, 'The receipt could not be opened.'));
    }
  }

  /** Every row matching the current filters, as a file saved on this computer. */
  async function exportCsv() {
    setNotice('');
    setExporting(true);
    try {
      const rows: AdminPayment[] = [];
      for (let from = 0; ; from += EXPORT_PAGE) {
        const data = await getAdminPayments(paymentsQuery(filters, from, EXPORT_PAGE));
        rows.push(...data.items);
        if (!data.items.length || rows.length >= data.total) break;
      }
      const lines = [['Student', 'Email', 'Date', 'Credits', 'Amount (PHP)', 'Method', 'Source', 'Status', 'Reference'],
        ...rows.map(p => [p.user_name, p.user_email, formatWhen(p.submitted_at), p.credit_amount, p.amount.toFixed(2), methodWord(p.method), providerWord(p.provider), rowStatusWord(p), referenceOf(p)])];
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob(['﻿' + lines.map(line => line.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv' }));
      link.download = 'resync-transactions.csv';
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) {
      setNotice(errorText(error, 'The export did not finish. Try again.'));
    } finally {
      setExporting(false);
    }
  }

  const total = page?.total ?? 0;
  const first = page && total > 0 ? offset + 1 : 0;
  const last = Math.min(offset + PAGE_SIZE, total);

  return (
    <section className="tx-table-card" aria-label="All transactions">
      <div className="tx-toolbar">
        <div className="tx-tabs" role="group" aria-label="Which transactions">
          {TABS.map(item => <button key={item.id} type="button" aria-pressed={tab === item.id} onClick={() => chooseTab(item.id)}>{item.label}</button>)}
        </div>
        <input type="search" className="tx-search" aria-label="Search name, email or reference" placeholder="Search name, email or reference" value={search} onChange={e => setSearch(e.target.value)} />
        <select aria-label="Payment method" value={filters.method ?? ''} onChange={e => change({ method: e.target.value })}>
          <option value="">Any method</option>
          <option value="gcash">GCash</option>
          <option value="maya">Maya</option>
          <option value="card">Card</option>
        </select>
        <label className="tx-date">From<input type="date" value={filters.from} onChange={e => change({ from: e.target.value })} /></label>
        <label className="tx-date">To<input type="date" value={filters.to} onChange={e => change({ to: e.target.value })} /></label>
        <span className="tx-count">{total.toLocaleString('en-PH')} {total === 1 ? 'result' : 'results'}</span>
        <button type="button" className="tx-button" disabled={exporting || !total} onClick={() => void exportCsv()}>{exporting ? 'Exporting…' : 'Export CSV'}</button>
      </div>

      {notice && <p role="alert" className="tx-error">{notice}</p>}
      {loadError && <p role="alert" className="tx-error">{loadError}</p>}
      {!page && !loadError && <p role="status" className="tx-muted">Loading transactions…</p>}
      {page && page.items.length === 0 && <p className="tx-muted">No transactions match these filters.</p>}

      {page && page.items.length > 0 && (
        <div className="tx-scroll">
          <table>
            <caption className="sr-only">Credit purchases, newest first</caption>
            <thead>
              <tr>{['Student', 'Date', 'Package', 'Amount', 'Method', 'Source', 'Status', 'Reference'].map(name => <th key={name} scope="col">{name}</th>)}<th scope="col"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {page.items.map(payment => {
                const id = payment.pymt_txn_id;
                return (
                  <Fragment key={id}>
                    <PaymentRow payment={payment} open={openId === id} onToggle={() => setOpenId(openId === id ? null : id)} onViewReceipt={() => void openReceipt(payment)} />
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {page && (
        <nav className="tx-pages" aria-label="Pages of transactions">
          <p>Showing {first}–{last} of {total.toLocaleString('en-PH')}</p>
          <div>
            <button type="button" className="tx-button" disabled={offset === 0} onClick={() => { setNotice(''); setOffset(Math.max(0, offset - PAGE_SIZE)); }}>Previous</button>
            <button type="button" className="tx-button" disabled={offset + PAGE_SIZE >= total} onClick={() => { setNotice(''); setOffset(offset + PAGE_SIZE); }}>Next</button>
          </div>
        </nav>
      )}
    </section>
  );
}

function PaymentRow({ payment, open, onToggle, onViewReceipt }: { payment: AdminPayment; open: boolean; onToggle: () => void; onViewReceipt: () => void }) {
  const status = rowStatusWord(payment);
  const simulated = isSimulated(payment);
  return (
    <>
      <tr className={open ? 'is-open' : undefined}>
        <td>
          <span className="tx-avatar" aria-hidden="true">{initials(payment.user_name)}</span>
          <span><b>{payment.user_name || '—'}</b><small>{payment.user_email}</small></span>
        </td>
        <td>{formatWhen(payment.submitted_at)}</td>
        <td><b>{credits(payment.credit_amount)}</b><small>{PACKAGE_NAMES[payment.credit_amount] ?? ''}</small></td>
        <td><b>{formatAmount(payment.amount)}</b></td>
        <td>{methodWord(payment.method)}</td>
        <td>{simulated ? 'Checkout' : <>GCash receipt<small>History</small></>}</td>
        <td><span className={`tx-pill is-${status.toLowerCase().replace(/[^a-z]+/g, '-')}`}>{status}</span></td>
        <td className="tx-ref">{referenceOf(payment)}</td>
        <td>
          <button type="button" className="tx-more" aria-expanded={open} onClick={onToggle}>{open ? '⌄' : '›'}<span className="sr-only">Details for {referenceOf(payment)}</span></button>
        </td>
      </tr>
      {open && (
        <tr className="tx-detail">
          <td colSpan={9}><PaymentDetails payment={payment} onViewReceipt={onViewReceipt} /></td>
        </tr>
      )}
    </>
  );
}

function PaymentDetails({ payment, onViewReceipt }: { payment: AdminPayment; onViewReceipt: () => void }) {
  const simulated = isSimulated(payment);
  const rows: [string, string | null | undefined][] = [
    ['Purchase ID', payment.pymt_txn_id],
    ['Provider', providerWord(payment.provider)],
    ['Checkout session', payment.session_id],
    ['Checkout status', simulated ? (payment.gateway_status ? GATEWAY_WORDS[payment.gateway_status] ?? payment.gateway_status : null) : null],
    ['Paid', payment.paid_at ? formatWhen(payment.paid_at) : null],
    ['Reference number', payment.reference_number],
    ['Name on the account', payment.payer_name],
    ['Receipt review', simulated ? null : reviewWord(payment.review_state)],
    ['Reviewed', payment.reviewed_at ? formatWhen(payment.reviewed_at) : null],
    ['Reviewed by', payment.reviewed_by],
    ['Reject reason', payment.reject_reason],
    ['Credits taken back', payment.status === 'rejected' ? String(payment.credits_taken_back) : null],
  ];
  return (
    <div className="tx-details">
      <dl>{rows.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {payment.has_proof && <button type="button" className="tx-button" onClick={onViewReceipt}>View receipt</button>}
      <h3>History</h3>
      {payment.audit.length === 0 ? <p className="tx-muted">No history yet.</p> : (
        <ol>
          {payment.audit.map((entry, index) => (
            <li key={`${entry.at}-${index}`}>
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

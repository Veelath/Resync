import type { AdminOverview } from '../../services/api';
import { GATEWAY_WORDS, STATUS_WORDS, formatAmount } from '../../lib/paymentReview';

const number = (value: number) => value.toLocaleString('en-PH');
const plural = (count: number, word: string) => `${number(count)} ${count === 1 ? word : `${word}s`}`;

function Stat({ tone, icon, label, value, note }: { tone: string; icon: string; label: string; value: string; note: string }) {
  return (
    <section className="tx-stat" aria-label={label}>
      <h3><span className={`tx-icon is-${tone}`} aria-hidden="true">{icon}</span>{label}</h3>
      <p className="tx-value">{value}</p>
      <p className="tx-note">{note}</p>
    </section>
  );
}

function Counts({ title, tag, note, counts, words, keys }: { title: string; tag: string; note?: string; counts: Record<string, number>; words: Record<string, string>; keys: string[] }) {
  return (
    <section className="tx-strip" aria-label={title}>
      <header><h3>{title}</h3><span>{tag}</span></header>
      <dl>
        {keys.map(key => (
          <div key={key} className={`is-${key}`}><dt>{words[key]}</dt><dd>{number(counts[key] ?? 0)}</dd></div>
        ))}
      </dl>
      {note && <p className="tx-note">{note}</p>}
    </section>
  );
}

/** The totals for the whole table, for today (Philippine date), and by status. Monitoring only: nothing here asks for an action. */
export function AdminOverviewCards({ overview, error }: { overview: AdminOverview | null; error: string }) {
  if (error) return <p role="alert" className="tx-error">{error}</p>;
  if (!overview) return <p role="status" className="tx-muted">Loading totals…</p>;
  const gateway = overview.by_gateway_status ?? {};
  const checkouts = Object.keys(GATEWAY_WORDS).reduce((sum, key) => sum + (gateway[key] ?? 0), 0);
  const paid = gateway.paid ?? 0;
  const { all_time: all, today } = overview;
  return (
    <>
      <div className="tx-stats">
        <Stat tone="indigo" icon="₱" label="Total revenue · all time" value={formatAmount(all.amount)} note={plural(all.count, 'transaction')} />
        <Stat tone="green" icon="◎" label="Credits sold" value={number(all.credits)} note="Across all packages" />
        <Stat tone="orange" icon="☀" label={`Today, ${overview.philippine_date}`} value={formatAmount(today.amount)} note={`${plural(today.count, 'transaction')} · ${plural(today.credits, 'credit')}`} />
        <Stat tone="blue" icon="✓" label="Checkout success" value={checkouts ? `${Math.round((paid / checkouts) * 100)}%` : '—'} note={checkouts ? `${number(paid)} of ${plural(checkouts, 'checkout')} paid` : 'No checkouts yet'} />
      </div>
      <div className="tx-strips">
        <Counts title="Checkout" tag={plural(checkouts, 'checkout')} counts={gateway} words={GATEWAY_WORDS} keys={['paid', 'cancelled', 'pending', 'expired']} />
        <Counts title="Old GCash receipts" tag="History only" note="From before checkout. Kept for records." counts={overview.by_status} words={STATUS_WORDS} keys={['approved', 'failed', 'rejected', 'pending']} />
      </div>
    </>
  );
}

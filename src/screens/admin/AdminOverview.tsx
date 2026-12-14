import type { AdminOverview, AdminTotals } from '../../services/api';
import { GATEWAY_WORDS, REVIEW_WORDS, STATUS_WORDS, formatAmount } from '../../lib/paymentReview';

const card = { background: '#fff', border: '1px solid #e7e6f7', borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column' as const, gap: 10 };

function TotalsCard({ title, totals }: { title: string; totals: AdminTotals }) {
  return (
    <section style={card} aria-label={title}>
      <h3 style={{ fontSize: 13, fontWeight: 700, color: '#6b6890', margin: 0 }}>{title}</h3>
      <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px', margin: 0, fontSize: 14 }}>
        <dt style={{ color: '#7d7b9e' }}>Transactions</dt><dd style={{ margin: 0, fontWeight: 700 }}>{totals.count.toLocaleString('en-PH')}</dd>
        <dt style={{ color: '#7d7b9e' }}>Credits bought</dt><dd style={{ margin: 0, fontWeight: 700 }}>{totals.credits.toLocaleString('en-PH')}</dd>
        <dt style={{ color: '#7d7b9e' }}>Amount</dt><dd style={{ margin: 0, fontWeight: 700 }}>{formatAmount(totals.amount)}</dd>
      </dl>
    </section>
  );
}

function CountsCard({ title, counts, words }: { title: string; counts: Record<string, number>; words: Record<string, string> }) {
  return (
    <section style={card} aria-label={title}>
      <h3 style={{ fontSize: 13, fontWeight: 700, color: '#6b6890', margin: 0 }}>{title}</h3>
      <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px', margin: 0, fontSize: 14 }}>
        {Object.keys(words).map(key => (
          <div key={key} style={{ display: 'contents' }}>
            <dt style={{ color: '#7d7b9e' }}>{words[key]}</dt>
            <dd style={{ margin: 0, fontWeight: 700 }}>{(counts[key] ?? 0).toLocaleString('en-PH')}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The totals for the whole table, for today (Philippine date), and by status. Monitoring only: nothing here asks for an action. */
export function AdminOverviewCards({ overview, error }: { overview: AdminOverview | null; error: string }) {
  if (error) return <p role="alert" style={{ color: '#b42318', fontSize: 14 }}>{error}</p>;
  if (!overview) return <p role="status" style={{ color: '#7d7b9e', fontSize: 14 }}>Loading totals…</p>;
  const unreviewed = overview.unreviewed_count;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, margin: '20px 0 28px' }}>
      <section aria-label="Old receipts awaiting review" style={card}>
        <h3 style={{ fontSize: 13, fontWeight: 700, color: '#6b6890', margin: 0 }}>Old receipts awaiting review</h3>
        <p style={{ fontSize: 40, fontWeight: 800, margin: 0, lineHeight: 1, color: '#1f1d4d' }}>{unreviewed.toLocaleString('en-PH')}</p>
        <p style={{ fontSize: 13, color: '#6b6890', margin: 0 }}>GCash receipts from before the simulated checkout. History only; nothing is changed here.</p>
      </section>
      <TotalsCard title="All time" totals={overview.all_time} />
      <TotalsCard title={`Today, ${overview.philippine_date} (Philippine time)`} totals={overview.today} />
      <CountsCard title="By checkout status" counts={overview.by_gateway_status ?? {}} words={GATEWAY_WORDS} />
      <CountsCard title="By receipt status" counts={overview.by_status} words={STATUS_WORDS} />
      <CountsCard title="By review" counts={overview.by_review_state} words={REVIEW_WORDS} />
    </div>
  );
}

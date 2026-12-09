import { useState } from 'react';
import type { PaymentRequest } from '../../services/api';
import { METHOD_LABEL, PAYMENT_STATUS } from '../../lib/paymentStatus';
import { ProofViewer } from '../../components/ProofViewer';

export function StatusPill({ status }: { status: PaymentRequest['status'] }) {
  const style = PAYMENT_STATUS[status] ?? PAYMENT_STATUS.pending;
  return <span className="uf-pill" style={{ color: style.color, background: style.background }}>{style.label}</span>;
}

const when = (value: string | null) => {
  const date = value ? new Date(value) : null;
  return !date || Number.isNaN(date.getTime()) ? '' : date.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
};

/** The person's own payments and where each one stands, on Usage & credits. */
export function PaymentHistory({ payments }: { payments: PaymentRequest[] }) {
  const [viewing, setViewing] = useState<PaymentRequest | null>(null);
  const waiting = payments.filter(p => p.status === 'pending').length;
  return (
    <div className="uf-card" style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <b style={{ fontSize: 16 }}>Payment verification</b>
        <span className="uf-pill">{waiting ? `${waiting} waiting` : `${payments.length} ${payments.length === 1 ? 'payment' : 'payments'}`}</span>
      </div>
      {payments.length === 0 ? (
        <div style={{ padding: '22px 0 12px', textAlign: 'center', color: '#7d7b9e', fontSize: 14 }}>No payments yet. Each one is checked before its credits are added.</div>
      ) : (
        <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
          {payments.slice(0, 10).map(payment => (
            <li key={payment.pymt_txn_id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, padding: '12px 0', borderTop: '1px solid #eeedfb', fontSize: 14, flexWrap: 'wrap' }}>
              <span style={{ minWidth: 0 }}>
                {payment.credit_amount} {payment.credit_amount === 1 ? 'credit' : 'credits'} · ₱{payment.amount.toLocaleString('en-PH')} · {METHOD_LABEL[payment.method]}
                <span style={{ display: 'block', fontSize: 12, color: '#7d7b9e' }}>{payment.reference} · sent {when(payment.submitted_at)}{payment.reviewed_at ? ` · checked ${when(payment.reviewed_at)}` : ''}</span>
                {payment.status === 'rejected' && payment.reject_reason && <span style={{ display: 'block', fontSize: 12.5, color: '#b42318' }}>Reason: {payment.reject_reason}</span>}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {payment.has_proof && <button type="button" onClick={() => setViewing(payment)} style={{ fontSize: 12.5, fontWeight: 700, color: '#2b25c8' }} className="cursor-pointer hover:underline">View proof</button>}
                <StatusPill status={payment.status} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {viewing && <ProofViewer paymentId={viewing.pymt_txn_id} admin={false} title={`Proof for ${viewing.reference}`} onClose={() => setViewing(null)} />}
    </div>
  );
}

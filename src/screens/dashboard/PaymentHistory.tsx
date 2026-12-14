import { useState } from 'react';
import { viewReceipt, type MyPayment } from '../../services/api';
import { formatAmount, formatWhen, isSimulated, methodWord, reviewWord, rowStatusWord, statusWord } from '../../lib/paymentReview';

/** The student's own purchases, with what happened to each one. */
export function PaymentHistory({ payments, loading }: { payments: MyPayment[]; loading: boolean }) {
  const [receiptError, setReceiptError] = useState('');

  async function openReceipt(pymtTxnId: string) {
    setReceiptError('');
    try {
      await viewReceipt(`/api/credits/payments/${encodeURIComponent(pymtTxnId)}/proof`);
    } catch (error) {
      setReceiptError(error instanceof Error ? error.message : 'The receipt could not be opened.');
    }
  }

  return (
    <div className="uf-card" style={{ padding: "24px 28px", display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <b style={{ fontSize: 16 }}>Payments</b>
        <span className="uf-pill">{loading ? "…" : `${payments.length} ${payments.length === 1 ? "payment" : "payments"}`}</span>
      </div>
      {receiptError && <p role="alert" style={{ color: "#b42318", fontSize: 13, margin: "8px 0 0" }}>{receiptError}</p>}
      {!loading && payments.length === 0 ? (
        <div style={{ padding: "22px 0 12px", textAlign: "center", color: "#7d7b9e", fontSize: 14 }}>No payments yet. Credits you buy will be listed here.</div>
      ) : (
        <div style={{ overflowX: "auto", marginTop: 8 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <caption className="sr-only">Your payments, newest first</caption>
            <thead>
              <tr style={{ textAlign: "left", color: "#7d7b9e", fontSize: 12 }}>
                <th scope="col" style={{ padding: "8px 10px 8px 0" }}>Date</th>
                <th scope="col" style={{ padding: "8px 10px" }}>Credits</th>
                <th scope="col" style={{ padding: "8px 10px" }}>Amount</th>
                <th scope="col" style={{ padding: "8px 10px" }}>Method</th>
                <th scope="col" style={{ padding: "8px 10px" }}>Reference</th>
                <th scope="col" style={{ padding: "8px 10px" }}>Status</th>
                <th scope="col" style={{ padding: "8px 10px" }}>Review</th>
                <th scope="col" style={{ padding: "8px 0 8px 10px" }}><span className="sr-only">Receipt</span></th>
              </tr>
            </thead>
            <tbody>
              {payments.map(payment => (
                <tr key={payment.pymt_txn_id} style={{ borderTop: "1px solid #eeedfb", verticalAlign: "top" }}>
                  <td style={{ padding: "12px 10px 12px 0", whiteSpace: "nowrap" }}>{formatWhen(payment.submitted_at)}</td>
                  <td style={{ padding: "12px 10px", whiteSpace: "nowrap" }}>{payment.credit_amount}</td>
                  <td style={{ padding: "12px 10px", whiteSpace: "nowrap" }}>{formatAmount(payment.amount)}</td>
                  <td style={{ padding: "12px 10px" }}>{methodWord(payment.method)}</td>
                  <td style={{ padding: "12px 10px", fontFamily: "monospace" }}>{payment.reference_number || '—'}</td>
                  <td style={{ padding: "12px 10px" }}>
                    <b>{rowStatusWord(payment)}</b>
                    {!isSimulated(payment) && payment.status === 'rejected' && (
                      <span style={{ display: "block", fontSize: 12, color: "#7d7b9e" }}>
                        Reason: {payment.reject_reason || 'No reason given'}
                        {payment.credits_taken_back > 0 && <><br />{payment.credits_taken_back} {payment.credits_taken_back === 1 ? 'credit' : 'credits'} taken back</>}
                      </span>
                    )}
                    {!isSimulated(payment) && payment.status === 'failed' && <span style={{ display: "block", fontSize: 12, color: "#7d7b9e" }}>No credits were added.</span>}
                    {isSimulated(payment) && payment.gateway_status !== 'paid' && <span style={{ display: "block", fontSize: 12, color: "#7d7b9e" }}>No credits were added.</span>}
                  </td>
                  <td style={{ padding: "12px 10px" }}>{isSimulated(payment) ? '—' : reviewWord(payment.review_state)}</td>
                  <td style={{ padding: "12px 0 12px 10px", whiteSpace: "nowrap" }}>
                    {payment.has_proof && (
                      <button type="button" onClick={() => void openReceipt(payment.pymt_txn_id)} className="uf-btn is-ghost is-sm">
                        View receipt<span className="sr-only"> for reference {payment.reference_number}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

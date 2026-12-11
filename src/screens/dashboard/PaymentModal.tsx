import { CREDIT_PACKAGES } from './helpers';
import { B, BH } from '../../lib/brand';
import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { PROOF_METHOD_LABEL, PROOF_MAX_BYTES, validateProof, type ProofMethod, type ProofPayment } from '../../lib/paymentProof';

export type CreditModalStep = 'package' | 'payment' | 'processing' | 'success';

const field = 'w-full h-10 px-3.5 rounded-xl border border-gray-200 text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none focus:border-blue-600';
const label = 'text-[11px] font-bold text-gray-500 uppercase tracking-wider';
const money = (amount: number) => `₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// Where the payment goes. These are the demonstration details shown today, not a real account.
const PAY_TO: Record<ProofMethod, { to: string; detail: string }> = {
  gcash: { to: 'Resync Demo · 0900 000 0000', detail: 'Send the exact amount, then screenshot the GCash receipt.' },
  bank_transfer: { to: 'Resync Demo · Bank 0000-0000-00', detail: 'Transfer the exact amount, then photograph or screenshot the deposit slip.' },
};

export interface PaymentModalProps {
  handleProofSubmit: (proof: ProofPayment) => Promise<void>;
  creditBalance: number | null;
  creditModalStep: CreditModalStep;
  setCreditModalStep: Dispatch<SetStateAction<CreditModalStep>>;
  selectedPkgId: string;
  setSelectedPkgId: Dispatch<SetStateAction<string>>;
  selectedPkg: (typeof CREDIT_PACKAGES)[number];
  receiptRef: string | null;
  receiptTime: Date | null;
  receiptAmount: number;
  paymentError: string;
  setPaymentError: Dispatch<SetStateAction<string>>;
  purchasedCredits: number;
  closeBuyCreditsModal: () => void;
  returnLabel?: string;
}

export function PaymentModal({ handleProofSubmit, creditBalance, creditModalStep, setCreditModalStep, setSelectedPkgId, selectedPkgId, selectedPkg, receiptRef, receiptTime, receiptAmount, paymentError, setPaymentError, purchasedCredits, closeBuyCreditsModal, returnLabel = 'Return to Dashboard' }: PaymentModalProps) {
  // The form lives here, not in the step, so a refused purchase keeps what was typed.
  const [method, setMethod] = useState<ProofMethod>('gcash');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [payerName, setPayerName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const pay = PAY_TO[method];

  function submitPayment(event: FormEvent) {
    event.preventDefault();
    const proof: ProofPayment = { method, referenceNumber: referenceNumber.trim(), payerName, file };
    const problem = validateProof(proof);
    if (problem) { setPaymentError(problem); return; }
    setPaymentError('');
    void handleProofSubmit(proof);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && creditModalStep !== 'processing') closeBuyCreditsModal();
      }}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-gray-100 max-w-[440px] w-full max-h-[calc(100dvh-2rem)] overflow-y-auto transition-all"
        style={{ boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="buy-credits-title"
      >
        {/* Top banner */}
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-5 py-1.5 flex items-center justify-between gap-2 text-amber-800 text-[11px] font-semibold leading-snug">
          <span className="flex items-center gap-1.5">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true">
              <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
            </svg>
            Test mode: no money is charged, but credits are added for real.
          </span>
          <span className="text-[10px] uppercase tracking-wider bg-amber-200/60 px-2 py-0.5 rounded text-amber-900 font-bold">Test mode</span>
        </div>

        {/* Header */}
        <div className="px-5 pt-3.5 pb-2.5 flex items-start justify-between border-b border-gray-100">
          <div>
            <h3 id="buy-credits-title" className="text-base font-bold text-gray-900">Buy credits</h3>
            <p className="text-xs text-gray-500 mt-0.5">Credits never expire and can unlock a full report.</p>
          </div>
          <button
            type="button"
            onClick={closeBuyCreditsModal}
            className="w-7 h-7 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            aria-label="Close modal"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        {/* Step 1: package */}
        {creditModalStep === 'package' && (
          <div className="px-5 py-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CREDIT_PACKAGES.map((pkg) => {
                const isSelected = selectedPkgId === pkg.id;
                return (
                  <button
                    key={pkg.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedPkgId(pkg.id)}
                    className={`relative text-left rounded-xl px-3.5 py-3 border-2 cursor-pointer transition-all flex flex-col justify-between focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                      isSelected ? 'border-blue-600 bg-blue-50/40 shadow-sm' : 'border-gray-200 hover:border-gray-300 bg-white'
                    }`}
                  >
                    {pkg.badge && (
                      <span className="absolute -top-2.5 right-2 bg-blue-600 text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow-sm whitespace-nowrap">{pkg.badge}</span>
                    )}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold text-gray-900">{pkg.name}</span>
                        <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${isSelected ? 'border-blue-600 bg-blue-600' : 'border-gray-300'}`} aria-hidden="true">
                          {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>
                      </div>
                      <p className="text-xl font-bold text-gray-900 leading-tight">
                        {pkg.credits} <span className="text-xs font-medium text-gray-500">Credits</span>
                      </p>
                      <p className="text-[11px] text-gray-500 leading-snug">{pkg.subtitle}</p>
                    </div>
                    <div className="mt-2.5 pt-2 border-t border-gray-100 flex items-baseline justify-between">
                      <span className="text-base font-bold text-gray-900">₱{pkg.price.toLocaleString('en-PH')}</span>
                      <span className="text-[10px] text-gray-400 mono">{pkg.perCredit}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="px-3 py-2 rounded-lg bg-gray-50 border border-gray-100 flex items-center justify-between text-xs">
              <span className="text-gray-600">
                Selected: <strong className="text-gray-900">{selectedPkg.credits} Credits</strong> for{' '}
                <strong className="text-gray-900">₱{selectedPkg.price.toLocaleString('en-PH')}</strong>
              </span>
              <span className="text-gray-400 text-[11px]">Added at once</span>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={closeBuyCreditsModal} className="px-4 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => { setPaymentError(''); setCreditModalStep('payment'); }}
                className="px-5 py-2 rounded-lg text-xs font-bold text-white shadow-sm transition-all hover:opacity-90 cursor-pointer"
                style={{ background: `linear-gradient(135deg, ${B}, ${BH})` }}
              >
                Continue to Payment →
              </button>
            </div>
          </div>
        )}

        {/* Step 2: payment instructions and receipt */}
        {creditModalStep === 'payment' && (
          <form onSubmit={submitPayment} className="px-5 pb-4 pt-3 space-y-3" noValidate>
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <button type="button" onClick={() => { setPaymentError(''); setCreditModalStep('package'); }} className="text-xs font-semibold text-gray-500 hover:text-gray-900 cursor-pointer">
                ← Back to packages
              </button>
              <span className="text-xs font-bold text-gray-900">{selectedPkg.credits} Credits — ₱{selectedPkg.price.toLocaleString('en-PH')}</span>
            </div>

            <div role="radiogroup" aria-label="How you paid" className="grid grid-cols-2 gap-2">
              {(Object.keys(PROOF_METHOD_LABEL) as ProofMethod[]).map(option => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={method === option}
                  onClick={() => { setMethod(option); setPaymentError(''); }}
                  className={`rounded-xl border px-2 py-2 text-xs font-bold cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${method === option ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                >
                  {PROOF_METHOD_LABEL[option]}
                </button>
              ))}
            </div>

            {paymentError && <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">{paymentError}</div>}

            <ol className="space-y-2 text-xs text-gray-600">
              <li><b className="text-gray-900">1. Pay {money(selectedPkg.price)}</b> by {PROOF_METHOD_LABEL[method]} to <b className="text-gray-900">{pay.to}</b>. {pay.detail}</li>
              <li><b className="text-gray-900">2. Add your receipt details</b> below. The credits are added as soon as you submit.</li>
            </ol>

            <div className="space-y-1">
              <label htmlFor="proof-reference" className={label}>Reference number (required)</label>
              <input id="proof-reference" value={referenceNumber} onChange={event => setReferenceNumber(event.target.value)} placeholder="e.g. 1234 567 890" maxLength={40} required aria-describedby="proof-reference-help" autoComplete="off" className={`${field} font-mono`} />
              <p id="proof-reference-help" className="text-[11px] text-gray-400">4 to 40 letters, numbers, spaces or dashes.</p>
            </div>
            <div className="space-y-1">
              <label htmlFor="proof-payer" className={label}>Name on the account you paid from (optional)</label>
              <input id="proof-payer" value={payerName} onChange={event => setPayerName(event.target.value)} placeholder="Juan Dela Cruz" maxLength={120} autoComplete="name" className={field} />
            </div>
            <div className="space-y-1">
              <label htmlFor="proof-file" className={label}>Receipt (required)</label>
              <input
                id="proof-file"
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                required
                aria-describedby="proof-file-help"
                onChange={event => { setFile(event.target.files?.[0] ?? null); setPaymentError(''); }}
                className="block w-full text-xs text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-xs file:font-bold file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
              />
              <p id="proof-file-help" className="text-[11px] text-gray-400">
                {file ? `${file.name} · ${(file.size / 1024).toFixed(0)} KB` : `PNG, JPEG, WebP or PDF · up to ${PROOF_MAX_BYTES / 1024 / 1024} MB`}
              </p>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl font-bold text-xs uppercase tracking-wider text-white shadow-sm hover:opacity-90 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              style={{ background: `linear-gradient(135deg, ${B}, ${BH})` }}
            >
              Add {selectedPkg.credits} {selectedPkg.credits === 1 ? 'credit' : 'credits'}
            </button>
          </form>
        )}

        {/* Step 3: processing */}
        {creditModalStep === 'processing' && (
          <div className="p-10 flex flex-col items-center justify-center text-center space-y-4" role="status">
            <div className="w-12 h-12 rounded-full border-4 border-blue-600 border-t-transparent animate-spin mb-2" aria-hidden="true" />
            <h4 className="text-base font-bold text-gray-900">Adding your credits...</h4>
            <p className="text-xs text-gray-400 max-w-xs">Recording your purchase and receipt.</p>
          </div>
        )}

        {/* Step 4: success */}
        {creditModalStep === 'success' && (
          <div className="p-5 sm:p-6 flex flex-col items-center text-center space-y-4">
            <style>{`
              @media print {
                body * { visibility: hidden !important; }
                .receipt-printable, .receipt-printable * { visibility: visible !important; }
                .receipt-printable { position: fixed !important; left: 0 !important; top: 0 !important; width: 100% !important; max-width: 100% !important; box-shadow: none !important; border: 1px solid #e5e7eb !important; background: #ffffff !important; padding: 24px !important; }
              }
            `}</style>

            <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center text-green-600 shadow-sm" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="w-6 h-6">
                <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <h4 className="text-xl font-bold text-gray-900" role="status">{purchasedCredits} {purchasedCredits === 1 ? 'credit' : 'credits'} added</h4>
              <p className="text-xs text-gray-600 mt-1">Your receipt is saved. An administrator will check it afterwards.</p>
            </div>

            <div className="receipt-printable w-full rounded-2xl bg-white border border-gray-200 p-4 sm:p-5 space-y-3 text-xs text-left font-mono shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-sans text-[11px]">Transaction ID</span>
                <span className="font-bold text-gray-900">{receiptRef || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-sans text-[11px]">Date &amp; Time</span>
                <span className="text-gray-800">
                  {receiptTime ? `${receiptTime.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })} PST` : 'Just now'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-sans text-[11px]">Package</span>
                <span className="text-gray-900 font-semibold">{selectedPkg.name} — {selectedPkg.credits} Scan Credits</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-sans text-[11px]">Amount</span>
                <span className="font-bold text-gray-900 text-sm">{money(receiptAmount)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-sans text-[11px]">Payment Method</span>
                <span className="text-gray-800">{PROOF_METHOD_LABEL[method]}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 font-sans text-[11px]">Status</span>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full text-[10px] font-sans">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  Credits added · waiting for review
                </span>
              </div>
              <div className="h-px bg-gray-200 my-2" />
              <div className="flex items-center justify-between font-sans">
                <span className="text-gray-600 text-xs">New balance:</span>
                <span className="font-bold mono text-blue-700 text-sm">{creditBalance ?? '—'} Scan Credits</span>
              </div>
            </div>

            <div className="w-full flex items-center gap-3 pt-1">
              <button type="button" onClick={() => window.print()} className="flex-1 py-3 px-4 rounded-xl font-bold text-xs text-gray-700 bg-gray-100 hover:bg-gray-200 border border-gray-200 transition-all flex items-center justify-center gap-2 cursor-pointer">
                Print Receipt
              </button>
              <button
                type="button"
                onClick={closeBuyCreditsModal}
                className="flex-1 py-3 px-4 rounded-xl font-bold text-xs text-white shadow-sm transition-all hover:opacity-90 flex items-center justify-center cursor-pointer"
                style={{ background: `linear-gradient(135deg, ${B}, ${BH})` }}
              >
                {returnLabel}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

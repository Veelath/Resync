import { CREDIT_PACKAGES } from './helpers';
import { B, BH } from '../../lib/brand';
import { useState, type Dispatch, type FormEvent, type RefObject, type SetStateAction } from 'react';
import { PROOF_METHOD_LABEL, PROOF_MAX_BYTES, validateProof, type ProofMethod, type ProofPayment } from '../../lib/paymentProof';

// Where the demo transfer goes. Nothing here is a real account: the whole checkout is a simulated sandbox.
const DEMO_ACCOUNTS: Record<ProofMethod, { to: string; detail: string }> = {
  gcash: { to: 'Resync Demo · 0900 000 0000', detail: 'Send the exact amount, then screenshot the GCash receipt.' },
  bank_transfer: { to: 'Resync Demo · Bank 0000-0000-00', detail: 'Transfer the exact amount, then photograph or screenshot the deposit slip.' },
};

function ProofForm({ method, amount, credits, error, setError, onBack, onSubmit }: { method: ProofMethod; amount: number; credits: number; error: string; setError: (message: string) => void; onBack: () => void; onSubmit: (proof: ProofPayment) => Promise<void> }) {
  const [referenceNumber, setReferenceNumber] = useState('');
  const [payerName, setPayerName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const account = DEMO_ACCOUNTS[method];
  const field = 'w-full h-10 px-3.5 rounded-xl border border-gray-200 text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none focus:border-blue-600';
  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = validateProof(method, referenceNumber, payerName, file);
    if (problem) { setError(problem); return; }
    setError('');
    void onSubmit({ method, referenceNumber, payerName, file });
  }
  return (
    <form onSubmit={submit} className="px-5 pb-4 pt-3 space-y-3">
      <div className="flex items-center justify-between pb-3 border-b border-gray-100">
        <button type="button" onClick={onBack} className="text-xs font-semibold text-gray-500 hover:text-gray-900 cursor-pointer">← Back to packages</button>
        <span className="text-xs font-bold text-gray-900">{credits} Credits — ₱{amount.toLocaleString('en-PH')}</span>
      </div>
      {error && <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>}
      <ol className="space-y-2 text-xs text-gray-600">
        <li><b className="text-gray-900">1. Pay ₱{amount.toLocaleString('en-PH')}</b> by {PROOF_METHOD_LABEL[method]} to <b className="text-gray-900">{account.to}</b>. {account.detail}</li>
        <li><b className="text-gray-900">2. Add your reference number and receipt</b> below, so an admin can check the payment.</li>
      </ol>
      <div className="space-y-1">
        <label htmlFor="proof-payer" className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Name on the account you paid from (optional)</label>
        <input id="proof-payer" value={payerName} onChange={event => setPayerName(event.target.value)} placeholder="Juan Dela Cruz" className={field} />
      </div>
      <div className="space-y-1">
        <label htmlFor="proof-reference" className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Reference number</label>
        <input id="proof-reference" value={referenceNumber} onChange={event => setReferenceNumber(event.target.value)} placeholder="e.g. 1234 567 890" maxLength={40} className={`${field} font-mono`} />
      </div>
      <div className="space-y-1">
        <label htmlFor="proof-file" className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Proof of payment</label>
        <label htmlFor="proof-file" className="flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-gray-300 hover:border-blue-500 bg-gray-50 px-4 py-5 text-center cursor-pointer">
          <span className="text-xs font-semibold text-gray-700">{file ? file.name : 'Choose a screenshot or PDF'}</span>
          <span className="text-[11px] text-gray-400">{file ? `${(file.size / 1024).toFixed(0)} KB` : `PNG, JPEG, WebP or PDF · up to ${PROOF_MAX_BYTES / 1024 / 1024} MB`}</span>
        </label>
        <input id="proof-file" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="sr-only"
          onChange={event => { setFile(event.target.files?.[0] ?? null); setError(''); }} />
      </div>
      <button type="submit" className="w-full py-3 rounded-xl font-bold text-xs uppercase tracking-wider text-white shadow-sm hover:opacity-90 cursor-pointer" style={{ background: `linear-gradient(135deg, ${B}, ${BH})` }}>
        Submit for verification
      </button>
    </form>
  );
}

export function PaymentModal({ receiptMethod, handleProofSubmit, creditBalance, creditModalStep, setCreditModalStep, selectedPkgId, setSelectedPkgId, selectedPkg, receiptRef, receiptTime, receiptLast4, receiptAmount, cardNumber, setCardNumber, cardExpiry, setCardExpiry, cardCvc, setCardCvc, cardName, setCardName, paymentError, setPaymentError, purchasedCredits, closeBuyCreditsModal, handlePaymentSubmit, returnLabel = 'Return to Dashboard' }: { receiptMethod?: string; handleProofSubmit?: (proof: ProofPayment) => Promise<void>; creditBalance: number | null; creditModalStep: "package" | "payment" | "processing" | "success"; setCreditModalStep: Dispatch<SetStateAction<"package" | "payment" | "processing" | "success">>; selectedPkgId: string; setSelectedPkgId: Dispatch<SetStateAction<string>>; selectedPkg: (typeof CREDIT_PACKAGES)[number]; receiptRef: string | null; receiptTime: Date | null; receiptLast4: string; receiptAmount: number; cardNumber: string; setCardNumber: Dispatch<SetStateAction<string>>; cardExpiry: string; setCardExpiry: Dispatch<SetStateAction<string>>; cardCvc: string; setCardCvc: Dispatch<SetStateAction<string>>; cardName: string; setCardName: Dispatch<SetStateAction<string>>; paymentError: string; setPaymentError: Dispatch<SetStateAction<string>>; purchasedCredits: number; closeBuyCreditsModal: () => void; handlePaymentSubmit: (e: FormEvent) => Promise<void>; returnLabel?: string }) {
  const [payMethod, setPayMethod] = useState<'card' | ProofMethod>('card');
  const methods: ('card' | ProofMethod)[] = handleProofSubmit ? ['card', 'gcash', 'bank_transfer'] : ['card'];
  return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && creditModalStep !== "processing") {
              closeBuyCreditsModal();
            }
          }}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-gray-100 max-w-[440px] w-full max-h-[calc(100dvh-2rem)] overflow-y-auto transition-all"
            style={{ boxShadow: "0 20px 60px rgba(0,0,0,0.25)" }}
            role="dialog"
            aria-modal="true"
          >
            {/* Top Demo Banner */}
            <div className="bg-amber-500/10 border-b border-amber-500/20 px-5 py-1.5 flex items-center justify-between gap-2 text-amber-800 text-[11px] font-semibold leading-snug">
              <span className="flex items-center gap-1.5">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 text-amber-600 shrink-0">
                  <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
                </svg>
                Test mode: no money is charged. Credits are added after an admin verifies your payment.
              </span>
              <span className="text-[10px] uppercase tracking-wider bg-amber-200/60 px-2 py-0.5 rounded text-amber-900 font-bold">
                Test mode
              </span>
            </div>

            {/* Modal Header */}
            <div className="px-5 pt-3.5 pb-2.5 flex items-start justify-between border-b border-gray-100">
              <div>
                <h3 className="text-base font-bold text-gray-900">Buy credits</h3>
                <p className="text-xs text-gray-500 mt-0.5">Credits never expire. Each purchase is verified before the credits are added.</p>
              </div>
              <button
                type="button"
                onClick={closeBuyCreditsModal}
                className="w-7 h-7 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                  <line x1="18" y1="6" x2="6" y2="18"/>
                  <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>

            {/* Step 1: Package Selection */}
            {creditModalStep === "package" && (
              <div className="px-5 py-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {CREDIT_PACKAGES.map((pkg) => {
                    const isSelected = selectedPkgId === pkg.id;
                    return (
                      <div
                        key={pkg.id}
                        onClick={() => setSelectedPkgId(pkg.id)}
                        className={`relative rounded-xl px-3.5 py-3 border-2 cursor-pointer transition-all flex flex-col justify-between ${
                          isSelected
                            ? "border-blue-600 bg-blue-50/40 shadow-sm"
                            : "border-gray-200 hover:border-gray-300 bg-white"
                        }`}
                      >
                        {pkg.badge && (
                          <span className="absolute -top-2.5 right-2 bg-blue-600 text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow-sm whitespace-nowrap">
                            {pkg.badge}
                          </span>
                        )}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-bold text-gray-900">{pkg.name}</span>
                            <div
                              className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                                isSelected ? "border-blue-600 bg-blue-600" : "border-gray-300"
                              }`}
                            >
                              {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </div>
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
                      </div>
                    );
                  })}
                </div>

                <div className="px-3 py-2 rounded-lg bg-gray-50 border border-gray-100 flex items-center justify-between text-xs">
                  <span className="text-gray-600">
                    Selected: <strong className="text-gray-900">{selectedPkg.credits} Credits</strong> for{" "}
                    <strong className="text-gray-900">
                      ₱{selectedPkg.price.toLocaleString('en-PH')}
                    </strong>
                  </span>
                  <span className="text-gray-400 text-[11px]">Added after verification</span>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeBuyCreditsModal}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentError("");
                      setCreditModalStep("payment");
                    }}
                    className="px-5 py-2 rounded-lg text-xs font-bold text-white shadow-sm transition-all hover:opacity-90 cursor-pointer"
                    style={{ background: `linear-gradient(135deg, ${B}, ${BH})` }}
                  >
                    Continue to Payment →
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Payment Details */}
            {creditModalStep === "payment" && methods.length > 1 && (
              <div role="tablist" aria-label="Payment method" className="px-5 pt-4 flex gap-2">
                {methods.map(method => (
                  <button key={method} type="button" role="tab" aria-selected={payMethod === method} onClick={() => { setPayMethod(method); setPaymentError(""); }}
                    className={`flex-1 rounded-xl border px-2 py-2 text-xs font-bold cursor-pointer transition-colors ${payMethod === method ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                    {method === 'card' ? 'Card' : PROOF_METHOD_LABEL[method]}
                  </button>
                ))}
              </div>
            )}
            {/* Stays mounted while sending, so a refused request keeps what was typed and the chosen file. */}
            {(creditModalStep === "payment" || creditModalStep === "processing") && payMethod !== 'card' && handleProofSubmit && (
              <div key={payMethod} hidden={creditModalStep === "processing"}><ProofForm method={payMethod} amount={selectedPkg.price} credits={selectedPkg.credits} error={paymentError} setError={setPaymentError}
                onBack={() => { setPaymentError(""); setCreditModalStep("package"); }} onSubmit={handleProofSubmit} /></div>
            )}
            {creditModalStep === "payment" && payMethod === 'card' && (
              <form onSubmit={handlePaymentSubmit} className="px-5 py-4 space-y-3">
                <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentError("");
                      setCreditModalStep("package");
                    }}
                    className="text-xs font-semibold text-gray-500 hover:text-gray-900 flex items-center gap-1 cursor-pointer"
                  >
                    ← Back to packages
                  </button>
                  <div className="text-right">
                    <span className="text-xs text-gray-400">Order Summary: </span>
                    <span className="text-xs font-bold text-gray-900">
                      {selectedPkg.credits} Credits — ₱{selectedPkg.price.toLocaleString('en-PH')}
                    </span>
                  </div>
                </div>

                {paymentError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 shrink-0 text-red-600">
                      <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                    </svg>
                    <span>{paymentError}</span>
                  </div>
                )}

                <div className="space-y-3.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Cardholder Name</label>
                    <input
                      type="text"
                      value={cardName}
                      onChange={e => setCardName(e.target.value)}
                      placeholder="Thesis Author"
                      className="w-full h-10 px-3.5 rounded-xl border text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none transition-all"
                      style={{ borderColor: "#e5e7eb" }}
                      onFocus={e => { e.target.style.borderColor = B; e.target.style.boxShadow = `0 0 0 3px ${B}12`; }}
                      onBlur={e => { e.target.style.borderColor = "#e5e7eb"; e.target.style.boxShadow = "none"; }}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Card Number</label>
                    <div className="relative">
                      <input
                        type="text"
                        value={cardNumber}
                        onChange={e => setCardNumber(e.target.value)}
                        placeholder="4242 4242 4242 4242"
                        className="w-full h-10 px-3.5 pr-10 rounded-xl border text-sm font-mono text-gray-800 placeholder:text-gray-300 focus:outline-none transition-all"
                        style={{ borderColor: "#e5e7eb" }}
                        onFocus={e => { e.target.style.borderColor = B; e.target.style.boxShadow = `0 0 0 3px ${B}12`; }}
                        onBlur={e => { e.target.style.borderColor = "#e5e7eb"; e.target.style.boxShadow = "none"; }}
                      />
                      <div className="absolute inset-y-0 right-3 flex items-center text-gray-400 pointer-events-none">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                          <rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/>
                        </svg>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Expiration Date</label>
                      <input
                        type="text"
                        value={cardExpiry}
                        onChange={e => setCardExpiry(e.target.value)}
                        placeholder="MM/YY"
                        maxLength={5}
                        className="w-full h-10 px-3.5 rounded-xl border text-sm font-mono text-gray-800 placeholder:text-gray-300 focus:outline-none transition-all"
                        style={{ borderColor: "#e5e7eb" }}
                        onFocus={e => { e.target.style.borderColor = B; e.target.style.boxShadow = `0 0 0 3px ${B}12`; }}
                        onBlur={e => { e.target.style.borderColor = "#e5e7eb"; e.target.style.boxShadow = "none"; }}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">CVC / CVV</label>
                      <input
                        type="text"
                        value={cardCvc}
                        onChange={e => setCardCvc(e.target.value)}
                        placeholder="123"
                        maxLength={4}
                        className="w-full h-10 px-3.5 rounded-xl border text-sm font-mono text-gray-800 placeholder:text-gray-300 focus:outline-none transition-all"
                        style={{ borderColor: "#e5e7eb" }}
                        onFocus={e => { e.target.style.borderColor = B; e.target.style.boxShadow = `0 0 0 3px ${B}12`; }}
                        onBlur={e => { e.target.style.borderColor = "#e5e7eb"; e.target.style.boxShadow = "none"; }}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full py-3 rounded-xl font-bold text-xs uppercase tracking-wider text-white transition-all shadow-sm flex items-center justify-center gap-2 hover:opacity-90 cursor-pointer"
                    style={{ background: `linear-gradient(135deg, ${B}, ${BH})` }}
                  >
                    Submit payment · ₱{selectedPkg.price.toLocaleString('en-PH')}
                  </button>
                </div>

                <div className="flex items-center justify-center gap-2 pt-1 text-[11px] text-gray-400">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 text-gray-400">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0110 0v4"/>
                  </svg>
                  <span>Test mode · card details are not stored or sent</span>
                </div>
              </form>
            )}

            {/* Step 3: Processing */}
            {creditModalStep === "processing" && (
              <div className="p-10 flex flex-col items-center justify-center text-center space-y-4">
                <div className="w-12 h-12 rounded-full border-4 border-blue-600 border-t-transparent animate-spin mb-2" />
                <h4 className="text-base font-bold text-gray-900">Sending your payment...</h4>
                <p className="text-xs text-gray-400 max-w-xs">Saving it for verification. No credits are added yet.</p>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-[10px] font-semibold mono">
                  Waiting for verification
                </div>
              </div>
            )}

            {/* Step 4: Success / Receipt */}
            {creditModalStep === "success" && (
              <div className="p-5 sm:p-6 flex flex-col items-center text-center space-y-4">
                <style>{`
                  @media print {
                    body * { visibility: hidden !important; }
                    .receipt-printable, .receipt-printable * { visibility: visible !important; }
                    .receipt-printable {
                      position: fixed !important;
                      left: 0 !important;
                      top: 0 !important;
                      width: 100% !important;
                      max-width: 100% !important;
                      box-shadow: none !important;
                      border: 1px solid #e5e7eb !important;
                      background: #ffffff !important;
                      padding: 24px !important;
                    }
                  }
                `}</style>

                {/* Header */}
                <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 shadow-sm">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="w-6 h-6">
                    <path d="M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <div>
                  <h4 className="text-xl font-bold text-gray-900">Payment sent for verification</h4>
                  <p className="text-xs text-amber-700 font-medium mt-1">Your credits are added once an admin approves it. Test mode: no money was charged.</p>
                </div>

                {/* Receipt card */}
                <div className="receipt-printable w-full rounded-2xl bg-white border border-gray-200 p-4 sm:p-5 space-y-3 text-xs text-left font-mono shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500 font-sans text-[11px]">Transaction ID</span>
                    <span className="font-bold text-gray-900">{receiptRef || "SIM-PENDING"}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500 font-sans text-[11px]">Date &amp; Time</span>
                    <span className="text-gray-800">
                      {receiptTime
                        ? `${receiptTime.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })} PST`
                        : "Just now"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500 font-sans text-[11px]">Package</span>
                    <span className="text-gray-900 font-semibold">{selectedPkg.name} — {selectedPkg.credits} Scan Credits</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500 font-sans text-[11px]">Amount</span>
                    <span className="font-bold text-gray-900 text-sm">
                      ₱{receiptAmount.toLocaleString('en-PH')}.00
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500 font-sans text-[11px]">Payment Method</span>
                    <span className="text-gray-800">{receiptMethod ?? `Card •••• ${receiptLast4 || "4242"}`}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500 font-sans text-[11px]">Status</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full text-[10px] font-sans">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                      Pending
                    </span>
                  </div>

                  <div className="h-px bg-gray-200 my-2" />

                  <div className="flex items-center justify-between font-sans">
                    <span className="text-gray-600 text-xs">Balance until approved:</span>
                    <span className="font-bold mono text-blue-700 text-sm">
                      {creditBalance ?? 0} Scan Credits
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="w-full flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex-1 py-3 px-4 rounded-xl font-bold text-xs text-gray-700 bg-gray-100 hover:bg-gray-200 border border-gray-200 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 text-gray-600">
                      <polyline points="6 9 6 2 18 2 18 9"/>
                      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/>
                      <rect x="6" y="14" width="12" height="8"/>
                    </svg>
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

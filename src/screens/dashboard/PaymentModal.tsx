import { CREDIT_PACKAGES } from './helpers';
import { B, BH } from '../../lib/brand';
import type { Dispatch, SetStateAction } from 'react';

// The buy window: choose a package, then Continue opens Resync's test checkout page (/pay/<session>). Nothing is charged here.
export type CreditModalStep = 'package' | 'processing';

export interface PaymentModalProps {
  /** Creates the checkout for the selected package and opens its page. */
  onContinue: () => void;
  creditModalStep: CreditModalStep;
  selectedPkgId: string;
  setSelectedPkgId: Dispatch<SetStateAction<string>>;
  selectedPkg: (typeof CREDIT_PACKAGES)[number];
  paymentError: string;
  setPaymentError: Dispatch<SetStateAction<string>>;
  closeBuyCreditsModal: () => void;
}

export function PaymentModal({ onContinue, creditModalStep, setSelectedPkgId, selectedPkgId, selectedPkg, paymentError, closeBuyCreditsModal }: PaymentModalProps) {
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

            {paymentError && <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">{paymentError}</div>}

            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={closeBuyCreditsModal} className="px-4 py-2 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                onClick={onContinue}
                className="px-5 py-2 rounded-lg text-xs font-bold text-white shadow-sm transition-all hover:opacity-90 cursor-pointer"
                style={{ background: `linear-gradient(135deg, ${B}, ${BH})` }}
              >
                Continue to Payment →
              </button>
            </div>
          </div>
        )}

        {/* Step 2: opening the checkout */}
        {creditModalStep === 'processing' && (
          <div className="p-10 flex flex-col items-center justify-center text-center space-y-4" role="status">
            <div className="w-12 h-12 rounded-full border-4 border-blue-600 border-t-transparent animate-spin mb-2" aria-hidden="true" />
            <h4 className="text-base font-bold text-gray-900">Opening checkout...</h4>
            <p className="text-xs text-gray-400 max-w-xs">Test mode: no real money is charged.</p>
          </div>
        )}
      </div>
    </div>
  );
}

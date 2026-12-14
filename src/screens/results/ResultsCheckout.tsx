import { useState } from 'react';
import { CREDIT_PACKAGES } from '../dashboard/helpers';
import { PaymentModal, type CreditModalStep } from '../dashboard/PaymentModal';
import { createCheckout } from '../../services/api';
import type { Screen } from '../../lib/appTypes';

/** The buy window opened from a report: Continue opens the test checkout page, then the purchase is completed there. */
export function ResultsCheckout({ onClose, onNavigate }: { onClose: () => void; onNavigate: (screen: Screen, asSample?: boolean, resultId?: string) => void }) {
  const [step, setStep] = useState<CreditModalStep>('package');
  const [packageId, setPackageId] = useState('standard');
  const selectedPkg = CREDIT_PACKAGES.find(pkg => pkg.id === packageId) ?? CREDIT_PACKAGES[0];
  const [error, setError] = useState('');

  async function handleContinue() {
    setError('');
    setStep('processing');
    try {
      const checkout = await createCheckout(selectedPkg.credits, 'web');
      onNavigate('pay', false, checkout.session_id);
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'We could not open the checkout. No money was taken. Try again.');
      setStep('package');
    }
  }

  return <PaymentModal onContinue={handleContinue} creditModalStep={step} selectedPkgId={packageId} setSelectedPkgId={setPackageId}
    selectedPkg={selectedPkg} paymentError={error} setPaymentError={setError} closeBuyCreditsModal={onClose} />;
}

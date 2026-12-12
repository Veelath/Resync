import { useState } from 'react';
import { CREDIT_PACKAGES } from '../dashboard/helpers';
import { PaymentModal, type CreditModalStep } from '../dashboard/PaymentModal';
import { announcePayment, payWithProof, type ProofPayment } from '../../lib/paymentProof';

export function ResultsCheckout({ userId, balance, onBalance, onClose }: { userId: string; balance: number | null; onBalance: (value: number) => void; onClose: () => void }) {
  const [step, setStep] = useState<CreditModalStep>('package');
  const [packageId, setPackageId] = useState('quick');
  const selectedPkg = CREDIT_PACKAGES.find(pkg => pkg.id === packageId) ?? CREDIT_PACKAGES[0];
  const [receiptRef, setReceiptRef] = useState<string | null>(null);
  const [receiptTime, setReceiptTime] = useState<Date | null>(null);
  const [receiptAmount, setReceiptAmount] = useState(0);
  const [error, setError] = useState('');
  const [purchasedCredits, setPurchasedCredits] = useState(0);

  async function handleProofSubmit(proof: ProofPayment) {
    setError('');
    setStep('processing');
    try {
      const purchase = await payWithProof(userId, selectedPkg, proof);
      onBalance(purchase.balance);
      setReceiptRef(purchase.checkout_reference);
      setReceiptTime(new Date());
      setReceiptAmount(purchase.amount);
      setPurchasedCredits(selectedPkg.credits);
      setStep('success');
      announcePayment(selectedPkg.credits, purchase.amount);
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'We could not save your purchase. No credits were added. Try again.');
      setStep('payment');
    }
  }

  return <PaymentModal handleProofSubmit={handleProofSubmit} creditBalance={balance} creditModalStep={step} setCreditModalStep={setStep} selectedPkgId={packageId} setSelectedPkgId={setPackageId}
    selectedPkg={selectedPkg} receiptRef={receiptRef} receiptTime={receiptTime} receiptAmount={receiptAmount}
    paymentError={error} setPaymentError={setError} purchasedCredits={purchasedCredits}
    closeBuyCreditsModal={onClose} returnLabel="Return to report" />;
}

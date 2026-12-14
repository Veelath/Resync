/** Tells the app a payment went through, so it can show the payment notification wherever the person paid. */
export const PAYMENT_EVENT = 'resync:payment';
export function announcePayment(credits: number, amount: number) {
  window.dispatchEvent(new CustomEvent(PAYMENT_EVENT, { detail: { credits, amount } }));
}

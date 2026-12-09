// api.ts is loaded only when a payment is sent, so the form checks can be used (and tested) without it.

export type ProofMethod = 'gcash' | 'bank_transfer';
export const PROOF_METHOD_LABEL: Record<ProofMethod, string> = { gcash: 'GCash', bank_transfer: 'Bank transfer' };
export const PROOF_MAX_BYTES = 2 * 1024 * 1024;
export const PROOF_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

/** What the person typed and picked on the "upload proof of payment" form. */
export interface ProofPayment { method: ProofMethod; referenceNumber: string; payerName: string; file: File | null }

/** A plain-language problem with the form, or null when it can be sent. */
export function validateProof(method: ProofMethod | '', referenceNumber: string, payerName: string, file: File | null): string | null {
  // An administrator checks the payment against these, so both are required (migration 019).
  if (!method) return 'Choose how you paid.';
  if (payerName.trim().length > 120) return 'That name is too long.';
  if (referenceNumber.trim().length < 4) return 'Enter the reference number on your receipt (at least 4 characters).';
  if (!/^[A-Za-z0-9 -]{4,40}$/.test(referenceNumber.trim())) return 'The reference number can only have letters, numbers, spaces and dashes.';
  if (!file) return 'Attach your proof of payment: a screenshot or PDF of the receipt.';
  if (file && !PROOF_TYPES.includes(file.type)) return 'Upload a PNG, JPEG, WebP or PDF file.';
  if (file && file.size > PROOF_MAX_BYTES) return 'That file is larger than 2 MB. Please choose a smaller one.';
  return null;
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('We could not read that file. Please try another one.'));
    reader.readAsDataURL(file);
  });
}

/** Tells the app a payment was sent for verification, so it can say so wherever the person paid. */
export const PAYMENT_EVENT = 'resync:payment';
export function announcePayment(credits: number, amount: number) {
  window.dispatchEvent(new CustomEvent(PAYMENT_EVENT, { detail: { credits, amount } }));
}

/** Send the package's payment with its receipt for verification. The server records both together, or neither. */
export async function payWithProof(userId: string, pkg: { credits: number }, proof: ProofPayment) {
  const { purchaseCredits } = await import('../services/api');
  const result = await purchaseCredits(userId, pkg.credits, proof.method, proof.file ? {
    reference_number: proof.referenceNumber.trim(), payer_name: proof.payerName.trim() || undefined, file_name: proof.file.name,
    content_type: proof.file.type, proof_data: await toBase64(proof.file),
  } : undefined);
  return { checkout: result, balance: result.balance };
}

import { purchaseCredits, type PaymentMethod, type PurchaseResult } from '../services/api';

export type ProofMethod = PaymentMethod;
export const PROOF_METHOD_LABEL: Record<ProofMethod, string> = { gcash: 'GCash', bank_transfer: 'Bank transfer' };
export const PROOF_MAX_BYTES = 2 * 1024 * 1024;
export const PROOF_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
/** The same rule the server applies: 4 to 40 letters, numbers, spaces or dashes. */
export const REFERENCE_PATTERN = /^[A-Za-z0-9 -]{4,40}$/;

/** What the person typed and picked on the payment form. */
export interface ProofPayment { method: ProofMethod; referenceNumber: string; payerName: string; file: File | null }

/** A plain-language problem with the form, or null when it can be sent. */
export function validateProof(proof: ProofPayment): string | null {
  if (!REFERENCE_PATTERN.test(proof.referenceNumber.trim())) return 'Enter the reference number: 4 to 40 letters, numbers, spaces or dashes.';
  if (proof.payerName.trim().length > 120) return 'That name is too long.';
  if (!proof.file) return 'Attach a screenshot or PDF of your receipt.';
  if (!PROOF_TYPES.includes(proof.file.type)) return 'Upload a PNG, JPEG, WebP or PDF file.';
  if (proof.file.size > PROOF_MAX_BYTES) return 'That file is larger than 2 MB. Please choose a smaller one.';
  return null;
}

async function toBase64(file: File): Promise<string> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new Error('We could not read that file. Please try another one.');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Tells the app a payment went through, so it can show the payment notification wherever the person paid. */
export const PAYMENT_EVENT = 'resync:payment';
export function announcePayment(credits: number, amount: number) {
  window.dispatchEvent(new CustomEvent(PAYMENT_EVENT, { detail: { credits, amount } }));
}

/** Buy the package with the receipt attached. The form is checked first, so nothing is sent when it is wrong. */
export async function payWithProof(userId: string, pkg: { credits: number }, proof: ProofPayment): Promise<PurchaseResult> {
  const problem = validateProof(proof);
  const file = proof.file;
  if (problem || !file) throw new Error(problem ?? 'Attach a screenshot or PDF of your receipt.');
  return purchaseCredits(userId, pkg.credits, proof.method, {
    reference_number: proof.referenceNumber.trim(),
    payer_name: proof.payerName.trim() || undefined,
    file_name: file.name,
    content_type: file.type,
    proof_data: await toBase64(file),
  });
}

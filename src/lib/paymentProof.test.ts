import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROOF_MAX_BYTES, validateProof, type ProofPayment } from './paymentProof';

const receipt = (size = 1024, type = 'image/png', name = 'receipt.png') => new File([new Uint8Array(size)], name, { type });
const base: ProofPayment = { method: 'gcash', referenceNumber: 'GC 1234 5678', payerName: 'Juan Dela Cruz', file: receipt() };

test('a reference number needs 4 to 40 letters, numbers, spaces or dashes', () => {
  assert.equal(validateProof(base), null);
  assert.match(validateProof({ ...base, referenceNumber: 'abc' }) ?? '', /4 to 40/);
  assert.match(validateProof({ ...base, referenceNumber: 'AB/CD-1234' }) ?? '', /4 to 40/);
  assert.match(validateProof({ ...base, referenceNumber: 'A'.repeat(41) }) ?? '', /4 to 40/);
  assert.equal(validateProof({ ...base, referenceNumber: 'A'.repeat(40) }), null);
});

test('a receipt is required, must be PNG, JPEG, WebP or PDF, and at most 2 MB', () => {
  assert.match(validateProof({ ...base, file: null }) ?? '', /Attach a screenshot or PDF/);
  assert.match(validateProof({ ...base, file: receipt(PROOF_MAX_BYTES + 1) }) ?? '', /2 MB/);
  assert.equal(validateProof({ ...base, file: receipt(PROOF_MAX_BYTES) }), null);
  assert.match(validateProof({ ...base, file: receipt(10, 'text/plain', 'notes.txt') }) ?? '', /PNG, JPEG, WebP or PDF/);
  assert.equal(validateProof({ ...base, file: receipt(10, 'application/pdf', 'receipt.pdf') }), null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paymentChanges } from './paymentStatus.ts';
import { validateProof } from './paymentProof.ts';
import type { PaymentRequest } from '../services/api.ts';

const request = (id: string, status: PaymentRequest['status'], extra: Partial<PaymentRequest> = {}) =>
  ({ pymt_txn_id: id, reference: `RS-${id}`, status, credit_amount: 5, reject_reason: null, ...extra }) as PaymentRequest;

test('a waiting payment that is approved or rejected is announced once, with the reason', () => {
  const first = paymentChanges(null, [request('A', 'pending'), request('B', 'pending')]);
  assert.deepEqual(first.notices, []);
  const next = paymentChanges(first.seen, [request('A', 'approved'), request('B', 'rejected', { reject_reason: 'Wrong amount' })]);
  assert.deepEqual(next.notices.map(n => n.title), ['Payment approved', 'Payment rejected']);
  assert.match(next.notices[1].message, /Wrong amount\. No credits were added|Wrong amount No credits were added/);
  assert.deepEqual(paymentChanges(next.seen, [request('A', 'approved'), request('B', 'rejected')]).notices, []);
});

test('old decisions are not announced on the first look, but one decided before the app saw it waiting is', () => {
  assert.deepEqual(paymentChanges(null, [request('A', 'approved')]).notices, []);
  assert.deepEqual(paymentChanges({}, [request('C', 'approved')]).notices.map(n => n.title), ['Payment approved']);
});

test('a GCash or bank payment needs its reference number and receipt', () => {
  const file = { type: 'image/png', size: 1000 } as File;
  assert.equal(validateProof('gcash', '1234 567', '', file), null);
  assert.match(validateProof('gcash', '', '', file)!, /reference number/);
  assert.match(validateProof('gcash', '123', '', file)!, /reference number/);
  assert.match(validateProof('bank_transfer', 'REF-1234', '', null)!, /proof of payment/);
  assert.match(validateProof('gcash', 'REF-1234', '', { type: 'text/html', size: 10 } as File)!, /PNG, JPEG, WebP or PDF/);
  assert.match(validateProof('gcash', 'REF-1234', '', { type: 'image/png', size: 3 * 1024 * 1024 } as File)!, /larger than 2 MB/);
});

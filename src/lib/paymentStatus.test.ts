import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paymentChanges } from './paymentStatus.ts';
import type { MyPayment } from '../services/api.ts';

const request = (id: string, review_state: string, extra: Partial<MyPayment> = {}) =>
  ({ pymt_txn_id: id, reference: `RS-${id}`, reference_number: `GC-${id}`, status: 'approved', review_state, credit_amount: 5, credits_taken_back: 0, reject_reason: null, ...extra }) as MyPayment;

test('a purchase an administrator confirms or rejects is announced once, with the reason', () => {
  const first = paymentChanges(null, [request('A', 'unreviewed'), request('B', 'unreviewed')]);
  assert.deepEqual(first.notices, []);
  const next = paymentChanges(first.seen, [request('A', 'confirmed'), request('B', 'rejected', { reject_reason: 'Wrong amount', credits_taken_back: 5 })]);
  assert.deepEqual(next.notices.map(n => n.title), ['Payment confirmed', 'Payment rejected']);
  assert.match(next.notices[1].message, /^GC-B: Wrong amount\. 5 credits taken back\.$/);
  assert.deepEqual(paymentChanges(next.seen, [request('A', 'confirmed'), request('B', 'rejected')]).notices, []);
});

test('old decisions are not announced on the first look, but one decided before the app saw it unreviewed is', () => {
  assert.deepEqual(paymentChanges(null, [request('A', 'confirmed')]).notices, []);
  assert.deepEqual(paymentChanges({}, [request('C', 'confirmed')]).notices.map(n => n.title), ['Payment confirmed']);
});

test('a rejection decided in the same check as a confirmation comes last, so the pop-up shows it', () => {
  const first = paymentChanges(null, [request('R', 'unreviewed'), request('C', 'unreviewed')]);
  const next = paymentChanges(first.seen, [request('R', 'rejected', { reject_reason: 'Blurry' }), request('C', 'confirmed')]);
  assert.deepEqual(next.notices.map(n => n.title), ['Payment confirmed', 'Payment rejected']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PaymentHistory } from './PaymentHistory';
import type { MyPayment } from '../../services/api';

const base: MyPayment = {
  pymt_txn_id: 'p1', reference: 'CHK-1', status: 'approved', credit_amount: 5, amount: 125, method: 'gcash', reference_number: 'GC 1234 5678',
  payer_name: null, has_proof: true, submitted_at: '2026-12-10T03:00:00Z', reviewed_at: null, reject_reason: null, review_state: 'unreviewed', credits_taken_back: 0,
};
const payments: MyPayment[] = [
  base,
  { ...base, pymt_txn_id: 'p2', status: 'rejected', review_state: 'rejected', method: 'bank_transfer', reference_number: 'BT 2222 3333', reject_reason: 'The amount on the receipt is different.', credits_taken_back: 3 },
  { ...base, pymt_txn_id: 'p3', status: 'failed', review_state: 'not_required', has_proof: false, reference_number: 'GC 9999 0000' },
];

test('each payment shows its status and review state in words', () => {
  const html = renderToStaticMarkup(createElement(PaymentHistory, { payments, loading: false }));
  assert.match(html, /Credits added/);
  assert.match(html, /Waiting for review/);
  assert.match(html, /Not completed/);
  assert.match(html, /No credits were added\./);
  assert.match(html, /Bank transfer/);
});

test('a rejected payment shows its reason and the credits taken back', () => {
  const html = renderToStaticMarkup(createElement(PaymentHistory, { payments, loading: false }));
  assert.match(html, /Rejected/);
  assert.match(html, /Reason: The amount on the receipt is different\./);
  assert.match(html, /3 credits taken back/);
});

test('View receipt is offered only for payments that have a receipt', () => {
  const html = renderToStaticMarkup(createElement(PaymentHistory, { payments, loading: false }));
  assert.equal(html.split('View receipt').length - 1, 2);
});

test('a simulated checkout shows its gateway status, with no receipt and no review', () => {
  const simulated: MyPayment[] = ['paid', 'pending', 'cancelled', 'expired'].map((gateway_status, index) => ({
    ...base, pymt_txn_id: `s${index}`, provider: 'simulated', gateway_status: gateway_status as MyPayment['gateway_status'],
    method: gateway_status === 'paid' ? 'maya' : null, reference_number: '', has_proof: false, review_state: 'not_required', status: 'pending',
  }));
  const html = renderToStaticMarkup(createElement(PaymentHistory, { payments: simulated, loading: false }));
  assert.match(html, /<b>Paid<\/b>/);
  assert.match(html, /<b>Pending<\/b>/);
  assert.match(html, /<b>Cancelled<\/b>/);
  assert.match(html, /<b>Expired<\/b>/);
  assert.match(html, /Maya/);
  assert.doesNotMatch(html, /Waiting for review|No review needed/);
});

test('with no payments the page says so', () => {
  const html = renderToStaticMarkup(createElement(PaymentHistory, { payments: [], loading: false }));
  assert.match(html, /No payments yet/);
});

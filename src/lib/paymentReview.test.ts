import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_FILTERS, formatAmount, gatewayWord, isSimulated, methodWord, paymentsQuery, providerWord, reviewWord, rowStatusWord, statusWord } from './paymentReview';

test('the admin list asks the server only for the filters that are set, with paging', () => {
  assert.equal(paymentsQuery(NO_FILTERS, 0), 'limit=50&offset=0');
  assert.equal(
    paymentsQuery({ status: 'pending', reviewState: 'unreviewed', gatewayStatus: '', from: '2026-12-01', to: '2026-12-31' }, 50),
    'status=pending&review_state=unreviewed&from=2026-12-01&to=2026-12-31&limit=50&offset=50',
  );
  assert.equal(paymentsQuery({ ...NO_FILTERS, status: 'all' }, 100, 25), 'limit=25&offset=100');
});

test('the checkout status filter is sent as gateway_status', () => {
  assert.equal(paymentsQuery({ ...NO_FILTERS, gatewayStatus: 'expired' }, 0), 'gateway_status=expired&limit=50&offset=0');
});

test('receipt statuses, review states and methods are said in plain words', () => {
  assert.equal(statusWord('approved'), 'Credits added');
  assert.equal(statusWord('failed'), 'Not completed');
  assert.equal(reviewWord('unreviewed'), 'Not reviewed');
  assert.equal(reviewWord('rejected'), 'Rejected by admin');
  assert.equal(methodWord('bank_transfer'), 'Bank transfer');
  assert.equal(methodWord('gcash'), 'GCash');
  assert.equal(methodWord('maya'), 'Maya');
  assert.equal(methodWord(null), '—');
});

test('checkout statuses are Paid, Pending, Cancelled or Expired, and a row shows the one that applies to it', () => {
  assert.equal(gatewayWord('paid'), 'Paid');
  assert.equal(gatewayWord('pending'), 'Pending');
  assert.equal(gatewayWord('cancelled'), 'Cancelled');
  assert.equal(gatewayWord('expired'), 'Expired');
  assert.equal(gatewayWord(null), '—');
  assert.equal(providerWord('simulated'), 'Simulated checkout');
  assert.equal(providerWord('receipt'), 'GCash receipt');
  assert.equal(isSimulated({ provider: 'simulated' }), true);
  assert.equal(isSimulated({}), false);
  assert.equal(rowStatusWord({ provider: 'simulated', gateway_status: 'paid', status: 'pending' }), 'Paid');
  assert.equal(rowStatusWord({ provider: 'receipt', status: 'approved' }), 'Credits added');
});

test('amounts are shown in pesos with centavos', () => {
  assert.equal(formatAmount(1250), '₱1,250.00');
  assert.equal(formatAmount(25), '₱25.00');
});

test('the search, method and source filters are sent only when set', () => {
  assert.equal(paymentsQuery({ ...NO_FILTERS, method: 'maya', source: 'receipt', q: ' ana ' }, 0), 'method=maya&source=receipt&q=ana&limit=50&offset=0');
});

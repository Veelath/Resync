import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_FILTERS, formatAmount, methodWord, paymentsQuery, rejectReasonProblem, reviewWord, statusWord } from './paymentReview';

test('the admin list asks the server only for the filters that are set, with paging', () => {
  assert.equal(paymentsQuery(NO_FILTERS, 0), 'limit=50&offset=0');
  assert.equal(
    paymentsQuery({ status: 'pending', reviewState: 'unreviewed', from: '2026-12-01', to: '2026-12-31' }, 50),
    'status=pending&review_state=unreviewed&from=2026-12-01&to=2026-12-31&limit=50&offset=50',
  );
  assert.equal(paymentsQuery({ ...NO_FILTERS, status: 'all' }, 100, 25), 'limit=25&offset=100');
});

test('a rejection reason needs 3 to 500 characters, counted without surrounding spaces', () => {
  assert.match(rejectReasonProblem('no') ?? '', /at least 3/);
  assert.match(rejectReasonProblem('   ab   ') ?? '', /at least 3/);
  assert.equal(rejectReasonProblem('abc'), null);
  assert.equal(rejectReasonProblem('x'.repeat(500)), null);
  assert.match(rejectReasonProblem('x'.repeat(501)) ?? '', /500/);
});

test('statuses, review states and methods are said in plain words', () => {
  assert.equal(statusWord('approved'), 'Credits added');
  assert.equal(statusWord('failed'), 'Not completed');
  assert.equal(reviewWord('unreviewed'), 'Waiting for review');
  assert.equal(reviewWord('rejected'), 'Rejected by admin');
  assert.equal(methodWord('bank_transfer'), 'Bank transfer');
  assert.equal(methodWord('gcash'), 'GCash');
});

test('amounts are shown in pesos with centavos', () => {
  assert.equal(formatAmount(1250), '₱1,250.00');
  assert.equal(formatAmount(25), '₱25.00');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  appLink, checkoutPhase, checkoutPath, checkoutRequestBody, formatCountdown, parseCheckoutSession, parseCheckoutState, payRequestBody, resultPath, secondsLeft,
} from './checkout';

const NOW = Date.parse('2026-12-14T07:10:00Z');

test('the create request carries the package and the return target, nothing else', () => {
  assert.deepEqual(JSON.parse(checkoutRequestBody(20, 'web')), { credit_amount: 20, return_to: 'web' });
  assert.deepEqual(JSON.parse(payRequestBody('card')), { method: 'card' });
});

test('a checkout session is read with the amount, credits and address the server returns', () => {
  const session = parseCheckoutSession({ session_id: 'cs_sim_1', checkout_url: '/pay/cs_sim_1', status: 'pending', amount: 450, credits: 20, expires_at: '2026-12-14T07:30:00Z', return_to: 'app' });
  assert.deepEqual(session, { session_id: 'cs_sim_1', checkout_url: '/pay/cs_sim_1', status: 'pending', amount: 450, credits: 20, expires_at: '2026-12-14T07:30:00Z', return_to: 'app' });
});

test('numbers sent as text are read as numbers, and an unknown return target is the web', () => {
  const session = parseCheckoutSession({ session_id: 'cs_sim_2', amount: '25.0', credits: '1', return_to: 'something' });
  assert.equal(session.amount, 25);
  assert.equal(session.credits, 1);
  assert.equal(session.return_to, 'web');
});

test('a checkout state keeps the method, the paid time and the balance, and a missing method is null', () => {
  const state = parseCheckoutState({ session_id: 'cs_sim_3', status: 'paid', amount: 125, credits: 5, method: 'gcash', balance: 9, paid_at: '2026-12-14T07:02:00Z', return_to: 'web' });
  assert.equal(state.method, 'gcash');
  assert.equal(state.balance, 9);
  assert.equal(state.paid_at, '2026-12-14T07:02:00Z');
  const pending = parseCheckoutState({ session_id: 'cs_sim_3', status: 'pending', method: null, paid_at: null });
  assert.equal(pending.method, null);
  assert.equal(pending.paid_at, null);
  assert.equal(parseCheckoutState({ method: 'bank_transfer' }).method, null);
});

test('a pending session past its expiry is shown as expired, even before the server is asked', () => {
  assert.equal(checkoutPhase({ status: 'pending', expires_at: '2026-12-14T07:09:59Z' }, NOW), 'expired');
  assert.equal(checkoutPhase({ status: 'pending', expires_at: '2026-12-14T07:10:00Z' }, NOW), 'expired');
  assert.equal(checkoutPhase({ status: 'pending', expires_at: '2026-12-14T07:20:00Z' }, NOW), 'pending');
  assert.equal(checkoutPhase({ status: 'paid', expires_at: '2026-12-14T07:09:00Z' }, NOW), 'paid');
  assert.equal(checkoutPhase({ status: 'cancelled', expires_at: '2026-12-14T07:20:00Z' }, NOW), 'cancelled');
});

test('the countdown counts whole seconds down to zero and is shown as minutes and seconds', () => {
  assert.equal(secondsLeft('2026-12-14T07:30:00Z', NOW), 1200);
  assert.equal(secondsLeft('2026-12-14T07:09:00Z', NOW), 0);
  assert.equal(secondsLeft('not a time', NOW), 0);
  assert.equal(formatCountdown(1200), '20:00');
  assert.equal(formatCountdown(65), '1:05');
  assert.equal(formatCountdown(0), '0:00');
});

test('the pages and the app links are built from the session id, escaped', () => {
  assert.equal(checkoutPath('cs_sim_1'), '/pay/cs_sim_1');
  assert.equal(resultPath('return', 'cs_sim_1', false), '/payment/return?session=cs_sim_1');
  assert.equal(resultPath('cancelled', 'cs_sim_1', true), '/payment/cancelled?session=cs_sim_1&return_to=app');
  assert.equal(appLink('return', 'cs_sim_1'), 'com.resync.app://payment/return?session=cs_sim_1');
  assert.equal(appLink('cancelled', 'a b'), 'com.resync.app://payment/cancelled?session=a%20b');
});

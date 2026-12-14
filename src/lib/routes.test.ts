import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readRoute, routePath } from './routes';

test('the checkout pages are read with their session id', () => {
  assert.deepEqual(readRoute('/pay/cs_sim_ab12'), { screen: 'pay', scanId: 'cs_sim_ab12' });
  assert.deepEqual(readRoute('/payment/return?session=cs_sim_ab12'), { screen: 'payment-return', scanId: 'cs_sim_ab12' });
  assert.deepEqual(readRoute('/payment/cancelled?session=cs_sim_ab12&return_to=app'), { screen: 'payment-cancelled', scanId: 'cs_sim_ab12' });
  assert.deepEqual(readRoute('/payment/return'), { screen: 'payment-return', scanId: undefined });
});

test('the checkout pages are written back as their addresses', () => {
  assert.equal(routePath('pay', 'cs_sim_ab12'), '/pay/cs_sim_ab12');
  assert.equal(routePath('payment-return', 'cs_sim_ab12'), '/payment/return?session=cs_sim_ab12');
  assert.equal(routePath('payment-cancelled', 'a b'), '/payment/cancelled?session=a%20b');
});

test('the existing pages still resolve as before', () => {
  assert.deepEqual(readRoute('/dashboard'), { screen: 'dashboard' });
  assert.deepEqual(readRoute('/results/abc'), { screen: 'results', scanId: 'abc' });
  assert.deepEqual(readRoute('/sample'), { screen: 'results', sample: true });
  assert.equal(readRoute('/nope').unknown, true);
  assert.equal(routePath('results', 'abc'), '/results/abc');
});

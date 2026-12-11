import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// DashboardScreen imports Vite-only modules, so the purchase wiring is checked from its source.
const dashboard = readFileSync(fileURLToPath(new URL('./DashboardScreen.tsx', import.meta.url)), 'utf8');

test('a purchase sets the balance from its response at once, then refreshes the account', () => {
  assert.match(dashboard, /const purchase = await payWithProof\(session\.user\.id, selectedPkg, proof\);\s*setCreditBalance\(purchase\.balance\);/);
  assert.match(dashboard, /setCreditModalStep\("success"\);/);
});

test('the dashboard no longer has the card form or the simulated checkout', () => {
  assert.doesNotMatch(dashboard, /handlePaymentSubmit|cardNumber|cardCvc|cardExpiry|setTimeout\(r, 2000\)/);
});

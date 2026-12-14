import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// DashboardScreen imports Vite-only modules, so the purchase wiring is checked from its source.
const dashboard = readFileSync(fileURLToPath(new URL('./DashboardScreen.tsx', import.meta.url)), 'utf8');

test('Continue creates a web checkout for the chosen package and opens its page', () => {
  assert.match(dashboard, /const checkout = await createCheckout\(selectedPkg\.credits, "web"\);/);
  assert.match(dashboard, /onNavigate\("pay", false, checkout\.session_id\);/);
});

test('the dashboard no longer has the receipt upload, the card form or the simulated timer', () => {
  assert.doesNotMatch(dashboard, /payWithProof|handleProofSubmit|receiptRef|purchaseCredits|cardNumber|cardCvc|cardExpiry|setTimeout\(r, 2000\)/);
});

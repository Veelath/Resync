import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The pages import Vite-only modules (the stylesheet and the API client), so they are checked from their source, as the admin pages are.
const pages = readFileSync(fileURLToPath(new URL('./CheckoutPages.tsx', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../../App.tsx', import.meta.url)), 'utf8');

test('the checkout page says it is test mode and offers Pay and Cancel while the session is pending', () => {
  assert.match(pages, /Test mode: no real money is charged\./);
  assert.match(pages, /Pay PHP \{amountText\(checkout\.amount\)\}/);
  assert.match(pages, />Cancel<\/button>/);
  assert.match(pages, /\{pending \? \(/);
});

test('the methods are GCash, Maya and Card, with no card number, CVC or expiry fields', () => {
  assert.match(pages, /CHECKOUT_METHODS/);
  assert.doesNotMatch(pages, /cardNumber|cvc|cvv|expiry|card number/i);
});

test('Pay cannot be sent twice: a second click while a request runs does nothing', () => {
  assert.match(pages, /if \(busyRef\.current \|\| !checkout\) return;/);
  assert.match(pages, /disabled=\{busy\}/);
});

test('an expired, cancelled or paid session shows its state instead of the buttons', () => {
  assert.match(pages, /This checkout has expired\./);
  assert.match(pages, /This checkout was cancelled\. Nothing was charged\./);
  assert.match(pages, /This checkout is already paid\./);
});

test('a paid session goes to the return page, and a cancelled one to the cancelled page', () => {
  assert.match(pages, /if \(next\.status === 'paid'\) onOpenPath\(resultPath\('return', sessionId,/);
  assert.match(pages, /onOpenPath\(resultPath\('cancelled', sessionId,/);
});

test('the return page polls the checkout every 2 seconds for up to 30 seconds', () => {
  assert.match(pages, /const POLL_MS = 2000;/);
  assert.match(pages, /const POLL_LIMIT_MS = 30_000;/);
  assert.match(pages, /timer = setTimeout\(poll, POLL_MS\);/);
  assert.match(pages, /Date\.now\(\) - started >= POLL_LIMIT_MS/);
});

test('the return page says what happened, with the credits and the new balance', () => {
  assert.match(pages, /`Payment received: \$\{credits\(checkout\.credits\)\} added\. New balance: \$\{checkout\.balance\}\.`/);
  assert.match(pages, /announcePayment\(checkout\.credits, checkout\.amount\)/);
});

test('the cancelled page says nothing was charged', () => {
  assert.match(pages, /Payment cancelled\. Nothing was charged\./);
});

test('the app return redirects to the app link, and keeps a visible Back to the app link', () => {
  assert.match(pages, /window\.location\.href = appLink\('return', sessionId\)/);
  assert.match(pages, /window\.location\.href = appLink\('cancelled', sessionId\)/);
  assert.match(pages, /Back to the app/);
  assert.match(pages, /new URLSearchParams\(window\.location\.search\)\.get\('return_to'\) === 'app'/);
});

test('the app opens the three checkout pages, and a signed-out visitor is sent to sign in first', () => {
  assert.match(app, /\{screen === "pay" && <PayScreen/);
  assert.match(app, /\{screen === "payment-return" && <PaymentReturnScreen/);
  assert.match(app, /\{screen === "payment-cancelled" && <PaymentCancelledScreen/);
  assert.match(app, /SIGNED_IN_SCREENS\.includes\(target\)/);
});

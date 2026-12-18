import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rememberResultReturn, resultReturnFor } from './payReturn';

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
}

test('the report a checkout was opened from is found again by the checkout id', () => {
  const where = memory();
  rememberResultReturn('chk_1', 'run-123', where);
  assert.equal(resultReturnFor('chk_1', where), 'run-123');
  assert.equal(resultReturnFor('chk_2', where), null);          // another checkout has no such report
});

test('nothing is kept for an id that does not look like a report id, and a closed store is not an error', () => {
  const where = memory();
  rememberResultReturn('chk_1', '../admin?x=1', where);
  assert.equal(resultReturnFor('chk_1', where), null);
  assert.equal(resultReturnFor('', where), null);
  assert.doesNotThrow(() => rememberResultReturn('chk_1', 'run-123', null));
  assert.equal(resultReturnFor('chk_1', null), null);
});

test('the buy window passes the report on, and every checkout page offers the way back', () => {
  const launcher = readFileSync(new URL('../screens/results/ResultsCheckout.tsx', import.meta.url), 'utf8');
  assert.match(launcher, /rememberResultReturn\(checkout\.session_id, resultId\)/);
  const pages = readFileSync(new URL('../screens/payment/CheckoutPages.tsx', import.meta.url), 'utf8');
  assert.match(pages, /Back to the result screen/);
  assert.match(pages, /resultReturnFor\(sessionId\)/);
});

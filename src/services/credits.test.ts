import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { API_BASE_URL, confirmAdminPayment, getAdminPayments, getMyPayments, isAdministrator, rejectAdminPayment } from './api';
import { payWithProof, PROOF_MAX_BYTES, type ProofPayment } from '../lib/paymentProof';

type Call = { url: string; init: RequestInit };
const realFetch = globalThis.fetch;
let calls: Call[] = [];

function mockFetch(status: number, body: unknown) {
  calls = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
}

afterEach(() => { globalThis.fetch = realFetch; });

const receipt = new File([new Uint8Array([1, 2, 3])], 'receipt.png', { type: 'image/png' });
const gcash: ProofPayment = { method: 'gcash', referenceNumber: 'GC 1234 5678', payerName: 'Juan Dela Cruz', file: receipt };
const purchased = { pymt_txn_id: 'p1', checkout_reference: 'CHK-1', amount: 125, credit_amount: 5, balance: 17, method: 'gcash', status: 'approved', review_state: 'unreviewed' };

test('buying with GCash sends the receipt and returns the balance at once', async () => {
  mockFetch(200, purchased);
  const result = await payWithProof('user-1', { credits: 5 }, gcash);
  assert.equal(result.balance, 17);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${API_BASE_URL}/api/credits/purchase`);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal((calls[0].init.headers as Record<string, string>)['X-User-Id'], 'user-1');
  const body = JSON.parse(String(calls[0].init.body));
  assert.deepEqual(Object.keys(body).sort(), ['credit_amount', 'method', 'proof']);
  assert.equal(body.method, 'gcash');
  assert.equal(body.credit_amount, 5);
  assert.deepEqual(body.proof, { reference_number: 'GC 1234 5678', payer_name: 'Juan Dela Cruz', file_name: 'receipt.png', content_type: 'image/png', proof_data: 'AQID' });
});

test('buying with bank transfer sends the right method, and leaves out a blank payer name', async () => {
  mockFetch(200, { ...purchased, method: 'bank_transfer' });
  await payWithProof('user-1', { credits: 5 }, { ...gcash, method: 'bank_transfer', payerName: '   ' });
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.method, 'bank_transfer');
  assert.equal('payer_name' in body.proof, false);
});

test('a receipt that is too large or of the wrong type is refused before anything is sent', async () => {
  mockFetch(200, purchased);
  const large = new File([new Uint8Array(PROOF_MAX_BYTES + 1)], 'large.png', { type: 'image/png' });
  await assert.rejects(payWithProof('user-1', { credits: 5 }, { ...gcash, file: large }), /2 MB/);
  await assert.rejects(payWithProof('user-1', { credits: 5 }, { ...gcash, file: new File(['x'], 'a.txt', { type: 'text/plain' }) }), /PNG, JPEG, WebP or PDF/);
  assert.equal(calls.length, 0);
});

test('the server message for a used reference number, and for the other refusals, is shown as it is', async () => {
  for (const [status, detail] of [
    [409, 'That reference number was already used.'],
    [422, 'Enter a reference number of 4 to 40 characters.'],
    [413, 'The receipt is larger than 2 MB.'],
    [503, 'The purchase could not be recorded. Nothing was charged.'],
  ] as const) {
    mockFetch(status, { detail });
    await assert.rejects(payWithProof('user-1', { credits: 5 }, gcash), { message: detail });
  }
});

test('confirm calls the confirm route and adds nothing; reject sends the reason and reports credits taken back', async () => {
  mockFetch(200, { status: 'approved', changed: true, credited: false, balance: 9 });
  const confirmed = await confirmAdminPayment('abc-1');
  assert.equal(confirmed.credited, false);
  assert.equal(calls[0].url, `${API_BASE_URL}/api/admin/payments/abc-1/confirm`);
  assert.equal(calls[0].init.method, 'POST');

  mockFetch(200, { status: 'rejected', changed: true, credited: false, credits_taken_back: 3, balance: 6 });
  const rejected = await rejectAdminPayment('abc-1', 'Receipt is unreadable');
  assert.equal(rejected.credits_taken_back, 3);
  assert.equal(rejected.balance, 6);
  assert.equal(calls[0].url, `${API_BASE_URL}/api/admin/payments/abc-1/reject`);
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { reason: 'Receipt is unreadable' });
});

test('an administrator refusal or a conflict is shown as the server words it', async () => {
  mockFetch(403, { detail: 'Only administrators can do this.' });
  await assert.rejects(confirmAdminPayment('abc-1'), { message: 'Only administrators can do this.' });
  mockFetch(409, { detail: 'This payment was confirmed, so it cannot be rejected.' });
  await assert.rejects(rejectAdminPayment('abc-1', 'Not a valid receipt'), { message: 'This payment was confirmed, so it cannot be rejected.' });
});

test('the admin list, the administrator check and the student list use their own routes', async () => {
  mockFetch(200, { items: [], total: 0, limit: 50, offset: 0, pending_count: 0 });
  await getAdminPayments('status=pending&limit=50&offset=0');
  assert.equal(calls[0].url, `${API_BASE_URL}/api/admin/payments?status=pending&limit=50&offset=0`);

  mockFetch(200, { is_admin: false });
  assert.equal(await isAdministrator(), false);
  assert.equal(calls[0].url, `${API_BASE_URL}/api/admin/me`);

  mockFetch(200, { items: [] });
  assert.deepEqual(await getMyPayments('user-1'), []);
  assert.equal(calls[0].url, `${API_BASE_URL}/api/credits/payments`);
});

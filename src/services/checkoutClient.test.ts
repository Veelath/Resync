import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { API_BASE_URL, cancelCheckout, createCheckout, getCheckout, payCheckout } from './api';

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

const session = {
  session_id: 'cs_sim_ab12', checkout_url: '/pay/cs_sim_ab12', status: 'pending', amount: 125, credits: 5,
  expires_at: '2026-12-14T07:30:00Z', return_to: 'web',
};
const state = {
  session_id: 'cs_sim_ab12', status: 'paid', amount: 125, credits: 5, method: 'maya', created_at: '2026-12-14T07:00:00Z',
  expires_at: '2026-12-14T07:30:00Z', paid_at: '2026-12-14T07:02:00Z', balance: 17, return_to: 'app',
};

test('createCheckout sends the package and the return target, and maps the checkout address', async () => {
  mockFetch(200, session);
  const result = await createCheckout(5, 'web');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${API_BASE_URL}/api/payments/checkout`);
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { credit_amount: 5, return_to: 'web' });
  assert.equal(result.session_id, 'cs_sim_ab12');
  assert.equal(result.checkout_url, '/pay/cs_sim_ab12');
  assert.equal(result.amount, 125);
  assert.equal(result.credits, 5);
  assert.equal(result.return_to, 'web');
});

test('createCheckout defaults the return target to the web and keeps the app when asked', async () => {
  mockFetch(200, { ...session, return_to: 'app' });
  await createCheckout(1, 'app');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { credit_amount: 1, return_to: 'app' });
  mockFetch(200, session);
  await createCheckout(20);
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { credit_amount: 20, return_to: 'web' });
});

test('getCheckout reads the session by its id and maps the state, including the balance and the method', async () => {
  mockFetch(200, state);
  const result = await getCheckout('cs_sim_ab12');
  assert.equal(calls[0].url, `${API_BASE_URL}/api/payments/cs_sim_ab12`);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(result.status, 'paid');
  assert.equal(result.method, 'maya');
  assert.equal(result.balance, 17);
  assert.equal(result.paid_at, '2026-12-14T07:02:00Z');
  assert.equal(result.return_to, 'app');
});

test('a pending session has no method and no paid time yet', async () => {
  mockFetch(200, { ...state, status: 'pending', method: null, paid_at: null });
  const result = await getCheckout('cs_sim_ab12');
  assert.equal(result.method, null);
  assert.equal(result.paid_at, null);
});

test('payCheckout posts the chosen method to the pay route', async () => {
  mockFetch(200, state);
  const result = await payCheckout('cs_sim_ab12', 'maya');
  assert.equal(calls[0].url, `${API_BASE_URL}/api/payments/cs_sim_ab12/pay`);
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { method: 'maya' });
  assert.equal(result.status, 'paid');
});

test('cancelCheckout posts to the cancel route with no body', async () => {
  mockFetch(200, { ...state, status: 'cancelled', paid_at: null });
  const result = await cancelCheckout('cs_sim_ab12');
  assert.equal(calls[0].url, `${API_BASE_URL}/api/payments/cs_sim_ab12/cancel`);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.body, undefined);
  assert.equal(result.status, 'cancelled');
});

test('a session id with characters that are not safe in a path is encoded', async () => {
  mockFetch(200, state);
  await getCheckout('a/b c');
  assert.equal(calls[0].url, `${API_BASE_URL}/api/payments/a%2Fb%20c`);
});

test('the server message for a refused checkout is shown as it is', async () => {
  for (const [status, detail] of [
    [409, 'This checkout has expired. Start a new purchase.'],
    [404, 'Checkout not found.'],
    [422, 'Unknown package.'],
    [503, 'Test payments are not switched on.'],
  ] as const) {
    mockFetch(status, { detail });
    await assert.rejects(payCheckout('cs_sim_ab12', 'gcash'), { message: detail });
  }
});

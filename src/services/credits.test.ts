import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { API_BASE_URL, getAdminPayments, getMyPayments, isAdministrator } from './api';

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

test('the admin list passes its filters, including the checkout status, to the admin route', async () => {
  mockFetch(200, { items: [], total: 0, limit: 50, offset: 0, pending_count: 0 });
  await getAdminPayments('gateway_status=paid&limit=50&offset=0');
  assert.equal(calls[0].url, `${API_BASE_URL}/api/admin/payments?gateway_status=paid&limit=50&offset=0`);
});

test('the administrator check and the student list use their own routes', async () => {
  mockFetch(200, { is_admin: false });
  assert.equal(await isAdministrator(), false);
  assert.equal(calls[0].url, `${API_BASE_URL}/api/admin/me`);

  mockFetch(200, { items: [] });
  assert.deepEqual(await getMyPayments('user-1'), []);
  assert.equal(calls[0].url, `${API_BASE_URL}/api/credits/payments`);
});

test('a student list item from the simulated checkout keeps its provider and gateway status', async () => {
  mockFetch(200, {
    items: [{
      pymt_txn_id: 'p9', reference: 'cs_sim_x', status: 'pending', credit_amount: 1, amount: 25, method: null,
      reference_number: '', payer_name: null, has_proof: false, submitted_at: '2026-12-14T07:00:00Z', reviewed_at: null,
      reject_reason: null, review_state: 'not_required', credits_taken_back: 0,
      provider: 'simulated', gateway_status: 'pending', session_id: 'cs_sim_x', paid_at: null,
    }],
  });
  const [item] = await getMyPayments('user-1');
  assert.equal(item.provider, 'simulated');
  assert.equal(item.gateway_status, 'pending');
  assert.equal(item.session_id, 'cs_sim_x');
});

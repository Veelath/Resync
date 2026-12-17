import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdminOverviewCards } from './AdminOverview';
import type { AdminOverview } from '../../services/api';

const overview: AdminOverview = {
  philippine_date: '2026-12-12',
  all_time: { count: 12, credits: 340, amount: 8500 },
  today: { count: 2, credits: 10, amount: 250 },
  by_status: { pending: 1, approved: 9, rejected: 1, failed: 1 },
  by_review_state: { unreviewed: 4, confirmed: 5, rejected: 1, not_required: 2 },
  unreviewed_count: 4,
};
const render = (value: AdminOverview | null, error = '') => renderToStaticMarkup(createElement(AdminOverviewCards, { overview: value, error }));

test('the overview shows the all-time and today totals', () => {
  const html = render(overview);
  assert.match(html, /₱8,500\.00/);
  assert.match(html, />340</);
  assert.match(html, /12 transactions/);
  assert.match(html, /Today, 2026-12-12/);
  assert.match(html, /₱250\.00/);
});

test('checkout success is paid checkouts out of all checkouts', () => {
  const html = render({ ...overview, by_gateway_status: { pending: 2, paid: 5, cancelled: 1, expired: 2 } });
  assert.match(html, />50%</);
  assert.match(html, /5 of 10 checkouts paid/);
  assert.match(html, /Expired<\/dt><dd[^>]*>2</);
});

test('an older server without gateway counts shows zeros and no made-up rate', () => {
  const html = render(overview);
  assert.match(html, /Paid<\/dt><dd[^>]*>0</);
  assert.match(html, /No checkouts yet/);
});

test('old receipts are history, with no action to take', () => {
  const html = render(overview);
  assert.match(html, /History only/);
  assert.match(html, /Credits added<\/dt><dd[^>]*>9</);
  assert.doesNotMatch(html, />Confirm<|>Reject<|confirm or reject/i);
});

test('the overview says when the totals cannot be loaded', () => {
  assert.match(render(null, 'The totals could not be loaded. Try again.'), /role="alert"[^>]*>The totals could not be loaded/);
});

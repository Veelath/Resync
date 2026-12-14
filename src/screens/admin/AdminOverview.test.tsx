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

test('the overview shows the all-time and today totals', () => {
  const html = renderToStaticMarkup(createElement(AdminOverviewCards, { overview, error: '' }));
  assert.match(html, />12</);
  assert.match(html, />340</);
  assert.match(html, /₱8,500\.00/);
  assert.match(html, /Today, 2026-12-12/);
  assert.match(html, /₱250\.00/);
});

test('the old receipts still awaiting review are shown as history, with no action to take', () => {
  const html = renderToStaticMarkup(createElement(AdminOverviewCards, { overview, error: '' }));
  assert.match(html, /aria-label="Old receipts awaiting review"/);
  assert.match(html, />4<\/p>/);
  assert.match(html, /History only; nothing is changed here\./);
  assert.doesNotMatch(html, />Confirm<|>Reject<|confirm or reject/i);
});

test('the overview counts simulated checkouts by gateway status', () => {
  const html = renderToStaticMarkup(createElement(AdminOverviewCards, {
    overview: { ...overview, by_gateway_status: { pending: 2, paid: 5, cancelled: 1, expired: 3 } }, error: '',
  }));
  assert.match(html, /aria-label="By checkout status"/);
  assert.match(html, /Paid<\/dt><dd[^>]*>5</);
  assert.match(html, /Expired<\/dt><dd[^>]*>3</);
});

test('an older server without gateway counts still shows the overview, with zeros', () => {
  const html = renderToStaticMarkup(createElement(AdminOverviewCards, { overview, error: '' }));
  assert.match(html, /Paid<\/dt><dd[^>]*>0</);
});

test('the overview counts by status and by review state', () => {
  const html = renderToStaticMarkup(createElement(AdminOverviewCards, { overview, error: '' }));
  assert.match(html, /Credits added<\/dt><dd[^>]*>9</);
  assert.match(html, /Waiting for review<\/dt><dd[^>]*>4</);
});

test('the overview says when the totals cannot be loaded', () => {
  const html = renderToStaticMarkup(createElement(AdminOverviewCards, { overview: null, error: 'The totals could not be loaded. Try again.' }));
  assert.match(html, /role="alert"[^>]*>The totals could not be loaded/);
});

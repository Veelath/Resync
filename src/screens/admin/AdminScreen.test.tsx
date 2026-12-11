import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// AdminScreen imports Vite-only modules (the logo), so it is checked from its source, as DashboardHeader is.
const screen = readFileSync(fileURLToPath(new URL('./AdminScreen.tsx', import.meta.url)), 'utf8');

test('a non-administrator who opens the admin page is sent to the dashboard', () => {
  assert.match(screen, /isAdministrator\(\)[\s\S]*?if \(isAdmin\) setAccess\('admin'\);\s*else onNavigate\('dashboard'\);/);
});

test('the overview and the transactions load only once the administrator check has passed', () => {
  assert.match(screen, /if \(access === 'admin'\) loadOverview\(\);/);
  assert.match(screen, /\{access === 'admin' && \(/);
});

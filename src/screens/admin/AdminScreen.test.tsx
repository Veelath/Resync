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

const app = readFileSync(fileURLToPath(new URL('../../App.tsx', import.meta.url)), 'utf8');

test('an administrator account is brought to /admin from any page and sees no student page while that is checked', () => {
  assert.match(app, /if \(!adminRole \|\| \['admin', 'reset-password', 'privacy', 'terms'\]\.includes\(screen\)\) return;\s*window\.history\.replaceState\(.*'\/admin'\);\s*showRoute\('\/admin'/);
  assert.match(app, /if \(sessionLoading \|\| \(session && adminRole === null && screen !== 'reset-password'\)\)/);
});

test('the admin page offers Log out instead of a way back to the student dashboard', () => {
  assert.match(screen, /onClick=\{onLogout\}[^>]*>Log out</);
  assert.doesNotMatch(screen, /Back to dashboard/);
});

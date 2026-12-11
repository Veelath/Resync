import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// DashboardHeader imports Vite-only modules (the @/ alias and .webp logos), so it cannot be rendered under node.
// These checks read the source instead: the Admin entry exists only behind isAdmin, and the dashboard fills isAdmin from the server.
const header = readFileSync(fileURLToPath(new URL('./DashboardHeader.tsx', import.meta.url)), 'utf8');
const dashboard = readFileSync(fileURLToPath(new URL('./DashboardScreen.tsx', import.meta.url)), 'utf8');

test('the Admin menu entry is added only when isAdmin is true', () => {
  assert.match(header, /\]\.concat\(isAdmin \? \[\{\s*label: "Admin",\s*action: \(\) => onNavigate\("admin"\)/);
  assert.match(header, /Usage \/ Credits/);
});

test('the dashboard takes isAdmin from the server check, not from the page', () => {
  assert.match(dashboard, /isAdministrator\(\)\.then\(setIsAdmin\)\.catch\(\(\) => setIsAdmin\(false\)\)/);
  assert.match(dashboard, /isAdmin=\{isAdmin\}/);
});

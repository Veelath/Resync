import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Routes the server has retired (instant credits): no source file may call them.
const RETIRED = [
  /\/api\/credits\/checkout\b/,
  /\/api\/credits\/confirm\b/,
  /\/api\/credits\/proof\b/,
  /\/api\/credits\/purchase\b/,
  /\/api\/admin\/payments\/[^'"`\s]*\/approve\b/,
  /\/api\/admin\/payments\/[^'"`\s]*\/confirm\b/,
  /\/api\/admin\/payments\/[^'"`\s]*\/reject\b/,
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts') && !entry.name.endsWith('.test.tsx') ? [path] : [];
  });
}

// The admin page only monitors: no Confirm or Reject control and no call that changes a purchase remains.
const MONITOR_ONLY = [
  /\bconfirmAdminPayment\b/,
  /\brejectAdminPayment\b/,
  /\bpayWithProof\b/,
  />\s*Confirm\b/,
  />\s*Reject\b/,
  /Reject payment/,
  /Confirm or reject/i,
];

test('the admin screens have no Confirm or Reject control, and nothing calls a confirm, reject or approve route', () => {
  const screens = fileURLToPath(new URL('../screens/admin/', import.meta.url));
  const admin = readdirSync(screens).filter(name => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name));
  const api = readFileSync(fileURLToPath(new URL('./api.ts', import.meta.url)), 'utf8');
  const hits = [...admin.map(name => join(screens, name)), fileURLToPath(new URL('./api.ts', import.meta.url))].flatMap(file => {
    const text = readFileSync(file, 'utf8');
    return [...RETIRED, ...MONITOR_ONLY].filter(pattern => pattern.test(text)).map(pattern => `${file}: ${pattern.source}`);
  });
  assert.ok(api.includes('getAdminPayments'), 'the scan should see the admin client');
  assert.deepEqual(hits, []);
});

test('no source file calls the retired checkout, confirm, proof or approve routes', () => {
  const src = fileURLToPath(new URL('../', import.meta.url));
  const files = sourceFiles(src);
  assert.ok(files.length > 100, 'the scan should see the whole of src');
  const hits = files.flatMap(file => {
    const text = readFileSync(file, 'utf8');
    return RETIRED.filter(pattern => pattern.test(text)).map(pattern => `${file}: ${pattern.source}`);
  });
  assert.deepEqual(hits, []);
});

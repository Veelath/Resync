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
  /\/api\/admin\/payments\/[^'"`\s]*\/approve\b/,
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts') && !entry.name.endsWith('.test.tsx') ? [path] : [];
  });
}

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

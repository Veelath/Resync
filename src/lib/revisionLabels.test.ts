import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { forgetSnapshot, hashText, previousFindings, registerReport, snapshotOf } from './revisionLabels';
import type { V7ScanResponse } from '../services/v7Result';

const row = (a: string, b: string, quotes: string[], severity: 'Critical' | 'Moderate' | 'Minor' = 'Moderate', within?: string) => ({
  order: 1, section_a: a, section_b: b, categories: [], charged: null, why: '', relationship: '', cross_check: false,
  basis: { kind: 'design-decision' as const, strength: null, sources: [], note: '' }, result: 'problem' as const, severity,
  points: { Critical: 15, Moderate: 5, Minor: 1 }[severity], counts: true, evidence: quotes.map(quote => ({ section: a, quote })), ...(within ? { within } : {}) });
const names = ['abstract', 'network design', 'methodology', 'results', 'conclusion'];
const report = (runId: string, overall: number, rows: ReturnType<typeof row>[], noScore = false): V7ScanResponse => ({
  analysis_run_id: runId, user_id: 'u1', overall_coherence_score: overall, manuscript_sections: names.map(name => ({ name, text: '' })),
  scoring: { ledger: rows, no_score: noScore } } as unknown as V7ScanResponse);
const memory = () => { const data = new Map<string, string>(); return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) }; };
const android = row('abstract', 'network design', ['Android OS, version 8.0 and above.', 'Android 9+ or iOS 13+'], 'Moderate', 'network design');

test('only hashes of the quoted sentences are kept, never the text', () => {
  const stored = JSON.stringify(snapshotOf(report('r1', 95, [android])));
  assert.ok(!stored.includes('Android OS')); assert.ok(stored.includes(hashText('Android OS, version 8.0 and above.')));
});

test('a report with no score is not remembered', () => {
  assert.equal(snapshotOf(report('r1', 0, [], true)), null);
  const storage = memory();
  registerReport('u1', report('r1', 0, [], true), storage);
  assert.equal(previousFindings('u1', storage), undefined);
});

test('a report is remembered per person, and signing out forgets it', () => {
  const storage = memory();
  registerReport('u1', report('r1', 95, [android]), storage);
  assert.equal(previousFindings('u1', storage)?.length, 1);
  assert.equal(previousFindings('u2', storage), undefined);   // another person's browser data is separate
  forgetSnapshot('u1', storage);
  assert.equal(previousFindings('u1', storage), undefined);
});

test('without browser storage nothing breaks', () => {
  registerReport('u1', report('r1', 95, [android]), undefined);   // does not throw
  assert.equal(previousFindings('u1', undefined), undefined);
});

test('a rescan sends the earlier problems as sections, grades and sentence hashes of whole sentences, never text (2026-12-18)', () => {
  const quoted = row('methodology', 'results', ['significant (p = 0.088)'], 'Moderate');   // the AI quoted only part of the sentence
  const first = report('r1', 95, [quoted]);
  first.manuscript_sections = [{ name: 'methodology', text: 'Fine.' }, { name: 'results', text: 'Leadership was significant (p = 0.088). Other text.' }] as never;
  const storage = memory();
  registerReport('u1', first, storage);
  const sent = previousFindings('u1', storage)!;
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].anchors, [{ section: 'results', hash: hashText('Leadership was significant (p = 0.088).') }]);   // the whole sentence
  assert.equal(sent[0].severity, 'Moderate');
  assert.doesNotMatch(JSON.stringify(sent), /Leadership|0\.088/);
  assert.equal(previousFindings('u2', storage), undefined);                       // another user's browser data is never used
  assert.equal(previousFindings('u1', storage, Date.now() + 31 * 86_400_000), undefined);   // an old report is not used
});

test('a problem one report missed is still sent from an earlier report of the same browser, once, at its highest grade (2026-12-18)', () => {
  const a = row('methodology', 'results', ['The sample was 292 students.'], 'Critical');
  const b = row('results', 'conclusion', ['The relationship was significant (p = 0.088).'], 'Moderate');
  const first = report('r1', 80, [a, b]);
  first.manuscript_sections = [{ name: 'methodology', text: 'The sample was 292 students.' }, { name: 'results', text: 'The relationship was significant (p = 0.088).' }] as never;
  const second = report('r2', 90, [row('results', 'conclusion', ['The relationship was significant (p = 0.088).'], 'Minor')]);   // the AI missed one and graded the other lower
  second.manuscript_sections = first.manuscript_sections;
  const storage = memory();
  registerReport('u1', first, storage);
  registerReport('u1', second, storage);
  registerReport('u1', second, storage);                                          // reopening a report does not duplicate it
  const sent = previousFindings('u1', storage)!;
  assert.equal(sent.length, 2);                                                   // both problems, though the newest report listed one
  assert.equal(sent.find(item => item.label.includes('results'))?.severity, 'Moderate');   // the highest grade of the two reports
});

test('a browser that kept only the earlier layout (current and previous) is still read', () => {
  const storage = memory();
  const snapshot = snapshotOf(report('r1', 95, [android]))!;
  storage.setItem('resync.lastScan.u1', JSON.stringify({ version: 1, current: snapshot, previous: null }));
  assert.equal(previousFindings('u1', storage)?.length, 1);
});

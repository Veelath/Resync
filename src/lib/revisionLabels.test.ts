import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { compare, forgetSnapshot, hashText, previousFindings, registerReport, sameDocument, snapshotOf } from './revisionLabels';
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

test('a problem that is gone is "no longer found" and its points are listed as removed', () => {
  const before = snapshotOf(report('r1', 95, [android]))!;
  const summary = compare(before, report('r2', 100, []));
  assert.deepEqual(summary.items.map(item => item.status), ['no_longer_found']);
  assert.equal(summary.pointsRemoved, 5); assert.equal(summary.pointsRemaining, 0); assert.equal(summary.introduced.length, 0);
  assert.equal(summary.before, 95); assert.equal(summary.after, 100);
});

test('the same problem, reworded or not, stays "still found"; an ignored recommendation changes nothing', () => {
  const before = snapshotOf(report('r1', 95, [android]))!;
  const same = compare(before, report('r2', 95, [android]));
  assert.equal(same.items[0].status, 'still_found'); assert.equal(same.pointsRemaining, 5);
  const reworded = compare(before, report('r3', 95, [row('abstract', 'network design', ['Version 8 or later.', 'Android 9 and above.'], 'Moderate', 'network design')]));
  assert.equal(reworded.items[0].status, 'still_found');   // same place, same grade, other words
});

test('a problem in another place is new, and does not hide the one that was fixed', () => {
  const before = snapshotOf(report('r1', 95, [android]))!;
  const summary = compare(before, report('r2', 99, [row('methodology', 'results', ['n = 40'], 'Minor')]));
  assert.deepEqual(summary.items.map(item => item.status), ['no_longer_found']);
  assert.equal(summary.introduced.length, 1); assert.equal(summary.pointsNew, 1); assert.equal(summary.pointsRemoved, 5);
});

test('a section that was not scanned this time is "not compared", never "no longer found"', () => {
  const before = snapshotOf(report('r1', 95, [row('methodology', 'conclusion', ['x'])]))!;
  const partial = { ...report('r2', 100, []), manuscript_sections: [{ name: 'abstract', text: '' }, { name: 'results', text: '' }] } as unknown as V7ScanResponse;
  assert.equal(compare(before, partial).items[0].status, 'not_compared');
});

test('only hashes of the quoted sentences are kept, never the text', () => {
  const stored = JSON.stringify(snapshotOf(report('r1', 95, [android])));
  assert.ok(!stored.includes('Android OS')); assert.ok(stored.includes(hashText('Android OS, version 8.0 and above.')));
});

test('a report with no score, or another paper, or an old snapshot, is not compared', () => {
  assert.equal(snapshotOf(report('r1', 0, [], true)), null);
  const snap = snapshotOf(report('r1', 95, [android]))!;
  assert.equal(sameDocument(snap, ['introduction', 'findings', 'tables', 'appendix']), false);
  assert.equal(sameDocument(snap, names, snap.savedAt + 31 * 86_400_000), false);
  assert.equal(sameDocument(snap, names, snap.savedAt + 86_400_000), true);
});

test('opening a report compares it with the scan before it, and opening it again gives the same comparison', () => {
  const storage = memory();
  assert.equal(registerReport('u1', report('r1', 95, [android]), storage), null);                 // first scan: nothing to compare with
  const base = registerReport('u1', report('r2', 100, []), storage);                              // second scan: compared with the first
  assert.equal(base?.runId, 'r1');
  assert.equal(registerReport('u1', report('r2', 100, []), storage)?.runId, 'r1');                // reopened: same comparison
  assert.equal(registerReport('u2', report('r2', 100, []), storage), null);                       // another person's browser data is separate
  forgetSnapshot('u1', storage);
  assert.equal(registerReport('u1', report('r3', 100, []), storage), null);                       // signing out forgot it
});

test('without browser storage nothing breaks', () => {
  assert.equal(registerReport('u1', report('r1', 95, [android]), undefined), null);
});

test('fixing one problem of several: only that one is "no longer found"; the others stay open and keep their points (2026-12-18)', () => {
  const one = row('abstract', 'network design', ['Android OS, version 8.0 and above.', 'Android 9+ or iOS 13+'], 'Moderate', 'network design');
  const two = row('methodology', 'results', ['The sample was 292 students.', 'All 329 respondents answered.'], 'Moderate');
  const three = row('results', 'conclusion', ['The relationship was significant (p = 0.088).'], 'Critical');
  const before = snapshotOf(report('r1', 75, [one, two, three]))!;
  // The author fixed only the Android sentence. The two other sentences are word for word still in the paper; the AI reported one of
  // them again and did not report the other this time.
  const after = report('r2', 85, [two]);
  after.manuscript_sections = [{ name: 'methodology', text: 'The sample was 292 students. All 329 respondents answered.' },
    { name: 'results', text: 'The relationship was significant (p = 0.088).' }, { name: 'abstract', text: 'Fine.' },
    { name: 'network design', text: 'Android OS, version 8.0 and above. Android 8.0+ or iOS 13+.' }, { name: 'conclusion', text: 'Fine.' }] as never;
  const summary = compare(before, after);
  assert.deepEqual(summary.items.map(item => item.status), ['no_longer_found', 'still_found', 'not_reported']);
  assert.equal(summary.pointsRemoved, 5);       // only the Android problem
  assert.equal(summary.pointsRemaining, 5);
  assert.equal(summary.pointsUnreported, 15);   // not called fixed: its sentence was never edited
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

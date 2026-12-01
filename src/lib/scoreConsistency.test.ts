// Audit Section 7: the numbers the screen and the PDF show must be the backend's numbers, never a second calculation.
// The fixture is the backend's own output (services/v7_scan.manuscript_score) for paper 11, without manuscript text.
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import type { V7ScanResponse } from '../services/v7Result';
import { CURRENT_SCORING_VERSION, areaFormula, hasNoScore, overallSteps, scoringVersionNote } from '../screens/results/traceability';
import { pairPoints, sectionScores } from './reportPdf';

const scan = JSON.parse(readFileSync(new URL('./fixtures/paper11_scored.json', import.meta.url), 'utf8')) as V7ScanResponse;
const breakdown = scan.dimension_breakdown!;

test('the score steps shown on screen and in the PDF reproduce the backend uncapped score and cap', () => {
  const steps = overallSteps(scan, breakdown);
  // whole numbers only (2026-12-01): the average and its rounding up are one step
  assert.equal(steps[0], `Average of the 4 applicable categories, rounded up: (100 + 70 + 100 + 97) ÷ 4 → ${scan.scoring!.score_cap!.uncapped}`);
  assert.equal(steps[1], 'Overall Score: 69% (Capped from 92% due to Critical finding in P2)');
  assert.equal(scan.overall_coherence_score, 69);
});

test('every pair the backend traced adds up to its area scores', () => {
  for (const [name, entry] of Object.entries(breakdown)) {
    if (entry.score === 'N/A') continue;
    const points = scan.manuscript_flow.reduce((sum, pair) => sum + (pair.score_trace?.checks?.[name as keyof typeof breakdown]?.category_points ?? 0), 0);
    assert.ok(Math.abs(points - (entry.score as number)) < 0.01, `${name}: ${points} vs ${entry.score}`);
  }
});

// Audit finding 2, fixed: the PDF's "Scores by section" and "Section pairs" tables used to recompute each pair's points with older
// rules (P1 showed 1.81 of 4 where the score counts 2 of 4). They now read the backend's stored trace.
test('the PDF pair points match the backend trace', () => {
  for (const pair of scan.manuscript_flow) {
    const checks = Object.values(pair.score_trace!.checks).filter(check => check?.counted);
    const backend = { earned: checks.reduce((sum, check) => sum + (check!.credit ?? 0), 0), total: checks.length };
    assert.deepEqual(pairPoints(pair), backend, `P${pair.order}`);
  }
});

test('P1 in the PDF earns what the score counts: 4 of 4 (a missing link is a writing tip)', () => {
  assert.deepEqual(pairPoints(scan.manuscript_flow.find(pair => pair.order === 1)!), { earned: 4, total: 4 });
  assert.deepEqual(pairPoints(scan.manuscript_flow.find(pair => pair.order === 2)!), { earned: 3, total: 4 });   // the Critical check earns 0
  assert.deepEqual(pairPoints(scan.manuscript_flow.find(pair => pair.order === 5)!), { earned: 3, total: 3 });   // Evidence does not apply
  const abstract = sectionScores(scan.manuscript_flow).find(row => row.name === 'abstract')!;
  assert.equal(abstract.pairs, 4);
});

test('a report says which scoring rules made it, and flags older ones', () => {
  assert.equal(scan.scoring!.scoring_version, CURRENT_SCORING_VERSION);
  assert.deepEqual(scoringVersionNote(scan), { text: 'Scored with the Resync rules of 2 Dec 2026 (scoring-2026-12-02.1).', outdated: false });
  assert.equal(scoringVersionNote({ scoring: { ...scan.scoring!, scoring_version: 'scoring-2026-12-01.3' } }).outdated, true);   // before table-only advice was dropped
  assert.equal(scoringVersionNote({ scoring: { ...scan.scoring!, scoring_version: 'scoring-2026-11-28' } }).outdated, true);
  assert.equal(scoringVersionNote({ scoring: undefined }).outdated, true);
});

test('an analysis with nothing to score shows "No score", not 0', () => {
  assert.equal(hasNoScore(scan, breakdown), false);
  const empty = Object.fromEntries(Object.keys(breakdown).map(name => [name, { score: 'N/A', penalty: 0 }])) as unknown as typeof breakdown;
  assert.equal(hasNoScore({ scoring: undefined }, empty), true);
  assert.equal(hasNoScore({ scoring: { ...scan.scoring!, no_score: true } }, breakdown), true);
});

test('the area formula shown on screen and in the PDF is 100 minus the cost of each problem, with the real numbers', () => {
  // scoring-2026-11-30: each area starts at 100 and every problem costs a fixed amount
  assert.equal(areaFormula(breakdown.operational_alignment), '100 − 30 (Critical) = 70%');
  assert.equal(areaFormula(breakdown.evidence_consistency), '100 − 0 = 100%');
  // a report scored with points over checks still shows that formula
  assert.equal(areaFormula({ ...breakdown.operational_alignment, basis: 'points_over_checks', score: 92.31 }), '100 − 8 points lost = 92%');   // whole numbers (2026-12-01)
  for (const entry of Object.values(breakdown)) {   // the formula's result is the score the backend stored
    if (typeof entry.score === 'number') assert.ok(areaFormula(entry)!.endsWith(`= ${Number(entry.score.toFixed(2))}%`));
  }
});

test('a report scored before Option A still shows the formula it was scored with', () => {
  const older = { ...breakdown.operational_alignment, basis: 'balanced' as const, score: 84.52 };
  assert.equal(areaFormula(older), '100 − 15 points lost = 85%');
});

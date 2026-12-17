import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReportPdf, pairPoints, pdfSafe, sectionScores, RESYNC_SITE } from './reportPdf';
import sample from '../data/sampleResult.json';

const result: any = sample;
const text = (locked = false) => buildReportPdf(result, 'A Sample Thesis', [{ ref: 'Smith (2020). A paper.', status: 'public' }], locked).output();

test('the score report comes first and the manuscript text follows it', () => {
  const pdf = text();
  const order = ['How the score is made', 'Scores by section', 'Findings', 'Recommendations', 'Citations', 'Manuscript text'].map(label => pdf.indexOf(label));
  assert.ok(order.every(position => position >= 0), `every part is present: ${order}`);
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'the parts appear in this order');
});

test('the report links only to the Resync site and has no Team Resync label', () => {
  const pdf = text();
  assert.ok(!pdf.includes('Report by Team Resync'));
  assert.ok(pdf.includes(RESYNC_SITE));
  const links = [...pdf.matchAll(/\/URI \((.*?)\)/g)].map(match => match[1]);
  assert.ok(links.length > 0 && links.every(link => link === RESYNC_SITE), `only the Resync link: ${links.slice(0, 3)}`);
  assert.ok(!pdf.includes(result.analysis_run_id) && !pdf.includes('/results/'), 'the report address is not in the file');
});

test('a locked preview says so and still builds', () => {
  assert.ok(text(true).includes('preview'));
});

test('characters the standard PDF fonts cannot draw are swapped, not lost silently', () => {
  assert.equal(pdfSafe('A → B ≥ 5, β = .3 “quoted” – dash'), 'A -> B >= 5, beta = .3 “quoted” – dash');
  assert.equal(pdfSafe('日本語'), '???');
});

test('a section scores by the points of the checks it takes part in, like the score does', () => {
  const pair = (over: any) => ({ order: 1, section_a: 'a', section_b: 'b', adjacent: false, numeric_applicable: false, severity: 'None', failed_dimension: 'none',
    scores: { objectives_alignment: 0.9, methodology_fit: 0.9, claim_support: 0.9, numeric_consistency: 0.9, overall_coherence: 0.9 }, ...over }) as any;
  assert.deepEqual(pairPoints(pair({})), { earned: 3, total: 3 });
  assert.deepEqual(pairPoints(pair({ severity: 'Minor', failed_dimension: 'claim_support' })), { earned: 2.5, total: 3 });
  assert.deepEqual(pairPoints(pair({ severity: 'Critical', failed_dimension: 'claim_support' })), { earned: 2, total: 3 });
  assert.equal(pairPoints(pair({ scores: { overall_coherence: null } })), null);
  const scores = sectionScores([pair({}), pair({ order: 2, section_b: 'c', severity: 'Critical', failed_dimension: 'claim_support' })]);
  assert.deepEqual(scores.map(item => [item.name, item.score]), [['a', 83.33], ['b', 100], ['c', 66.67]]);
});

test('PDF pair labels follow failures and preserve older report labels', () => {
  const pair = (order: number, severity: string = 'None') => ({ order, section_a: `Section ${order}`, section_b: `Section ${order + 1}`, adjacent: false, numeric_applicable: false, severity, failed_dimension: 'none', scores: { objectives_alignment: 0.2, methodology_fit: 0.9, claim_support: 0.9, overall_coherence: 0.7 } });
  const report = structuredClone(result);
  report.manuscript_sections = [];
  report.manuscript_flow = [pair(1), pair(3), pair(5, 'Minor'), pair(7, 'None'), pair(9, null as any)];
  report.recommendations = [{ pair_order: 5, recommended_revision: 'Change this.', section_a: 'Section 5', section_b: 'Section 6' }, { pair_order: 7, recommended_revision: 'Add a link.', section_a: 'Section 7', section_b: 'Section 8' }];
  report.dimension_breakdown = { context_alignment: { score: 80, failures: [{ order: 3, credit: 0.2 }] }, logical_support: { score: 80, failures: [{ order: 3, credit: 0.5 }] } };
  const pdf = buildReportPdf(report, 'Test', []).output();
  assert.match(pdf, /\(All clear\)/);
  assert.match(pdf, /\(Small issue\)/);
  assert.match(pdf, /\(Context/);
  assert.match(pdf, /\(Logical/);
  assert.match(pdf, /\(Minor\)/);
  assert.match(pdf, /\(Missing link\)/);   // a loose link costs points since 2026-11-29, so it is no longer called a suggestion
  assert.match(pdf, /\(Not reviewed\)/);
  delete report.dimension_breakdown;
  delete report.score_breakdown.dimension_breakdown;
  const old = buildReportPdf(report, 'Test', []).output();
  assert.doesNotMatch(old, /Neighbor Pair|\(Transition\)/);   // no neighbour wording (2026-12-09)
  assert.doesNotMatch(old, /\(All clear\)|\(Small issue\)/);
});

test('a report with one Overall Score prints that score, not "No score"', () => {
  const report: any = { ...result, overall_coherence_score: 94, scoring: { ...result.scoring, no_score: false, scoring_version: 'scoring-2026-12-15', ledger: [], limitations: [], severity_rulebook: {}, coverage: {
    state: 'complete', eligible: 0, evaluated: 0, aligned: 0, problems: 0, duplicates: 0, held: 0, not_evaluated: 0, not_selected: 0, outside_lists: 0, points_lost: 6, notes: [] } } };
  const pdf = buildReportPdf(report, 'Test', []).output();
  assert.doesNotMatch(pdf, /\(No score\)/);
  assert.match(pdf, /\(94\)/);
});

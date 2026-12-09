import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import type { ManuscriptFlowPair } from '../../services/v7Result';
import { keyFindings, sideQuotes } from './KeyFindings';
import { compareFarPairs, roleGroupOf } from './PairAnalysisTab';

const scores = { overall_coherence: 0.6, objectives_alignment: 0.6, methodology_fit: 0.6, numeric_consistency: 0.6, claim_support: 0.6 };
const pair = (order: number, extra: Partial<ManuscriptFlowPair> = {}): ManuscriptFlowPair => ({
  order, section_a: 'abstract', section_b: 'methodology', pair_weight: 1, scores, skipped_reason: null,
  culprit_sentences: { section_a: [], section_b: [] }, explanation: null, severity: 'None', ...extra,
});
const explanation = (extra = {}) => ({ coherence_scores: { overall: 0.6, objectives: 0.6, methodology: 0.6, numeric: 0.6, claims: 0.6 },
  highlighted_inconsistencies: [], recommendations: [], reference_list: [], ...extra });

test('the key findings are the Critical ones first, then Moderate by points lost, at most three, never Minor', () => {
  const flow = [pair(1, { severity: 'Moderate', score_trace: { checks: {}, points_lost: 1 } }), pair(2, { severity: 'Minor' }),
    pair(3, { severity: 'Critical', score_trace: { checks: {}, points_lost: 1.5 } }), pair(4, { severity: 'Moderate', score_trace: { checks: {}, points_lost: 3 } }),
    pair(5, { severity: 'Moderate', score_trace: { checks: {}, points_lost: 0.5 } })];
  assert.deepEqual(keyFindings(flow).map(item => item.order), [3, 4, 1]);
});

test('each side of a finding shows its exact quote, or the short summary when nothing was quoted', () => {
  const quoted = pair(1, { explanation: explanation({
    highlighted_inconsistencies: [{ section: 'methodology', quote: 'The study used interviews with 12 teachers.', what: 'Design conflict', why: 'y' }],
    reference_list: [{ section: 'abstract', sentence: 'A quasi-experimental design was used with 120 students.' }] }) });
  const [a, b] = sideQuotes(quoted);
  assert.deepEqual(a, { section: 'abstract', text: 'A quasi-experimental design was used with 120 students.', quoted: true });
  assert.deepEqual(b, { section: 'methodology', text: 'The study used interviews with 12 teachers.', quoted: true });
  const summary = pair(2, { explanation: explanation({ comparison: { a_says: '120 students', b_says: '12 teachers' } }) });
  assert.deepEqual(sideQuotes(summary)[0], { section: 'abstract', text: '120 students', quoted: false });
});

test('a far-apart pair is listed under its role group', () => {
  assert.equal(roleGroupOf(pair(1, { score_trace: { points_lost: 0, checks: { context_alignment: { status: 'evaluated', rule: 'pass_reviewed', credit: 1, counted: true, group: 'Methodology vs Objectives' } } } })), 'Methodology vs Objectives');
  assert.equal(roleGroupOf(pair(2, { roles: { section_a: 'objectives', section_b: 'methodology' } })), 'Methodology vs Objectives');
  assert.equal(roleGroupOf(pair(3, { roles: { section_a: 'body', section_b: 'body' } })), 'abstract vs methodology');
});

test('"To fix" says what was checked for both kinds of pairs (paper 11)', async () => {
  const { readFileSync } = await import('node:fs');
  const { checkedCounts } = await import('./CheckedSummary');
  const scan = JSON.parse(readFileSync(new URL('../../lib/fixtures/paper11_scored.json', import.meta.url), 'utf8'));
  const counts = checkedCounts(scan.manuscript_flow);
  assert.equal('next' in counts, false);                                                              // no Neighbor Pairs any more (2026-12-09)
  assert.deepEqual(counts.far, { total: 7, reviewed: counts.far.reviewed, problems: 1 });              // P2: the Critical conflict
});

test('an old saved report opens without its neighbour pairs, and a new one is left as it is', async () => {
  const { readFileSync } = await import('node:fs');
  const { withoutNeighbours } = await import('../../services/v7Result');
  const scan = JSON.parse(readFileSync(new URL('../../lib/fixtures/paper11_scored.json', import.meta.url), 'utf8'));
  const shown = withoutNeighbours(scan);
  assert.equal(scan.manuscript_flow.length, 13);
  assert.equal(shown.manuscript_flow.length, 7);
  assert.ok(shown.manuscript_flow.every((pair: { adjacent?: boolean; pair_type?: string }) => pair.adjacent === false && pair.pair_type !== 'neighbour'));
  const kept = new Set(shown.manuscript_flow.map((pair: { order: number }) => pair.order));
  assert.ok((shown.recommendations ?? []).every((item: { pair_order: number }) => kept.has(item.pair_order)));
  assert.equal(withoutNeighbours(shown), shown);
  assert.equal((withoutNeighbours({ manuscript_flow: undefined } as { manuscript_flow?: never[] })).manuscript_flow, undefined);   // a malformed report does not crash
});

test('Cross-Section Pairs list the objective first, in the order it is answered, then the others in paper order', () => {
  const far = (order: number, a: string, b: string, index_a: number, index_b: number) => pair(order, { adjacent: false, index_a, index_b, roles: { section_a: a, section_b: b } });
  const flow = [far(1, 'methodology', 'results', 2, 4), far(2, 'objectives', 'conclusion', 1, 6), far(3, 'abstract', 'conclusion', 0, 6),
    far(4, 'objectives', 'discussion', 1, 5), far(5, 'methodology', 'objectives', 0, 1), far(6, 'objectives', 'results', 1, 4)];
  assert.deepEqual([...flow].sort(compareFarPairs).map(item => item.order), [5, 6, 4, 2, 3, 1]);
});


import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import type { DimensionBreakdown, ManuscriptFlowPair } from '../../services/v7Result';
import { checkRows, overallSteps, pairVerdict, passageWhere, roleGroups } from './traceability';

const scores = { overall_coherence: 0.6, objectives_alignment: 0.6, methodology_fit: 0.6, numeric_consistency: 0.6, claim_support: 0.6 };
const pair = (order: number, extra: Partial<ManuscriptFlowPair> = {}): ManuscriptFlowPair => ({
  order, section_a: 'abstract', section_b: 'methodology', pair_weight: 1, scores, skipped_reason: null,
  culprit_sentences: { section_a: [], section_b: [] }, explanation: null, severity: 'None', ...extra,
});
const entry = (score: number | 'N/A', extra = {}) => ({ score, penalty: 0, ...extra });

test('the overall score is told step by step, ending with the cap', () => {
  const breakdown = { context_alignment: entry(100), operational_alignment: entry(92.86), evidence_consistency: entry(100), logical_support: entry(100) } as DimensionBreakdown;
  const cap = { score: 69, uncapped: 99, applied: true, grade: 'Critical' as const, ceiling: 69, band: 'Needs Revision', pairs: ['P2'], note: 'Overall Score: 69% (Capped from 99% due to Critical finding in P2)' };
  const steps = overallSteps({ overall_coherence_score: 69, scoring: { score_cap: cap } as never }, breakdown);
  assert.deepEqual(steps, ['Average of the 4 applicable categories, rounded up: (100 + 93 + 100 + 100) ÷ 4 → 99',
    'Overall Score: 69% (Capped from 99% due to Critical finding in P2)']);
});

test('a category that does not apply is named with its reason and left out of the average', () => {
  const breakdown = { context_alignment: entry(100), operational_alignment: entry(90), evidence_consistency: entry('N/A', { na_reason: 'Not applicable: no numerical data' }), logical_support: entry(80) } as DimensionBreakdown;
  const steps = overallSteps({ overall_coherence_score: 90 }, breakdown);
  assert.equal(steps[0], 'Average of the 3 applicable categories, rounded up: (100 + 90 + 80) ÷ 3 → 90');
  assert.equal(steps[1], 'Left out (not applicable): Numbers & data (no numerical data)');
});

test('each category row says what the check earned, and a grouped pair says which pair counted for it', () => {
  const p = pair(3, { score_trace: { points_lost: 0, checks: {
    operational_alignment: { status: 'evaluated', rule: 'pass_reviewed', credit: 1, counted: false, group: 'Methodology vs Results', represented_by: 'P7' },
    context_alignment: { status: 'evaluated', rule: 'contradiction', credit: 0, counted: true },
  } } });
  const rows = checkRows(p);
  assert.equal(rows.find(row => row.name === 'context_alignment')!.rule, 'Inconsistency quoted by the AI');
  const grouped = rows.find(row => row.name === 'operational_alignment')!;
  assert.equal(grouped.counted, false);
  assert.match(grouped.note, /counted through P7, the lowest in its group/);
  assert.equal(rows.find(row => row.name === 'logical_support')!.rule, 'Not traced (older report)');
});

test('verdicts, passage locations and role groups are put into words', () => {
  assert.deepEqual(pairVerdict(pair(1, { severity: 'Critical' })), { label: 'Critical', tone: 'red' });
  assert.deepEqual(pairVerdict(pair(1, { severity: null })), { label: 'Not AI-reviewed', tone: 'grey' });
  assert.equal(passageWhere({ section: 'methodology', part: 'start', paragraph_start: 1, paragraph_end: 5 }), 'start of methodology, paragraphs 1–5');
  assert.equal(passageWhere({ section: 'results', part: 'end', paragraph_start: 3, paragraph_end: 3 }), 'end of results, paragraph 3');
  const flow = [
    pair(2, { pair_id: 'P2', score_trace: { points_lost: 0, checks: { operational_alignment: { status: 'evaluated', rule: 'contradiction', credit: 0.25, counted: true, group: 'Methodology vs Results', group_size: 2 } } } }),
    pair(5, { pair_id: 'P5', score_trace: { points_lost: 0, checks: { operational_alignment: { status: 'evaluated', rule: 'pass_reviewed', credit: 1, counted: false, group: 'Methodology vs Results', represented_by: 'P2' } } } }),
  ];
  assert.deepEqual(roleGroups(flow, 'operational_alignment'), [{ group: 'Methodology vs Results', pairs: ['P2', 'P5'], counted: 'P2', credit: 0.25 }]);
});

test('an estimated area is labelled and left out of the overall steps', () => {
  const area = (score: number, state: string, confidence: string) => ({ score, penalty: 0, coverage: { state, confidence, agreements: 0, conflicts: 0, note: 'n' } });
  const breakdown = { context_alignment: area(83, 'inconsistency', 'limited'), operational_alignment: area(41, 'incomplete', 'estimate'),
    evidence_consistency: area(75, 'inconsistency', 'limited'), logical_support: area(100, 'checked', 'checked') } as unknown as Parameters<typeof overallSteps>[1];
  assert.equal(isEstimate(breakdown!.operational_alignment), true);
  assert.equal(coverageLabel(breakdown!.operational_alignment), 'Estimate: scan unfinished');
  const steps = overallSteps({ overall_coherence_score: 87, scoring: undefined }, breakdown);
  assert.match(steps[0], /3 applicable categories.*\(83 \+ 75 \+ 100\)/);
  assert.match(steps[1], /estimate, not verified/);
  breakdown!.operational_alignment.coverage!.counted = true;
  const counted = overallSteps({ overall_coherence_score: 75, scoring: undefined }, breakdown);
  assert.match(counted[0], /4 applicable categories/);
  assert.match(counted[1], /Counted although not verified/);
});
import { isEstimate } from './traceability.ts';
import { coverageLabel } from './traceability.ts';

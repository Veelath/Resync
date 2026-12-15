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

import { isEstimate } from './traceability.ts';
import { coverageLabel } from './traceability.ts';

const ledgerRow = (extra: Record<string, unknown>) => ({ order: 1, section_a: 'Objectives', section_b: 'Results', categories: ['Context'], charged: null, why: '', relationship: '',
  basis: { kind: 'design-decision', strength: null, sources: [], note: '' }, result: 'aligned', severity: null, points: 0, counts: false, evidence: [], ...extra });

test('the overall score is told from the ledger: 100 minus each point, then what was evaluated', () => {
  const scoring = { ledger: [ledgerRow({ result: 'problem', severity: 'Critical', points: 15, charged: 'Context', counts: true }), ledgerRow({ order: 2 })],
    coverage: { state: 'complete', eligible: 2, evaluated: 2, aligned: 1, problems: 1, duplicates: 0, held: 0, not_evaluated: 0, not_selected: 0, outside_lists: 0, points_lost: 15, notes: [] } };
  const steps = overallSteps({ overall_coherence_score: 85, scoring: scoring as never });
  assert.match(steps[0], /100 minus every point taken off: 100 − 15 \(Critical, Objectives ↔ Results\) → 85/);
  assert.equal(steps[1], '2 of 2 listed pairings were evaluated; 1 aligned, 1 with a problem.');
});

test('a report without a ledger has no steps, so no category score is told', () => {
  assert.deepEqual(overallSteps({ overall_coherence_score: 90, scoring: undefined }), []);
});

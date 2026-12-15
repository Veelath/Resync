import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import sample from '../../data/sampleResult.json';
import { ResultsScorePanel } from './ResultsScorePanel';
import type { V7ScanResponse } from '../../services/v7Result';

const base = sample as unknown as V7ScanResponse;
const row = (extra: Record<string, unknown>) => ({ order: 1, section_a: 'Objectives', section_b: 'Results', categories: ['Context'], charged: null, why: '', relationship: '',
  basis: { kind: 'design-decision', strength: null, sources: [], note: '' }, result: 'aligned', severity: null, points: 0, counts: false, evidence: [], ...extra });
const withLedger = (): V7ScanResponse => ({ ...base, overall_coherence_score: 85, scoring: { ...base.scoring!, scoring_version: 'scoring-2026-12-15',
  ledger: [row({ result: 'problem', severity: 'Critical', points: 15, charged: 'Context', counts: true }), row({ order: 2 })],
  coverage: { state: 'complete', eligible: 2, evaluated: 2, aligned: 1, problems: 1, duplicates: 0, held: 0, not_evaluated: 0, not_selected: 0, outside_lists: 0, points_lost: 15, notes: [] } } as never });

test('a report with a ledger shows one Overall Score and what it rests on, and no category score', () => {
  const html = renderToStaticMarkup(<ResultsScorePanel result={withLedger()} />);
  assert.match(html, /Overall score/);
  assert.doesNotMatch(html, /listed pairings evaluated/);
  
  for (const name of ['Context Alignment', 'Operational Alignment', 'Logical Support', 'Evidence Consistency', 'in four areas']) assert.doesNotMatch(html, new RegExp(name));
});

test('an older report is labelled as scored with the earlier method and shows no category score either', () => {
  const html = renderToStaticMarkup(<ResultsScorePanel result={base} />);
  assert.match(html, /earlier method|Newer rules|Scored with/);
  for (const name of ['Context Alignment', 'Operational Alignment', 'Logical Support', 'Evidence Consistency', 'in four areas']) assert.doesNotMatch(html, new RegExp(name));
});

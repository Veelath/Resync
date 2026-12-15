import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import sample from '../../data/sampleResult.json';
import { PairAnalysisTab, conciseObjective } from './PairAnalysisTab';
import type { V7ScanResponse } from '../../services/v7Result';

const row = (order: number, extra: Record<string, unknown>) => ({ order, section_a: 'objectives', section_b: 'results', categories: ['Context'], charged: null, why: 'Because.', relationship: 'Agree.',
  basis: { kind: 'design-decision', strength: null, sources: [], note: '' }, result: 'aligned', severity: null, points: 0, counts: false, evidence: [], ...extra });

test('the main goal is the paper\'s own sentence, and only pairings a published source backs are listed', () => {
  const base = sample as unknown as V7ScanResponse;
  const result = { ...base, pairing: { ...(base.pairing ?? {}), general_objective: { sentence: 'This study aims to develop Resync, an AI-powered system accessible through both web and mobile platforms, designed to evaluate the consistency and coherence of research manuscripts.', section: 'objectives of the study' }, objective_trace: { aims: [{ kind: 'general', text: 'x', section: 'objectives', found: {}, answered: true }] } },
    scoring: { ...base.scoring!, ledger: [row(1, { result: 'outside_lists' }), row(2, {}), row(3, { basis: { kind: 'literature', strength: 'direct', sources: ['Kamel & El-Sobky (2023)'], note: 'n' } })] } } as unknown as V7ScanResponse;
  const html = renderToStaticMarkup(<PairAnalysisTab result={result} onOpenTrace={() => undefined} />);
  assert.doesNotMatch(html, /Objectives traced through your paper/);
  assert.match(html, /This study aims to develop Resync, an AI-powered system accessible through both web and mobile platforms, designed to evaluate the consistency and coherence of research manuscripts\./);
  assert.match(html, /How the score was made/);   // one dropdown, closed until opened
  assert.doesNotMatch(html, /Resync rule|Not scored|Published study/);
});

test('conciseObjective drops the lead-in and stays under about 140 characters', () => {
  const out = conciseObjective('This study aims to examine how long thesis revision cycles delay graduation among undergraduate students in private universities across the whole region of the country in recent years.');
  assert.match(out, /^Examine how long thesis revision cycles/);
  assert.ok(out.length <= 145);
});

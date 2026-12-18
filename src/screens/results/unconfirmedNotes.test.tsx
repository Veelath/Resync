import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RecommendationsList } from './RecommendationsList';
import { placementParagraph, placementSpan } from '../../lib/placement';

const pair = (order: number) => ({ order, section_a: `First ${order}`, section_b: `Second ${order}`, severity: 'Moderate', culprit_sentences: { section_a: [], section_b: [] },
  scores: { overall_coherence: 0.4 }, explanation: { link_summary: 'They differ.', highlighted_inconsistencies: [{ section: `First ${order}`, quote: 'The first sentence.', what: 'Mismatch', why: 'They differ.' }] } }) as any;
const item = (order: number) => ({ id: `${order}`, pair: order, pairLabel: '', section: `Second ${order}`, quote: 'The second sentence.', revision: 'A change.', issue: 'x' });
const row = (order: number, result: string, points: number) => ({ order, section_a: `First ${order}`, section_b: `Second ${order}`, result, points, severity: 'Moderate', evidence: [] }) as any;

test('each finding has a button for both sections, and notes that took no points are not listed in To fix', () => {
  const markup = renderToStaticMarkup(createElement(RecommendationsList, { pairs: [pair(1), pair(2)], items: [item(1), item(2)], ledger: [row(1, 'problem', 5), row(2, 'held', 0)],
    linkedIds: new Set<string>(), onShowInManuscript: () => {}, onShowPassage: () => {}, revealId: null }));
  assert.match(markup, /Show me where: First 1/);
  assert.match(markup, /Show me where: Second 1/);
  assert.doesNotMatch(markup, /other AI note|not counted in your score/);   // no dropdown under the recommendations (2026-12-18); each card's own "How to fix" stays
  assert.doesNotMatch(markup, /First 2/);                      // the unconfirmed note is not a recommendation
});

test('a sentence broken over several lines of the file is found where it starts', () => {
  const lines = ['1.0 INTRODUCTION', 'The study aims to offer insights into the priorities of Cebu-', 'based investors, which can guide them.'];
  const sentence = 'The study aims to offer insights into the priorities of Cebu-based investors, which can guide them.';
  assert.equal(placementParagraph(lines, '1.0 Introduction', null, 'start', sentence), 1);
  assert.deepEqual(placementSpan(lines, sentence), [1, 2]);
});

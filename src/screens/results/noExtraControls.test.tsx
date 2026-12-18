import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RecommendationsList } from './RecommendationsList';

// 2026-12-18: the "Since your last scan" card and the two dropdowns under Recommendations ("N other AI notes", "N section pairs were not
// reviewed one by one") are gone and must not come back under another condition.
const srcDir = fileURLToPath(new URL('../../', import.meta.url));
const sources = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? sources(path) : /\.(tsx?|css)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
});

test('no screen renders a "Since your last scan" card', () => {
  for (const file of sources(srcDir)) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /Since your last scan|RevisionNote/, file);
  }
});

const pair = (order: number, severity: string, quote: string) => ({ order, section_a: `First ${order}`, section_b: `Second ${order}`, severity, culprit_sentences: { section_a: [], section_b: [] },
  scores: { overall_coherence: 0.4 }, explanation: { link_summary: 'They differ.', highlighted_inconsistencies: [{ section: `First ${order}`, quote, what: 'Mismatch', why: 'They differ.' }] } }) as any;
const item = (order: number) => ({ id: `${order}`, pair: order, pairLabel: '', section: `Second ${order}`, quote: 'The second sentence.', revision: 'A change.', issue: 'x' });
const row = (order: number, result: string, points: number, severity: string | null) => ({ order, section_a: `First ${order}`, section_b: `Second ${order}`, result, points, severity, evidence: [] }) as any;
const props = { linkedIds: new Set<string>(), onShowInManuscript: () => {}, onShowPassage: () => {}, revealId: null };

test('with several recommendations, severities, a held note and a left-out pair, only each card\'s own "How to fix" is expandable', () => {
  const left = { ...pair(4, 'None', 'x'), severity: null, not_selected: true } as any;
  const markup = renderToStaticMarkup(createElement(RecommendationsList, { ...props,
    pairs: [pair(1, 'Critical', 'A.'), pair(2, 'Moderate', 'B.'), pair(3, 'Minor', 'C.'), left], items: [item(1), item(2), item(3)],
    ledger: [row(1, 'problem', 15, 'Critical'), row(2, 'problem', 5, 'Moderate'), row(3, 'held', 0, null), row(4, 'not_selected', 0, null)] }));
  const summaries = [...markup.matchAll(/<summary[^>]*>(.*?)<\/summary>/g)].map(match => match[1].replace(/<[^>]+>/g, ''));
  assert.ok(summaries.length > 0 && summaries.every(text => text.startsWith('How to fix')), JSON.stringify(summaries));
  assert.doesNotMatch(markup, /other AI note|not counted in your score/);
  assert.match(markup, /not reviewed one by one \(review limit\)/);   // stated as one plain line
  assert.match(markup, /Critical · −15 pts/); assert.match(markup, /Moderate · −5 pts/);
});

test('a report with no recommendations shows no dropdown at all', () => {
  const markup = renderToStaticMarkup(createElement(RecommendationsList, { ...props, pairs: [], items: [], ledger: [] }));
  assert.doesNotMatch(markup, /<details|<summary|<select/);
});

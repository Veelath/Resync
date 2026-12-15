import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { RevisionPanel } from './RevisionPanel';
import type { RevisionRecord } from '../../services/v7Result';

const scores = { before: { overall: 79, evidence_consistency: 75 }, after: { overall: 87, evidence_consistency: 100 } };
const item = { id: 'a', quote: 'The device must run Android 7.0.' };

test('resolved findings and score changes are shown', () => {
  const html = renderToStaticMarkup(<RevisionPanel revision={{ scores, resolved: [item] } as unknown as RevisionRecord} />);
  assert.match(html, /Resolved: 1/);
  assert.match(html, /Android 7\.0/);
  assert.match(html, /Overall 79 → <b>87<\/b>/);
  assert.doesNotMatch(html, /Evidence 75/);   // the four categories are not scored
  assert.doesNotMatch(html, /Earlier versions/);
});

test('a locked report shows counts only', () => {
  const html = renderToStaticMarkup(<RevisionPanel revision={{ locked: true, scores, counts: { resolved: 2 } } as unknown as RevisionRecord} />);
  assert.match(html, /Resolved: 2/);
  assert.doesNotMatch(html, /Android/);
});

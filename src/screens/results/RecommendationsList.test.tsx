import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PairIssueCard, RecommendationsList } from './RecommendationsList';
import type { ManuscriptFlowPair } from '../../services/v7Result';

const pair = { order: 1, section_a: 'First', section_b: 'Second', culprit_sentences: { section_a: [], section_b: [] }, explanation: { link_summary: 'The text flows logically.', comparison: { a_says: 'First evidence', b_says: 'Second evidence' }, highlighted_inconsistencies: [], reference_list: [] } } as unknown as ManuscriptFlowPair;
const props = { pair, items: [{ id: '1', pair: 1, pairLabel: '', quote: null, revision: 'A revision', issue: 'An issue' }], linkedIds: new Set<string>(), onShowInManuscript: () => {}, revealId: null };

test('suggestions use fixed wording while contradictions keep their explanation and fix', () => {
  const suggestion = renderToStaticMarkup(createElement(PairIssueCard, { ...props, severity: 'Suggestion' }));
  assert.match(suggestion, /Second comes right after First, but nothing tells the reader how one leads to the other/);   // names both parts and what is missing
  assert.doesNotMatch(suggestion, /The text flows logically/);
  const contradiction = renderToStaticMarkup(createElement(PairIssueCard, { ...props, severity: 'Critical' }));
  for (const text of ['The text flows logically.', 'A revision', 'To:']) assert.ok(contradiction.includes(text), text);
});

test('a finding card is clean: the problem as heading, one line on it, the change, and only "Show me where"', () => {
  // 2026-11-30: the card repeated the problem in chips, point costs, "X says" lines and a "Why this matters" box, and had a copy button.
  const finding = { ...pair, severity: 'Minor', explanation: { ...pair.explanation, highlighted_inconsistencies: [{ section: 'Second', quote: 'one thousand ninety-three (1,081) students',
    what: 'A number is written two different ways', why: 'The words say 1,093 ("one thousand ninety-three") but the digits say 1,081.' }] } } as unknown as ManuscriptFlowPair;
  const item = { id: '1', pair: 1, pairLabel: '', section: 'Second', quote: 'one thousand ninety-three (1,081) students', revision: 'one thousand eighty-one (1,081) students', issue: 'Check which is correct.' };
  const markup = renderToStaticMarkup(createElement(PairIssueCard, { ...props, pair: finding, items: [item], severity: 'Minor', onShowPlacement: () => {} }));
  assert.match(markup, /<h3[^>]*>A number is written two different ways<\/h3>/);
  assert.match(markup, /The words say 1,093/);
  assert.match(markup, /In Second, change:/);
  assert.match(markup, /Show me where/);
  for (const gone of ['Copy sentence', 'Why this matters', 'says:', 'Costs', 'Quick fix', 'Category:', 'First evidence', 'Show what it disagrees with']) assert.ok(!markup.includes(gone), gone);
});


test('clear list shows point losses separately and excludes pairs with advice', () => {
  const makePair = (order: number, severity: ManuscriptFlowPair['severity'] = 'None') => ({ ...pair, order, section_a: `Part ${order}`, section_b: `Part ${order + 1}`, severity, scores: { overall_coherence: 1 } });
  const markup = renderToStaticMarkup(createElement(RecommendationsList, {
    pairs: [makePair(1), makePair(3), makePair(5, 'Minor'), makePair(7)],
    items: [{ ...props.items[0], pair: 7 }], linkedIds: new Set<string>(), onShowInManuscript: () => {}, revealId: null, mode: 'clear',
    breakdown: { context_alignment: { failures: [{ order: 1, credit: 0.5 }, { order: 5 }] } } as any,
  }));
  assert.match(markup, /Small issues that cost points/);
  assert.match(markup, /Part 1 and Part 2<\/span>: Context Alignment/);
  assert.match(markup, /Part 5 and Part 6<\/span>: Context Alignment/);
  assert.match(markup, /No change is required; this only lowered the score/);
  assert.match(markup, /Part 3/);
  assert.doesNotMatch(markup, /Part 7/);
});

const weak = (order: number, rating: number, reason?: string) => ({
  ...pair, order, section_a: `Part ${order}`, section_b: `Part ${order + 1}`, severity: 'None' as ManuscriptFlowPair['severity'],
  scores: { ...pair.scores, overall_coherence: rating }, explanation: reason ? { ...pair.explanation, link_summary: reason } : { ...pair.explanation, link_summary: undefined },
}) as unknown as ManuscriptFlowPair;
const failures = (...orders: number[]) => ({ context_alignment: { failures: orders.map(order => ({ order })) } } as any);

test('the pairs that cost points are listed weakest first with the reason the AI gave', () => {
  const markup = renderToStaticMarkup(createElement(RecommendationsList, {
    pairs: [weak(1, 0.45, 'Part 1 stops at the method but Part 2 starts with the survey.'), weak(3, 0.2, 'Part 3 is about coding while Part 4 is about the survey.')],
    items: [], linkedIds: new Set<string>(), onShowInManuscript: () => {}, revealId: null, mode: 'clear', breakdown: failures(1, 3),
  }));
  assert.ok(markup.indexOf('Part 3 and Part 4') < markup.indexOf('Part 1 and Part 2'));   // the lowest rating comes first
  assert.match(markup, /Part 3 is about coding while Part 4 is about the survey\./);
  assert.match(markup, /Part 1 stops at the method but Part 2 starts with the survey\./);
});

test('with no recommendations the Recommendations tab shows the three weakest connections instead of an empty list', () => {
  const pairs = [weak(1, 0.45, 'Reason one.'), weak(3, 0.2, 'Reason three.'), weak(5, 0.3, 'Reason five.'), weak(7, 0.4, 'Reason seven.')];
  const markup = renderToStaticMarkup(createElement(RecommendationsList, {
    pairs, items: [], linkedIds: new Set<string>(), onShowInManuscript: () => {}, revealId: null, mode: 'issues', breakdown: failures(1, 3, 5, 7),
  }));
  assert.match(markup, /No recommendations\. The weakest connections that cost points/);
  assert.doesNotMatch(markup, /No recommendations to show/);
  assert.ok(markup.includes('Reason three.') && markup.includes('Reason five.') && markup.includes('Reason seven.'));
  assert.ok(!markup.includes('Reason one.'));   // only the three weakest
});

test('a missing link with no suggested sentence is still listed in "To fix", with steps to fix it by hand', () => {
  // 2026-11-29: a scan over its AI budget lost half points for 3 missing links but wrote no sentences, and "To fix" was empty.
  const loose = { ...pair, order: 4, section_a: 'Related Literature', section_b: 'Related Studies', severity: 'None', adjacent: true, scores: { overall_coherence: 0.38 },
    score_trace: { checks: { context_alignment: { counted: true, rule: 'loose_link', credit: 0.5 } } } } as unknown as ManuscriptFlowPair;
  const markup = renderToStaticMarkup(createElement(RecommendationsList, { pairs: [loose], items: [], linkedIds: new Set<string>(), onShowInManuscript: () => {}, revealId: null }));
  assert.match(markup, /Weak link: Context Alignment/);   // scoring-2026-12-01.2: the areas, not the points
  assert.match(markup, /end of <strong[^>]*>Related Literature|end of Related Literature/);
  assert.doesNotMatch(markup, /No recommendations to show/);
});

test('a report from scoring-2026-11-29.8 to 11-30.2 shows a missing link that cost no points', () => {
  const tip = { ...pair, order: 4, section_a: 'Related Literature', section_b: 'Related Studies', severity: 'None', adjacent: true, scores: { overall_coherence: 0.38 },
    score_trace: { checks: { logical_support: { counted: true, rule: 'loose_link', credit: 1 } } } } as unknown as ManuscriptFlowPair;
  const markup = renderToStaticMarkup(createElement(RecommendationsList, { pairs: [tip], items: [], linkedIds: new Set<string>(), onShowInManuscript: () => {}, revealId: null }));
  assert.match(markup, /Missing link \(no points lost\)/);
  assert.doesNotMatch(markup, /−0\.5 point/);
});

test('a weak link names the areas that lost points in its tag, and the area-by-area explanation gives the points of each', () => {
  const link = { ...pair, order: 4, section_a: 'Related Literature', section_b: 'Related Studies', severity: 'None', adjacent: true, scores: { overall_coherence: 0.38 },
    score_trace: { checks: { logical_support: { counted: true, rule: 'loose_link', credit: 0.5, category_points_lost: 3 } } } } as unknown as ManuscriptFlowPair;
  const markup = renderToStaticMarkup(createElement(RecommendationsList, { pairs: [link], items: [], linkedIds: new Set<string>(), onShowInManuscript: () => {}, revealId: null }));
  assert.match(markup, /Weak link: Logical Support<\/span>/);   // the tag names the area, without points
  assert.match(markup, /Logical Support<\/span> <span class="text-gray-500">· 0\.5 of 1\.0, −3 points of this area/);
});

test('an unanswered objective is a note card that says what to do, and every card says where its finding came from', () => {
  const objective = { ...pair, severity: 'Moderate', explanation: { ...pair.explanation, highlighted_inconsistencies: [{ section: 'Second', quote: '1.3. marital status?',
    what: 'Objective 1.3 is never answered', why: 'Objective 1.3 is about "marital status", but the Results and the Conclusion never report it.' }] } } as unknown as ManuscriptFlowPair;
  const item = { id: 'n1', pair: 1, pairLabel: '', section: 'Second', quote: '1.3. marital status?', kind: 'note' as const,
    revision: 'Report what the study found about "marital status" in the Results and answer it in the Conclusion, or remove it from the objectives if it was not studied.',
    foundBy: 'Objective trace: each objective is looked for in the Results, Discussion and Conclusion (fixed rule)' };
  const markup = renderToStaticMarkup(createElement(PairIssueCard, { ...props, pair: objective, items: [item], severity: 'Moderate', onShowPlacement: () => {} }));
  assert.match(markup, /<h3[^>]*>Objective 1.3 is never answered<\/h3>/);
  assert.match(markup, /What to do:/);
  assert.doesNotMatch(markup, /To:/);                       // no sentence is swapped in for a note
  assert.match(markup, /Found by:.*Objective trace.*a fixed rule, the same on every scan/);
  assert.match(markup, /Show me where/);
});

test('"To fix" runs in the order of the paper, numbered, whatever the severity (2026-11-30)', () => {
  const sections = [{ name: 'Introduction', text: 'Intro text. An early sentence here.' }, { name: 'Methods', text: 'We surveyed 50 students.' },
    { name: 'Conclusion', text: 'All students improved a lot.' }];
  const finding = (order: number, severity: string, section: string, quote: string) => ({ ...pair, order, severity, section_a: section, section_b: 'Conclusion', adjacent: true,
    scores: { overall_coherence: 0.6 }, explanation: { ...pair.explanation, highlighted_inconsistencies: [{ section, quote, what: `Problem in ${section}`, why: 'Because.' }] } }) as unknown as ManuscriptFlowPair;
  const pairs = [{ ...finding(1, 'Critical', 'Conclusion', 'All students improved a lot.'), section_a: 'Methods' } as ManuscriptFlowPair, finding(2, 'Minor', 'Introduction', 'An early sentence here.'),
    finding(3, 'Moderate', 'Methods', 'We surveyed 50 students.')];
  const items = pairs.map(p => ({ id: String(p.order), pair: p.order, pairLabel: '', section: p.explanation!.highlighted_inconsistencies![0].section, quote: p.explanation!.highlighted_inconsistencies![0].quote, revision: 'Fix it.', issue: 'x' }));
  const markup = renderToStaticMarkup(createElement(RecommendationsList, { pairs, items, sections, linkedIds: new Set<string>(), onShowInManuscript: () => {}, revealId: null }));
  const at = (text: string) => markup.indexOf(text);
  assert.ok(at('Problem in Introduction') < at('Problem in Methods') && at('Problem in Methods') < at('Problem in Conclusion'));
  assert.match(markup, /1 of 3 ·/);
  assert.match(markup, /3 of 3 ·/);
});

test('every step of a card is shown at once, and a linking-sentence card has no "Found by" line (2026-12-01)', () => {
  const steps = [1, 2, 3].map(n => ({ id: String(n), pair: 1, pairLabel: '', section: 'Second', quote: `Sentence ${n} of the paper.`, revision: `Fix number ${n}.`, issue: 'x', foundBy: 'AI review: two parts quoting the paper' }));
  const card = renderToStaticMarkup(createElement(PairIssueCard, { ...props, items: steps, severity: 'Moderate', onShowPlacement: () => {} }));
  for (const n of [1, 2, 3]) assert.ok(card.includes(`Fix number ${n}.`), `step ${n}`);
  assert.doesNotMatch(card, /more step|Show fewer steps|hidden=""/);
  const link = { id: 'b', pair: 1, pairLabel: '', section: 'First', quote: null, kind: 'add' as const, placement: 'end' as const, revision: 'A linking sentence.', foundBy: 'AI review: a linking sentence between the two parts' };
  const suggestion = renderToStaticMarkup(createElement(PairIssueCard, { ...props, items: [link], severity: 'Suggestion' }));
  assert.doesNotMatch(suggestion, /Found by/);
});

test('a missing-link card with no suggested sentence still has "Show me where" for both parts (2026-12-01)', () => {
  const loose = { ...pair, order: 4, section_a: 'Related Literature', section_b: 'Related Studies', severity: 'None', adjacent: true, scores: { overall_coherence: 0.38 },
    score_trace: { checks: { logical_support: { counted: true, rule: 'loose_link', credit: 0.5, category_points_lost: 3 } } } } as unknown as ManuscriptFlowPair;
  const shown: string[] = [];
  const markup = renderToStaticMarkup(createElement(RecommendationsList, { pairs: [loose], items: [], linkedIds: new Set<string>(), onShowInManuscript: () => {}, revealId: null,
    onShowPlacement: (section: string, placement: string) => shown.push(`${section}:${placement}`) }));
  assert.match(markup, /Show me the end of Related Literature/);
  assert.match(markup, /Show me the start of Related Studies/);
});

test('a problem card does not repeat that its pair is also a weak link: the card is about its own problem', () => {
  const weak = { ...pair, severity: 'Minor', score_trace: { checks: { operational_alignment: { counted: true, rule: 'contradiction', credit: 0.5 }, logical_support: { counted: true, rule: 'loose_link', credit: 0.4 } } } } as unknown as ManuscriptFlowPair;
  const card = renderToStaticMarkup(createElement(PairIssueCard, { ...props, pair: weak, severity: 'Minor' }));
  assert.doesNotMatch(card, /Also a weak link/);
  assert.doesNotMatch(card, /need a sentence that connects them/);
  const plainMinor = renderToStaticMarkup(createElement(PairIssueCard, { ...props, pair: { ...weak, score_trace: { checks: {} } } as unknown as ManuscriptFlowPair, severity: 'Minor' }));
  assert.doesNotMatch(plainMinor, /Also a weak link/);
});

test('a pair that lost points on an estimate is listed in To fix as not fully checked, next to the other cards (audit 2026-12-02)', () => {
  const card = { ...pair, order: 1, section_a: 'Introduction', section_b: 'Methods', severity: 'Minor', adjacent: true, scores: { overall_coherence: 0.6 } } as unknown as ManuscriptFlowPair;
  const estimate = { ...pair, order: 2, section_a: 'Methods', section_b: 'Results', severity: 'None', adjacent: true, scores: { overall_coherence: 0.2 },
    score_trace: { checks: { context_alignment: { counted: true, rule: 'subject_not_checked', credit: 0.2 } } } } as unknown as ManuscriptFlowPair;
  const items = [{ id: 'r-1-1', pair: 1, pairLabel: '', quote: null, revision: 'A revision', issue: 'An issue' }];
  const markup = renderToStaticMarkup(createElement(RecommendationsList, { pairs: [card, estimate], items, linkedIds: new Set<string>(), onShowInManuscript: () => {}, revealId: null }));
  assert.match(markup, /1 section pair could not be fully checked by the AI/);
  assert.match(markup, /Methods ↔ Results/);
});

test('a card says why each area lost points, area by area, and does not merge areas that need different fixes', () => {
  const trace = (rating: number, credit: number, lost: number) => ({ counted: true, rule: 'loose_link', credit, rating, category_points_lost: lost });
  const weak = { ...pair, order: 4, section_a: 'Related Literature', section_b: 'Related Studies', severity: 'None', adjacent: true, scores: { overall_coherence: 0.38 },
    score_trace: { checks: { context_alignment: trace(0.38, 0.25, 5.77), operational_alignment: trace(0.44, 0.5, 3.85), logical_support: trace(0.41, 0.5, 3.85) } } } as unknown as ManuscriptFlowPair;
  const missing = renderToStaticMarkup(createElement(RecommendationsList, { pairs: [weak], items: [], linkedIds: new Set<string>(), onShowInManuscript: () => {}, revealId: null }));
  assert.match(missing, /Why points were lost, area by area/);
  for (const label of ['Context Alignment', 'Operational Alignment', 'Logical Support']) assert.ok(missing.includes(`>${label}</span>`), label);
  assert.match(missing, /0\.25 of 1\.0, \u22125\.77 points of this area/);
  assert.match(missing, /What is lacking:<\/span> nothing ties the second part back to the purpose/);
  assert.match(missing, /What is lacking:<\/span> nothing says which method, tool or step carries over/);
  assert.match(missing, /3 areas lost points for the same reason: nothing joins these two parts/);
  const link = { id: 'b', pair: 4, pairLabel: '', section: 'Related Literature', quote: null, kind: 'add' as const, placement: 'end' as const, revision: 'A linking sentence.' };
  const suggestion = renderToStaticMarkup(createElement(PairIssueCard, { ...props, pair: weak, items: [link], severity: 'Suggestion' }));
  assert.match(suggestion, /Why points were lost, area by area/);
  const clear = renderToStaticMarkup(createElement(PairIssueCard, { ...props, pair: { ...weak, score_trace: { checks: {} } } as unknown as ManuscriptFlowPair, items: [link], severity: 'Suggestion' }));
  assert.doesNotMatch(clear, /Why points were lost/);
  // a problem card whose pair also lost points in another area names that area too (with its own fix)
  const graded = { ...weak, severity: 'Minor', score_trace: { checks: { operational_alignment: { counted: true, rule: 'contradiction', credit: 0.5, severity: 'Minor', category_points_lost: 3.85 },
    logical_support: trace(0.41, 0.5, 3.85) } } } as unknown as ManuscriptFlowPair;
  const problem = renderToStaticMarkup(createElement(PairIssueCard, { ...props, pair: graded, severity: 'Minor' }));
  assert.match(problem, /Operational Alignment<\/span>/);
  assert.match(problem, /change the quoted sentence as suggested on this card/);
  assert.match(problem, /nothing shows how the point of the first part leads to the second/);
  assert.doesNotMatch(problem, /Also a weak link/);
});

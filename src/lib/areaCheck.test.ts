import assert from 'node:assert/strict';
import test from 'node:test';
import { areaGaps, recommendedSections } from './areaCheck.ts';

const paper = [{ name: 'introduction', role: 'introduction' }, { name: 'objectives', role: 'objectives' }, { name: 'methodology', role: 'methodology' },
  { name: 'results', role: 'results' }, { name: 'conclusion', role: 'conclusion' }, { name: 'appendix', role: null }];
const keys = (chosen: string[], sections = paper) => areaGaps(sections, chosen).map(gap => gap.key);

test('a whole paper has no gap', () => {
  assert.deepEqual(keys(paper.map(section => section.name)), []);
});

test('chapters 1 and 3 only: the areas that need findings are named, with what to add', () => {
  const gaps = areaGaps(paper, ['introduction', 'objectives', 'methodology']);
  assert.deepEqual(gaps.map(gap => gap.key), ['evidence_consistency', 'logical_support']);
  // Evidence is one section away two ways; Logical only through the conclusion, which pairs with the methodology.
  assert.deepEqual(gaps[0].add.map(item => item.name), ['results', 'conclusion']);
  assert.equal(gaps[1].need, 'Add Conclusion or Recommendations.');
  assert.deepEqual(gaps[1].add.map(item => item.name), ['conclusion']);
});

test('a paper without those sections says so instead of suggesting them', () => {
  const early = paper.slice(0, 3);
  const logical = areaGaps(early, early.map(section => section.name)).find(gap => gap.key === 'logical_support')!;
  assert.deepEqual(logical.add, []);
  assert.match(logical.need, /no Results or Conclusion or Recommendations section/);
});

test('one methodology section is not a comparison with itself, two are', () => {
  assert.ok(keys(['methodology', 'introduction']).includes('operational_alignment'));
  const two = [...paper, { name: 'instruments', role: 'methodology' }];
  assert.ok(!keys(['methodology', 'instruments'], two).includes('operational_alignment'));
});

test('the recommendation is the fewest sections that settle the gaps', () => {
  assert.deepEqual(recommendedSections(paper, ['introduction', 'objectives', 'methodology']), ['conclusion']);
  assert.deepEqual(recommendedSections(paper, paper.map(section => section.name)), []);
  const early = paper.slice(0, 3);
  assert.deepEqual(recommendedSections(early, early.map(section => section.name)), []);
});

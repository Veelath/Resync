import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chosenSections, enoughSections, isReferenceList, offeredSections, selectionToSend, templateSelection, normalizeHeading } from './sectionSelection';

const OFFERED = ['abstract', 'introduction', 'review of related literature', 'objectives of the study', 'methodology'];
const outline = {
  scan_sections: [...OFFERED, 'references'],
  sections: [...OFFERED.map(name => ({ name, words: 100 })), { name: 'references', words: 20, role: 'references' }],
};

test('the sections on offer are the ones the server says a scan can use', () => {
  assert.deepEqual(offeredSections(outline), [...OFFERED, 'references']);
  assert.deepEqual(offeredSections(null), []);
  assert.equal(isReferenceList(outline, 'references'), true);
  assert.equal(isReferenceList(outline, 'abstract'), false);
});

test('an older server without scan_sections offers every section but the reference list', () => {
  assert.deepEqual(offeredSections({ sections: outline.sections }), OFFERED);
});

test('with no choice made every section is chosen and nothing is sent', () => {
  assert.deepEqual(chosenSections(OFFERED, null), OFFERED);
  assert.equal(selectionToSend(OFFERED, null), undefined);
  assert.equal(selectionToSend(OFFERED, [...OFFERED]), undefined);
});

test('choosing only the abstract and the objectives sends exactly those two, in reading order', () => {
  const picked = ['objectives of the study', 'abstract'];
  assert.deepEqual(selectionToSend(OFFERED, picked), ['abstract', 'objectives of the study']);
});

test('a name the server no longer offers is ignored', () => {
  assert.deepEqual(chosenSections(OFFERED, ['abstract', 'gone']), ['abstract']);
});

test('a scan needs at least two sections, because a score is how sections agree with each other', () => {
  assert.equal(enoughSections(OFFERED, ['abstract']), false);
  assert.equal(enoughSections(OFFERED, []), false);
  assert.equal(enoughSections(OFFERED, ['abstract', 'objectives of the study']), true);
  assert.equal(enoughSections(OFFERED, null), true);
  assert.equal(enoughSections([], null), true);   // nothing offered (an outline that could not be read): the scan decides
});

test('a heading is compared by its words: no case, no "Chapter III", no punctuation', () => {
  assert.equal(normalizeHeading('CHAPTER III: RESEARCH METHODOLOGY'), 'research methodology');
  assert.equal(normalizeHeading('Objectives of the Study'), 'objectives of the study');
  assert.equal(normalizeHeading('Chapter 2 - Review of Related Literature'), 'review of related literature');
});

test('the template keeps the sections of the paper that its chapters and sections name, and always the reference list', () => {
  const chapters = [
    { title: 'CHAPTER I INTRODUCTION', sections: ['Objectives of the Study'] },
    { title: 'CHAPTER III METHODOLOGY', sections: ['Gantt chart that the paper does not have'] },
  ];
  assert.deepEqual(templateSelection(chapters, outline), ['introduction', 'objectives of the study', 'methodology', 'references']);
});

test('deleting a chapter or a section from the template leaves it out of the scan', () => {
  const chapters = [{ title: 'Introduction', sections: [] }, { title: 'Objectives of the Study', sections: [] }];
  assert.deepEqual(templateSelection(chapters, outline), ['introduction', 'objectives of the study', 'references']);
  assert.equal(templateSelectionSends(chapters), true);
});

test('no template, or a template naming fewer than two sections of the paper, scans every section', () => {
  assert.equal(templateSelection([], outline), null);
  assert.equal(templateSelection([{ title: 'Findings', sections: [] }], outline), null);
  assert.equal(templateSelection([{ title: 'Introduction', sections: [] }], outline), null);
  assert.equal(templateSelection([{ title: 'Introduction', sections: ['Methodology'] }], null), null);
});

function templateSelectionSends(chapters: { title: string; sections: string[] }[]) {
  const picked = templateSelection(chapters, outline);
  return selectionToSend(offeredSections(outline), picked) !== undefined;
}

import { addSections, sectionStates, templateMissing, toggleSection } from './sectionSelection';

test('ticking and unticking one section changes only that section', () => {
  assert.deepEqual(toggleSection(OFFERED, null, 'methodology'), OFFERED.filter(name => name !== 'methodology'));
  assert.deepEqual(toggleSection(OFFERED, ['abstract'], 'methodology'), ['abstract', 'methodology']);
  assert.deepEqual(toggleSection(OFFERED, ['abstract', 'methodology'], 'abstract'), ['methodology']);
});

test('adding recommended sections keeps the earlier ticks and reading order', () => {
  assert.deepEqual(addSections(OFFERED, ['methodology'], ['abstract']), ['abstract', 'methodology']);
});

test('each section is selected, unselected, or read but not offered', () => {
  const withExtra = { ...outline, sections: [...outline.sections, { name: 'dedication', words: 5 }] };
  const states = Object.fromEntries(sectionStates(withExtra, ['abstract', 'methodology']).map(item => [item.name, item.state]));
  assert.equal(states['abstract'], 'selected');
  assert.equal(states['introduction'], 'unselected');
  assert.equal(states['dedication'], 'not-offered');
});

test('a template heading the paper does not have is reported unavailable, a heading it has in other words is not', () => {
  const chapters = [{ title: 'CHAPTER II', sections: ['Related Literature', 'Statistical Treatment'] }];
  assert.deepEqual(templateMissing(chapters, outline), ['Statistical Treatment']);
});

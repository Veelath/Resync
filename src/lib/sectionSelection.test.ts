import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chosenOutlineSections, chosenSections, enoughSections, isReferenceList, offeredSections, selectionToSend, toggleSection } from './sectionSelection';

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
  assert.deepEqual(chosenOutlineSections(outline.sections, OFFERED, picked).map(section => section.name), ['abstract', 'objectives of the study']);
});

test('unticking a section from "everything" keeps all the others; ticking it again restores it', () => {
  const without = toggleSection(OFFERED, null, 'introduction');
  assert.deepEqual(without, OFFERED.filter(name => name !== 'introduction'));
  assert.deepEqual(toggleSection(OFFERED, without, 'introduction'), OFFERED);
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

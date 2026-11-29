import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { placementParagraph } from './placement';
import { edgeSentence } from './sectionNavigation';

const section = 'Turnitin is an academic integrity platform used by universities. It checks originality.\nSimilarly, iThenticate scans documents against journals. It does not check coherence.';
const shown = [
  'Table of contents', 'Related Studies .... 12', 'Related Literature', 'Turnitin is mentioned here in passing by an earlier part.',
  'Related Studies',
  'Turnitin is an academic integrity platform used by universities. It checks originality.',
  'Similarly, iThenticate scans documents against journals. It does not check coherence.',
  'Synthesis',
];

test('a sentence to add at the start goes before the first paragraph of its section, not on the heading', () => {
  assert.equal(placementParagraph(shown, 'Related Studies', section, 'start'), 5);
});

test('a sentence to add at the end goes after the last paragraph of its section', () => {
  assert.equal(placementParagraph(shown, 'Related Studies', section, 'end'), 6);
});

test('a numbered or differently spaced heading is still passed over', () => {
  const numbered = shown.map(text => text === 'Related Studies' ? '2.1  RELATED STUDIES' : text);
  assert.equal(placementParagraph(numbered, 'Related Studies', section, 'start'), 5);
});

test('nothing is marked when the section text is not shown', () => {
  assert.equal(placementParagraph(['Related Studies', 'Something else entirely'], 'Related Studies', section, 'start'), -1);
  assert.equal(placementParagraph(shown, 'Related Studies', null, 'start'), -1);
});

test('a linking sentence goes next to prose, never a table row or the heading', () => {
  const withTable = 'This study used a descriptive design. It surveyed 120 students in two schools.\nTable 1. Respondents by school\n1 | Never | 12 | 10%\n2 | Always | 30 | 25%';
  const page = ['Research Design', 'This study used a descriptive design. It surveyed 120 students in two schools.', 'Table 1. Respondents by school', 'Population'];
  assert.equal(edgeSentence(withTable, 'end'), 'It surveyed 120 students in two schools.');
  assert.equal(placementParagraph(page, 'Research Design', withTable, 'end'), 1);
  assert.equal(placementParagraph(page, 'Research Design', null, 'end', 'It surveyed 120 students in two schools.'), 1);
});

test('the standard format: Title Case headings, subheadings, list lines and lead-in labels', async () => {
  const { isListLine, isSubheading, leadLabel, sectionHeading, titleCase } = await import('./manuscriptBlocks');
  assert.equal(titleCase('review of related literature'), 'Review of Related Literature');
  assert.equal(titleCase('CHAPTER I INTRODUCTION'), 'CHAPTER I INTRODUCTION');
  assert.equal(sectionHeading({ name: 'introduction (2)' }), 'Introduction');
  assert.equal(isSubheading('1.1 Background of the Study'), true);
  assert.equal(isSubheading('Research Design'), true);
  assert.equal(isSubheading('The study used a quasi-experimental design.'), false);
  assert.equal(isListLine('1. Students answered the survey.'), true);
  assert.equal(isListLine('• Low engagement'), true);
  assert.equal(isListLine('In 2019, the school began.'), false);
  assert.equal(leadLabel('Design: The study used interviews.'), 'Design:');
  assert.equal(leadLabel('However, as noted: the study changed.'), null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sectionHasTable, tableTexts, quotesTable } from './tableContent.ts';

const withTable = { text: 'Intro text.\nName | Score\nAnna Cruz | 90 percent', blocks: [{ type: 'paragraph', text: 'Intro text.' }, { type: 'table', rows: [['Name', 'Score'], ['Anna Cruz', '90 percent']] }] };
const plain = { text: 'Only prose here.', blocks: [{ type: 'paragraph', text: 'Only prose here.' }] };

test('a section with a table block is detected, plain prose is not', () => {
  assert.equal(sectionHasTable(withTable), true);
  assert.equal(sectionHasTable(plain), false);
});
test('older sections without blocks are detected from their pipe rows', () => {
  assert.equal(sectionHasTable({ text: 'a | b\nc | d\nsome prose' }), true);
  assert.equal(sectionHasTable({ text: 'one | two' }), false);
});
test('a finding that quotes a table row is recognised, prose is not', () => {
  const cells = tableTexts([withTable, plain]);
  assert.equal(quotesTable('Anna Cruz 90 percent', cells), true);
  assert.equal(quotesTable('Only prose here.', cells), false);
  assert.equal(quotesTable('', cells), false);
});

test('a prose sentence that only uses a word that is also a table cell is not table content (audit 2026-12-02)', () => {
  const dictionary = { text: 'x', blocks: [{ type: 'table', rows: [['manuscript', 'VARCHAR(100)', 'The manuscript title entered by the researcher'], ['platform', 'TEXT', 'Web or mobile']] }] };
  const cells = tableTexts([dictionary]);
  assert.equal(quotesTable('Turnitin does not examine whether a manuscript is logically consistent.', cells), false);   // "manuscript" is only a word here
  assert.equal(quotesTable('The platform compares a submitted document against its repository.', cells), false);
  assert.equal(quotesTable('The manuscript title entered by the researcher', cells), true);                        // the cell itself
  assert.equal(quotesTable('manuscript title entered', cells), true);                                              // inside a cell
  assert.equal(quotesTable('As the table says, the manuscript title entered by the researcher is required.', cells), true);   // quotes a long cell
});

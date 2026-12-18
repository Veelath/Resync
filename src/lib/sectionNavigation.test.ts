import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { edgeSentence, findSectionIndex, isProseParagraph, isWithheldSection } from './sectionNavigation';

test('only sections after the visible preview are withheld', () => {
  assert.equal(isWithheldSection(true, 1), true);
  assert.equal(isWithheldSection(true, 0), false);
  assert.equal(isWithheldSection(true, -1), false);
  assert.equal(isWithheldSection(false, 1), false);
});

test('matches numbered and differently spaced section names without guessing duplicates', () => {
  const names = ['Related Literature', 'Related Studies', 'Review Of Sources And Methods'];
  assert.equal(findSectionIndex(names, '2.1 RELATED LITERATURE'), 0);
  assert.equal(findSectionIndex(names, '3.1 RELATED STUDIES'), 1);
  assert.equal(findSectionIndex(names, ' REVIEW  OF SOURCES AND METHODS '), 2);
  assert.equal(findSectionIndex(names, 'missing'), -1);
  assert.equal(findSectionIndex(['2.1 Related Studies', '3.1 Related Studies'], 'Related Studies'), -1);
});

test('a section that starts with the paper title, authors and e-mails never points at them', () => {
  const text = ['RESYNC: AN AI-POWERED RESEARCH MANUSCRIPT', 'CORRELATION AND INCONSISTENCY DETECTION SYSTEM', 'Vince Dugho, Noel Mier, Franscine Nailon',
    'someone@example.com, another@example.com', 'Research writing is a major requirement for student researchers, yet logical gaps often go unnoticed.',
    'This study developed Resync, a web and mobile system.'].join('\n');
  assert.equal(edgeSentence(text, 'start'), 'Research writing is a major requirement for student researchers, yet logical gaps often go unnoticed.');
  assert.equal(edgeSentence(text, 'end'), 'This study developed Resync, a web and mobile system.');
  assert.equal(isProseParagraph('RESYNC: AN AI-POWERED RESEARCH MANUSCRIPT CORRELATION AND INCONSISTENCY DETECTION SYSTEM'), false);
  assert.equal(isProseParagraph('Vince Dugho, Noel Mier, Veronica Modesto, Franscine Nailon'), false);
  assert.equal(isProseParagraph('Research writing is a major requirement for student researchers.'), true);
  assert.equal(edgeSentence('A heading only line here without a stop', 'start'), 'A heading only line here without a stop');   // nothing better: unchanged behaviour
});

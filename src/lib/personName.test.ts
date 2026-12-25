import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatName, initialsOf, nameToMetadata, readName, validateName } from './personName';

test('the name is built from its parts the same way everywhere', () => {
  assert.equal(formatName({ first: 'Vince', middle: 'N', last: 'Dugho', suffix: 'Jr.' }), 'Vince N. Dugho Jr.');
  assert.equal(formatName({ first: 'Vince', middle: '', last: 'Dugho', suffix: '' }), 'Vince Dugho');
  assert.equal(formatName({ first: 'Vince', middle: 'Niño', last: 'Dugho', suffix: '' }), 'Vince Niño Dugho');
});

test('initials come from the first and last name, not the middle', () => {
  assert.equal(initialsOf({ first: 'Vince', middle: 'Niño', last: 'Dugho', suffix: '' }), 'VD');
  assert.equal(initialsOf({ first: '', middle: '', last: '', suffix: '' }), 'U');
});

test('saved parts are read back as they were saved', () => {
  const name = readName({ first_name: 'Maria', middle_name: 'C', last_name: 'dela Cruz', suffix: 'III', full_name: 'old' });
  assert.deepEqual([name.first, name.middle, name.last, name.suffix, name.needsReview], ['Maria', 'C', 'dela Cruz', 'III', false]);
  assert.equal(name.fullName, 'Maria C. dela Cruz III');
});

test('an older account with only a full name of two words is split and not flagged', () => {
  const name = readName({ full_name: 'Maria Santos' });
  assert.deepEqual([name.first, name.last, name.needsReview], ['Maria', 'Santos', false]);
});

test('a full name that cannot be split reliably is flagged for review and shown as it was written', () => {
  const three = readName({ full_name: 'Juan dela Cruz' });
  assert.equal(three.needsReview, true);
  assert.equal(three.fullName, 'Juan dela Cruz');
  assert.equal(readName({ full_name: 'Cher' }).needsReview, true);
});

test('a suffix at the end of an old full name is kept as the suffix', () => {
  const name = readName({ full_name: 'Jose Rizal Jr.' });
  assert.deepEqual([name.first, name.last, name.suffix], ['Jose', 'Rizal', 'Jr.']);
});

test('a Google sign-in uses its given and family name', () => {
  const name = readName({ given_name: 'Franscine', family_name: 'Nailon', full_name: 'Franscine Mae B. Nailon' });
  assert.deepEqual([name.first, name.last, name.needsReview], ['Franscine', 'Nailon', false]);
});

test('no name at all falls back to the start of the email', () => {
  assert.equal(readName({}, 'someone@example.com').fullName, 'someone');
});

test('real names pass: diacritics, hyphens, apostrophes and spaces', () => {
  assert.deepEqual(validateName({ first: 'Vince Niño', middle: 'N.', last: "O'Brien-de la Cruz", suffix: 'III' }), {});
});

test('first and last name are required; digits and symbols are refused', () => {
  const errors = validateName({ first: '', middle: '', last: 'R2D2', suffix: '' });
  assert.ok(errors.first);
  assert.ok(errors.last);
});

test('a new middle entry must be an initial, but a middle name saved at sign-up is left alone', () => {
  assert.ok(validateName({ first: 'A', middle: 'Clara', last: 'B', suffix: '' }).middle);
  assert.equal(validateName({ first: 'A', middle: 'Clara', last: 'B', suffix: '' }, 'Clara').middle, undefined);
});

test('saving writes every part, so clearing one sticks and the others stay', () => {
  assert.deepEqual(nameToMetadata({ first: ' Vince ', middle: '', last: 'Dugho', suffix: '' }),
    { first_name: 'Vince', middle_name: '', last_name: 'Dugho', suffix: '', full_name: 'Vince Dugho' });
});

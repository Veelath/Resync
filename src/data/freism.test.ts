import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FREISM_COURSE_LINE, FREISM_SECTION_LINE, FREISM_HEADING, FREISM_MEMBERS } from './freism';

test('FREISM banner has the required lines and exactly four members', () => {
  assert.equal(FREISM_COURSE_LINE, '82235 - FREE ELECTIVE 4');
  assert.equal(FREISM_SECTION_LINE, 'FREISM - 4B');
  assert.equal(FREISM_HEADING, 'GROUP MEMBERS');
  assert.equal(FREISM_MEMBERS.length, 4);
  for (const member of FREISM_MEMBERS) {
    assert.ok(member.name.trim().length > 0, 'every member has a name');
    assert.ok(member.image.startsWith('/freism/'), 'every member image is served from public/freism/');
  }
});

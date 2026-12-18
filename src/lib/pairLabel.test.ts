import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { pairLabel } from './pairLabel';

test('a problem inside one section is named after that section, not the pairing that carries its points', () => {
  assert.equal(pairLabel({ section_a: 'abstract', section_b: 'network design', within: 'network design' }), 'Inside network design');
  assert.equal(pairLabel({ section_a: 'abstract', section_b: 'results' }), 'abstract ↔ results');
  assert.equal(pairLabel({ section_a: 'a', section_b: 'b', within: 'b' }, name => name.toUpperCase()), 'Inside B');
});

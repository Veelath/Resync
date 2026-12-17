import test from 'node:test';
import assert from 'node:assert/strict';
import { boxBetween, overlaps } from './useDragSelect';

test('a box dragged in any direction selects what it touches and nothing else', () => {
  const box = boxBetween(100, 80, 20, 10);   // dragged up and to the left
  assert.deepEqual(box, { left: 20, top: 10, right: 100, bottom: 80 });
  assert.ok(overlaps(box, { left: 90, top: 70, right: 160, bottom: 100 }));
  assert.ok(!overlaps(box, { left: 101, top: 10, right: 160, bottom: 40 }));
  assert.ok(!overlaps(box, { left: 20, top: 90, right: 100, bottom: 120 }));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approveEach } from './bulkApprove';

test('approves one at a time, and a failure does not stop the rest', async () => {
  const called: string[] = [];
  const steps: number[] = [];
  let running = 0;
  const result = await approveEach(['a', 'b', 'c'], async id => {
    assert.equal(++running, 1);
    called.push(id);
    await Promise.resolve();
    running -= 1;
    if (id === 'b') throw new Error('This payment was already decided.');
  }, done => steps.push(done));
  assert.deepEqual(called, ['a', 'b', 'c']);
  assert.deepEqual(result.approved, ['a', 'c']);
  assert.deepEqual(result.failed, [{ item: 'b', reason: 'This payment was already decided.' }]);
  assert.deepEqual(steps, [1, 2, 3]);
});

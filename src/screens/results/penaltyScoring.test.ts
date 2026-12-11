import test from 'node:test';
import assert from 'node:assert/strict';
import { areaFormula, shownLosses } from './traceability';
import type { ManuscriptFlowPair } from '../../services/v7Result';

const entry = { score: 94, basis: 'severity_penalty', penalty: 6, deductions: [
  { order: 1, severity: 'Moderate', points: 5 }, { order: 2, severity: 'Minor', points: 1 }] } as never;

test('a penalty-scored area shows each deduction and the pairs add up to it', () => {
  assert.equal(areaFormula(entry), '100 − 5 (Moderate) − 1 (Minor) = 94%');
  const flow = [1, 2].map((order, i) => ({ order, score_trace: { checks: { logical_support: { counted: true, category_points_lost: [5, 1][i] } } } })) as unknown as ManuscriptFlowPair[];
  assert.deepEqual([...shownLosses(flow, 'logical_support', entry)], [[1, 5], [2, 1]]);
});

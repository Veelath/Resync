// The four area cards print the exact two-decimal score and the formula it came from, from the numbers the report saved.
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { areaPercent, areaValue, decimalFormula, lostPoints2, trim2 } from './areaDecimals';

const entry = (fields: Record<string, unknown>) => ({ penalty: 0, ...fields }) as never;

test('the card shows the exact score with two decimals, trimmed', () => {
  assert.equal(areaPercent(entry({ score: 98, exact: 98.08 })), '98.08');
  assert.equal(areaPercent(entry({ score: 88, exact: 87.5 })), '87.5');
  assert.equal(areaPercent(entry({ score: 95, exact: 95 })), '95');
  assert.equal(areaValue(entry({ score: 98, exact: 98.08 })), 98.08);
});

test('an older report without the exact value shows its saved score', () => {
  assert.equal(areaPercent(entry({ score: 95 })), '95');
  assert.equal(areaPercent(entry({ score: 64.38 })), '64.38');
});

test('an area that lost any point never reads 100', () => {
  assert.equal(areaPercent(entry({ score: 99, exact: 99.996 })), '99.99');
  assert.equal(areaPercent(entry({ score: 100, exact: 100 })), '100');
});

test('the formula lists every problem and weak link with its points, then the estimated checks', () => {
  assert.equal(decimalFormula(entry({ basis: 'points_over_checks', score: 98, exact: 98.08, deductions: [{ order: 3, severity: 'Minor', points: 1.92 }] })),
    '100 − 1.92 (Minor) = 98.08%');
  assert.equal(decimalFormula(entry({ basis: 'points_over_checks', score: 94, exact: 93.91,
    deductions: [{ order: 3, severity: 'Minor', points: 1.92 }, { order: 5, severity: 'Weak link', points: 4.17 }] })),
  '100 − 1.92 (Minor) − 4.17 (Weak link) = 93.91%');
  assert.equal(decimalFormula(entry({ basis: 'points_over_checks', score: 90, exact: 90, deductions: [{ order: 2, severity: 'Minor', points: 5 }] })),
    '100 − 5 (Minor) − 5 (estimated) = 90%');
  assert.equal(decimalFormula(entry({ basis: 'points_over_checks', score: 100, exact: 100, deductions: [] })), '100 − 0 = 100%');
});

test('a fixed-cost report keeps its own formula, now with decimals', () => {
  assert.equal(decimalFormula(entry({ basis: 'fixed_cost', score: 95, penalty: 5, deductions: [{ order: 4, severity: 'Minor', points: 5 }] })),
    '100 − 5 (Minor) = 95%');
});

test('reports scored the old way, or with no score, have no decimal formula', () => {
  assert.equal(decimalFormula(entry({ basis: 'balanced', score: 80 })), null);
  assert.equal(decimalFormula(entry({ basis: 'points_over_checks', score: 'N/A' })), null);
});

test('points lost are printed with decimals', () => {
  assert.equal(lostPoints2(1.92), '−1.92 points');
  assert.equal(lostPoints2(5), '−5 points');
  assert.equal(lostPoints2(1), '−1 point');
  assert.equal(trim2(0.1 + 0.2), '0.3');
});

test('a formula too long for the PDF card is shortened to the total, never cut', async () => {
  const { compactFormula } = await import('./areaDecimals');
  const short = entry({ basis: 'points_over_checks', score: 98, exact: 98.08, deductions: [{ order: 3, severity: 'Minor', points: 1.92 }] });
  assert.equal(compactFormula(short), '100 − 1.92 (Minor) = 98.08%');
  const many = entry({ basis: 'points_over_checks', score: 60, exact: 60.12,
    deductions: Array.from({ length: 6 }, (_, i) => ({ order: i + 1, severity: 'Moderate', points: 6.65 })) });
  assert.equal(compactFormula(many), '100 − 39.88 points lost = 60.12%');
});

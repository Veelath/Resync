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

test('the actual scoring formula: every check earns 1.0, 0.5, 0.25, 0.0 or a weak link rating, and they add up to the score', async () => {
  const { creditFormula, fmtCredit } = await import('./areaDecimals');
  // The report in the screenshot: 26 checks, 24 perfect, two weak links that lost 2.44 and 2.69 of the area's 100 points.
  const area = entry({ basis: 'points_over_checks', score: 95, exact: 94.87, points: { perfect: 24, partial: 2, zero: 0, earned: 24.67, total: 26 },
    failures: [{ order: 4, credit: 0.3662 }, { order: 7, credit: 0.3006 }] });
  assert.equal(creditFormula(area), '24 × 1.0 + 0.37 + 0.30 = 24.67 of 26 points = 94.87%');
  const graded = entry({ basis: 'points_over_checks', score: 93, exact: 93.33, points: { perfect: 10, partial: 2, zero: 1, earned: 10.75, total: 13 },
    failures: [{ order: 1, credit: 0.5 }, { order: 2, credit: 0.25 }, { order: 3, credit: 0 }] });
  assert.equal(creditFormula(graded), '10 × 1.0 + 0.5 + 0.25 + 0.0 = 10.75 of 13 points = 93.33%');
  assert.equal([1, 0.5, 0.25, 0, 0.3662].map(fmtCredit).join(' '), '1.0 0.5 0.25 0.0 0.37');
});

test('the credit formula is left out when the report did not save every check, or is not scored by checks', async () => {
  const { creditFormula } = await import('./areaDecimals');
  assert.equal(creditFormula(entry({ basis: 'fixed_cost', score: 95 })), null);
  assert.equal(creditFormula(entry({ basis: 'points_over_checks', score: 95, points: { perfect: 3, partial: 1, zero: 0, earned: 3.5, total: 5 }, failures: [{ order: 1, credit: 0.5 }] })), null);
  assert.equal(creditFormula(entry({ basis: 'points_over_checks', score: 95, points: { perfect: 3, partial: 1, zero: 0, earned: 3.5, total: 4 }, failures: [{ order: 1 }] })), null);
});

test('many different partial credits are summed so the line stays short', async () => {
  const { creditFormula } = await import('./areaDecimals');
  const failures = [0.9, 0.8, 0.7, 0.6, 0.4].map((credit, i) => ({ order: i + 1, credit }));
  const area = entry({ basis: 'points_over_checks', score: 90, exact: 90.1, points: { perfect: 5, partial: 5, zero: 0, earned: 8.4, total: 10 }, failures });
  assert.equal(creditFormula(area), '5 × 1.0 + 5 partial credits (3.4) = 8.4 of 10 points = 90.1%');
});

test('the weak-link wording follows the scoring version of the report', async () => {
  const { snapsWeakLinks, weakLinkRule, weakLinkShort } = await import('./areaDecimals');
  assert.equal(snapsWeakLinks('scoring-2026-12-02.4'), true);
  assert.equal(snapsWeakLinks('scoring-2026-12-02.3'), false);
  assert.equal(snapsWeakLinks(undefined), false);
  assert.ok(weakLinkRule('scoring-2026-12-02.4').includes('0.5, 0.25 or 0.0'));
  assert.ok(weakLinkRule('scoring-2026-12-02.3').includes("the model's rating instead, at most 0.5"));
  assert.ok(weakLinkShort('scoring-2026-12-02.3').includes("the model's rating, at most 0.5"));
});

test('each pair in an area pop-up says why that check earned less than 1.0, in that area', async () => {
  const { lostReason, weakReasonText } = await import('./areaDecimals');
  assert.equal(lostReason({ rule: 'loose_link', credit: 0.25, rating: 0.38 }), 'The model rated these two parts 38% in this area, below 50%, so this check earns 0.25.');
  assert.equal(lostReason({ rule: 'contradiction', credit: 0.5, severity: 'Minor' }), 'The AI quoted a Minor problem between them in this area, so this check earns 0.5.');
  assert.equal(lostReason({ rule: 'ai_failed', credit: 0.5, rating: 0.44 }), 'The AI review did not finish; the model rated these two parts 44% in this area, so this check earns 0.5.');
  assert.equal(lostReason({ rule: 'pass_reviewed', credit: 1 }), null);
  assert.equal(lostReason({ rule: 'loose_link', credit: 1, rating: 0.9 }), null);
  assert.equal(weakReasonText([{ label: 'Context Alignment', rating: 0.38, credit: 0.25 }, { label: 'Logical Support', rating: 0.41, credit: 0.5 }]),
    'the model rated these two parts below 50% in Context Alignment (38%, earns 0.25) and Logical Support (41%, earns 0.5), so each of those areas lost points for this pair.');
});

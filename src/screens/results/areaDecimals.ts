// The four area cards (score panel, hover tip and click-through) show the exact score with two decimals and the formula it came from.
// The backend sends both: `score` as a whole number and `exact` with two decimals, and every point a check lost in `deductions`.
// Nothing here changes a number; it only chooses which saved number to print. The PDF, the trace drawer and the overall pop-up keep
// their whole numbers (traceability.ts).
import type { DimensionBreakdown, DimensionName } from '../../services/v7Result';

type AreaEntry = DimensionBreakdown[DimensionName];

/** At most two decimals, without trailing zeros: 98.08, 95, 87.5. */
export const trim2 = (value: number) => String(Number(value.toFixed(2)));

/** The area's exact score: the saved two-decimal value, else the saved score (older reports). */
export const areaValue = (entry: AreaEntry): number => (typeof entry.exact === 'number' ? entry.exact : (entry.score as number));

/** The area score as printed on the card. An area that lost any point never reads 100. */
export function areaPercent(entry: AreaEntry): string {
  const value = areaValue(entry);
  const text = trim2(value);
  return Number(text) >= 100 && value < 100 ? '99.99' : text;
}

/** "−1.92 points", "−5 points", "−1 point". */
export const lostPoints2 = (value: number) => `−${trim2(value)} ${Number(trim2(value)) === 1 ? 'point' : 'points'}`;

/** The area's calculation with decimals: "100 − 1.92 (Minor) − 4.17 (Weak link) = 93.91%". Every problem and weak link the report
 *  saved, then what the estimated checks (the AI review did not finish) lost, if anything. Null for reports scored the old way. */
export function decimalFormula(entry: AreaEntry): string | null {
  if (typeof entry.score !== 'number') return null;
  if (entry.basis !== 'points_over_checks' && entry.basis !== 'fixed_cost') return null;
  const value = areaValue(entry);
  const deductions = entry.deductions ?? [];
  const costs = deductions.map(item => `${trim2(item.points)} (${item.severity})`);
  const named = deductions.reduce((sum, item) => sum + item.points, 0);
  const estimated = entry.basis === 'fixed_cost' ? Math.max(0, (entry.penalty ?? 0) - named) : Math.max(0, 100 - value - named);
  if (estimated > 0.005) costs.push(`${trim2(estimated)} (estimated)`);
  return `100 − ${costs.length ? costs.join(' − ') : '0'} = ${areaPercent(entry)}%`;
}

/** The same formula for a narrow place (the PDF card holds two short lines): when it is too long it says the total instead of each cost. */
export function compactFormula(entry: AreaEntry): string | null {
  const full = decimalFormula(entry);
  if (full === null || full.length <= 90) return full;
  return `100 − ${trim2(100 - areaValue(entry))} points lost = ${areaPercent(entry)}%`;
}

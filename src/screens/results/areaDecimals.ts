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
  const credit = creditFormula(entry);
  if (credit !== null && credit.length <= 90) return credit;
  const full = decimalFormula(entry);
  if (full === null || full.length <= 90) return full;
  return `100 − ${trim2(100 - areaValue(entry))} points lost = ${areaPercent(entry)}%`;
}

/** What one check earned, as the rules name it: 1.0 (perfect), 0.5 (Minor), 0.25 (Moderate), 0.0 (Critical), or a weak link's rating. */
export const fmtCredit = (value: number) => (value >= 1 ? '1.0' : value <= 0 ? '0.0' : Math.abs(value - 0.5) < 0.005 ? '0.5' : value.toFixed(2));

/** The actual scoring formula, with the report's own numbers: every check earns up to 1 point, the area is the points earned out of the
 *  checks counted. "22 × 1.0 + 2 × 0.5 + 0.37 = 23.37 of 25 points = 93.48%". Null for reports that did not save each check's credit. */
export function creditFormula(entry: AreaEntry): string | null {
  const points = entry.points;
  const failures = entry.failures;
  if (entry.basis !== 'points_over_checks' || !points || !failures || typeof entry.score !== 'number') return null;
  if (failures.some(item => typeof item.credit !== 'number') || points.perfect + failures.length !== points.total || !points.total) return null;
  const credits = failures.map(item => item.credit as number).sort((a, b) => b - a);
  const partial = credits.reduce((sum, credit) => sum + credit, 0);
  const earned = points.perfect + partial;
  const groups = new Map<string, number>();
  for (const credit of credits) groups.set(fmtCredit(credit), (groups.get(fmtCredit(credit)) ?? 0) + 1);
  const terms: string[] = points.perfect > 0 ? [`${points.perfect} × 1.0`] : [];
  if (groups.size > 4) terms.push(`${credits.length} partial credits (${trim2(partial)})`);
  else groups.forEach((count, credit) => terms.push(count > 1 ? `${count} × ${credit}` : credit));
  return `${terms.join(' + ')} = ${trim2(earned)} of ${points.total} points = ${areaPercent(entry)}%`;
}

/** From this scoring version a weak link, an unfinished AI review and an unconfirmed subject earn the nearest of 0.5, 0.25 and 0.0 to the model's
 *  rating; before it they earned the rating itself. A report says the rule it was scored with, so the wording follows its version. */
export const FOUR_CREDITS_FROM = 'scoring-2026-12-02.4';
export const snapsWeakLinks = (version?: string | null) => !!version && version >= FOUR_CREDITS_FROM;
export const weakLinkRule = (version?: string | null) => snapsWeakLinks(version)
  ? "Two neighbouring parts the model rates below 50% in this area are weakly connected: that check earns 0.5, 0.25 or 0.0, whichever is nearest to the model's rating."
  : "Two neighbouring parts the model rates below 50% in this area are weakly connected: that check earns the model's rating instead, at most 0.5.";
export const weakLinkShort = (version?: string | null) => snapsWeakLinks(version)
  ? "A weak link earns 0.5, 0.25 or 0.0, the nearest to the model's rating."
  : "A weak link earns the model's rating, at most 0.5.";

type CheckLike = { rule?: string; credit?: number | null; rating?: number | null; severity?: string | null };

/** Why one check earned less than 1.0, in the area it belongs to (the model's rating for that area, or the grade the AI quoted). Null when it lost nothing. */
export function lostReason(check: CheckLike): string | null {
  const credit = check.credit ?? 1;
  if (credit >= 1) return null;
  const rating = typeof check.rating === 'number' ? `${Math.round(check.rating * 100)}%` : null;
  const earns = `so this check earns ${fmtCredit(credit)}`;
  switch (check.rule) {
    case 'loose_link': return rating ? `The model rated these two parts ${rating} in this area, below 50%, ${earns}.` : `The model rated these two parts below 50% in this area, ${earns}.`;
    case 'contradiction': return `The AI quoted ${check.severity ? `a ${check.severity}` : 'a'} problem between them in this area, ${earns}.`;
    case 'ai_failed': return rating ? `The AI review did not finish; the model rated these two parts ${rating} in this area, ${earns}.` : `The AI review did not finish, ${earns}.`;
    case 'subject_not_checked': return rating ? `The AI could not confirm both parts are about the same study; the model rated them ${rating} in this area, ${earns}.` : `The AI could not confirm both parts are about the same study, ${earns}.`;
    default: return null;
  }
}

export type WeakReason = { label: string; rating: number | null; credit: number };

/** The areas where a weak link lost points, said once for the pair: "the model rated these two parts below 50% in Context Alignment (38%, earns 0.25) and ...". */
export function weakReasonText(items: WeakReason[]): string {
  const parts = items.map(item => `${item.label} (${item.rating == null ? '' : `${Math.round(item.rating * 100)}%, `}earns ${fmtCredit(item.credit)})`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] ?? '';
  return `the model rated these two parts below 50% in ${list}, so each of those areas lost points for this pair.`;
}

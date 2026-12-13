// Plain-words helpers for the pair analysis view, the detailed trace and the PDF appendix, so all three say the same thing.
// The rules themselves live in the backend (services/v7_scan.py, docs/SCORING.md); these only put the saved trace into words.
import type { ComparedPassage, DimensionBreakdown, DimensionName, ManuscriptFlowPair, TraceCheck, V7ScanResponse } from '../../services/v7Result';

/** The scoring rules this app explains (backend services/v7_scan.SCORING_VERSION). Bump both together. */
export const CURRENT_SCORING_VERSION = 'scoring-2026-12-09';   // only cross-section pairs are scored; matches SCORING_VERSION in the backend

/** Which scoring rules a report was made with, in words, and whether they are older than the current ones. */
export function scoringVersionNote(result: Pick<V7ScanResponse, 'scoring'>): { text: string; outdated: boolean } {
  const version = result.scoring?.scoring_version;
  const date = version?.match(/(\d{4})-(\d{2})-(\d{2})/);
  const when = date ? new Date(Number(date[1]), Number(date[2]) - 1, Number(date[3])).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  if (!version) return { text: 'Scored with older Resync rules (before 28 Nov 2026). Scan again to use the current rules.', outdated: true };
  const outdated = version < CURRENT_SCORING_VERSION;
  return { text: `Scored with the Resync rules of ${when ?? version} (${version}).${outdated ? ' Newer rules exist: scan again to use them.' : ''}`, outdated };
}

/** True when nothing in the paper could be scored: show "No score" instead of 0. */
export function hasNoScore(result: Pick<V7ScanResponse, 'scoring'>, breakdown: DimensionBreakdown | undefined): boolean {
  if (result.scoring?.no_score) return true;
  return !!breakdown && Object.values(breakdown).length > 0 && Object.values(breakdown).every(entry => entry.score === 'N/A');
}

type AreaEntry = DimensionBreakdown[DimensionName];

/** True when an area's number is the model's estimate, not a result of a finished check. */
export function isEstimate(entry: AreaEntry | undefined): boolean {
  return entry?.coverage?.confidence === 'estimate' && typeof entry.score === 'number';
}

/** An estimate that the overall score leaves out. */
export function isLeftOut(entry: AreaEntry | undefined): boolean {
  return isEstimate(entry) && !entry?.coverage?.counted;
}

/** The short label of an area's coverage, or null for reports without it. */
export function coverageLabel(entry: AreaEntry | undefined): string | null {
  if (!entry?.coverage) return null;
  if (entry.coverage.state === 'inconsistency') return 'Problem found';
  if (entry.coverage.verified_only) return naLabel(entry) ?? 'Checked';
  return { checked: 'Checked', insufficient: 'Estimate: not verified', incomplete: 'Estimate: scan unfinished', partial: 'Partially checked' }[entry.coverage.state];
}

/** What an area without a number is called: not verified (or partly checked), never a guess. Null when it has a number. */
export function naLabel(entry: AreaEntry | undefined): string | null {
  if (!entry || entry.score !== 'N/A') return null;
  if (!entry.coverage?.verified_only || entry.coverage.applicable === false) return 'Not applicable';
  return entry.coverage.state === 'partial' ? 'Partially checked' : 'Not verified';
}

/** "3 of 4 areas checked", shown with an overall score that covers verified areas only. Null for other reports. */
export function areasChecked(breakdown: Record<string, AreaEntry> | undefined): string | null {
  const entries = Object.values(breakdown ?? {});
  if (!entries.some(entry => entry.coverage?.verified_only)) return null;
  return `${entries.filter(entry => typeof entry.score === 'number').length} of ${entries.length} areas checked`;
}
const fmt2 = (value: number) => String(Number(value.toFixed(2)));

// Every number a student sees is a whole number (owner decision 2026-12-01): an area has 100 points, shared equally by its checks, and
// what a check lost is shown as whole points ("−2 points").
/** A percentage as a whole number; an area that lost any point never shows 100. */
export const wholePercent = (value: number) => { const whole = Math.round(value); return String(whole >= 100 && value < 100 ? 99 : whole); };
/** Points lost as a whole number, at least 1 when anything was lost. */
export const wholePoints = (value: number) => (value > 0.005 ? Math.max(1, Math.round(value)) : 0);
/** "−2 points", "−1 point". */
export const lostText = (value: number) => { const n = wholePoints(value); return `−${n} ${n === 1 ? 'point' : 'points'}`; };
/** Whole points each check of an area is shown to have lost, by pair order, shared out so that together they are exactly what
 *  the area shows as lost (100 minus its whole score). Rounding each check on its own showed "−5" and "−5" under "100 − 9 = 91".
 *  Each check gets its whole points; the spare ones go to the largest remainders, in paper order when equal. Empty for reports
 *  scored another way (fixed costs, or the two halves), which keep their own numbers. */
export function shownLosses(flow: ManuscriptFlowPair[], name: DimensionName, entry: AreaEntry | undefined): Map<number, number> {
  const shown = new Map<number, number>();
  if (!entry || !(pointsOverChecks(entry) || severityPenalty(entry)) || typeof entry.score !== 'number') return shown;
  const lost = flow.flatMap(pair => {
    const check = pair.score_trace?.checks?.[name];
    const value = check?.counted ? check.category_points_lost ?? 0 : 0;
    return value > 0.005 ? [{ order: pair.order, value }] : [];
  });
  let spare = 100 - Number(wholePercent(entry.score));
  for (const item of lost) { shown.set(item.order, Math.floor(item.value)); spare -= Math.floor(item.value); }
  [...lost].sort((a, b) => (b.value % 1) - (a.value % 1) || a.order - b.order).slice(0, Math.max(0, spare))
    .forEach(item => shown.set(item.order, shown.get(item.order)! + 1));
  return shown;
}
/** What one check lost: the area's shared-out whole points when there are some, else its own rounded points. */
export const checkLostText = (shown: number | undefined, cost: number) =>
  shown === undefined ? lostText(cost) : shown === 0 ? 'under 1 point' : `−${shown} ${shown === 1 ? 'point' : 'points'}`;
/** The area names on the score cards (the trace calls Evidence Consistency "Numbers & data"). */
const CARD_AREA: Record<DimensionName, string> = { context_alignment: 'Context Alignment', operational_alignment: 'Operational Alignment', logical_support: 'Logical Support', evidence_consistency: 'Evidence Consistency' };

/** What one pair cost in each area, in whole points from shownLosses, so the cards of a report add up to the points it lost. */
export function pairCosts(pair: Pick<ManuscriptFlowPair, 'order'>, flow: ManuscriptFlowPair[], breakdown: DimensionBreakdown | undefined): { label: string; points: number }[] {
  return CATEGORY_ORDER.flatMap(({ name }) => {
    const points = shownLosses(flow, name, breakdown?.[name]).get(pair.order);
    return points === undefined ? [] : [{ label: CARD_AREA[name], points }];
  });
}
/** "−2 points in Operational Alignment", or "" when the pair cost nothing. */
export const costText = (costs: { label: string; points: number }[]) =>
  costs.map(({ label, points }) => points === 0 ? `under 1 point in ${label}` : `−${points} ${points === 1 ? 'point' : 'points'} in ${label}`).join(', ');
/** The points a report lost in all, and the pairs that lost them: "5 pairs lost 9 points in all". Null when nothing was lost or the
 *  report was scored another way. */
export function lostSummary(flow: ManuscriptFlowPair[], breakdown: DimensionBreakdown | undefined): { text: string; points: number; pairs: number } | null {
  const orders = new Set<number>();
  const byArea: string[] = [];
  let points = 0;
  for (const { name } of CATEGORY_ORDER) {
    const label = CARD_AREA[name];
    const shown = shownLosses(flow, name, breakdown?.[name]);
    const sum = [...shown.values()].reduce((total, value) => total + value, 0);
    shown.forEach((_, order) => orders.add(order));
    if (sum > 0) { points += sum; byArea.push(`−${sum} ${label}`); }
  }
  if (!points) return null;
  const pairs = orders.size;
  return { points, pairs, text: `${pairs} ${pairs === 1 ? 'pair' : 'pairs'} lost ${points} ${points === 1 ? 'point' : 'points'} in all (${byArea.join(', ')}). Each card shows what it cost.` };
}
/** "1 pair lost points", "2 pairs lost points". */
export const pairsLostText = (count: number) => `${count} ${count === 1 ? 'pair' : 'pairs'} lost points`;
/** A model rating (0 to 1) as a whole percentage, "42%". */
export const ratingPercent = (value: number | null | undefined) => (value == null ? '—' : `${Math.round(value * 100)}%`);

/** True when the area was scored as points earned / checks counted (scoring-2026-11-29.2 and later). */
export const pointsOverChecks = (entry: AreaEntry) => entry.basis === 'points_over_checks';
/** scoring-2026-11-30: each area starts at 100 and every verified problem costs a fixed amount, however long the paper is. */
export const fixedCost = (entry: AreaEntry) => entry.basis === 'fixed_cost';
/** Each verified finding takes points off its area by grade (backend profile penalty_v1): the numbers are v7_scan.PENALTY_POINTS. */
export const severityPenalty = (entry: AreaEntry) => entry.basis === 'severity_penalty';
export const PENALTY_POINTS = { Critical: 5, Moderate: 5, Minor: 1 } as const;
export const PROBLEM_COST = { Critical: 30, Moderate: 15, Minor: 5 } as const;
/** scoring-2026-11-30.3: a missing link costs Logical Support this much, for at most MAX_CHARGED_LINKS of them. */
export const LINK_COST = 3;
export const MAX_CHARGED_LINKS = 3;

/** The area's calculation with its real numbers, in the formula the report was scored with:
 *  points / checks for current reports, the average of the two kinds' rates for reports scored before scoring-2026-11-29.2. */
export function areaFormula(entry: AreaEntry): string | null {
  if (typeof entry.score !== 'number') return null;
  if (fixedCost(entry) || severityPenalty(entry)) {
    // "100 − 30 (Critical) − 5 (Minor) = 65%": every problem found, then what the estimated checks lost, if any.
    const costs = (entry.deductions ?? []).map(d => `${wholePoints(d.points)} (${d.severity})`);
    const estimated = Math.max(0, (entry.penalty ?? 0) - (entry.deductions ?? []).reduce((sum, d) => sum + d.points, 0));
    if (estimated > 0.005) costs.push(`${wholePoints(estimated)} (estimated)`);
    return costs.length ? `100 − ${costs.join(' − ')} = ${wholePercent(entry.score)}%` : `100 − 0 = ${wholePercent(entry.score)}%`;
  }
  // Whole numbers (2026-12-01): "100 − 4 points lost = 96%".
  const shown = Number(wholePercent(entry.score));
  return `100 − ${100 - shown} ${100 - shown === 1 ? 'point' : 'points'} lost = ${shown}%`;
}

export const CATEGORY_ORDER: { name: DimensionName; label: string }[] = [
  { name: 'context_alignment', label: 'Context Alignment' },
  { name: 'operational_alignment', label: 'Operational Alignment' },
  { name: 'evidence_consistency', label: 'Numbers & data' },
  { name: 'logical_support', label: 'Logical Support' },
];

export const PAIR_TYPE_LABELS: Record<string, string> = {
  neighbour: 'Neighbouring', cross_section: 'Far-apart', user: 'Added by you', whole_paper: 'Found by the whole-paper check',
};

/** One short phrase per scoring rule (the full wording is in result.scoring.check_rules). */
export const RULE_LABELS: Record<string, string> = {
  contradiction: 'Inconsistency quoted by the AI',
  pass_reviewed: 'AI reviewed: nothing to quote',
  pass_model: 'Model rated them 95% or more',
  loose_link: 'Weak link: the model rated the two parts below 50% in this area, and nothing joins them',
  no_figure_conflict: 'Figures agree',
  ai_failed: 'Estimated: the AI review did not finish, so the model rating was used',
  subject_not_checked: 'Estimated: the AI could not confirm both parts describe the same study, so the model rating was used',
  no_figures: 'No numerical data',
  whole_paper_other_category: 'Counts only in the category it contradicts',
  no_rating: 'Not enough to judge',
  not_rated: 'Too little text to rate',
  same_issue: 'Same issue already counted',
  advice_filtered: 'No problem in the argument: the AI quoted only supporting text, so nothing is charged',
  not_applicable_for_pair: 'This category does not apply to these two parts',
  ai_unavailable: 'Not reviewed: the AI did not answer, so it is not counted',
  provisional_pair: 'This pairing is still being validated, so it is not counted',
  unverified_numbers: 'The figures could not be matched to the same quantity',
  matched_quantity: 'The same figures agree',
};

export const STATUS_LABELS: Record<TraceCheck['status'], string> = {
  evaluated: 'Counted', ai_failed: 'Counted (estimate)', not_applicable: 'Not applicable', insufficient_evidence: 'Not enough evidence', same_issue: 'Counted elsewhere',
};

export type Tone = 'red' | 'orange' | 'blue' | 'green' | 'grey' | 'indigo';

/** The pair's outcome in a few words, with the colour it is shown in. */
export function pairVerdict(pair: ManuscriptFlowPair): { label: string; tone: Tone } {
  if (pair.scores.overall_coherence == null) return { label: 'Not rated', tone: 'grey' };
  if (pair.severity === 'Critical') return { label: 'Critical', tone: 'red' };
  if (pair.severity === 'Moderate') return { label: 'Moderate', tone: 'orange' };
  if (pair.severity === 'Minor') return { label: 'Minor', tone: 'blue' };
  if (pair.severity == null) return { label: 'Not AI-reviewed', tone: 'grey' };
  if (missingLinkCostsPoints(pair)) return { label: 'Weak link', tone: 'blue' };
  if (Object.values(pair.score_trace?.checks ?? {}).some(check => check?.counted && check.rule === 'loose_link')) return { label: 'Missing link (tip)', tone: 'green' };
  return { label: 'No issue found', tone: 'green' };
}

/** Points one check earned, as "1", "0.25" or "0". */
export const points = (value: number | null | undefined) => value == null ? '—' : String(Number(value.toFixed(2)));

/** Where a compared passage is: "end of Methodology, paragraphs 3–4". */
export function passageWhere(passage: Pick<ComparedPassage, 'section' | 'part' | 'paragraph_start' | 'paragraph_end'>): string {
  const part = passage.part === 'end' ? 'end' : 'start';
  const range = passage.paragraph_start == null ? '' : passage.paragraph_end != null && passage.paragraph_end !== passage.paragraph_start
    ? `, paragraphs ${passage.paragraph_start}–${passage.paragraph_end}` : `, paragraph ${passage.paragraph_start}`;
  return `${part} of ${passage.section}${range}`;
}

export interface CheckRow { name: DimensionName; label: string; check: TraceCheck | undefined; rule: string; counted: boolean; note: string }

/** One row per category: what the check earned, under which rule, and whether it counted. */
export function checkRows(pair: ManuscriptFlowPair): CheckRow[] {
  return CATEGORY_ORDER.map(({ name, label }) => {
    const check = pair.score_trace?.checks?.[name];
    const rule = check ? RULE_LABELS[check.rule] ?? check.rule : 'Not traced (older report)';
    const note = !check ? '' : check.represented_by ? `Grouped with ${check.group}: counted through ${check.represented_by}, the lowest in its group.`
      : check.group && (check.group_size ?? 1) > 1 ? `Represents ${check.group_size} pairs of ${check.group}.` : '';
    return { name, label, check, rule, counted: !!check?.counted, note };
  });
}

/** The overall score, step by step: each category, their average, the rounding and the cap. */
export function overallSteps(result: Pick<V7ScanResponse, 'overall_coherence_score' | 'scoring'>, breakdown: DimensionBreakdown | undefined): string[] {
  if (!breakdown) return [];
  const applicable = CATEGORY_ORDER.filter(({ name }) => typeof breakdown[name]?.score === 'number' && !isLeftOut(breakdown[name]));
  if (!applicable.length) return [];
  const values = applicable.map(({ name }) => breakdown[name].score as number);
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  const byPoints = Object.values(breakdown).some(entry => entry.coverage?.overall === 'deductions');
  const lost = Object.values(breakdown).flatMap(entry => entry.deductions ?? []).map(deduction => deduction.points);
  const steps = [byPoints ? `100 minus every point taken off: ${['100', ...lost].join(' − ')} → ${Math.max(0, 100 - lost.reduce((sum, value) => sum + value, 0))}`
    : `Average of the ${applicable.length} applicable categories, rounded up: (${values.map(wholePercent).join(' + ')}) ÷ ${values.length} → ${Math.ceil(Number(average.toFixed(6)))}`];
  const na = CATEGORY_ORDER.filter(({ name }) => breakdown[name]?.score === 'N/A');
  if (na.length) steps.splice(1, 0, `Left out (${na.some(({ name }) => breakdown[name].coverage?.verified_only) ? 'not verified' : 'not applicable'}): ${na.map(({ name, label }) => `${label} (${breakdown[name].na_reason?.replace(/^Not applicable:\s*/, '') ?? 'no checks'})`).join(', ')}`);
  const estimates = CATEGORY_ORDER.filter(({ name }) => isLeftOut(breakdown[name]));
  if (estimates.length) steps.splice(1, 0, `Left out (estimate, not verified): ${estimates.map(({ label }) => label).join(', ')}`);
  const included = applicable.filter(({ name }) => isEstimate(breakdown[name]));
  if (included.length) steps.splice(1, 0, `Counted although not verified (the model's estimate): ${included.map(({ label }) => label).join(', ')}`);
  const cap = result.scoring?.score_cap;
  if (cap) steps.push(cap.note);
  return steps;
}

/** The far-apart role groups of a category: each group name with its pairs and the pair that counts for it. */
export function roleGroups(flow: ManuscriptFlowPair[], name: DimensionName): { group: string; pairs: string[]; counted: string; credit: number | null }[] {
  const groups = new Map<string, { group: string; pairs: string[]; counted: string; credit: number | null }>();
  for (const pair of flow) {
    const check = pair.score_trace?.checks?.[name];
    if (!check?.group) continue;
    const id = pair.pair_id ?? `P${pair.order}`;
    const entry = groups.get(check.group) ?? { group: check.group, pairs: [], counted: '', credit: null };
    entry.pairs.push(id);
    if (check.counted) { entry.counted = id; entry.credit = check.credit; }
    groups.set(check.group, entry);
  }
  return [...groups.values()];
}

/** The areas where a neighbouring pair is weakly connected (scoring-2026-12-01.2: a 'loose_link' check in any area that lost points). */
export function weakAreas(pair: Pick<ManuscriptFlowPair, 'score_trace'>): string[] {
  const checks = pair.score_trace?.checks ?? {};
  return CATEGORY_ORDER.filter(({ name }) => { const check = checks[name]; return !!check?.counted && check.rule === 'loose_link' && (check.credit ?? 1) < 1; })
    .map(({ label }) => label);
}

/** What a missing link cost its area: LINK_COST since scoring-2026-11-30.3 (0 for links past the first MAX_CHARGED_LINKS), nothing
 *  from scoring-2026-11-29.8 to 11-30.2, and part of a point before that. 0 when the pair has no missing link. */
export function missingLinkPoints(pair: Pick<ManuscriptFlowPair, 'score_trace'>): number {
  const check = Object.values(pair.score_trace?.checks ?? {}).find(c => c?.counted && c.rule === 'loose_link');
  if (!check) return 0;
  if (check.category_points_lost != null) return check.category_points_lost;
  return (check.credit ?? 1) < 1 ? 1 - (check.credit ?? 1) : 0;
}

/** True when the pair's missing link took points off its area. */
export function missingLinkCostsPoints(pair: Pick<ManuscriptFlowPair, 'score_trace'>): boolean {
  return missingLinkPoints(pair) > 0.005;
}

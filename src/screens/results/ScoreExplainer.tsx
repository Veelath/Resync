import { Fragment, useEffect } from 'react';
import type { DimensionBreakdown, DimensionName, ManuscriptFlowPair, V7ScanResponse } from '../../services/v7Result';
import { RULE_LABELS, areaFormula, checkLostText, fixedCost, pairsLostText, pointsOverChecks, severityPenalty, points as pointText, shownLosses, wholePercent, lostText, isEstimate, naLabel } from './traceability';
import { sectionDisplayName } from './recommendationPresentation';
import { titleCase } from '../../lib/manuscriptBlocks';
import { FindingProof, ScanProof } from './ScanProof';
import type { AreaReview, HeldFinding, ProofFinding } from '../../services/v7Result';

type Entry = DimensionBreakdown[DimensionName];
type Kind = 'flow' | 'cross';

/** An area score as a whole number (2026-12-01); an area that lost any point never shows 100. */
export const formatPercent = wholePercent;
export const formatPoints = (value: number) => String(Number(value.toFixed(2)));

/**
 * Every category checks cross-section pairs only (2026-12-09), but asks a different question about each. The `flow` texts below are
 * kept for reports saved before that; `cross` = pairs that must agree wherever they sit in the paper. Evidence only counts pairs that hold numbers.
 */
type Group = { name: string; where: string; ask: string; pass: string; lose: string };
const NEIGHBORS = 'the pairs of sections that sit side by side (like Introduction → Literature). Each section is paired with the one right after it.';
const FAR_APART = 'the pairs of sections that are far apart but should still match (like Objectives vs. Conclusion).';
const NEIGHBORS_NUMBERS = 'the side-by-side section pairs where both sections contain numbers (like Methods → Results). Pairs without numbers are skipped.';
const FAR_NUMBERS = 'the far-apart section pairs where both sections contain numbers (like Abstract vs. Results). Pairs without numbers are skipped.';
export const GROUPS: Record<DimensionName, Record<Kind, Group>> = {
  context_alignment: {
    flow: { name: 'Transitions', where: NEIGHBORS,
      ask: 'Does the next section continue the same topic and goals as the section before it, instead of jumping to something unrelated?',
      pass: 'the Introduction ends on your research problem and the Literature section starts with studies about that same problem.',
      lose: 'the Literature section suddenly talks about a different topic.' },
    cross: { name: 'Cross-Sections', where: FAR_APART,
      ask: 'Does the later section still serve the purpose and goals set at the start, even with many pages in between?',
      pass: 'the Conclusion answers the goals listed in the Introduction.',
      lose: 'the Conclusion talks about goals that were never stated.' },
  },
  operational_alignment: {
    flow: { name: 'Method flow', where: NEIGHBORS,
      ask: 'Does each section keep using the same methods, tools and steps that the section before it described?',
      pass: 'Methods says a survey was given to 96 students and Results starts by reporting that survey.',
      lose: 'Results reports interviews that Methods never mentions.' },
    cross: { name: 'Method match', where: FAR_APART,
      ask: 'Does the method described early on match what is later reported as done and found?',
      pass: 'the design announced in the Introduction is the one used in Methods and reported in Results.',
      lose: 'the Introduction promises an experiment but the Results show only a survey.' },
  },
  logical_support: {
    flow: { name: 'Reasoning flow', where: NEIGHBORS,
      ask: 'Does each section lead sensibly into the next one, so a reader can follow the argument step by step?',
      pass: 'Results ends with the main finding and Discussion begins by explaining that finding.',
      lose: 'Discussion jumps to a claim that has nothing to do with the results.' },
    cross: { name: 'Claim backing', where: FAR_APART,
      ask: 'Are the claims made later (like in the Conclusion) supported by the evidence given earlier?',
      pass: 'the Conclusion says scores improved and the Results show exactly that.',
      lose: 'the Conclusion claims something the Results never showed.' },
  },
  evidence_consistency: {
    flow: { name: 'Number carry-over', where: NEIGHBORS_NUMBERS,
      ask: 'Do the numbers stay the same when one section hands over to the next?',
      pass: 'Methods says 96 students and Results analyzes those 96 (or explains the dropouts).',
      lose: 'Results suddenly says 69 students with no reason.' },
    cross: { name: 'Number match', where: FAR_NUMBERS,
      ask: 'Do numbers mentioned in sections far apart agree with each other?',
      pass: 'the Abstract reports a 25% improvement and Results shows 25%.',
      lose: 'the Abstract says 25% but Results shows 15%.' },
  },
};
export const groupName = (name: DimensionName, kind: Kind) => GROUPS[name][kind].name;

/** What every single check earned: 1 = a full point, 0 to 1 = part of a point, null = unknown (older report). Full points first. */
export function checksOf(entry: Entry, kind: Kind): (number | null)[] {
  const half = entry[kind];
  if (!half) return [];
  const partial = (entry.failures ?? []).filter(item => item.kind === kind).map(item => item.credit ?? 0).sort((a, b) => b - a);
  const list: (number | null)[] = [...Array(half.passed).fill(1), ...partial];
  while (list.length < half.items) list.push(null);
  return list.slice(0, half.items);
}

const dotClass = (credit: number | null) => credit === null ? 'bg-gray-300' : credit >= 1 ? 'bg-emerald-500' : credit > 0 ? 'bg-amber-400' : 'bg-rose-500';
const dotWord = (credit: number | null) => credit === null ? 'lost an unknown amount' : credit >= 1 ? 'lost no points' : credit > 0 ? `kept ${Math.round(credit * 100)}% of its share` : 'lost its whole share';

/** One little square per check, so the score can be seen instead of read. */
export function CheckDots({ checks, size = 'md' }: { checks: (number | null)[]; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'size-2.5' : 'size-3.5';
  return <span className="flex flex-wrap gap-[3px]" role="img" aria-label={`${checks.length} checks: ${checks.filter(c => c === 1).length} full points`}>
    {checks.map((credit, index) => <span key={index} title={`Check ${index + 1} ${dotWord(credit)}`} className={`${box} rounded-[3px] ${dotClass(credit)}`} />)}
  </span>;
}

export function DotLegend({ unknown = false }: { unknown?: boolean }) {
  return <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600">
    <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[3px] bg-emerald-500" />full point (1)</span>
    <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[3px] bg-amber-400" />part of a point</span>
    <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[3px] bg-rose-500" />no point (0)</span>
    {unknown && <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-[3px] bg-gray-300" />got part of a point (amount not saved)</span>}
  </p>;
}

/** One bar for a group of checks: the whole bar is every point that could be earned. Green = earned as full points, yellow = earned as part points, empty = lost. */
export function HalfBar({ name, entry, kind, slim = false }: { name: DimensionName; entry: Entry; kind: Kind; slim?: boolean }) {
  const half = entry[kind];
  if (!half || !half.items) return null;
  const full = half.passed / half.items * 100;
  const part = half.credit != null ? Math.max(0, half.credit - half.passed) / half.items * 100 : 0;
  const unknown = half.credit == null ? 100 - full : 0;
  return <div className={`flex w-full overflow-hidden rounded-full bg-gray-100 ${slim ? 'h-2.5' : 'h-4'}`} role="img"
    aria-label={`${groupName(name, kind)}: ${half.passed} of ${half.items} got the full point${half.credit != null ? `, ${Math.round(half.credit)} points earned` : ''}`}>
    <div className="h-full bg-emerald-500" style={{ width: `${full}%` }} />
    {part > 0 && <div className="h-full bg-amber-400" style={{ width: `${part}%` }} />}
    {unknown > 0 && <div className="h-full bg-gray-300" style={{ width: `${unknown}%`, backgroundImage: 'repeating-linear-gradient(45deg, transparent 0 4px, rgba(255,255,255,.7) 4px 7px)' }} />}
  </div>;
}

/** The colours used by the bars. */
export function BarLegend({ unknown = false }: { unknown?: boolean }) {
  return <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600">
    <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-emerald-500" />full points</span>
    {!unknown && <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-amber-400" />part points</span>}
    <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm border border-gray-300 bg-gray-100" />points lost</span>
    {unknown && <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-gray-300" />part or lost (split not saved)</span>}
  </p>;
}

/** One counted check in an area: the two parts, in plain words what it earned, and (for parts that must agree) how many pairs of the
 *  same kind it stands for. Pairs of the same kind are not listed one by one: they count once, at the lowest result. */
function PairLine({ pair, check, kind, nameOf, alsoCovers = [], fixed = false, shown }: { pair: ManuscriptFlowPair; check: NonNullable<ManuscriptFlowPair['score_trace']>['checks'][DimensionName]; kind: Kind; nameOf: (value: string) => string; alsoCovers?: ManuscriptFlowPair[]; fixed?: boolean; shown?: number }) {
  const credit = check!.credit ?? 0;
  const cost = check!.category_points_lost ?? 0;
  // Fixed cost (scoring-2026-11-30): what the check took off the area; before, what part of one point it earned.
  // What the check took off the area, in whole points, always in one colour (owner decision 2026-12-01): the kind of loss is the
  // grey line under the pair, not the badge's colour.
  const lostBadge = 'bg-amber-50 text-amber-800';
  const result = fixed
    ? cost > 0.005 ? { text: lostText(cost), cls: lostBadge }
      : { text: 'No problem', cls: 'bg-emerald-50 text-emerald-700' }
    : credit >= 1 ? { text: 'No points lost', cls: 'bg-emerald-50 text-emerald-700' }
      : { text: checkLostText(shown, cost), cls: lostBadge };
  return <li className="flex items-start justify-between gap-3 py-2 text-[12.5px]">
    <span className="min-w-0">
      <span className="font-semibold text-[#0b0f3d]">{nameOf(pair.section_a)} {kind === 'cross' ? '↔' : '→'} {nameOf(pair.section_b)}</span>
      {credit < 1 && <span className="block text-[11.5px] text-gray-600">{RULE_LABELS[check!.rule] ?? check!.rule}</span>}
      {alsoCovers.length > 0 && <span className="block text-[11.5px] text-gray-500" title={alsoCovers.map(other => `${nameOf(other.section_a)} ↔ ${nameOf(other.section_b)}`).join(', ')}>
        Also stands for {alsoCovers.length} similar {alsoCovers.length === 1 ? 'pair' : 'pairs'}</span>}
    </span>
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${result.cls}`}>{result.text}</span>
  </li>;
}

/** Click-through story of exactly how one area score was made: what it checks, how many pairs were checked, the points they
 *  earned, and every pair with its points. Every number is read from the report; nothing is calculated a second time. */
export function ScoreExplainer({ name, label, description, color, entry, onClose, pairs, sections, review, proof, held }: { name: DimensionName; label: string; description: string; color: string; entry: Entry; onClose: () => void; pairs?: ManuscriptFlowPair[]; sections?: V7ScanResponse['manuscript_sections']; review?: AreaReview; proof?: ProofFinding[]; held?: HeldFinding[] }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const score = entry.score as number;
  const nameOf = (value: string) => titleCase(sectionDisplayName(value, sections ?? []));
  const rows = (pairs ?? []).map(pair => ({ pair, check: pair.score_trace?.checks?.[name] })).filter(row => row.check);
  const crossRows = rows.filter(row => row.check!.kind === 'cross' && (row.check!.counted || row.check!.represented_by));
  const skipped = rows.filter(row => !row.check!.counted && !row.check!.represented_by);
  // Only counted checks are listed; a pair represented by another (same roles) is folded into that pair's line.
  const crossChecks = crossRows.filter(row => row.check!.counted);
  const counted = crossChecks;   // only cross-section pairs are checked (2026-12-09)
  const penalty = severityPenalty(entry);
  const fixed = fixedCost(entry) || penalty;   // both start at 100 and take points per problem
  // With fixed costs every problem costs, also one found in a far-apart pair that its group's representative stands for.
  const lost = fixed ? rows.filter(row => (row.check!.category_points_lost ?? 0) > 0.005) : counted.filter(row => (row.check!.credit ?? 0) < 1);
  // The points beside each pair add up to the points the area shows as lost.
  const losses = shownLosses(pairs ?? [], name, entry);
  const coveredBy = (pair: ManuscriptFlowPair) => crossRows.filter(row => row.check!.represented_by === `P${pair.order}`).map(row => row.pair);
  const g = entry.cross?.items ?? 0;
  const farPairs = entry.cross?.pairs ?? g;
  const earned = entry.points?.earned ?? (entry.cross?.credit ?? 0);
  const total = entry.points?.total ?? g;
  const current = pointsOverChecks(entry);
  const box = 'rounded-xl bg-[#f6f7fb] p-3.5';

  // An area that was not verified has no number: say why, and show what was looked at.
  if (naLabel(entry) && entry.coverage?.verified_only) return <div role="dialog" aria-modal="true" aria-label={`Why ${label} has no score`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
    <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-[13.5px] leading-relaxed text-gray-700 shadow-xl" onClick={event => event.stopPropagation()}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-bold text-[#0b0f3d]"><span className="mr-2 inline-block size-2.5 rounded-full align-middle" style={{ backgroundColor: color }} />{label}: {naLabel(entry)}</h2>
        <button type="button" autoFocus onClick={onClose} aria-label="Close" className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2">Close</button>
      </div>
      <p className="mt-1 text-[13px] text-gray-600"><b className="text-[#0b0f3d]">What it checks:</b> {description}</p>
      <p className={`mt-4 ${box}`}>{entry.coverage.note} It is not counted in your overall score.</p>
      <FindingProof held={held} />
      <ScanProof area={name} review={review} />
    </div>
  </div>;

  // An estimated area has no points taken off: say where its number comes from instead of showing a calculation.
  if (isEstimate(entry)) return <div role="dialog" aria-modal="true" aria-label={`How the ${label} score was made`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
    <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-[13.5px] leading-relaxed text-gray-700 shadow-xl" onClick={event => event.stopPropagation()}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-bold text-[#0b0f3d]"><span className="mr-2 inline-block size-2.5 rounded-full align-middle" style={{ backgroundColor: color }} />{label}: {formatPercent(score)}%</h2>
        <button type="button" autoFocus onClick={onClose} aria-label="Close" className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2">Close</button>
      </div>
      <p className="mt-1 text-[13px] text-gray-600"><b className="text-[#0b0f3d]">What it checks:</b> {description}</p>
      <section className={`mt-4 ${box}`}>
        <p className="font-bold text-[#0b0f3d]">Why it is not 100</p>
        <p className="mt-1.5">No problem in your paper lowered this score. There was not enough to verify this area, so <b>{formatPercent(score)}% is the model’s estimate</b> of how well the compared sections match.</p>
        <p className="mt-2">{entry.coverage!.counted ? 'It is counted in your overall score.' : 'It is not counted in your overall score.'}</p>
        <p className="mt-2">{name === 'evidence_consistency' ? 'To have it checked, scan sections that state the same figures, such as Methodology and Results.' : 'To have it checked, scan more of the sections that discuss the same points.'}</p>
      </section>
      <ScanProof area={name} review={review} />
    </div>
  </div>;

  return <div role="dialog" aria-modal="true" aria-label={`How the ${label} score was made`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
    <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-[13.5px] leading-relaxed text-gray-700 shadow-xl" onClick={event => event.stopPropagation()}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-bold text-[#0b0f3d]"><span className="mr-2 inline-block size-2.5 rounded-full align-middle" style={{ backgroundColor: color }} />{label}: {formatPercent(score)}%</h2>
        <button type="button" autoFocus onClick={onClose} aria-label="Close" className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2">Close</button>
      </div>
      <p className="mt-1 text-[13px] text-gray-600"><b className="text-[#0b0f3d]">What it checks:</b> {description}</p>

      {entry.coverage?.verified_only && !entry.items && !entry.deductions?.length ? <p className={`mt-4 ${box}`}>{entry.coverage.note}</p> : <section className={`mt-4 ${box}`}>
        <p className="font-bold text-[#0b0f3d]">Where this score comes from</p>
        <ul className="mt-1.5 space-y-1 text-[13px]">
          <li><b className="text-[#0b0f3d]">{g}</b> {g === 1 ? 'check' : 'checks'} of Cross-Section Pairs <span className="text-gray-500">{farPairs > g ? `(${farPairs} pairs; pairs of the same two kinds of part count once)` : '(such as your objective and the Conclusion)'}</span></li>
          {skipped.length > 0 && <li className="text-gray-500">{skipped.length} {skipped.length === 1 ? 'pair was' : 'pairs were'} not counted here: {name === 'evidence_consistency' ? 'no numbers to compare' : 'too little to judge'}.</li>}
        </ul>
        {penalty
          ? <p className="mt-2 text-[13px]">The area starts at <b className="text-[#0b0f3d]">100</b>. Every verified problem takes points off by how serious it is: <b className="text-[#0b0f3d]">Critical −5, Moderate −5, Minor −1</b>. These weights come from a study of translation quality (Freitag et al., 2021); using them for manuscripts is Resync’s adaptation.</p>
          : fixed
          ? <p className="mt-2 text-[13px]">The area starts at <b className="text-[#0b0f3d]">100</b>. Every problem found costs a fixed amount, however long the paper is: <b className="text-[#0b0f3d]">Critical −30, Moderate −15, Minor −5</b>.{name === 'logical_support' && (entry.deductions ?? []).some(d => d.severity === 'Missing link') ? ' A missing link between two neighbouring parts costs −3 (at most 3 are charged).' : ''}</p>
          : <p className="mt-2 text-[13px]">The area has <b className="text-[#0b0f3d]">100 points</b>, shared equally by its {total} {total === 1 ? 'check' : 'checks'}{total > 1 ? <> (about {Math.round(100 / total)} each)</> : null}. A check loses nothing when the parts agree, half its share for a small difference, three quarters for a mismatch and all of it for a serious one. Two neighbouring parts the model rates below 50% in this area are weakly connected and lose most of their share.</p>}
        {fixed
          ? <p className="mt-2 text-[15px] font-extrabold tabular-nums text-[#0b0f3d]">{areaFormula(entry)}</p>
          : current
          ? <p className="mt-2 text-[15px] font-extrabold tabular-nums text-[#0b0f3d]">{areaFormula(entry)}</p>
          : <p className="mt-2 text-[14px] font-bold tabular-nums text-[#0b0f3d]">{areaFormula(entry)} <span className="block text-xs font-normal text-gray-500">Older report: the two kinds of checks counted for half each.</span></p>}
        <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-gray-200" role="img" aria-label={`Score ${formatPercent(score)} percent`}>
          <div className="h-full rounded-full" style={{ width: `${score}%`, backgroundColor: color }} />
        </div>
        {!!entry.estimated && <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-xs leading-relaxed text-amber-900"><b>{entry.estimated} {entry.estimated === 1 ? 'pair is' : 'pairs are'} estimated.</b> The AI review of {entry.estimated === 1 ? 'this pair' : 'these pairs'} did not finish (it took too long, or the daily AI limit was reached), so {entry.estimated === 1 ? 'its' : 'their'} points come from the model's rating alone. This is not a problem in your paper. Scan again later for a full check. {entry.estimated === 1 ? 'The pair is' : 'The pairs are'} marked "estimated" in the list below.</p>}
      </section>}

      <FindingProof proof={proof} held={held} />
      <ScanProof area={name} review={review} />

      {rows.length > 0 && <section className="mt-4 space-y-3">
        {lost.length > 0 && <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-gray-500">Where points were lost ({lost.length})</p>
          <ul className="divide-y divide-[#eeedfb]">{lost.map(({ pair, check }) => <Fragment key={pair.order}><PairLine pair={pair} check={check} kind={check!.kind === 'cross' ? 'cross' : 'flow'} nameOf={nameOf} alsoCovers={coveredBy(pair)} fixed={fixed} shown={losses.get(pair.order)} /></Fragment>)}</ul>
        </div>}
        {!lost.length && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[12.5px] font-semibold text-emerald-800">{fixed ? 'No problem was found in this area.' : 'No check in this area lost points.'}</p>}
        {counted.length > 0 && <p className="text-[11.5px] leading-relaxed text-gray-500">All {counted.length} checks, by kind. Parts far apart that play the same roles (for example the abstract and each results part) count as one check, at the lowest result, so one problem is not counted many times.</p>}
        {([['Cross-Section Pairs', crossChecks, 'cross']] as const).map(([title, list, kind]) => list.length > 0 && (
          <details key={kind} className="group rounded-xl border border-[#e3e1fa]">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-[12.5px] font-bold text-[#0b0f3d]">
              <span>{title} <span className="font-semibold text-gray-500">({list.length})</span></span>
              <span className="flex items-center gap-2">
                <span className={`text-[11px] font-semibold ${list.some(row => (row.check!.credit ?? 0) < 1) ? 'text-amber-700' : 'text-emerald-700'}`}>{(() => { const lostHere = list.filter(row => (row.check!.credit ?? 0) < 1).length; return lostHere ? pairsLostText(lostHere) : fixed ? 'no problems' : 'no points lost'; })()}</span>
                <svg className="shrink-0 text-[#2b25c8] transition-transform group-open:rotate-180" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              </span>
            </summary>
            <ul className="divide-y divide-[#eeedfb] border-t border-[#eeedfb] px-3.5">{list.map(({ pair, check }) => <Fragment key={pair.order}><PairLine pair={pair} check={check} kind={kind} nameOf={nameOf} alsoCovers={kind === 'cross' ? coveredBy(pair) : []} fixed={fixed} shown={losses.get(pair.order)} /></Fragment>)}</ul>
          </details>
        ))}
      </section>}
    </div>
  </div>;
}

import { Fragment, useEffect, useState, type ReactNode } from 'react';
import type { DimensionBreakdown, DimensionKey, DimensionName, V7ScanResponse } from '../../services/v7Result';
import { categoryColors } from './categoryColors';
import { PartTooltip, formatPercent } from './PartTooltip';
import { ScoreExplainer } from './ScoreExplainer';
import { OverallExplainer } from './OverallExplainer';
import { hasNoScore, scoringVersionNote } from './traceability';
import type { Placement } from '../../lib/sectionNavigation';
import { sectionDisplayName, usablePair, severityRank } from './recommendationPresentation';
import { titleCase } from '../../lib/manuscriptBlocks';
import { PairIssueCard, isRateLimited, provisionalMessage, type RecommendationItem, type Severity } from './RecommendationsList';

export const DIMENSIONS: { name: DimensionName; key: DimensionKey; label: string; color: string; description: string }[] = [
  { name: 'context_alignment', key: 'objectives_alignment', label: 'Context Alignment', color: categoryColors.objectives.color, description: 'How well the text stays aligned with the purpose and context the paper sets up.' },
  { name: 'operational_alignment', key: 'methodology_fit', label: 'Operational Alignment', color: categoryColors.methodology.color, description: 'How well how the work was done matches the rest of the paper.' },
  { name: 'logical_support', key: 'claim_support', label: 'Logical Support', color: categoryColors.claims.color, description: 'How well statements are backed up by the surrounding text.' },
  { name: 'evidence_consistency', key: 'numeric_consistency', label: 'Evidence Consistency', color: categoryColors.numeric.color, description: 'How well numbers and data agree across the paper.' },
];

// Each of the four parts owns a quarter of the ring, filled in proportion to its score.
const RING_QUARTER = 21.5;

// Reports saved before the traced breakdown only have raw averages: show them, without issue counts.
export function breakdownOf(result: V7ScanResponse): DimensionBreakdown {
  const saved = result.dimension_breakdown ?? result.score_breakdown.dimension_breakdown;
  if (saved) return saved;
  const legacy = {} as DimensionBreakdown;
  for (const { name, key } of DIMENSIONS) {
    const average = result.score_breakdown.dimensions[key];
    legacy[name] = { score: average == null ? 'N/A' : Math.round(average * 100), penalty: 0 };
  }
  return legacy;
}

export function ResultsScorePanel({ result, large = false, items = [], linkedIds, onShowInManuscript, onShowPlacement, revealId = null, hideBreakdown = false, onOpenTrace, summary, onShowPairs }: {
  result: V7ScanResponse;
  large?: boolean;
  items?: RecommendationItem[];
  linkedIds?: Set<string>;
  onShowInManuscript?: (id: string, pair: number) => void;
  onShowPlacement?: (section: string, placement: Placement, sentence?: string) => void;
  revealId?: string | null;
  /** While one finding is open the score boxes step aside. */
  hideBreakdown?: boolean;
  /** Opens the detailed traceability view of the whole score. */
  onOpenTrace?: () => void;
  /** Shown right under the score: what is wrong, at a glance. */
  summary?: ReactNode;
  /** Opens the list of every compared pair. */
  onShowPairs?: () => void;
}) {
  const breakdown = breakdownOf(result);
  const overall = Math.round(result.overall_coherence_score);
  const band = result.score_breakdown.band.toLowerCase().replace(/^./, letter => letter.toUpperCase());
  const [openName, setOpenName] = useState<DimensionName | null>(null);
  const [explainName, setExplainName] = useState<DimensionName | null>(null);   // the step-by-step story of how one score was made
  const [overallOpen, setOverallOpen] = useState(false);   // the overall score: areas -> average -> rounded -> cap -> final
  const noScore = hasNoScore(result, breakdown);
  const version = scoringVersionNote(result);
  // Hovering or focusing a box explains where its score came from. It is drawn with fixed position so the scrolling
  // side panel cannot clip it.
  const [tip, setTip] = useState<{ name: DimensionName; rect: DOMRect } | null>(null);
  const open = DIMENSIONS.find(dimension => dimension.name === openName) ?? null;
  // Weak pairs the AI review could not judge (severity is null, not just missing from an older report).
  const unreviewed = result.manuscript_flow.filter(pair => pair.severity === null && pair.scores.overall_coherence != null).length;
  const cap = result.scoring?.score_cap;
  /** The one plain line on a card: what in this area lost points, named. The full calculation is in the card's pop-up. */
  const nameOf = (name: string) => titleCase(sectionDisplayName(name, result.manuscript_sections ?? []));
  const cardLine = (entry: DimensionBreakdown[DimensionName]) => {
    if (entry.items == null || entry.passed == null) return null;
    const failures = entry.failures ?? [];
    if (!failures.length) return entry.items === entry.passed ? 'No problems found' : `${entry.items - entry.passed} to improve`;
    // the most important first: a disagreement, then a missing link, then a check the AI could not finish (not the student's to fix)
    // older reports name a missing link only by its reason, newer ones by its rule as well
    const rank = (failure: typeof failures[number]) => failure.reason === 'contradiction' ? 0 : failure.reason === 'loose_link' || failure.rule === 'loose_link' ? 1 : 2;
    // Short and countable; which parts, and why, is in the card's pop-up and in "To fix".
    const count = (r: number) => failures.filter(failure => rank(failure) === r).length;
    const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    const parts = [
      count(0) ? plural(count(0), 'disagreement to fix', 'disagreements to fix') : '',
      count(1) ? plural(count(1), 'linking sentence to add', 'linking sentences to add') : '',
      // the AI review of a pair did not finish, so its points come from the model's rating alone: say so, and why
      count(2) ? `${plural(count(2), 'pair', 'pairs')} estimated: the AI review did not finish` : '',
    ].filter(Boolean);
    return parts.join(', ');
  };

  useEffect(() => {
    if (!openName) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpenName(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openName]);

  // Exactly the pairs whose issue was charged to this dimension: the full trace behind its score.
  const tracedPairs = open
    ? result.manuscript_flow.filter(pair => pair.failed_dimension === open.key && pair.severity && pair.severity !== 'None' && usablePair(pair, result.manuscript_sections) && items.some(item => item.pair === pair.order && item.revision?.trim())).sort((a, b) => severityRank(a.severity) - severityRank(b.severity) || a.order - b.order)
    : [];

  return (
    <div className={`rp-score relative flex flex-col gap-3.5 ${large ? 'rp-score-large' : ''}`}>
      <div className="rp-hero cursor-pointer outline-none focus-visible:ring-4 focus-visible:ring-[#b9b6f2]" role="button" tabIndex={0} aria-haspopup="dialog"
        onClick={() => setOverallOpen(true)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setOverallOpen(true); } }}
        aria-label={noScore ? 'No score: nothing in this paper could be scored. Press Enter for details.' : `Coherence score: ${overall} out of 100, ${band}${unreviewed > 0 ? ', provisional' : ''}. Press Enter to see how it was worked out.`}>
        <div className="rp-ring" aria-hidden="true">
          <svg width="128" height="128" viewBox="0 0 100 100">
            {DIMENSIONS.map(({ name, color }, index) => {
              const entry = breakdown[name].score;
              const fill = typeof entry === 'number' ? Math.max(0, Math.min(100, entry)) / 100 * RING_QUARTER : 0;
              const start = -88 + index * 90;
              return <Fragment key={name}>
                <circle cx="50" cy="50" r="42" fill="none" stroke={color} strokeOpacity="0.3" strokeWidth="9" strokeLinecap="round" pathLength="100" strokeDasharray={`${RING_QUARTER} 100`} transform={`rotate(${start} 50 50)`} />
                {fill > 0 && <circle className="rp-arc" style={{ ['--l' as string]: fill, animationDelay: `${0.3 + index * 0.18}s` }} cx="50" cy="50" r="42" fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" pathLength="100" strokeDasharray={`${fill} 100`} transform={`rotate(${start} 50 50)`} />}
              </Fragment>;
            })}
          </svg>
          {noScore ? <div className="rp-ring-center"><span className="text-3xl font-extrabold">–</span><small>no score</small></div>
            : <div className="rp-ring-center" style={{ ['--n' as string]: overall }}><b /><small>/100</small></div>}
        </div>
        <div className="rp-hero-text">
          {unreviewed > 0 && <span className="rp-badge">Provisional</span>}
          <span className="rp-hero-title">{noScore ? 'No score' : 'Overall coherence score'}</span>
          {!noScore && <span className="rp-hero-sub">{band}</span>}
        </div>
      </div>
      {cap?.applied && <p role="note" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-[12.5px] leading-snug text-rose-950">
        <b>Capped at {cap.score}</b> (was {cap.uncapped}) by a {cap.grade} finding in {cap.pairs.join(', ')}.
        {onOpenTrace && <button type="button" onClick={onOpenTrace} className="ml-1 font-bold text-[#2b25c8] underline focus-visible:outline-2 focus-visible:outline-offset-2">Why?</button>}
      </p>}
      {!hideBreakdown && summary}
      {unreviewed > 0 && <p className="rp-note"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8v.01" /></svg><span>{isRateLimited(result.ai_synthesis?.review_status)
        ? provisionalMessage
        : result.ai_synthesis?.review_status?.analysis === 'incomplete'
          ? `This score is only an estimate from the model's ratings: the AI review could not finish for ${unreviewed} section ${unreviewed === 1 ? 'pair' : 'pairs'}, so it is not AI-verified. Scan again to retry.`
          : `This score is provisional: ${unreviewed} section ${unreviewed === 1 ? 'pair' : 'pairs'} could not be AI-reviewed, so ${unreviewed === 1 ? 'its check uses' : 'their checks use'} the model's rating alone. Scan again to retry.`}</span></p>}
      {!hideBreakdown && <div className="w-full space-y-2" aria-label="Score breakdown">
        <div className="flex items-baseline justify-between gap-2">
          <p className="rp-label">Your score in four areas</p>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {DIMENSIONS.map(({ name, label, color, description }) => {
            const entry = breakdown[name];
            const applicable = entry.score !== 'N/A';
            const value = applicable ? entry.score as number : 0;
            const caption = applicable ? null : name === 'evidence_consistency' ? 'Your paper has no numbers to compare.' : 'Not enough text to check.';
            const line = applicable ? cardLine(entry) : null;
            const checks = line ?? '';
            const explainable = applicable && entry.items != null && entry.passed != null;
            const title = `${description} ${applicable ? `${formatPercent(value)} percent${checks ? `, ${checks}` : ''}.` : 'Not applicable.'}`;
            return <div key={name} tabIndex={0} onMouseEnter={event => setTip({ name, rect: event.currentTarget.getBoundingClientRect() })} onFocus={event => setTip({ name, rect: event.currentTarget.getBoundingClientRect() })} onMouseLeave={() => setTip(null)} onBlur={() => setTip(null)}
              onClick={() => { if (explainable) { setTip(null); setExplainName(name); } }}
              onKeyDown={event => { if (explainable && (event.key === 'Enter' || event.key === ' ') && event.target === event.currentTarget) { event.preventDefault(); setTip(null); setExplainName(name); } }}
              className={`rp-card min-w-0 outline-none ${explainable ? 'cursor-pointer' : ''}`} role={explainable ? 'button' : 'group'} aria-haspopup={explainable ? 'dialog' : undefined} aria-label={`${label}: ${applicable ? `${formatPercent(value)} percent` : 'Not applicable'}. ${title}${explainable ? ' Press Enter to see how this score was made.' : ''}`}>
              <div className="flex flex-col gap-1 text-xs text-gray-700">
                <div className="flex min-h-[2.5rem] items-center gap-2">
                  <span className={`mt-1 size-2 shrink-0 rounded-full ${applicable ? '' : 'bg-gray-300'}`} style={applicable ? { backgroundColor: color } : undefined} aria-hidden="true" />
                  <span className="min-w-0 leading-tight">{label}</span>
                </div>
                <span className="font-bold tabular-nums text-[#0b0f3d]">{applicable ? <>{formatPercent(value)}<span className="text-xs font-semibold text-gray-400">%</span></> : 'Not applicable'}</span>
              </div>
              <div className="mt-3 h-1.5 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-valuetext={applicable ? `${formatPercent(value)} percent` : 'Not applicable'}>
                <div className="h-full rounded-full" style={{ width: `${value}%`, backgroundColor: applicable ? color : undefined }} />
              </div>
              {caption && <p className="mt-2 text-[11px] text-gray-500">{caption}</p>}
            </div>;
          })}
        </div>
        {version.outdated && <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold leading-snug text-amber-900">{version.text}</p>}
      </div>}
      {tip && (() => {
        const dimension = DIMENSIONS.find(item => item.name === tip.name)!;
        const entry = breakdown[tip.name];
        return <PartTooltip label={dimension.label} description={dimension.description} color={dimension.color} name={dimension.name} entry={entry} rect={tip.rect}
          clickable={false} />;
      })()}
      {explainName && (() => {
        const dimension = DIMENSIONS.find(item => item.name === explainName)!;
        return <ScoreExplainer name={dimension.name} label={dimension.label} description={dimension.description} color={dimension.color} entry={breakdown[explainName]} onClose={() => setExplainName(null)}
          pairs={result.manuscript_flow} sections={result.manuscript_sections} />;
      })()}
      {overallOpen && <OverallExplainer result={result} breakdown={breakdown} onClose={() => setOverallOpen(false)}
        onArea={name => { setOverallOpen(false); setExplainName(name); }} onOpenTrace={onOpenTrace && (() => { setOverallOpen(false); onOpenTrace(); })} />}
      {open && onShowInManuscript && <div role="dialog" aria-modal="true" aria-label={`${open.label} issues`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setOpenName(null)}>
        <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl" onClick={event => event.stopPropagation()}>
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0b0f3d]">{open.label}</h2>
              <p className="text-xs text-gray-600">{open.description} {tracedPairs.length} {tracedPairs.length === 1 ? 'recommendation is' : 'recommendations are'} available for this part.</p>
            </div>
            <button type="button" autoFocus onClick={() => setOpenName(null)} aria-label="Close" className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2">Close</button>
          </div>
          <div className="space-y-3">
            {tracedPairs.map(pair => <Fragment key={pair.order}><PairIssueCard sections={result.manuscript_sections} pair={pair} items={items.filter(item => item.pair === pair.order && item.revision?.trim())} severity={pair.severity as Severity}
              linkedIds={linkedIds ?? new Set<string>()} revealId={revealId} onShowInManuscript={id => { setOpenName(null); onShowInManuscript(id, pair.order); }}
              onShowPlacement={onShowPlacement && ((section, placement, sentence) => { setOpenName(null); onShowPlacement(section, placement, sentence); })} /></Fragment>)}
            {!tracedPairs.length && <p className="text-sm text-gray-500">No recommendations are available for this part.</p>}
          </div>
        </div>
      </div>}
    </div>
  );
}

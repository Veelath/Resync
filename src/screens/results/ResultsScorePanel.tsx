import { Fragment, useEffect, useState, type ReactNode } from 'react';
import type { DimensionBreakdown, DimensionKey, DimensionName, V7ScanResponse } from '../../services/v7Result';
import { categoryColors } from './categoryColors';
import { PartTooltip, formatPercent } from './PartTooltip';
import { ScoreExplainer } from './ScoreExplainer';
import { OverallExplainer } from './OverallExplainer';
import { REVIEW_PART } from './ScanProof';
import { hasNoScore, scoringVersionNote, coverageLabel, isEstimate, naLabel, areasChecked } from './traceability';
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
  const unreviewed = result.manuscript_flow.filter(pair => pair.severity === null && !pair.not_selected && pair.scores.overall_coherence != null).length;
  /** The one line on a card: how many problems were found in this area. Everything else is in the card's pop-up. */
  const problemLine = (entry: DimensionBreakdown[DimensionName]) => {
    const found = entry.deductions?.length || entry.failures?.filter(failure => failure.reason === 'contradiction').length || 0;
    return `${found} ${found === 1 ? 'problem' : 'problems'} found`;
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
          {areasChecked(breakdown) && <span className="rp-hero-sub">{areasChecked(breakdown)}</span>}
        </div>
      </div>
      {/* No "Capped at …" banner here (removed 2026-11-29: P-numbers meant nothing to students). The cap is explained in the score
          pop-up's steps, and the findings that caused it are in "To fix". */}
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
            const estimate = isEstimate(entry);
            const missing = naLabel(entry);
            const line = applicable ? problemLine(entry) : missing === 'Not applicable' ? null : entry.coverage?.note;
            const checks = line ?? '';
            const explainable = (applicable && (estimate || (entry.items != null && entry.passed != null))) || !!entry.coverage?.verified_only;
            const title = `${description} ${applicable ? `${formatPercent(value)} percent${checks ? `, ${checks}` : ''}.` : `${missing}.`}${entry.coverage ? ` ${coverageLabel(entry)}. ${entry.coverage.note}` : ''}`;
            return <div key={name} tabIndex={0} onMouseEnter={event => setTip({ name, rect: event.currentTarget.getBoundingClientRect() })} onFocus={event => setTip({ name, rect: event.currentTarget.getBoundingClientRect() })} onMouseLeave={() => setTip(null)} onBlur={() => setTip(null)}
              onClick={() => { if (explainable) { setTip(null); setExplainName(name); } }}
              onKeyDown={event => { if (explainable && (event.key === 'Enter' || event.key === ' ') && event.target === event.currentTarget) { event.preventDefault(); setTip(null); setExplainName(name); } }}
              className={`rp-card min-w-0 outline-none ${explainable ? 'cursor-pointer' : ''}`} role={explainable ? 'button' : 'group'} aria-haspopup={explainable ? 'dialog' : undefined} aria-label={`${label}: ${applicable ? `${formatPercent(value)} percent` : missing}. ${title}${explainable ? ' Press Enter to see how this score was made.' : ''}`}>
              <div className="flex flex-col gap-1 text-xs text-gray-700">
                <div className="flex min-h-[2.5rem] items-center gap-2">
                  <span className={`mt-1 size-2 shrink-0 rounded-full ${applicable ? '' : 'bg-gray-300'}`} style={applicable ? { backgroundColor: color } : undefined} aria-hidden="true" />
                  <span className="min-w-0 leading-tight">{label}</span>
                </div>
                <span className="font-bold tabular-nums text-[#0b0f3d]">{applicable ? <>{formatPercent(value)}<span className="text-xs font-semibold text-gray-400">%</span></> : missing}</span>
              </div>
              <div className="mt-3 h-1.5 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-valuetext={applicable ? `${formatPercent(value)} percent` : missing ?? undefined}>
                <div className="h-full rounded-full" style={{ width: `${value}%`, backgroundColor: applicable ? color : undefined }} />
              </div>
              {line && <p className="mt-2 text-[11px] font-semibold text-gray-700">{line}</p>}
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
          pairs={result.manuscript_flow} sections={result.manuscript_sections}
          review={result.ai_synthesis?.review_status?.area_review?.[REVIEW_PART[explainName]]}
          proof={result.ai_synthesis?.review_status?.proof?.filter(finding => finding.part === REVIEW_PART[explainName])}
          held={result.ai_synthesis?.review_status?.to_check?.filter(finding => finding.part === REVIEW_PART[explainName])} />;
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

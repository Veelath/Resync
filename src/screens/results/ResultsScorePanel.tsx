import { useState, type ReactNode } from 'react';
import type { V7ScanResponse } from '../../services/v7Result';
import { OverallExplainer } from './OverallExplainer';
import { hasNoScore, scoringVersionNote } from './traceability';
import { coverageLine, isSingleScore } from './ledger';
import type { Placement } from '../../lib/sectionNavigation';
import { isRateLimited, provisionalMessage, type RecommendationItem } from './RecommendationsList';

const RING_COLOR = '#2b25c8';

/** The one Overall Score. The four categories are not scored: they only label the pairings behind it (see ledger.ts). */
export function ResultsScorePanel({ result, large = false, hideBreakdown = false, onOpenTrace, summary, onShowPairs }: {
  result: V7ScanResponse;
  large?: boolean;
  /** Kept so callers compile; the panel no longer lists findings per category. */
  items?: RecommendationItem[];
  linkedIds?: Set<string>;
  onShowInManuscript?: (id: string, pair: number) => void;
  onShowPlacement?: (section: string, placement: Placement, sentence?: string) => void;
  revealId?: string | null;
  /** While one finding is open the coverage block steps aside. */
  hideBreakdown?: boolean;
  /** Opens the detailed traceability view of the whole score. */
  onOpenTrace?: () => void;
  /** Shown right under the score: what is wrong, at a glance. */
  summary?: ReactNode;
  /** Opens the list of every compared pair. */
  onShowPairs?: () => void;
}) {
  const overall = Math.round(result.overall_coherence_score);
  const band = result.score_breakdown.band.toLowerCase().replace(/^./, letter => letter.toUpperCase());
  const [overallOpen, setOverallOpen] = useState(false);
  const noScore = hasNoScore(result);
  const version = scoringVersionNote(result);
  const single = isSingleScore(result);
  const line = coverageLine(result);
  const coverage = result.scoring?.coverage;
  // Weak pairs the AI review could not judge (severity is null, not just missing from an older report).
  const unreviewed = result.manuscript_flow.filter(pair => pair.severity === null && !pair.not_selected && pair.scores.overall_coherence != null).length;
  const tone = overall >= 85 ? 'high' : overall >= 70 ? 'mid' : overall >= 50 ? 'low' : 'weak';
  const fill = noScore ? 0 : Math.max(0, Math.min(100, overall));

  return (
    <div className={`rp-score relative flex flex-col gap-3.5 ${large ? 'rp-score-large' : ''}`}>
      <div className={`rp-hero rp-hero-${noScore ? 'none' : tone} cursor-pointer outline-none focus-visible:ring-4 focus-visible:ring-[#b9b6f2]`} role="button" tabIndex={0} aria-haspopup="dialog"
        onClick={() => setOverallOpen(true)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setOverallOpen(true); } }}
        aria-label={noScore ? 'No score: not every listed pairing could be evaluated. Press Enter for details.' : `Overall score: ${overall} out of 100, ${band}${unreviewed > 0 ? ', provisional' : ''}. Press Enter to see how it was worked out.`}>
        <div className="rp-ring" aria-hidden="true">
          <svg width="128" height="128" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="42" fill="none" stroke="#fff" strokeOpacity="0.22" strokeWidth="9" />
            <defs><linearGradient id="rp-arc-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--arc-a)" /><stop offset="1" stopColor="var(--arc-b)" /></linearGradient></defs>{fill > 0 && <circle className="rp-arc" style={{ ['--l' as string]: fill }} cx="50" cy="50" r="42" fill="none" stroke="url(#rp-arc-grad)" strokeWidth="9" strokeLinecap="round" pathLength="100" strokeDasharray={`${fill} 100`} transform="rotate(-90 50 50)" />}
          </svg>
          {noScore ? <div className="rp-ring-center"><span className="text-3xl font-extrabold">–</span><small>no score</small></div>
            : <div className="rp-ring-center" style={{ ['--n' as string]: overall }}><b /><small>/100</small></div>}
        </div>
        <div className="rp-hero-text">
          {unreviewed > 0 && <span className="rp-badge">Provisional</span>}
          <span className="rp-hero-title">{noScore ? 'No score' : 'Overall score'}</span>
          {!noScore && <span className="rp-hero-sub">{band}</span>}
          
        </div>
      </div>
      {!hideBreakdown && summary}
      {unreviewed > 0 && <p className="rp-note"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8v.01" /></svg><span>{isRateLimited(result.ai_synthesis?.review_status)
        ? provisionalMessage
        : `This score is provisional: ${unreviewed} section ${unreviewed === 1 ? 'pair' : 'pairs'} could not be AI-reviewed. Scan again to retry.`}</span></p>}
      {/* Only the score and the recommendations are shown. The pairing detail stays behind a click on the score. */}
      {!hideBreakdown && !single && <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold leading-snug text-amber-900">{version.text}</p>}
      {!hideBreakdown && single && noScore && coverage && <div className="rp-card min-w-0 space-y-1 text-xs font-semibold text-amber-800">{coverage.notes.map(note => <p key={note}>{note}</p>)}</div>}
      {overallOpen && <OverallExplainer result={result} onClose={() => setOverallOpen(false)} onOpenTrace={onOpenTrace && (() => { setOverallOpen(false); onOpenTrace(); })} />}
    </div>
  );
}

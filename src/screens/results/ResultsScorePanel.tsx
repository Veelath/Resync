import { useState, type ReactNode } from 'react';
import type { V7ScanResponse } from '../../services/v7Result';
import { OverallExplainer } from './OverallExplainer';
import { hasNoScore, scoringVersionNote } from './traceability';
import { LevelCard } from './LevelCard';
import { levelName } from './level';
import { coverageLine, isSingleScore } from './ledger';
import type { Placement } from '../../lib/sectionNavigation';
import { isRateLimited, provisionalMessage, type RecommendationItem } from './RecommendationsList';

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
  const [overallOpen, setOverallOpen] = useState(false);
  const noScore = hasNoScore(result);
  const version = scoringVersionNote(result);
  const single = isSingleScore(result);
  const line = coverageLine(result);
  const coverage = result.scoring?.coverage;
  // Weak pairs the AI review could not judge (severity is null, not just missing from an older report).
  const unreviewed = result.manuscript_flow.filter(pair => pair.severity === null && !pair.not_selected && pair.scores.overall_coherence != null).length;

  return (
    <div className={`rp-score relative flex flex-col gap-3.5 ${large ? 'rp-score-large' : ''}`}>
      <div className="cursor-pointer rounded-3xl outline-none focus-visible:ring-4 focus-visible:ring-[#b9b6f2]" role="button" tabIndex={0} aria-haspopup="dialog"
        onClick={() => setOverallOpen(true)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setOverallOpen(true); } }}
        aria-label={noScore ? 'No score: not every listed pairing could be evaluated. Press Enter for details.' : `Overall score: ${overall} out of 100, ${levelName(overall)}${unreviewed > 0 ? ', provisional' : ''}. Press Enter to see how it was worked out.`}>
        <LevelCard score={overall} noScore={noScore} provisional={unreviewed > 0} />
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

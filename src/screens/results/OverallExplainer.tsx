// Clicking the overall score: the four area scores, their average, the rounding, any cap and the final score, each on its own line.
// Every number is read from the report (dimension_breakdown, scoring.score_cap); nothing is calculated a second time here.
import { useEffect } from 'react';
import type { DimensionBreakdown, DimensionName, V7ScanResponse } from '../../services/v7Result';
import { CATEGORY_ORDER, hasNoScore, isEstimate, isLeftOut, scoringVersionNote, naLabel, areasChecked } from './traceability';
import { formatPercent } from './ScoreExplainer';

export function OverallExplainer({ result, breakdown, onClose, onArea }: {
  result: V7ScanResponse;
  breakdown: DimensionBreakdown;
  onClose: () => void;
  /** Opens one area's own calculation. */
  onArea: (name: DimensionName) => void;
  /** No longer shown here (2026-12-01: the "Full details" button was removed); kept so callers still compile. */
  onOpenTrace?: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const cap = result.scoring?.score_cap;
  // Reports made before scoring-2026-12-02.2 had score caps; newer ones are the plain average of the areas (owner decision 2026-12-02).
  const capsApply = !!cap?.ceiling || (result.scoring?.caps?.length ?? 0) > 0;
  const noScore = hasNoScore(result, breakdown);
  const applicable = CATEGORY_ORDER.filter(({ name }) => typeof breakdown[name]?.score === 'number' && !isLeftOut(breakdown[name]));
  const values = applicable.map(({ name }) => breakdown[name].score as number);
  const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const byPoints = Object.values(breakdown).some(entry => entry.coverage?.overall === 'deductions');
  const lost = Object.values(breakdown).flatMap(entry => entry.deductions ?? []).map(deduction => deduction.points);
  const uncapped = cap?.uncapped ?? (average == null ? null : Math.ceil(Number(average.toFixed(6))));
  const row = 'flex items-baseline justify-between gap-3 border-t border-[#eeedfb] py-2';
  return <div role="dialog" aria-modal="true" aria-label="How the overall score was worked out" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
    <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-[13.5px] text-[#303746] shadow-xl" onClick={event => event.stopPropagation()}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-bold text-[#0b0f3d]">{noScore ? 'No score' : `Overall score: ${Math.round(result.overall_coherence_score)}`}{areasChecked(breakdown) && <span className="block text-xs font-semibold text-gray-500">{areasChecked(breakdown)}</span>}</h2>
        <button type="button" autoFocus onClick={onClose} aria-label="Close" className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2">Close</button>
      </div>
      {noScore ? <p className="mt-2">{Object.values(breakdown).some(isEstimate) ? 'No area could be verified, so there is no overall score. The area numbers are estimates only.' : 'Nothing in this paper could be compared and scored, for example because every section was too short. There is no score to explain.'}</p> : <>
        <p className="mt-1 text-xs text-gray-500">Click an area to see the pairs behind it.</p>
        <div className="mt-3">
          {CATEGORY_ORDER.map(({ name, label }) => {
            const entry = breakdown[name];
            const estimate = isEstimate(entry);
            const applies = typeof entry?.score === 'number' && !isLeftOut(entry);
            return <button key={name} type="button" onClick={() => applies && !estimate && onArea(name)} disabled={!applies || estimate}
              className={`${row} w-full text-left ${applies ? 'hover:bg-[#f6f6ff]' : 'cursor-default'} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]`}>
              <span className={applies ? 'font-semibold text-[#0b0f3d]' : 'text-gray-500'}>{label}</span>
              <span className="tabular-nums font-bold">{applies ? <>{formatPercent(entry.score as number)}%{estimate && <span className="text-xs font-semibold text-amber-700"> estimate</span>}</> : <span className="text-xs font-semibold text-gray-500">{estimate ? `${formatPercent(entry.score as number)}% estimate, not counted` : entry?.coverage?.verified_only ? `${naLabel(entry)}, not counted` : `not counted: ${entry?.na_reason?.replace(/^Not applicable:\s*/, '') ?? 'does not apply'}`}</span>}</span>
            </button>;
          })}
          {byPoints && <div className={row}><span>100 minus every point taken off</span><span className="tabular-nums">{['100', ...lost.map(formatPercent)].join(' − ')}</span></div>}
          {!byPoints && average != null && uncapped != null && <div className={row}><span>Average of {values.length} {values.length === 1 ? 'area' : 'areas'}, rounded up</span><span className="tabular-nums">({values.map(formatPercent).join(' + ')}) ÷ {values.length} → <b>{uncapped}</b></span></div>}
          {capsApply && <div className={row}><span>Cap</span><span className="text-right">{cap?.applied
            ? <b className="text-rose-700">at most {cap.ceiling}: {cap.grade} finding in {cap.pairs.join(', ')}</b>
            : cap?.grade ? `none needed (already at or below ${cap.ceiling})` : 'none (no Critical or Moderate finding)'}</span></div>}
          <div className={`${row} text-[15px]`}><b className="text-[#0b0f3d]">Final score</b><b className="tabular-nums text-[#0b0f3d]">{Math.round(result.overall_coherence_score)}</b></div>
        </div>
        {capsApply && <p className="mt-2 text-xs text-gray-500">Any Critical finding caps the score at 69 and any Moderate finding at 84, whatever the other checks earned.</p>}
      </>}
      <p className="mt-3 text-[11px] text-gray-400">{scoringVersionNote(result).text}</p>
    </div>
  </div>;
}

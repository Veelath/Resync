// Clicking the overall score: 100, every point taken off and the pairing it came from, and what was not evaluated.
// Every number is read from the report's ledger (scoring.ledger, scoring.coverage); nothing is calculated a second time here.
import { useEffect } from 'react';
import type { V7ScanResponse } from '../../services/v7Result';
import { hasNoScore, overallSteps, scoringVersionNote } from './traceability';
import { coverageLine, deductionsOf, ledgerOf } from './ledger';

export function OverallExplainer({ result, onClose }: {
  result: V7ScanResponse;
  onClose: () => void;
  /** No longer shown here; kept so callers still compile. */
  onOpenTrace?: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const ledger = ledgerOf(result);
  const noScore = hasNoScore(result);
  const steps = overallSteps(result);
  const row = 'flex items-baseline justify-between gap-3 border-t border-[#eeedfb] py-2';
  return <div role="dialog" aria-modal="true" aria-label="How the overall score was worked out" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
    <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-[13.5px] text-[#303746] shadow-xl" onClick={event => event.stopPropagation()}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-bold text-[#0b0f3d]">{noScore ? 'No score' : `Overall score: ${Math.round(result.overall_coherence_score)}`}{coverageLine(result) && <span className="block text-xs font-semibold text-gray-500">{coverageLine(result)}</span>}</h2>
        <button type="button" autoFocus onClick={onClose} aria-label="Close" className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2">Close</button>
      </div>
      {!ledger ? <p className="mt-2">This report was scored with an earlier method that also scored four areas separately. Its overall score was not worked out from the pairings. Scan again for the current method.</p> : <>
        <p className="mt-2 text-xs text-gray-600">The score starts at 100 and loses the points of each confirmed problem. A pairing is charged once, at its worst grade. Pairings that agree, or that could not be checked, cost nothing. The points (Critical 15, Moderate 5, Minor 1) are Resync's own design choice: no published study gives point weights, and they are not yet validated by experts.</p>
        <div className="mt-3">
          {deductionsOf(ledger).map(item => <div key={`${item.order}-${item.section_a}-${item.section_b}`} className={row}>
            <span className="min-w-0">{item.section_a} ↔ {item.section_b}<span className="block text-xs text-gray-500">{item.severity}{item.charged ? `, found under ${item.charged}` : ''}</span></span>
            <span className="tabular-nums font-bold text-rose-700">−{item.points}</span>
          </div>)}
          {!deductionsOf(ledger).length && <div className={row}><span>No problem was confirmed in the evaluated pairings</span><span className="tabular-nums font-bold">−0</span></div>}
          <div className={`${row} text-[15px]`}><b className="text-[#0b0f3d]">{noScore ? 'Points taken off so far' : 'Final score'}</b><b className="tabular-nums text-[#0b0f3d]">{noScore ? `−${result.scoring?.coverage?.points_lost ?? 0}` : Math.round(result.overall_coherence_score)}</b></div>
        </div>
        {steps.slice(1).map(step => <p key={step} className="mt-2 text-xs text-gray-600">{step}</p>)}
      </>}
      <p className="mt-3 text-[11px] text-gray-400">{scoringVersionNote(result).text}</p>
    </div>
  </div>;
}

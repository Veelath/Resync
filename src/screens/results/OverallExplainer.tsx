// Clicking the overall score: 100, every point taken off and the pairing it came from, and what was not evaluated.
// Every number is read from the report's ledger (scoring.ledger, scoring.coverage); nothing is calculated a second time here.
import { pairLabel } from '../../lib/pairLabel';
import { useEffect } from 'react';
import type { V7ScanResponse } from '../../services/v7Result';
import { hasNoScore, scoringVersionNote } from './traceability';
import { coverageLine, deductionsOf, ledgerOf, scoreNotes } from './ledger';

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
  const row = 'flex items-baseline justify-between gap-3 border-t border-[#eeedfb] py-2';
  return <div role="dialog" aria-modal="true" aria-label="How the overall score was worked out" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
    <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-[13.5px] text-[#303746] shadow-xl" onClick={event => event.stopPropagation()}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-bold text-[#0b0f3d]">{noScore ? 'No score' : `Overall score: ${Math.round(result.overall_coherence_score)}`}{coverageLine(result) && <span className="block text-xs font-semibold text-gray-500">{coverageLine(result)}</span>}</h2>
        <button type="button" autoFocus onClick={onClose} aria-label="Close" className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2">Close</button>
      </div>
      {!ledger ? <p className="mt-2">This report was scored with an earlier method. Scan again for the current one.</p> : <>
        <p className="mt-2 text-xs text-gray-600">Starts at 100. Each confirmed problem takes points off: Critical 15, Moderate 5, Minor 1.</p>
        <div className="mt-3">
          {deductionsOf(ledger).map(item => <div key={`${item.order}-${item.section_a}-${item.section_b}`} className={row}>
            <span className="min-w-0 capitalize">{pairLabel(item)}<span className="block text-xs text-gray-500 normal-case">{item.severity}</span></span>
            <span className="tabular-nums font-bold text-rose-700">−{item.points}</span>
          </div>)}
          {!deductionsOf(ledger).length && <div className={row}><span>No problem found</span><span className="tabular-nums font-bold">−0</span></div>}
          <div className={`${row} text-[15px]`}><b className="text-[#0b0f3d]">{noScore ? 'Points taken off so far' : 'Final score'}</b><b className="tabular-nums text-[#0b0f3d]">{noScore ? `−${result.scoring?.coverage?.points_lost ?? 0}` : Math.round(result.overall_coherence_score)}</b></div>
        </div>
        {scoreNotes(result).map(note => <p key={note} className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{note}</p>)}
        <p className="mt-3 text-[11px] text-gray-500">Point values are Resync's own choice, not yet validated by experts.</p>
      </>}
      {scoringVersionNote(result).outdated && <p className="mt-2 text-[11px] text-gray-500">{scoringVersionNote(result).text}</p>}
    </div>
  </div>;
}

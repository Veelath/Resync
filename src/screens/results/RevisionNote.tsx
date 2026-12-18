import { useEffect, useState } from 'react';
import type { V7ScanResponse } from '../../services/v7Result';
import { compare, registerReport, type RevisionSummary, type RevisionStatus } from '../../lib/revisionLabels';

const WORDS: Record<RevisionStatus, string> = { still_found: 'Still found', no_longer_found: 'No longer found', not_compared: 'Not compared (section not scanned)' };

/** What became of the problems of the previous scan of this paper. Worked out in this browser only; Resync keeps no earlier report.
 *  It describes the change; the score above always comes from this version's own text. */
export function RevisionNote({ result }: { result: V7ScanResponse }) {
  const [summary, setSummary] = useState<RevisionSummary | null>(null);
  useEffect(() => {
    const previous = registerReport(result.user_id, result);
    setSummary(previous ? compare(previous, result) : null);
  }, [result]);
  if (!summary || (!summary.items.length && !summary.introduced.length)) return null;
  const { items, introduced, pointsRemoved, pointsNew, before, after } = summary;
  return <section aria-label="Since your last scan" className="mx-4 mt-3 rounded-2xl border border-[#e3e1fa] bg-white p-4 text-[12.5px] leading-snug text-[#3c3a66]">
    <h3 className="text-[13px] font-extrabold text-[#0b0f3d]">Since your last scan</h3>
    {before != null && after != null && <p className="mt-1 font-semibold">Score {before} → {after}. {pointsRemoved > 0 ? `${pointsRemoved} points of problems are no longer found. ` : ''}{pointsNew > 0 ? `${pointsNew} points come from new problems.` : ''}</p>}
    <ul className="mt-2 space-y-1">
      {items.map((item, at) => <li key={at} className="flex items-start justify-between gap-2"><span className="min-w-0 capitalize">{item.problem.label}</span>
        <span className={`shrink-0 font-bold ${item.status === 'no_longer_found' ? 'text-emerald-700' : item.status === 'still_found' ? 'text-amber-700' : 'text-gray-500'}`}>{WORDS[item.status]}</span></li>)}
      {introduced.map((item, at) => <li key={`new-${at}`} className="flex items-start justify-between gap-2"><span className="min-w-0 capitalize">{item.label}</span><span className="shrink-0 font-bold text-rose-700">New</span></li>)}
    </ul>
    <p className="mt-2 text-[11.5px] text-gray-500">“No longer found” means this scan did not report it. It does not prove the problem is fixed, because the AI review can vary. This comparison stays in this browser; Resync keeps no earlier report.</p>
  </section>;
}

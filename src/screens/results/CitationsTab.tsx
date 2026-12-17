import type React from 'react';
import { useState } from 'react';
import type { DisplayScan } from '../../lib/appTypes';
import type { Citation } from '../../data/sampleReport';

export function CitationsTab({ citationFilter, setCitationFilter, displayedCitations, citationsCount, citeCount, renderCitation, scan }: {
  citationFilter: Citation["status"] | null; setCitationFilter: React.Dispatch<React.SetStateAction<Citation["status"] | null>>;
  displayedCitations: Citation[]; citationsCount: number; citeCount: (status: Citation["status"]) => number;
  renderCitation: (cite: Citation) => React.ReactNode; scan?: DisplayScan | null;
}) {
  const [every, setEvery] = useState(false);
  const open = citeCount('public');
  const closed = citeCount('private');
  const share = citationsCount ? Math.round(open / citationsCount * 100) : 0;
  const shown = every ? displayedCitations : displayedCitations.slice(0, 5);
  const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const chip = 'rounded-full border-[1.5px] px-3 py-2 text-[12px] font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]';
  const legend = 'flex gap-2.5 text-[12.5px] leading-snug';
  return (
    <div className="space-y-3">
      {citationsCount > 0 && <>
        <div className="flex items-center gap-4 rounded-[20px] border border-[#e9e8f1] bg-white p-4">
          <div className="relative size-28 shrink-0 rounded-full" role="img" aria-label={`${open} public and ${closed} private of ${citationsCount} sources`}
            style={{ background: `conic-gradient(#5f9480 0 ${share}%, #c2a56b ${share}% 100%)` }}>
            <span className="absolute inset-4 flex flex-col items-center justify-center rounded-full bg-white text-[28px] font-extrabold leading-none">{citationsCount}<small className="mt-1 text-[10.5px] font-bold text-[#9a98ae]">{citationsCount === 1 ? 'source' : 'sources'}</small></span>
          </div>
          <div className="space-y-2.5">
            <p className={legend}><i className="mt-0.5 size-3 shrink-0 rounded bg-emerald-500" /><span><b className="text-emerald-700">{open} public</b><br /><span className="text-[#77758f]">Anyone can open them</span></span></p>
            <p className={legend}><i className="mt-0.5 size-3 shrink-0 rounded bg-amber-500" /><span><b className="text-amber-700">{closed} private</b><br /><span className="text-[#77758f]">Need a login, or have no link</span></span></p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" aria-pressed={!citationFilter} onClick={() => setCitationFilter(null)} className={`${chip} ${!citationFilter ? 'border-[#14132b] bg-[#14132b] text-white' : 'border-[#e9e8f1] bg-white text-[#5c5a74]'}`}>All {citationsCount}</button>
          <button type="button" aria-pressed={citationFilter === 'public'} onClick={() => setCitationFilter('public')} className={`${chip} ${citationFilter === 'public' ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-[#cfe0da] bg-white text-emerald-700'}`}>Public {open}</button>
          <button type="button" aria-pressed={citationFilter === 'private'} onClick={() => setCitationFilter('private')} className={`${chip} ${citationFilter === 'private' ? 'border-amber-700 bg-amber-700 text-white' : 'border-[#e6dbc0] bg-white text-amber-700'}`}>Private {closed}</button>
        </div>
      </>}

      {displayedCitations.length === 0 ? (
        <p className="rounded-2xl border border-gray-200 bg-white px-6 py-10 text-center text-sm font-bold text-gray-800">
          {citationFilter ? `No ${citationFilter} sources.` : `No citations were detected in this manuscript (${scan?.citations_audited ?? 0} sources audited).`}
        </p>
      ) : shown.map((cite, index) => {
        const isOpen = cite.status === 'public';
        const host = hostOf(cite.url);
        const tag = `inline-flex h-6 items-center rounded-full px-3 text-[11.5px] font-extrabold ${isOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`;
        return <div key={cite.id} className="flex gap-3 rounded-2xl border border-[#e9e8f1] bg-white px-3.5 py-3">
          <span className={`flex size-[26px] shrink-0 items-center justify-center rounded-[9px] text-[12px] font-extrabold ${isOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{index + 1}</span>
          <div className="min-w-0 flex-1 space-y-2">
            {renderCitation(cite)}
            {isOpen && host ? <a href={cite.url} target="_blank" rel="noopener noreferrer" className={`${tag} hover:underline`}>Open · {host}</a>
              : <span className={tag}>{isOpen ? 'Public' : cite.noLink ? 'Private · no public link' : 'Private · login or permission needed'}</span>}
          </div>
        </div>;
      })}
      {displayedCitations.length > 5 && <button type="button" aria-expanded={every} onClick={() => setEvery(!every)} className="block w-full py-1 text-center text-[12.5px] font-extrabold text-[#2b25c8] hover:underline">{every ? 'Show fewer' : `Show all ${displayedCitations.length} sources`}</button>}
    </div>
  );
}

import { useState } from 'react';
import { STATUS_LABEL, coverageReport, type CoverageReport, type SectionAudit } from './coverage';
import { sectionDisplayName } from './recommendationPresentation';
import { titleCase } from '../../lib/manuscriptBlocks';
import type { V7ScanResponse } from '../../services/v7Result';

const TONE: Record<SectionAudit['status'], string> = { scanned: 'bg-emerald-50 text-emerald-800', part: 'bg-amber-50 text-amber-800', joined: 'bg-sky-50 text-sky-800', citations: 'bg-indigo-50 text-[#2b25c8]', heading: 'bg-gray-100 text-gray-600', excluded: 'bg-gray-100 text-gray-600' };

/** Each section and its status; `detail` adds what was compared and why, for the full trace. */
export function SectionAuditList({ result, report, detail = false }: { result: V7ScanResponse; report: CoverageReport; detail?: boolean }) {
  return <ul className="space-y-1.5">{report.sections.map(section => <li key={`${section.status}|${section.name}`} className="flex items-start gap-2">
    <span className={`mt-0.5 shrink-0 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold ${TONE[section.status]}`}>{STATUS_LABEL[section.status]}</span>
    <span className="min-w-0 break-words text-[12px] leading-snug"><b className="text-[#0b0f3d]">{titleCase(sectionDisplayName(section.name, result.manuscript_sections ?? []))}</b>
      {detail && <span className="block text-[11px] text-gray-500">{section.note}</span>}</span>
  </li>)}</ul>;
}

/** One dropdown: every part of the manuscript, in its order, and what happened to it. */
export function CoverageSummary({ result }: { result: V7ScanResponse }) {
  const [open, setOpen] = useState(false);
  const report = coverageReport(result);
  return <section>
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2.5 rounded-2xl px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]">
      <span className="min-w-0 flex-1 text-[13px] font-bold text-[#0b0f3d]">See every section</span>
      <svg className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </button>
    {report.notChecked > 0 && <p className="px-4 pb-2 text-[11.5px] font-bold text-amber-800">{report.notChecked} {report.notChecked === 1 ? 'comparison' : 'comparisons'} could not be checked in this scan.</p>}
    {open && <div className="border-t border-[#eeedfb] px-4 py-3"><SectionAuditList result={result} report={report} /></div>}
  </section>;
}

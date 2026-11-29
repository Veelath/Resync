// What is wrong, at a glance: the top Critical and Moderate findings with the two quoted passages side by side, right under the
// score. The detailed trace is one optional click away ("Details").
import { Fragment } from 'react';
import type { ManuscriptFlowPair, V7ScanResponse } from '../../services/v7Result';
import { sectionDisplayName } from './recommendationPresentation';
import { Chip } from './PairAnalysisTab';
import { plainText } from './helpers';
import { missingLinkCostsPoints } from './traceability';

const MAX_FINDINGS = 3;
const CATEGORY_LABEL: Record<string, string> = {
  objectives_alignment: 'Context Alignment', methodology_fit: 'Operational Alignment', numeric_consistency: 'Numbers & data', claim_support: 'Logical Support',
};

export interface SideQuote { section: string; text: string; quoted: boolean }

/** The passage each section contributes to a finding: an exact quote when the review gave one, else its short paraphrase. */
export function sideQuotes(pair: ManuscriptFlowPair): [SideQuote | null, SideQuote | null] {
  const explanation = pair.explanation;
  const quoteOf = (name: string, side: 'a' | 'b'): SideQuote | null => {
    const issue = explanation?.highlighted_inconsistencies.find(item => item.section === name && item.quote);
    if (issue) return { section: name, text: issue.quote, quoted: true };
    const reference = explanation?.reference_list.find(item => item.section === name && item.sentence);
    if (reference) return { section: name, text: reference.sentence, quoted: true };
    const says = side === 'a' ? explanation?.comparison?.a_says : explanation?.comparison?.b_says;
    return says ? { section: name, text: says, quoted: false } : null;
  };
  return [quoteOf(pair.section_a, 'a'), quoteOf(pair.section_b, 'b')];
}

/** The findings to show first: Critical before Moderate, then the ones that cost the most points. */
export function keyFindings(flow: ManuscriptFlowPair[], limit = MAX_FINDINGS): ManuscriptFlowPair[] {
  const rank = { Critical: 0, Moderate: 1 } as Record<string, number>;
  return flow.filter(pair => pair.severity === 'Critical' || pair.severity === 'Moderate')
    .sort((a, b) => rank[a.severity!] - rank[b.severity!] || (b.score_trace?.points_lost ?? 0) - (a.score_trace?.points_lost ?? 0) || a.order - b.order)
    .slice(0, limit);
}

export function KeyFindings({ result, onShowPassage, onFix, onOpenTrace, locked = false }: {
  result: V7ScanResponse;
  onShowPassage: (section: string, text: string) => void;
  /** Opens the recommendation for this pair. */
  onFix?: (order: number) => void;
  onOpenTrace: (order: number) => void;
  locked?: boolean;
}) {
  const nameOf = (name: string) => sectionDisplayName(name, result.manuscript_sections ?? []);
  const all = result.manuscript_flow.filter(pair => pair.severity === 'Critical' || pair.severity === 'Moderate');
  const shown = keyFindings(result.manuscript_flow);
  const minor = result.manuscript_flow.filter(pair => pair.severity === 'Minor' || missingLinkCostsPoints(pair)).length;   // a missing link is a tip, not a finding
  if (!shown.length) return null;   // nothing serious: the score and the To fix tab say the rest
  return <section aria-label="Key findings" className="space-y-2.5">
    <div className="flex items-baseline justify-between gap-2">
      <p className="rp-label">What is wrong · top {shown.length} of {all.length}</p>
    </div>
    {shown.map(pair => {
      const [a, b] = sideQuotes(pair);
      const finding = pair.explanation?.highlighted_inconsistencies.find(item => item.what);
      const id = pair.pair_id ?? `P${pair.order}`;
      return <Fragment key={pair.order}><article className={`rounded-xl border-l-4 bg-white p-3 shadow-[0_1px_3px_rgba(26,31,204,.08)] ring-1 ring-[#e3e1fa] ${pair.severity === 'Critical' ? 'border-l-rose-500' : 'border-l-orange-500'}`}>
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip tone={pair.severity === 'Critical' ? 'red' : 'orange'}>{pair.severity}</Chip>
          <span className="text-[12px] font-bold text-[#0b0f3d]">{nameOf(pair.section_a)} ↔ {nameOf(pair.section_b)}</span>
          {pair.failed_dimension && CATEGORY_LABEL[pair.failed_dimension] && <span className="text-[11px] text-gray-500">· {CATEGORY_LABEL[pair.failed_dimension]}</span>}
        </div>
        {finding && <p className="mt-1.5 text-[13px] font-bold leading-snug text-[#0b0f3d]">{plainText(finding.what)}</p>}
        <div className="mt-2 grid grid-cols-2 gap-2">
          {[a, b].map((side, index) => <div key={index} className="min-w-0 rounded-lg bg-[#f6f7fb] p-2">
            <p className="truncate text-[10.5px] font-bold uppercase tracking-[0.06em] text-gray-500">{side ? nameOf(side.section) : nameOf(index ? pair.section_b : pair.section_a)}{side && !side.quoted ? ' (summary)' : ''}</p>
            {side ? <p className="mt-1 line-clamp-5 font-serif text-[12px] leading-snug text-gray-800" title={side.text}>{side.quoted ? `“${side.text}”` : side.text}</p>
              : <p className="mt-1 text-[11.5px] text-gray-500">Not quoted.</p>}
            {side?.quoted && !locked && <button type="button" onClick={() => onShowPassage(side.section, side.text)} className="mt-1 text-[11px] font-bold text-[#2b25c8] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">Show me where</button>}
          </div>)}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] font-bold">
          {onFix && <button type="button" onClick={() => onFix(pair.order)} className="text-[#2b25c8] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">How to fix it</button>}
          <button type="button" onClick={() => onOpenTrace(pair.order)} className="text-gray-500 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">Details ({id})</button>
        </div>
      </article></Fragment>;
    })}
    {all.length > shown.length && <p className="text-[11.5px] text-gray-500">{all.length - shown.length} more under To fix.</p>}
  </section>;
}

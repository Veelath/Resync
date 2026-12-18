import { Fragment, useState } from 'react';
import type { DimensionBreakdown, LedgerRow } from '../../services/v7Result';
import { inScore, ledgerCost } from './ledger';
import { clearPairs } from './clearPairs';
import type { ManuscriptFlowPair } from '../../services/v7Result';
import type { RecommendationCategory } from './categoryColors';
import { plainText } from './helpers';
import type { Placement } from '../../lib/sectionNavigation';
import { cardHeading, sectionDisplayName, severityRank, usablePair, type Sections } from './recommendationPresentation';
import { costText, lostText, missingLinkPoints, pairCosts, weakAreas } from './traceability';
import { manuscriptPosition } from './recommendationPresentation';

export interface RecommendationItem {
  id: string;
  pair: number;
  pairLabel: string;
  section?: string;
  quote: string | null;
  issue?: string;
  kind?: 'edit' | 'add' | 'note';
  /** Where the finding came from (a fixed rule, or the AI review), shown on the card. */
  foundBy?: string;
  /** Why the replacement settles the problem; shown apart from the text to copy. */
  reason?: string;
  placement?: 'start' | 'end';
  /** For a sentence to add: the existing sentence it goes right after (end) or right before (start). */
  anchor?: string;
  /** For an edit: the sentence in the other section that this one disagrees with. */
  evidence?: { section: string; text: string };
  revision: string;
  category?: RecommendationCategory;
}

export type Severity = 'Critical' | 'Moderate' | 'Minor';
/** A pair with no contradiction but a loose link (no transition), with linking sentences to add. Since scoring-2026-11-30.3 it costs
 *  Logical Support 3 points (at most 3 links charged); from 11-29.8 to 11-30.2 it cost nothing. */
export type CardLevel = Severity | 'Suggestion';

export const severityTones = {
  Critical: { background: '#fecdd3', border: '#e11d48', ink: '#881337', description: 'the sections directly contradict each other' },
  Moderate: { background: '#fed7aa', border: '#ea580c', ink: '#7c2d12', description: 'a claim, method, goal or number does not match' },
  Minor: { background: '#bae6fd', border: '#0284c7', ink: '#075985', description: 'a small term, figure or name differs' },
} as const;
export const inconsistencyTone = { background: '#fef3c7', border: '#f59e0b', description: 'a quoted passage that disagrees' };
export const provisionalMessage = "Some AI reviews could not finish. This score is provisional; try scanning again later.";
export function isRateLimited(reviewStatus: { status: string; reason?: string } | undefined): boolean {
  return reviewStatus?.status === 'daily_limit' || (reviewStatus?.status === 'partial' && reviewStatus.reason === 'rate_limited');
}


// Chronological triage cards: red = Critical, orange = Moderate, blue = Minor; green and gray rows for the rest.
const LEVELS: Record<CardLevel, { verdict: string; bar: string; chip: string; label: string }> = {
  Critical: { verdict: 'are not aligned', bar: 'border-l-rose-500', chip: 'bg-rose-50 text-rose-800', label: 'Critical' },
  Moderate: { verdict: 'are only partly aligned', bar: 'border-l-orange-500', chip: 'bg-orange-50 text-orange-800', label: 'Moderate' },
  Minor: { verdict: 'have a small gap', bar: 'border-l-sky-500', chip: 'bg-sky-50 text-sky-800', label: 'Minor' },
  Suggestion: { verdict: 'need a linking sentence', bar: 'border-l-sky-500', chip: 'bg-sky-50 text-sky-800', label: 'Minor' },
};

const clip = (text: string, max: number) => text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;

/** The card heading for a graded pair: the problem itself ("A number is written two different ways"), not just the two part names. */
function headingOf(pair: ManuscriptFlowPair): string | null {
  const graded = pair.severity === 'Critical' || pair.severity === 'Moderate' || pair.severity === 'Minor';
  const what = graded ? pair.explanation?.highlighted_inconsistencies.find(item => item.what)?.what : null;
  return what ? plainText(what).replace(/\.$/, '') : null;
}

function problemOf(pair: ManuscriptFlowPair) {
  const explanation = pair.explanation;
  // A graded pair leads with its quoted finding: the AI's one-line link summary sometimes says the opposite ("they align").
  const graded = pair.severity === 'Critical' || pair.severity === 'Moderate' || pair.severity === 'Minor';
  const finding = explanation?.highlighted_inconsistencies.find(item => item.what);
  const text = graded && finding ? finding.why || finding.what : explanation?.link_summary || finding?.what;
  return text ? plainText(text).split(/(?<=[.!?])\s+/)[0] : 'These two parts sit side by side with nothing joining them, so a reader may feel a sudden jump. One short sentence can fix that.';
}

/** Why a pair that cost points has no advice: the AI's own explanation of how the two sections connect, when it gave one. */
function reasonOf(pair: ManuscriptFlowPair): string | null {
  const text = pair.explanation?.link_summary || pair.explanation?.highlighted_inconsistencies.find(item => item.what)?.what;
  return text ? plainText(text).split(/(?<=[.!?])\s+/)[0] : null;
}

function SmallIssues({ small, sections, limit, title }: { small: { pair: ManuscriptFlowPair; categories: string[] }[]; sections: Sections; limit?: number; title: string }) {
  const weakest = [...small].sort((a, b) => (a.pair.scores.overall_coherence ?? 1) - (b.pair.scores.overall_coherence ?? 1)).slice(0, limit);   // lowest rating first
  return <div className="space-y-2 text-sm text-gray-700">
    <p className="font-semibold">{title}</p>
    <ul className="space-y-2">{weakest.map(({ pair, categories }) => {
      const reason = reasonOf(pair);
      return <li key={pair.order}>
        <span className="font-medium">{sectionDisplayName(pair.section_a, sections)} and {sectionDisplayName(pair.section_b, sections)}</span>: {categories.join(', ')}
        {reason && <span className="mt-0.5 block text-xs text-gray-600">{clip(reason, 220)}</span>}
      </li>;
    })}</ul>
    <p>No change is required; this only lowered the score.</p>
  </div>;
}

/** Reports saved before severity existed carry none: a pair with advice counts as Moderate, the rest as unreviewed. */
export function severityOf(pair: ManuscriptFlowPair, hasItems: boolean): Severity | 'None' | null {
  return pair.severity !== undefined ? pair.severity : hasItems ? 'Moderate' : null;
}

/** A missing link that came without a sentence to add (the AI did not write one). It is still shown in "To fix", with plain
 *  steps, so a tip the scan found is never silently dropped. */
/** The pair lost points on an estimate: the AI review or the same-study check did not answer, so the model's rating was used. */
export function lostOnEstimate(pair: ManuscriptFlowPair): boolean {
  return Object.values(pair.score_trace?.checks ?? {}).some(check => check?.counted && (check.rule === 'ai_failed' || check.rule === 'subject_not_checked') && (check.credit ?? 1) < 1);
}

export function missingLinkWithoutAdvice(pair: ManuscriptFlowPair, hasItems: boolean): boolean {
  if (hasItems || pair.adjacent === false || pair.scores.overall_coherence == null) return false;
  if (pair.severity === 'Critical' || pair.severity === 'Moderate' || pair.severity === 'Minor') return false;
  return Object.values(pair.score_trace?.checks ?? {}).some(check => check?.counted && check.rule === 'loose_link');
}

/** How a missing link is labelled, with what it cost Logical Support in this report. */
const linkTag = (pair: ManuscriptFlowPair) => {
  // scoring-2026-12-01.2: a weak link loses points in each area the model rated below 0.5; only the areas are named, not the points.
  const areas = weakAreas(pair);
  if (areas.length) return `Weak link: ${areas.join(', ')}`;
  const lost = missingLinkPoints(pair);
  if (lost <= 0.005) return 'Missing link (no points lost)';
  return `Missing link (${lostText(lost)}, Logical Support)`;
};

/** A missing link with no suggested sentence: what is wrong and how to fix it by hand. */
function MissingLinkCard({ pair, sections, onShowPlacement, number, total, cost }: { pair: ManuscriptFlowPair; sections: Sections; cost?: string;
  onShowPlacement?: (section: string, placement: Placement, sentence?: string) => void; number?: number; total?: number }) {
  const a = sectionDisplayName(pair.section_a, sections), b = sectionDisplayName(pair.section_b, sections);
  const button = 'inline-flex items-center gap-1.5 rounded-xl border border-[#d9d7f7] bg-white px-4 py-2 text-xs font-bold text-[#2b25c8] hover:bg-[#f6f6ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]';
  return <section data-pair-order={pair.order} aria-label={`${a} and ${b}`} className="space-y-3 rounded-2xl border border-[#e3e1fa] bg-white p-4 shadow-[0_1px_3px_rgba(26,31,204,.06)]">
    {number != null && total != null && <p className="text-[11px] font-bold text-gray-500">{number} of {total}</p>}
    <h3 className="text-lg font-extrabold leading-snug text-[#0b0f3d]">{cardHeading(a, b, true)}</h3>
    <p className="text-sm leading-snug text-[#4b5275]">Nothing links {a} to {b}.</p>
    {cost && <p className="text-[12px] font-bold leading-snug text-amber-800">Cost: {cost}</p>}
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="rounded-md bg-[#eeeefe] px-2 py-0.5 text-[11px] font-semibold text-[#2b25c8]">{a}</span>
      <span className="text-[11px] font-bold text-sky-600">— {linkTag(pair)}</span>
      <span className="rounded-md bg-[#eeeefe] px-2 py-0.5 text-[11px] font-semibold text-[#2b25c8]">{b}</span>
    </div>
    <div className="space-y-1.5 border-t border-[#eeedfb] pt-3 text-sm leading-snug text-[#303746]">
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-gray-500">What to do</p>
      <p>Add one linking sentence at the <strong className="text-[#0b0f3d]">end of {a}</strong> or the <strong className="text-[#0b0f3d]">start of {b}</strong>.</p>
      <p className="text-xs text-gray-500">No sentence was suggested. Scan again for one.</p>
      {/* 2026-12-01: this card had no way to find the two places in the paper */}
      {onShowPlacement && <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" onClick={() => onShowPlacement(pair.section_a, 'end')} className={button}>Show me the end of {a}</button>
        <button type="button" onClick={() => onShowPlacement(pair.section_b, 'start')} className={button}>Show me the start of {b}</button>
      </div>}
    </div>
  </section>;
}

/** Puts the replacement text, and only that text, on the clipboard. */
async function copyText(text: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); return; } catch { /* no clipboard permission: use the older way */ }
  const area = document.createElement('textarea');
  area.value = text; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
  document.body.appendChild(area); area.select();
  try { document.execCommand('copy'); } finally { document.body.removeChild(area); }
}

function CopyButton({ text, className }: { text: string; className: string }) {
  const [copied, setCopied] = useState(false);
  return <button type="button" aria-live="polite" onClick={() => { void copyText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }} className={`${className} print:hidden`}>{copied ? 'Copied' : 'Copy replacement'}</button>;
}

/** What the card should show: a clear pair that still has linking sentences to add is a suggestion, not "all clear". */
export function levelOf(pair: ManuscriptFlowPair, hasItems: boolean): CardLevel | 'None' | null {
  const severity = severityOf(pair, hasItems);
  return severity === 'None' && hasItems ? 'Suggestion' : severity;
}

/** One pair with a real issue: why, the lines involved, and the suggested edits. Shared by the list and the dimension view. */
export function PairIssueCard({ pair, items, severity, linkedIds, onShowInManuscript, onShowPlacement, onShowPassage, revealId, showAll = false, selected = false, onSelect, alwaysOpen = false, sections = [], number, total, cost, evidence }: {
  /** The sentences the score's ledger quotes for this pair. */
  evidence?: { section: string; quote: string }[];
  pair: ManuscriptFlowPair;
  /** Its place in "To fix", which runs in the order the problems come in the paper ("2 of 5"). */
  number?: number;
  total?: number;
  /** What the pair cost, in words ("−2 points in Operational Alignment"). */
  cost?: string;
  sections?: Sections;
  items: RecommendationItem[];
  severity: CardLevel;
  linkedIds: Set<string>;
  onShowInManuscript: (id: string) => void;
  /** Scrolls to where a new sentence belongs and marks the spot. */
  onShowPlacement?: (section: string, placement: Placement, sentence?: string) => void;
  /** Scrolls to a quoted sentence in another section and marks it. */
  onShowPassage?: (section: string, text: string) => void;
  revealId: string | null;
  /** Show every step (the printed report has no 'show more' button). */
  showAll?: boolean;
  /** In the list a card starts closed; choosing it opens it and shows where it is in the paper. Without onSelect it is always open. */
  selected?: boolean;
  onSelect?: () => void;
  /** Every card shows its full explanation and steps, not only the chosen one. */
  alwaysOpen?: boolean;
}) {
  const level = LEVELS[severity];
  const nameOf = (name: string) => sectionDisplayName(name, sections);
  // Every step is shown at once (2026-12-01): a "Show 1 more step" button only made the student click to see the rest of the fix.
  const adds = items.filter(item => item.kind === 'add');
  const title = (severity !== 'Suggestion' && headingOf(pair)) || cardHeading(nameOf(pair.section_a), nameOf(pair.section_b), severity === 'Suggestion');
  // A missing link, said plainly: which two parts, what is missing between them, and what the sentences below do about it.
  const why = severity === 'Suggestion'
    ? `Nothing links ${nameOf(pair.section_a)} to ${nameOf(pair.section_b)}. ${adds.length > 1 ? 'Add the sentences below.' : 'Add the sentence below.'}`
    : problemOf(pair);
  const tag = severity === 'Suggestion' ? { text: linkTag(pair), cls: 'text-sky-600' } : { text: `${level.label}: ${{ Critical: 'serious mismatch', Moderate: 'mismatch to review', Minor: 'small mismatch' }[severity]}`, cls: severity === 'Critical' ? 'text-rose-600' : severity === 'Moderate' ? 'text-orange-600' : 'text-sky-600' };
  const outlineButton = 'inline-flex items-center gap-1.5 rounded-xl border border-[#d9d7f7] bg-white px-4 py-2 text-xs font-bold text-[#2b25c8] hover:bg-[#f6f6ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]';
  const collapsible = !!onSelect && !alwaysOpen;
  // Only what a student needs: the problem, one line on what exactly is wrong, and how serious it is (2026-11-30: the chips,
  // point costs and "X says" lines repeated the same thing several times).
  const foundBy = severity === 'Suggestion' ? undefined : items.map(item => item.foundBy).find(Boolean);
  // Design "Report tabs": how serious it is and what fixing it gives back, the problem, then the sentence it was found in.
  const pill = 'inline-flex h-[26px] items-center rounded-full px-3 text-[11.5px] font-extrabold';
  const tone = { Critical: 'bg-rose-50 text-rose-600', Moderate: 'bg-amber-50 text-amber-700', Minor: 'bg-amber-50 text-amber-700', Suggestion: 'bg-sky-50 text-sky-700' }[severity];
  const back = /^−(\d+) points?$/.exec(cost ?? '')?.[1];
  const found = evidence?.[0] ?? (items[0]?.quote && items[0]?.section ? { quote: items[0].quote, section: items[0].section } : undefined);
  const head = <>
    <div className="flex items-center justify-between gap-2">
      <span className={`${pill} ${tone} uppercase`}>{severity === 'Suggestion' ? tag.text : level.label}{back ? ` · −${back} pts` : ''}</span>
    </div>
    {number != null && total != null && <p className="text-[11px] font-bold text-gray-500">{number} of {total} ·</p>}
    <h3 className="text-[16.5px] font-extrabold leading-snug text-[#0b0f3d]">{title}</h3>
    <p className="text-[13px] leading-relaxed text-[#5c5a74]">{why}</p>
    {cost && !back && <p className="text-[12px] font-bold leading-snug text-amber-800">Cost: {cost}</p>}
    {found && <div>
      <p className={`text-[11px] font-extrabold uppercase tracking-wide ${severity === 'Critical' ? 'text-rose-600' : 'text-amber-700'}`}>Found in {nameOf(found.section)}</p>
      <p className={`mt-1.5 rounded-2xl px-3 py-2.5 font-serif text-[13px] leading-relaxed text-[#3c3a66] ${severity === 'Critical' ? 'bg-rose-50' : 'bg-amber-50'}`}>“{clip(found.quote, 200)}”</p>
    </div>}
    {foundBy && <p className="text-[11.5px] leading-snug text-gray-500"><span className="font-semibold text-gray-600">Found by:</span> {foundBy.split(':')[0].replace(/\s*\(fixed rule\)$/, '')}{/\(fixed rule\)$/.test(foundBy) ? ' · fixed rule' : ''}</p>}
    {/* The same pair can also be a weak link, which loses points in other areas: say so here, so every point the pair lost is
        explained on its one card (audit 2026-12-02: a Minor card left its −3 Logical Support weak link unexplained). */}
    {severity !== 'Suggestion' && weakAreas(pair).length > 0 && <p className="text-[11.5px] leading-snug text-sky-700"><span className="font-semibold">Also a weak link:</span> {weakAreas(pair).join(', ')}. Add a sentence that connects them{adds.length ? ' (below).' : '.'}</p>}
  </>;
  // Both places the finding is about: the sentence quoted from each section, or the section itself when none was quoted.
  const quoted = [...(evidence ?? []), ...(pair.explanation?.highlighted_inconsistencies ?? []), ...items.flatMap(item => [
    ...(item.section && item.quote && item.kind !== 'add' ? [{ section: item.section, quote: item.quote }] : []),
    ...(item.evidence ? [{ section: item.evidence.section, quote: item.evidence.text }] : [])])];
  const sides = severity === 'Suggestion' ? [] : [...new Set([pair.section_a, pair.section_b])].flatMap(section => {
    // every different sentence quoted from this section gets its own button (two versions inside one section are two places)
    const quotes = [...new Set(quoted.filter(entry => entry.section === section && entry.quote).map(entry => entry.quote as string))].slice(0, 3);
    return quotes.length ? quotes.map((quote, at) => ({ section, quote, part: quotes.length > 1 ? at + 1 : 0 })) : [{ section, quote: undefined as string | undefined, part: 0 }];
  });
  // A finding that quotes sentences points at those sentences only. The pair's other section is not part of it when nothing is quoted
  // there (two Android versions inside Network Design must not offer "Abstract (start)", found 2026-12-18).
  const places = sides.some(place => place.quote) ? sides.filter(place => place.quote) : sides;
  const fixOpen = showAll || selected || items.some(item => item.id === revealId);
  const stripe = severity === 'Critical' ? 'border-t-rose-600' : severity === 'Suggestion' ? 'border-t-sky-500' : 'border-t-amber-600';
  const frame = `space-y-3 rounded-[20px] border border-t-[3px] ${stripe} bg-white p-4 ${!!onSelect && selected ? 'border-[#2b25c8] shadow-[0_0_0_3px_rgba(43,37,200,.14)]' : 'border-[#e3e1fa] shadow-[0_1px_3px_rgba(26,31,204,.06)]'}`;
  if (collapsible && !selected) {
    return <section data-pair-order={pair.order} aria-label={`${pair.section_a} and ${pair.section_b}`} className={`${frame} cursor-pointer transition hover:-translate-y-px hover:border-[#b9b6f2]`}>
      <div role="button" tabIndex={0} aria-expanded="false" onClick={onSelect} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect?.(); } }} className="space-y-3 outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2b25c8]">
        {head}
        <span className="block text-[13px] font-extrabold text-[#2b25c8]">Show me where →</span>
      </div>
    </section>;
  }
  return <section data-pair-order={pair.order} aria-label={`${pair.section_a} and ${pair.section_b}`} className={frame}>
    {head}
    <div className="space-y-2">
    {onShowPassage && places.length > 0 && <div className={`grid ${places.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-2 print:hidden`}>{places.map(place => <button key={`${place.section}:${place.part}`} type="button"
      onClick={() => place.quote ? onShowPassage(place.section, place.quote) : onShowPlacement?.(place.section, 'start')}
      className={`${outlineButton} justify-center text-center`}>Show me where: {nameOf(place.section)}{place.part ? ` (${place.part})` : ''}{place.quote ? '' : ' (start)'}</button>)}</div>}
    {items.length > 0 && <details open={fixOpen} className="group">
      <summary className="flex h-[38px] cursor-pointer list-none items-center justify-center gap-1.5 rounded-xl bg-[#eef1f9] text-[12.5px] font-extrabold text-[#34468f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8] [&::-webkit-details-marker]:hidden">How to fix<span aria-hidden="true" className="transition-transform group-open:rotate-180">▾</span></summary>
      <div className="mt-3 border-t border-[#eeedfb] pt-3">
      <ol className="space-y-4">
        {items.map((item, index) => {
          const sentence = plainText(item.revision);
          const where = item.placement === 'start' ? 'beginning' : 'end';
          return <li key={item.id} id={`recommendation-${item.id}`} tabIndex={-1} className="scroll-mt-12 space-y-2.5 text-sm leading-snug text-[#303746]">
            {item.kind === 'add'
              ? <div className={`space-y-2 ${index > 0 ? 'border-t border-[#eeedfb] pt-3' : ''}`}>
                  <p className="text-[12px] font-bold text-[#0b0f3d]">{adds.length > 1 ? `Sentence ${adds.indexOf(item) + 1} of ${adds.length}: ` : ''}add at the {where} of {item.section && nameOf(item.section)}</p>
                  <p className="rounded-lg border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2.5 font-serif text-[14px] leading-relaxed text-[#0b3d1f]">{sentence}</p>
                  <CopyButton text={sentence} className={outlineButton} />
                  {item.reason && <p className="text-xs leading-snug text-gray-600"><span className="font-bold">Why this works:</span> {item.reason}</p>}
                  {item.anchor && <p className="text-xs text-gray-500">Goes {item.placement === 'start' ? 'right before' : 'right after'} <span className="font-serif text-gray-700">“{clip(item.anchor.trim(), 90)}”</span></p>}
                  {(linkedIds.has(`${pair.order}:${item.id}`) || (onShowPlacement && item.section && item.placement)) && <button type="button" onClick={() => linkedIds.has(`${pair.order}:${item.id}`) ? onShowInManuscript(item.id) : onShowPlacement?.(item.section!, item.placement!, sentence)} className={outlineButton}>Show me where</button>}
                </div>
              : item.kind === 'note'
              ? <>
                  {/* Something to report or answer (an objective with no result): no sentence can be swapped in, so the step is said plainly. */}
                  <p className="text-[12px] font-bold text-[#0b0f3d]">{item.section ? <>In {nameOf(item.section)}:</> : 'In your paper:'}</p>
                  {item.quote ? <p className="rounded-lg bg-[#f6f7fb] px-3 py-2 font-serif text-[13px] text-gray-700">“{clip(item.quote, 200)}”</p> : null}
                  <p className="text-[12px] font-bold text-[#0b0f3d]">Fix:</p>
                  <p className="rounded-lg border-l-4 border-amber-500 bg-amber-50 px-3 py-2.5 text-[13.5px] leading-relaxed text-[#4a3407]">{sentence}</p>
                  {!onShowPassage && (linkedIds.has(`${pair.order}:${item.id}`) || (onShowPlacement && item.section)) && <button type="button" onClick={() => linkedIds.has(`${pair.order}:${item.id}`) ? onShowInManuscript(item.id) : onShowPlacement?.(item.section!, 'start')} className={outlineButton}>Show me where</button>}
                </>
              : <>
                  <p className="text-[12px] font-bold text-[#0b0f3d]">{item.section ? <>In {nameOf(item.section)}, change:</> : 'Change:'}</p>
                  {item.quote ? <p className="rounded-lg bg-[#f6f7fb] px-3 py-2 font-serif text-[13px] text-gray-700">“{clip(item.quote, 200)}”</p> : null}
                  <p className="text-[12px] font-bold text-[#0b0f3d]">To:</p>
                  <p className="rounded-lg border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2.5 font-serif text-[14px] leading-relaxed text-[#0b3d1f]">{sentence}</p>
                  <CopyButton text={sentence} className={outlineButton} />
                  {item.reason && <p className="text-xs leading-snug text-gray-600"><span className="font-bold">Why this works:</span> {item.reason}</p>}
                  {!onShowPassage && (linkedIds.has(`${pair.order}:${item.id}`) || (onShowPlacement && item.section)) && <button type="button" onClick={() => linkedIds.has(`${pair.order}:${item.id}`) ? onShowInManuscript(item.id) : onShowPlacement?.(item.section!, 'start')} className={outlineButton}>Show me where</button>}
                </>}
          </li>;
        })}
      </ol>
      </div>
    </details>}
    </div>
  </section>;
}

export function RecommendationsList({ items, pairs, linkedIds, onShowInManuscript, onShowPlacement, onShowPassage, revealId, onlyOrders, mode = 'issues', rateLimited = false, showAll = false, selectedOrder = null, onSelect, sections = [], breakdown, scoreBreakdown, ledger }: {
  items: RecommendationItem[];
  breakdown?: DimensionBreakdown;
  /** The report's area scores, used to show what each card cost. */
  scoreBreakdown?: DimensionBreakdown;
  /** The report's pairing ledger (one Overall Score): what each pairing cost. */
  ledger?: LedgerRow[];
  pairs: ManuscriptFlowPair[];
  sections?: Sections;
  linkedIds: Set<string>;
  onShowInManuscript: (id: string, pair: number) => void;
  onShowPlacement?: (section: string, placement: Placement, sentence?: string) => void;
  onShowPassage?: (section: string, text: string) => void;
  revealId: string | null;
  onlyOrders?: Set<number>;
  /** 'issues' lists only pairs that need editing; 'clear' lists the pairs that need no action. */
  mode?: 'issues' | 'clear';
  rateLimited?: boolean;
  showAll?: boolean;
  /** The finding that is open (null: all closed) and what to do when one is chosen. */
  selectedOrder?: number | null;
  onSelect?: (order: number) => void;
}) {
  const classified = clearPairs(pairs, order => items.some(item => item.pair === order && plainText(item.revision).trim()), sections, breakdown);
  const rows = pairs
    .filter(pair => usablePair(pair, sections) && pair.scores.overall_coherence != null && (!onlyOrders || onlyOrders.has(pair.order)))
    .map(pair => {
      const pairItems = items.filter(item => item.pair === pair.order && plainText(item.revision).trim());
      return { pair, pairItems, severity: mode === 'clear' && classified.clear.includes(pair) ? 'None' as const : levelOf(pair, pairItems.length > 0) };
    })
    .filter(row => mode === 'issues' ? row.pairItems.length > 0 && row.severity !== null && row.severity !== 'None' : classified.clear.includes(row.pair))
    // "To fix" reads like the paper, from the first page to the last (2026-11-30), so "Show me where" moves forward through it; the
    // severity is on every card. The "All clear" list keeps the pair order.
    .map(row => ({ ...row, position: manuscriptPosition(row.pair, row.pairItems, sections) }))
    .sort((a, b) => mode === 'issues' ? a.position - b.position || a.pair.order - b.pair.order
      : severityRank(a.severity === 'Suggestion' ? 'None' : a.severity) - severityRank(b.severity === 'Suggestion' ? 'None' : b.severity) || a.pair.order - b.pair.order);
  // Missing links the AI wrote no sentence for: still something to fix, never an empty list.
  const linksWithoutAdvice = mode === 'issues' ? pairs
    .filter(pair => usablePair(pair, sections) && (!onlyOrders || onlyOrders.has(pair.order)))
    .filter(pair => missingLinkWithoutAdvice(pair, items.some(item => item.pair === pair.order && plainText(item.revision).trim())))
    .sort((x, y) => x.order - y.order) : [];
  // Pairs the AI could not judge are not "fine": they are shown with the recommendations as something still to do. So is a pair
  // that lost points on an estimate (the AI review or the same-study check did not answer, so its points rest on the model's
  // rating): it has no card of its own, and was listed nowhere in To fix while other cards existed (audit 2026-12-02).
  const unjudged = pairs
    .filter(pair => usablePair(pair, sections) && pair.scores.overall_coherence != null && (!onlyOrders || onlyOrders.has(pair.order)))
    .filter(pair => severityOf(pair, items.some(item => item.pair === pair.order)) === null
      || (!items.some(item => item.pair === pair.order) && lostOnEstimate(pair)));
  // A pair left out by the review limit did not fail and takes no points, so it is listed apart and closed.
  const unreviewed = unjudged.filter(pair => !pair.not_selected);
  const skipped = unjudged.filter(pair => pair.not_selected);

  // Missing links with no sentence are placed among the cards by where they are in the paper too, and every card is numbered.
  const everything: ({ kind: 'card'; row: typeof rows[number] } | { kind: 'link'; pair: ManuscriptFlowPair })[] = [
    ...rows.map(row => ({ kind: 'card' as const, row, at: row.position })),
    ...linksWithoutAdvice.map(pair => ({ kind: 'link' as const, pair, at: manuscriptPosition(pair, [], sections) })),
  ].sort((a, b) => mode === 'issues' ? a.at - b.at : 0);
  const orderOf = (entry: typeof everything[number]) => entry.kind === 'card' ? entry.row.pair.order : entry.pair.order;
  const ordered = everything.filter(entry => mode !== 'issues' || inScore(ledger, orderOf(entry)));
  const total = ordered.length;
  const costOf = (pair: ManuscriptFlowPair) => ledger ? ledgerCost(ledger, pair.order) : costText(pairCosts(pair, pairs, scoreBreakdown));
  const renderEntry = (entry: typeof everything[number], index: number, total: number) => entry.kind === 'link'
      ? <Fragment key={`link-${entry.pair.order}`}><MissingLinkCard pair={entry.pair} sections={sections} onShowPlacement={onShowPlacement} cost={costOf(entry.pair)}
          number={mode === 'issues' && total > 1 ? index + 1 : undefined} total={mode === 'issues' && total > 1 ? total : undefined} /></Fragment>
      : (({ pair, pairItems, severity }) => {
      const names = <><span>{sectionDisplayName(pair.section_a, sections)}</span> <span aria-label="and" className="text-gray-400">↔</span> <span>{sectionDisplayName(pair.section_b, sections)}</span></>;
      if (severity === 'None') {
        // A pair the AI reviewed and judged fine: say so plainly (it used to claim a "minor vocabulary difference" that was never found).
        const falseAlarm = (pair.scores.overall_coherence ?? 1) < 0.95 && pair.explanation != null;
        return <div key={pair.order} className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 font-semibold text-emerald-900">{names}</span>
            {!falseAlarm && <span className="shrink-0 text-xs font-semibold text-emerald-700">No issues found.</span>}
          </div>
          {falseAlarm && <p className="mt-0.5 flex items-start gap-1.5 text-xs font-semibold text-emerald-700"><svg aria-hidden="true" viewBox="0 0 20 20" className="mt-px size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="10" cy="10" r="8" /><path d="M6.5 10.3l2.4 2.4 4.6-5" /></svg><span>Reviewed by the AI: no issue found. No action needed.</span></p>}
        </div>;
      }
      return <Fragment key={pair.order}><PairIssueCard sections={sections} pair={pair} items={pairItems} severity={severity} cost={costOf(pair)} evidence={ledger?.find(row => row.order === pair.order)?.evidence} linkedIds={linkedIds} onShowInManuscript={id => onShowInManuscript(id, pair.order)} onShowPlacement={onShowPlacement} onShowPassage={onShowPassage} revealId={revealId} showAll={showAll}
        selected={selectedOrder === pair.order} onSelect={onSelect && (() => onSelect(pair.order))} alwaysOpen
        number={mode === 'issues' && total > 1 ? index + 1 : undefined} total={mode === 'issues' && total > 1 ? total : undefined} /></Fragment>;
    })(entry.row);
  return <div className="space-y-3">
    {ordered.map((entry, index) => renderEntry(entry, index, total))}
    {mode === 'clear' && classified.small.length > 0 && <SmallIssues small={classified.small} sections={sections} title="Small issues that cost points" />}
    {mode === 'issues' && !rows.length && !linksWithoutAdvice.length && classified.small.length > 0 && <SmallIssues small={classified.small} sections={sections} limit={3} title="No recommendations. The weakest connections that cost points:" />}
    {mode === 'issues' && unreviewed.length > 0 && <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
      <p className="text-sm font-semibold text-amber-900">{rateLimited
        ? provisionalMessage
        : `${unreviewed.length} section ${unreviewed.length === 1 ? 'pair' : 'pairs'} could not be fully checked by the AI, so ${unreviewed.length === 1 ? 'its points rest' : 'their points rest'} on the model's rating and we can’t say whether ${unreviewed.length === 1 ? 'it is' : 'they are'} fine. Scan again to retry.`}</p>
      <ul className="space-y-1 text-xs text-amber-900">{unreviewed.map(pair => <li key={pair.order} >{sectionDisplayName(pair.section_a, sections)} ↔ {sectionDisplayName(pair.section_b, sections)}{costOf(pair) ? ` (${costOf(pair)})` : ''}</li>)}</ul>
    </div>}
    {/* Plain text, not a dropdown (2026-12-18): the review limit is still stated, but the list of pairs is not a control in To fix. */}
    {mode === 'issues' && skipped.length > 0 && <p className="px-1 text-xs leading-snug text-gray-500">{`${skipped.length} section ${skipped.length === 1 ? 'pair was' : 'pairs were'} not reviewed one by one (review limit). ${skipped.length === 1 ? 'It does' : 'They do'} not affect your score.`}</p>}
    {!everything.length && !classified.small.length && !(mode === 'issues' && unjudged.length > 0) && <p className="text-sm text-gray-500">{mode === 'issues' ? 'No recommendations to show.' : 'Nothing here yet.'}</p>}
  </div>;
}

// The pair analysis view: every compared pair, why it was compared, what it checks, the text that was compared, what was found,
// and what it earned in each category. Each pair opens on demand; "Full trace" opens the detailed traceability view.
import { pairLabel } from '../../lib/pairLabel';
import { CheckedList, checkedCounts, isObjectivePair } from './CheckedSummary';
import { Fragment, useState, type ReactNode } from 'react';
import { isNeighbourPair, type ComparedPassage, type ManuscriptFlowPair, type ObjectiveAim, type ObjectiveTrace, type V7ScanResponse } from '../../services/v7Result';
import type { Placement } from '../../lib/sectionNavigation';
import { sectionDisplayName } from './recommendationPresentation';
import { titleCase } from '../../lib/manuscriptBlocks';
import { pairVerdict, passageWhere, type Tone } from './traceability';
import { ledgerOf, rowResultText } from './ledger';
import { CoverageSummary } from './CoverageSummary';
import { inSurvey, kindOf } from './coverage';
import { hasNoScore } from './traceability';
import { ResyMascot } from './ResyMascot';
import type { LedgerRow } from '../../services/v7Result';

export const TONE_CLASSES: Record<Tone, string> = {
  red: 'bg-rose-50 text-rose-800 ring-rose-200', orange: 'bg-orange-50 text-orange-800 ring-orange-200', blue: 'bg-sky-50 text-sky-800 ring-sky-200',
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200', grey: 'bg-gray-100 text-gray-700 ring-gray-200', indigo: 'bg-indigo-50 text-[#2b25c8] ring-indigo-200',
};

export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ring-inset ${TONE_CLASSES[tone]}`}>{children}</span>;
}

/** One plain sentence on where a pair rule comes from (the note after it names the exact source questions). */
function ruleBasisLead(basis: NonNullable<ManuscriptFlowPair['rule_basis']>): string {
  if (basis.basis !== 'literature') return "Resync's own design rule; no published study states it."
  return basis.strength === 'direct' ? 'Based on published guidance that asks this very question.' : 'Based on published guidance that asks a nearby question.'
}

function Passage({ passage, label, onShow }: { passage: ComparedPassage; label: string; onShow?: () => void }) {
  return <div className="space-y-1.5 rounded-xl bg-[#f6f7fb] p-3">
    <div className="flex items-start justify-between gap-2">
      <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-gray-500">{label}: {passageWhere(passage)}</p>
      {onShow && <button type="button" onClick={onShow} className="shrink-0 text-[11px] font-bold text-[#2b25c8] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">Show me where</button>}
    </div>
    {passage.text ? <p className="max-h-28 overflow-y-auto font-serif text-[12.5px] leading-relaxed text-gray-700">{passage.text}</p>
      : <p className="text-xs text-gray-500">The compared text is in the full report.</p>}
  </div>;
}

function PairCard({ pair, result, open, onToggle, onShowPassage, onOpenTrace }: {
  pair: ManuscriptFlowPair; result: V7ScanResponse; open: boolean; onToggle: () => void;
  onShowPassage?: (section: string, text: string, part: Placement) => void; onOpenTrace: (order: number) => void;
}) {
  const nameOf = (name: string) => sectionDisplayName(name, result.manuscript_sections ?? []);
  const verdict = pairVerdict(pair);
  const finding = pair.explanation?.highlighted_inconsistencies?.[0];
  const passages = pair.compared_passages;
  return <article data-pair-trace={pair.order} className={`rounded-2xl border bg-white ${open ? 'border-[#b9b6f2] shadow-[0_0_0_3px_rgba(43,37,200,.08)]' : 'border-[#e3e1fa]'}`}>
    <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]">
      <span className="min-w-0 flex-1 text-[13px] font-semibold leading-snug text-[#0b0f3d]">{nameOf(pair.section_a)} <span className="text-gray-400">{pair.adjacent === false ? '↔' : '→'}</span> {nameOf(pair.section_b)}</span>
      <Status verdict={verdict} />
      <svg className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </button>
    {open && <div className="space-y-3 border-t border-[#eeedfb] px-3.5 pb-3.5 pt-3 text-[13px] leading-snug text-[#303746]">
      {pair.relationship_checked && <p><b className="text-[#0b0f3d]">What was checked:</b> {pair.relationship_checked}</p>}
      {pair.rule_basis && <p className="text-[12px] text-gray-600"><b className="text-[#0b0f3d]">Why this pair:</b> {ruleBasisLead(pair.rule_basis)} {pair.rule_basis.note}</p>}
      {finding && <div className="rounded-xl border border-rose-100 bg-rose-50/60 p-3">
        <p className="font-bold text-[#0b0f3d]">{finding.what}</p>
        <p className="mt-0.5 text-[12.5px]">{finding.why}</p>
        {pair.explanation?.severity_rule && <p className="mt-1.5 text-[11.5px] text-gray-600"><b>Why {pair.severity}:</b> {pair.explanation.severity_rule.replace(/^\w+:\s*/, '').replace(/\s*Costs its area \d+ points\.?/, '')}</p>}
      </div>}
      {passages && <div className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-gray-500">The text we read</p>
        {(['section_a', 'section_b'] as const).map(side => <Fragment key={side}><Passage passage={passages[side]} label={side === 'section_a' ? 'First' : 'Second'}
          onShow={onShowPassage && passages[side].text ? () => onShowPassage(passages[side].section, passages[side].text!, passages[side].part) : undefined} /></Fragment>)}
      </div>}
    </div>}
  </article>;
}

const ROLE_NAMES: Record<string, string> = {
  abstract: 'Abstract', introduction: 'Introduction', objectives: 'Objectives', literature: 'Review of literature', methodology: 'Methodology',
  results: 'Results', discussion: 'Discussion', conclusion: 'Conclusion', recommendations: 'Recommendations', body: 'Other section',
};

/** The role pair a far-apart pair is scored in, e.g. "Objectives vs Methodology" (the same name the score trace uses). */
export function roleGroupOf(pair: ManuscriptFlowPair): string {
  const traced = Object.values(pair.score_trace?.checks ?? {}).find(check => check?.group)?.group;
  if (traced && traced !== 'one pair') return traced;
  const roles = pair.roles;
  if (roles && roles.section_a !== 'body' && roles.section_b !== 'body' && roles.section_a !== roles.section_b) {
    return [roles.section_a, roles.section_b].map(role => ROLE_NAMES[role] ?? role).sort().join(' vs ');
  }
  return `${pair.section_a} vs ${pair.section_b}`;
}

const PAPER_ORDER = ['Abstract', 'Introduction', 'Objectives', 'Review of literature', 'Methodology', 'Results', 'Discussion', 'Conclusion', 'Recommendations'];

/** Cross-Section Pairs run the most important first: the pairs with the objective (in the order it is answered: Methodology, Results,
 *  Discussion, Conclusion), then the pairs whose two kinds of part must agree, then every other pair; each group in the order of the paper. */
const ANSWERED_IN = ['abstract', 'introduction', 'objectives', 'literature', 'methodology', 'results', 'discussion', 'conclusion'];
/** The 14 pairs of parts that must agree (docs/PAIRING.md), as sorted role names. */
const FIXED_ROLE_PAIRS = new Set(['methodology|objectives', 'objectives|results', 'discussion|objectives', 'conclusion|objectives', 'methodology|results',
  'discussion|methodology', 'conclusion|methodology', 'conclusion|introduction', 'abstract|results', 'abstract|conclusion', 'abstract|methodology',
  'abstract|objectives', 'conclusion|results', 'conclusion|discussion']);
function importance(pair: ManuscriptFlowPair): [number, number] {
  const a = pair.roles?.section_a, b = pair.roles?.section_b;
  if (isObjectivePair(pair)) {
    const other = a === 'objectives' ? b : a;
    const at = ANSWERED_IN.indexOf(other ?? '');
    return [0, at < 0 ? ANSWERED_IN.length : at];
  }
  return [a && b && FIXED_ROLE_PAIRS.has([a, b].sort().join('|')) ? 1 : 2, 0];
}

export function compareFarPairs(a: ManuscriptFlowPair, b: ManuscriptFlowPair): number {
  const [tierA, atA] = importance(a), [tierB, atB] = importance(b);
  return tierA - tierB || atA - atB || (a.index_a ?? a.order) - (b.index_a ?? b.order) || (a.index_b ?? 0) - (b.index_b ?? 0);
}

const worst = (pairs: ManuscriptFlowPair[]) => pairs.map(pairVerdict).sort((a, b) => order(a.tone) - order(b.tone))[0];
const order = (tone: string) => ['red', 'orange', 'blue', 'grey', 'green', 'indigo'].indexOf(tone);

/** The outcome of a check in a student's words, with an icon. */
const PLAIN: Record<string, { text: string; icon: string; cls: string }> = {
  Critical: { text: 'Serious problem', icon: '✕', cls: 'text-rose-700' },
  Moderate: { text: 'Problem', icon: '!', cls: 'text-orange-700' },
  Minor: { text: 'Small problem', icon: '●', cls: 'text-sky-700' },
  'Missing link': { text: 'Needs a linking sentence', icon: '↔', cls: 'text-sky-700' },
  'Weak link': { text: 'Weakly connected: needs a linking sentence', icon: '↔', cls: 'text-sky-700' },
  'Missing link (tip)': { text: 'Needs a linking sentence', icon: '↔', cls: 'text-sky-700' },
  'Loose link (Minor)': { text: 'Needs a linking sentence', icon: '↔', cls: 'text-sky-700' },
  'Not AI-reviewed': { text: 'Not fully checked', icon: '?', cls: 'text-gray-500' },
  'Not rated': { text: 'Too short to check', icon: '–', cls: 'text-gray-500' },
  'No issue found': { text: 'Fine', icon: '✓', cls: 'text-emerald-700' },
};

export function Status({ verdict }: { verdict: { label: string } }) {
  const plain = PLAIN[verdict.label] ?? PLAIN['No issue found'];
  return <span className={`flex shrink-0 items-center gap-1 text-[12px] font-bold ${plain.cls}`}><span aria-hidden="true">{plain.icon}</span>{plain.text}</span>;
}

export function PairAnalysisTab({ result, onShowPassage, onOpenTrace }: {
  result: V7ScanResponse;
  onShowPassage?: (section: string, text: string, part: Placement) => void;
  /** null opens the trace of the whole score; a number the trace of that pair. */
  onOpenTrace: (order: number | null) => void;
}) {
  const [openOrder, setOpenOrder] = useState<number | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const flow = result.manuscript_flow;
  const counts = checkedCounts(flow);
  const [openList, setOpenList] = useState<'far' | null>(null);   // the list starts closed, so the tab is short
  const toggleList = (kind: 'far') => setOpenList(current => current === kind ? null : kind);
  const cross = flow.filter(pair => !isNeighbourPair(pair)).sort(compareFarPairs);   // only cross-section pairs are compared (2026-12-09)
  const groups = new Map<string, ManuscriptFlowPair[]>();
  for (const pair of cross) groups.set(roleGroupOf(pair), [...(groups.get(roleGroupOf(pair)) ?? []), pair]);
  // "Conclusion vs Introduction" -> "Introduction and Conclusion": the two parts in the order they come in a paper.
  const nameOfGroup = (name: string) => name.split(' vs ').sort((a, b) => (PAPER_ORDER.indexOf(a) + 1 || 99) - (PAPER_ORDER.indexOf(b) + 1 || 99)).join(' and ');
  const card = (pair: ManuscriptFlowPair) => <Fragment key={pair.order}><PairCard pair={pair} result={result} open={openOrder === pair.order}
    onToggle={() => setOpenOrder(current => current === pair.order ? null : pair.order)} onShowPassage={onShowPassage} onOpenTrace={onOpenTrace} /></Fragment>;
  const objective = result.pairing?.general_objective;
  const ledger = ledgerOf(result);
  return <div className="space-y-3">
    {!ledger && objective?.sentence && <ObjectiveCard sentence={objective.sentence} where={titleCase(sectionDisplayName(objective.section, result.manuscript_sections ?? []))} chosenOnly={!!result.selected_sections} />}
    {ledger && <PairingsSummary result={result} ledger={ledger} />}
    {ledger && <div className="divide-y divide-[#eeedfb] rounded-[20px] border border-[#e9e8f1] bg-white">
      <LedgerPairs result={result} ledger={ledger} openOrder={openOrder} setOpenOrder={setOpenOrder} onShowPassage={onShowPassage} />
      <CoverageSummary result={result} />
    </div>}
    {!ledger && !cross.length && <p className="px-1 text-[12.5px] text-gray-500">Your paper has no Cross-Section Pairs.</p>}
    {!ledger && cross.length > 0 && <CheckedList kind="far" title="Cross-Section Pairs" counts={counts.far} open={openList === 'far'} onToggle={() => toggleList('far')}>
      {[...groups.entries()].map(([name, pairs]) => {
        if (pairs.length === 1) return card(pairs[0]);
        const open = openGroup === name;
        return <div key={name} className="rounded-2xl border border-[#e3e1fa] bg-white">
          <button type="button" aria-expanded={open} onClick={() => setOpenGroup(open ? null : name)} className="flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]">
            <span className="min-w-0 flex-1 text-[13px] font-semibold leading-snug text-[#0b0f3d]">{nameOfGroup(name)} <span className="font-normal text-gray-500">({pairs.length} parts)</span></span>
            <Status verdict={worst(pairs)} />
            <svg className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </button>
          {open && <div className="space-y-1.5 border-t border-[#eeedfb] p-2">{pairs.map(card)}</div>}
        </div>;
      })}
    </CheckedList>}
  </div>;
}

/** The objective-first check: every aim the paper states, and where its key terms were found. An aim with no result is a finding in
 *  "To fix"; this list is its basis, so a student or panel can see exactly what was looked for and where. */
export function ObjectiveTraceBox({ trace, sections, chosenOnly = false }: { trace?: ObjectiveTrace; sections: NonNullable<V7ScanResponse['manuscript_sections']>; chosenOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const aims = trace?.aims ?? [];
  if (!aims.length) return null;
  const missing = aims.filter(aim => aim.answered === false).length;
  const label = (aim: ObjectiveAim) => aim.kind === 'general' ? 'General objective' : aim.kind === 'abstract' ? 'Aim in the abstract' : `Objective ${aim.number}`;
  const mark = (value: boolean | null) => value == null ? <span className="text-gray-400" title="This part was not found in your paper">–</span>
    : value ? <span className="font-bold text-emerald-600" title="Found">✓</span> : <span className="font-bold text-rose-600" title="Not found">✗</span>;
  return <div className="rounded-2xl border border-[#e3e1fa] bg-white">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2.5 rounded-2xl px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]">
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold text-[#0b0f3d]">Objectives traced through your paper <span className="font-normal text-gray-500">({aims.length})</span></span>
        <span className={`block text-[12px] ${missing ? 'text-rose-700' : 'text-emerald-700'}`}>{missing ? `${missing} ${missing === 1 ? 'objective is' : 'objectives are'} never answered` : chosenOnly ? 'Nothing found missing in the sections you chose' : 'Every objective is answered in the Results or the Conclusion'}</span>
      </span>
      <svg className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </button>
    {open && <div className="border-t border-[#eeedfb] px-4 py-3">
      <p className="text-[11.5px] leading-relaxed text-gray-500">Each objective's key words are looked for in {chosenOnly ? 'whichever of the Methodology, the Results and Discussion, and the Conclusion you chose to scan' : 'the Methodology, the Results and Discussion, and the Conclusion'}. An objective found in neither the Results nor the Conclusion is listed in "To fix".</p>
      <table className="mt-2 w-full text-left text-[12px]">
        <thead><tr className="text-[11px] text-gray-500"><th className="py-1 pr-3 font-semibold">Objective</th>{['Methods', 'Results', 'Conclusion'].map(part => <th key={part} scope="col" className="w-px whitespace-nowrap px-2 py-1 text-center font-semibold">{part}</th>)}</tr></thead>
        <tbody className="divide-y divide-[#eeedfb]">{aims.map((aim, index) => <tr key={index} className={aim.answered === false ? 'bg-rose-50/60' : ''}>
          <td className="py-1.5 pr-3"><span className="font-semibold text-[#0b0f3d]">{label(aim)}</span> <span className="text-gray-600">{aim.text.length > 90 ? `${aim.text.slice(0, 90)}…` : aim.text}</span>
            <span className="block text-[10.5px] text-gray-400">in {titleCase(sectionDisplayName(aim.section, sections))}</span></td>
          {[aim.found.methods, aim.found.results, aim.found.conclusion].map((found, part) => <td key={part} className="px-2 text-center">{mark(found)}</td>)}
        </tr>)}</tbody>
      </table>
    </div>}
  </div>;
}

/** The general objective in a few words: the opening "This study aims to" and the trailing detail are dropped, at most ~140 characters. */
export function conciseObjective(sentence: string): string {
  let text = sentence.replace(/\s+/g, ' ').trim().replace(/^(this|the) (study|research|paper|thesis)( \w+)? (aims?|seeks?|intends?|is designed|attempts?|endeavou?rs?) to\s+/i, '');
  text = text.replace(/[.;]$/, '');
  const cut = text.search(/,? (designed|intended|which|that|so as|in order) (to|will|is|are)?/i);
  if (cut > 30) text = text.slice(0, cut);
  if (text.length > 140) text = `${text.slice(0, 140).replace(/\s+\S*$/, '')}…`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function ObjectiveCard({ sentence, where, chosenOnly }: { sentence: string; where: string; chosenOnly: boolean }) {
  return <div className="rounded-2xl border border-[#e3e1fa] bg-white px-4 py-3">
    <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-gray-500">Main goal</p>
    <p className="mt-1 font-serif text-[13.5px] leading-relaxed text-[#0b0f3d]">“{sentence.replace(/\s+/g, ' ').trim()}”</p>
    <p className="mt-1 text-[11.5px] text-gray-500">In {where}.{chosenOnly ? ' Checked against the sections you chose.' : ''}</p>
  </div>;
}

/** A goal cut where a line of the file ended ("…of Cebu-") is read on to its full stop from the section it came from. */
export function wholeSentence(sentence: string, sectionText?: string | null): string {
  const flat = (text: string) => text.replace(/(\w)-\s*\n\s*/g, '$1-').replace(/\s+/g, ' ').trim();
  const start = flat(sentence);
  if (/[.!?]["”')\]]*$/.test(start) || !sectionText) return start;
  const all = flat(sectionText);
  const at = all.indexOf(start);
  if (at < 0) return start;
  const end = /[.!?](?=\s+[A-Z(]|\s*$)/.exec(all.slice(at + start.length));
  return end ? all.slice(at, at + start.length + end.index + 1) : start;
}

/** The picture of the score (design "Report tabs"): what the tab checks, the score as blocks, the pairs that disagree as bridges,
 *  Every number comes from the ledger; the pairs that agree are listed under All pairings. */
function PairingsSummary({ result, ledger }: { result: V7ScanResponse; ledger: LedgerRow[] }) {
  const sections = result.manuscript_sections ?? [];
  const nameOf = (name: string) => titleCase(sectionDisplayName(name, sections));
  const problems = ledger.filter(row => row.result === 'problem' && row.points > 0);
  const fine = ledger.filter(row => row.result === 'aligned' || (row.result === 'outside_lists' && row.reviewed !== false));
  const unchecked = ledger.filter(row => row.result === 'not_evaluated').length;
  const noScore = hasNoScore(result);
  const objective = result.pairing?.general_objective;
  const card = 'rounded-[20px] border border-[#e9e8f1] bg-white p-3.5';
  const label = 'text-[11px] font-extrabold uppercase tracking-wide';
  const block = 'inline-flex h-[34px] min-w-[40px] items-center justify-center rounded-[10px] px-2.5 text-[15px] font-extrabold';
  return <>
    <div className={`${card} flex items-end gap-3`}>
      <span className="shrink-0 self-start"><ResyMascot width={52} score={noScore ? undefined : Math.round(result.overall_coherence_score)} /></span>
      <div className="min-w-0 flex-1 rounded-[14px_14px_14px_4px] bg-[#eef1f9] px-3 py-2.5 text-[#28356f]">
        {objective?.sentence ? <>
          <p className="text-[11px] font-extrabold uppercase tracking-wide">Your paper’s main goal</p>
          <p className="mt-1 font-serif text-[13.5px] leading-relaxed text-[#14132b]">“{wholeSentence(objective.sentence, sections.find(section => section.name === objective.section)?.text)}”</p>
          <p className="mt-1 text-[11.5px] text-[#5c5a74]">From {nameOf(objective.section)}.{result.selected_sections ? ' Checked against the sections you chose.' : ''}</p>
        </> : <p className="text-[12.5px] font-bold leading-snug">I check pairs of sections that should agree, like your Objectives and your Methodology. A pair that doesn’t match costs points.</p>}
      </div>
    </div>
    <div className={card}>
      <p className={`${label} text-[#77758f]`}>How the score was made</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <span className={`${block} bg-[#eeedff] text-[#2b25c8]`}>100</span>
        {problems.map(row => <Fragment key={row.order}><b className="text-[#9a98ae]">−</b><span className={`${block} ${row.severity === 'Critical' ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-700'}`}>{row.points}</span></Fragment>)}
        <b className="text-[#9a98ae]">=</b><span className={`${block} bg-[#2b25c8] text-white`}>{noScore ? '–' : Math.round(result.overall_coherence_score)}</span>
      </div>
      {/* the points and what took them sit in one card */}
      {problems.length > 0 && <ul className="mt-3 divide-y divide-[#f0effb] border-t border-[#eeedfb]">
        {problems.map(row => <li key={row.order} className="flex items-center gap-2.5 pt-2.5 [&:not(:last-child)]:pb-2.5">
          <span className={`flex h-6 min-w-[34px] shrink-0 items-center justify-center rounded-full px-1.5 text-[11.5px] font-extrabold ${row.severity === 'Critical' ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-700'}`}>−{row.points}</span>
          <span className="min-w-0 flex-1 text-[12.5px] font-semibold leading-snug text-[#14132b]">{pairLabel(row, nameOf)}
            <span className="block text-[11.5px] font-normal text-[#5c5a74]">{row.within ? 'Two statements in this section disagree.' : 'These should agree, but don’t.'}</span></span>
        </li>)}
      </ul>}
    </div>
    {unchecked > 0 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-800">{unchecked} {unchecked === 1 ? 'pair' : 'pairs'} could not be checked.</p>}
    {sections.length > 0 && !sections.some(section => /abstract/i.test(section.name)) && <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-800">No Abstract found, so its pairs weren’t checked.</p>}
  </>;
}

/** Published studies first, then related studies, then Resync's own rules, then cross-checks. */
const rank = (row: LedgerRow) => row.result === 'outside_lists' || row.result === 'held' ? 3 : row.basis.kind !== 'literature' ? 2 : row.basis.strength === 'direct' ? 0 : 1;
/** What the row says on the right. Every listed pairing is named by what really happened to it. */
export const resultText = (row: LedgerRow) => row.result === 'problem' ? `−${row.points}` : row.result === 'aligned' ? 'Okay' : row.result === 'duplicate' ? 'Same issue' : row.result === 'not_evaluated' ? 'Could not check' : row.result === 'held' ? 'No points' : row.result === 'outside_lists' ? (row.reviewed === false ? 'Not reviewed' : 'Okay') : 'Not reviewed';

const listed = (row: LedgerRow) => row.order !== null;   // every section is read against every other: all of them are listed, the ones a published source backs first

/** The validated pairings behind the Overall Score, each one opening to why it was compared, the source, the text read and what
 *  it cost. A problem from any other comparison is still shown above and in the full trace. */
function LedgerPairs({ result, ledger, openOrder, setOpenOrder, onShowPassage }: {
  result: V7ScanResponse; ledger: LedgerRow[]; openOrder: number | null; setOpenOrder: (order: number | null) => void;
  onShowPassage?: (section: string, text: string, part: Placement) => void;
}) {
  const [open, setOpen] = useState(false);
  const sections = result.manuscript_sections ?? [];
  const nameOf = (name: string) => titleCase(sectionDisplayName(name, sections));
  const pairOf = (order: number) => result.manuscript_flow.find(pair => pair.order === order);
  const rows = ledger.filter(listed).sort((a, b) => rank(a) - rank(b) || Number(b.result === 'problem') - Number(a.result === 'problem') || a.order - b.order);
  const validated = rows.filter(row => kindOf(row, pairOf(row.order!)?.roles) === 'validated');
  return <section>
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2.5 rounded-2xl px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]">
      <span className="min-w-0 flex-1 text-[13px] font-bold text-[#0b0f3d]">Pairing details</span>
      <svg className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </button>
    {open && <div className="border-t border-[#eeedfb] px-2 py-2">
      <ul className="divide-y divide-[#f0effb]">{validated.map(row => {
        const isOpen = openOrder === row.order;
        const passages = pairOf(row.order)?.compared_passages;
        return <li key={row.order} data-pair-trace={row.order}>
          <button type="button" aria-expanded={isOpen} onClick={() => setOpenOrder(isOpen ? null : row.order)} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-[#f8f8ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]">
            <span className="min-w-0 flex-1"><span className="block text-[12.5px] font-semibold leading-snug text-[#0b0f3d]">{pairLabel(row, nameOf)}</span></span>
            <span className={`shrink-0 text-[11.5px] font-bold ${row.result === 'problem' ? 'text-rose-700' : 'text-gray-500'}`}>{resultText(row)}</span>
          </button>
          {isOpen && <div className="space-y-2 px-2 pb-3 pt-1 text-[12.5px] leading-snug text-[#303746]">
            {row.why && <p><b className="text-[#0b0f3d]">Why:</b> {row.why}</p>}
            {inSurvey(pairOf(row.order!)?.roles) && <p><b className="text-[#0b0f3d]">Survey:</b> Respondents in our preliminary survey flagged this pairing as one of the most common problems.</p>}
            <p><b className="text-[#0b0f3d]">Source:</b> {row.basis.sources.length ? row.basis.sources.join('; ') : kindOf(row, pairOf(row.order!)?.roles) === 'cross' ? 'A Whole-Manuscript Cross-Check: the two quoted sentences are its evidence.' : 'Resync design rule, awaiting expert validation'}</p>
            {row.evidence.length > 0 && <div className="rounded-lg bg-rose-50 p-2.5">{row.evidence.map((quote, index) => <p key={index} className="font-serif text-[12px]">“{quote.quote}” <span className="font-sans text-[11px] text-gray-500">({nameOf(quote.section)})</span></p>)}
              <p className="mt-1 text-[11.5px] font-bold text-rose-700">{row.result === 'duplicate' ? 'The same sentence is already counted in another pairing, so no extra points.' : `${row.severity}: −${row.points} ${row.points === 1 ? 'point' : 'points'}`}</p></div>}
            {passages && (['section_a', 'section_b'] as const).map(side => <Fragment key={side}><Passage passage={passages[side]} label={side === 'section_a' ? 'First' : 'Second'}
              onShow={onShowPassage && passages[side].text ? () => onShowPassage(passages[side].section, passages[side].text!, passages[side].part) : undefined} /></Fragment>)}
          </div>}
        </li>;
      })}</ul>
    </div>}
  </section>;
}

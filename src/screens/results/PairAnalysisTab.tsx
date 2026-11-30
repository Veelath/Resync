// The pair analysis view: every compared pair, why it was compared, what it checks, the text that was compared, what was found,
// and what it earned in each category. Each pair opens on demand; "Full trace" opens the detailed traceability view.
import { CheckedList, checkedCounts, isObjectivePair } from './CheckedSummary';
import { Fragment, useState, type ReactNode } from 'react';
import type { ComparedPassage, ManuscriptFlowPair, ObjectiveAim, ObjectiveTrace, V7ScanResponse } from '../../services/v7Result';
import type { Placement } from '../../lib/sectionNavigation';
import { sectionDisplayName } from './recommendationPresentation';
import { titleCase } from '../../lib/manuscriptBlocks';
import { checkRows, pairVerdict, passageWhere, points, STATUS_LABELS, type Tone } from './traceability';

export const TONE_CLASSES: Record<Tone, string> = {
  red: 'bg-rose-50 text-rose-800 ring-rose-200', orange: 'bg-orange-50 text-orange-800 ring-orange-200', blue: 'bg-sky-50 text-sky-800 ring-sky-200',
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200', grey: 'bg-gray-100 text-gray-700 ring-gray-200', indigo: 'bg-indigo-50 text-[#2b25c8] ring-indigo-200',
};

export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ring-inset ${TONE_CLASSES[tone]}`}>{children}</span>;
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
  const id = pair.pair_id ?? `P${pair.order}`;
  const lost = pair.score_trace?.points_lost ?? 0;
  const finding = pair.explanation?.highlighted_inconsistencies?.[0];
  const passages = pair.compared_passages;
  return <article data-pair-trace={pair.order} className={`rounded-2xl border bg-white ${open ? 'border-[#b9b6f2] shadow-[0_0_0_3px_rgba(43,37,200,.08)]' : 'border-[#e3e1fa]'}`}>
    <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]">
      <span className="min-w-0 flex-1 text-[13px] font-semibold leading-snug text-[#0b0f3d]">{nameOf(pair.section_a)} <span className="text-gray-400">{pair.adjacent === false ? '↔' : '→'}</span> {nameOf(pair.section_b)}</span>
      <Status verdict={verdict} />
      <svg className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </button>
    {open && <div className="space-y-3 border-t border-[#eeedfb] px-3.5 pb-3.5 pt-3 text-[13px] leading-snug text-[#303746]">
      {pair.relationship_checked && <p><b className="text-[#0b0f3d]">What we checked:</b> {pair.relationship_checked}</p>}
      {lost > 0 && <p className="text-[12px] text-rose-800">This cost your score {points(lost)} {lost === 1 ? 'point' : 'points'}.</p>}
      {finding && <div className="rounded-xl border border-rose-100 bg-rose-50/60 p-3">
        <p className="font-bold text-[#0b0f3d]">{finding.what}</p>
        <p className="mt-0.5 text-[12.5px]">{finding.why}</p>
        {pair.explanation?.severity_rule && <p className="mt-1.5 text-[11.5px] text-gray-600"><b>Why {pair.severity}:</b> {pair.explanation.severity_rule.replace(/^\w+:\s*/, '')}</p>}
      </div>}
      {passages && <div className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-gray-500">The text we read</p>
        {(['section_a', 'section_b'] as const).map(side => <Fragment key={side}><Passage passage={passages[side]} label={side === 'section_a' ? 'First' : 'Second'}
          onShow={onShowPassage && passages[side].text ? () => onShowPassage(passages[side].section, passages[side].text!, passages[side].part) : undefined} /></Fragment>)}
      </div>}
      {pair.score_trace && <details className="rounded-xl bg-[#f6f7fb] px-3 py-2">
        <summary className="cursor-pointer text-[12px] font-bold text-[#2b25c8]">Show the points in each area</summary>
        <table className="w-full text-[12px]">
          <thead><tr className="text-left text-[10.5px] uppercase tracking-wide text-gray-500"><th className="py-1 font-semibold">Category</th><th className="py-1 font-semibold">Rule</th><th className="py-1 text-right font-semibold">Points</th></tr></thead>
          <tbody>{checkRows(pair).map(row => <tr key={row.name} className="border-t border-gray-100 align-top">
            <td className="py-1.5 pr-2 font-semibold text-[#0b0f3d]">{row.label}</td>
            <td className="py-1.5 pr-2">{row.rule}{row.check && !row.check.counted && <span className="block text-[11px] text-gray-500">{row.note || STATUS_LABELS[row.check.status]}</span>}{row.check?.counted && row.note && <span className="block text-[11px] text-gray-500">{row.note}</span>}</td>
            <td className={`py-1.5 text-right tabular-nums font-bold ${row.check?.counted && (row.check.credit ?? 1) < 1 ? 'text-rose-700' : 'text-[#0b0f3d]'}`}>{row.check?.counted ? `${points(row.check.credit)} / 1` : '—'}</td>
          </tr>)}</tbody>
        </table>
      </details>}
      <button type="button" onClick={() => onOpenTrace(pair.order)} className="text-xs font-bold text-gray-500 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">Full details ({id})</button>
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

const worst = (pairs: ManuscriptFlowPair[]) => pairs.map(pairVerdict).sort((a, b) => order(a.tone) - order(b.tone))[0];
const order = (tone: string) => ['red', 'orange', 'blue', 'grey', 'green', 'indigo'].indexOf(tone);

/** The outcome of a check in a student's words, with an icon. */
const PLAIN: Record<string, { text: string; icon: string; cls: string }> = {
  Critical: { text: 'Serious problem', icon: '✕', cls: 'text-rose-700' },
  Moderate: { text: 'Problem', icon: '!', cls: 'text-orange-700' },
  Minor: { text: 'Small problem', icon: '!', cls: 'text-sky-700' },
  'Loose link (Minor)': { text: 'Needs a linking sentence', icon: '!', cls: 'text-sky-700' },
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
  const [openList, setOpenList] = useState<'next' | 'objective' | 'far' | null>(null);   // the lists start closed, so the tab is short
  const toggleList = (kind: 'next' | 'objective' | 'far') => setOpenList(current => current === kind ? null : kind);
  // Every list runs in the order of the paper: the first part first, then the part it is paired with.
  const byPosition = (a: ManuscriptFlowPair, b: ManuscriptFlowPair) => (a.index_a ?? a.order) - (b.index_a ?? b.order) || (a.index_b ?? 0) - (b.index_b ?? 0);
  // Against the objective: ordered by the part the objective is checked against (Methodology, then Results, Discussion, Conclusion).
  const otherPart = (pair: ManuscriptFlowPair) => pair.roles?.section_a === 'objectives' ? (pair.index_b ?? pair.order) : (pair.index_a ?? pair.order);
  const neighbours = flow.filter(pair => pair.adjacent !== false).sort(byPosition);
  const againstObjective = flow.filter(isObjectivePair).sort((a, b) => otherPart(a) - otherPart(b) || byPosition(a, b));
  const cross = flow.filter(pair => pair.adjacent === false && !isObjectivePair(pair)).sort(byPosition);
  const groups = new Map<string, ManuscriptFlowPair[]>();
  for (const pair of cross) groups.set(roleGroupOf(pair), [...(groups.get(roleGroupOf(pair)) ?? []), pair]);
  // "Conclusion vs Introduction" -> "Introduction and Conclusion": the two parts in the order they come in a paper.
  const PAPER_ORDER = ['Abstract', 'Introduction', 'Objectives', 'Review of literature', 'Methodology', 'Results', 'Discussion', 'Conclusion', 'Recommendations'];
  const nameOfGroup = (name: string) => name.split(' vs ').sort((a, b) => (PAPER_ORDER.indexOf(a) + 1 || 99) - (PAPER_ORDER.indexOf(b) + 1 || 99)).join(' and ');
  const card = (pair: ManuscriptFlowPair) => <Fragment key={pair.order}><PairCard pair={pair} result={result} open={openOrder === pair.order}
    onToggle={() => setOpenOrder(current => current === pair.order ? null : pair.order)} onShowPassage={onShowPassage} onOpenTrace={onOpenTrace} /></Fragment>;
  const objective = result.pairing?.general_objective;
  return <div className="space-y-3">
    {objective?.sentence && <div className="rounded-2xl border border-[#e3e1fa] bg-white px-4 py-3">
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-gray-500">Your paper's general objective</p>
      <p className="mt-1 font-serif text-[13.5px] leading-relaxed text-[#0b0f3d]">“{objective.sentence}”</p>
      <p className="mt-1 text-[11.5px] text-gray-500">Found in {titleCase(sectionDisplayName(objective.section, result.manuscript_sections ?? []))}. The Methodology, Results, Discussion and Conclusion are each checked against it (see "Checked against your objective").</p>
    </div>}
    <ObjectiveTraceBox trace={result.pairing?.objective_trace} sections={result.manuscript_sections ?? []} />
    <CheckedList kind="next" title="Part by part, in order" counts={counts.next} open={openList === 'next'} onToggle={() => toggleList('next')}>
      {neighbours.map(card)}
    </CheckedList>

    {againstObjective.length > 0 && <CheckedList kind="objective" title="Checked against your objective" counts={counts.objective} open={openList === 'objective'} onToggle={() => toggleList('objective')}>
      {againstObjective.map(card)}
    </CheckedList>}

    {!cross.length && !againstObjective.length && <p className="px-1 text-[12.5px] text-gray-500">Your paper has no far-apart parts that must match.</p>}
    {cross.length > 0 && <CheckedList kind="far" title="Other parts that must match" counts={counts.other} open={openList === 'far'} onToggle={() => toggleList('far')}>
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
    <button type="button" onClick={() => onOpenTrace(null)} className="text-xs font-semibold text-gray-500 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">How the score was worked out</button>
  </div>;
}

/** The objective-first check: every aim the paper states, and where its key terms were found. An aim with no result is a finding in
 *  "To fix"; this list is its basis, so a student or panel can see exactly what was looked for and where. */
export function ObjectiveTraceBox({ trace, sections }: { trace?: ObjectiveTrace; sections: NonNullable<V7ScanResponse['manuscript_sections']> }) {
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
        <span className={`block text-[12px] ${missing ? 'text-rose-700' : 'text-emerald-700'}`}>{missing ? `${missing} ${missing === 1 ? 'objective is' : 'objectives are'} never answered` : 'Every objective is answered in the Results or the Conclusion'}</span>
      </span>
      <svg className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </button>
    {open && <div className="border-t border-[#eeedfb] px-4 py-3">
      <p className="text-[11.5px] leading-relaxed text-gray-500">Each objective's key words are looked for in the Methodology, the Results and Discussion, and the Conclusion. An objective found in neither the Results nor the Conclusion is listed in "To fix".</p>
      <table className="mt-2 w-full text-left text-[12px]">
        <thead><tr className="text-[10.5px] uppercase tracking-[0.06em] text-gray-500"><th className="py-1 font-semibold">Objective</th><th className="w-12 py-1 text-center font-semibold">Methods</th><th className="w-12 py-1 text-center font-semibold">Results</th><th className="w-14 py-1 text-center font-semibold">Conclusion</th></tr></thead>
        <tbody className="divide-y divide-[#eeedfb]">{aims.map((aim, index) => <tr key={index} className={aim.answered === false ? 'bg-rose-50/60' : ''}>
          <td className="py-1.5 pr-2"><span className="font-semibold text-[#0b0f3d]">{label(aim)}</span> <span className="text-gray-600">{aim.text.length > 90 ? `${aim.text.slice(0, 90)}…` : aim.text}</span>
            <span className="block text-[10.5px] text-gray-400">in {titleCase(sectionDisplayName(aim.section, sections))}</span></td>
          <td className="text-center">{mark(aim.found.methods)}</td><td className="text-center">{mark(aim.found.results)}</td><td className="text-center">{mark(aim.found.conclusion)}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </div>;
}

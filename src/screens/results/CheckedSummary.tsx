// What was checked and on what basis, shown at the top of each list in "What we checked": how many pairs, that the AI read
// both parts in full, what it looked for, and what it found.
import type { ReactNode } from 'react';
import type { ManuscriptFlowPair } from '../../services/v7Result';

export function checkedCounts(flow: ManuscriptFlowPair[]) {
  const rated = flow.filter(pair => pair.scores.overall_coherence != null);
  const looseLink = (pair: ManuscriptFlowPair) => Object.values(pair.score_trace?.checks ?? {}).some(check => check?.counted && check.rule === 'loose_link');
  const problem = (pair: ManuscriptFlowPair) => pair.severity === 'Critical' || pair.severity === 'Moderate' || pair.severity === 'Minor';
  const reviewed = (pair: ManuscriptFlowPair) => pair.ai_review?.reviewed ?? pair.explanation != null;
  const of = (pairs: ManuscriptFlowPair[]) => ({ total: pairs.length, reviewed: pairs.filter(reviewed).length, problems: pairs.filter(problem).length, links: pairs.filter(pair => !problem(pair) && looseLink(pair)).length });
  const far = rated.filter(pair => pair.adjacent === false);
  return { next: of(rated.filter(pair => pair.adjacent !== false)), far: of(far),
           objective: of(far.filter(isObjectivePair)), other: of(far.filter(pair => !isObjectivePair(pair))) };
}

/** A far-apart pair that checks a part against the paper's objective (one of its two parts holds the objectives). */
export const isObjectivePair = (pair: ManuscriptFlowPair) => pair.adjacent === false && (pair.roles?.section_a === 'objectives' || pair.roles?.section_b === 'objectives');

type Counts = ReturnType<typeof checkedCounts>['next'];

const BASIS = {
  next: 'Your paper is read from its first part to its last. Each part is checked with the part right after it: does it lead into the next one, and does anything in the two disagree? Table labels and short statements (funding, consent) are not parts of the argument, so they are left out.',
  objective: 'Your objective says what the study set out to do. It is checked against every part that must answer it, in the order they come: does the Methodology plan for it, do the Results report on it, do the Discussion and the Conclusion answer it?',
  far: 'Parts that are far apart but must say the same thing: the Methods and the Results, the Results and the Conclusion, the Abstract and the rest of the paper. The AI read both parts in full and looked for methods, numbers or claims that disagree.',
};

/** One list in "What we checked", closed by default so the tab stays short: its title and result on one line; opening it shows on
 *  what basis the pairs were checked, then the pairs. */
export function CheckedList({ kind, title, counts, open, onToggle, children }: { kind: keyof typeof BASIS; title: string; counts: Counts; open: boolean; onToggle: () => void; children: ReactNode }) {
  const found = [counts.problems ? `${counts.problems} with a problem` : '', counts.links ? `${counts.links} ${counts.links === 1 ? 'needs' : 'need'} a linking sentence` : '']
    .filter(Boolean).join(', ');
  const checked = `${counts.total} ${counts.total === 1 ? 'pair' : 'pairs'} checked${counts.reviewed === counts.total ? '' : ` (${counts.reviewed} reviewed by the AI)`}`;
  const id = `checked-list-${kind}`;
  return <section aria-label={title} className="rounded-2xl border border-[#e3e1fa] bg-white">
    <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left hover:bg-[#fafaff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]">
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-extrabold text-[#0b0f3d]">{title}</span>
        <span className="mt-0.5 block text-[12px] text-gray-600">{checked} · <span className={`font-semibold ${found ? 'text-amber-800' : 'text-emerald-700'}`}>{found || 'no problems found'}</span></span>
      </span>
      <span className="shrink-0 text-[11.5px] font-bold text-[#2b25c8]">{open ? 'Hide' : 'Show'}</span>
      <svg className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </button>
    {open && <div id={id} className="space-y-1.5 border-t border-[#eeedfb] p-2.5">
      <p className="rounded-xl bg-[#f6f7fb] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#303746]"><b className="text-[#0b0f3d]">How these were checked:</b> {BASIS[kind]}</p>
      {children}
    </div>}
  </section>;
}

// The top of "To fix" (design "Report tabs"): how many things there are and what fixing them is worth.
import { ResyMascot } from './ResyMascot';

export function FixSummary({ count, score, lost }: { count: number; score: number; lost: number }) {
  if (!count) return null;
  return <div className="flex items-center gap-3 rounded-[20px] border border-[#dfe4f2] bg-[#f4f6fc] px-3.5 py-3 print:hidden">
    <div className="min-w-0 flex-1">
      <p className="text-[15px] font-extrabold text-[#14132b]">{count} {count === 1 ? 'thing' : 'things'} to fix</p>
      {lost > 0 && <p className="mt-0.5 text-[12.5px] text-[#5c5a74]">Fix {count === 1 ? 'it' : 'them all'} to go from <b>{score}</b> to <b className="text-emerald-700">{Math.min(100, score + lost)}</b>.</p>}
    </div>
    <span className="shrink-0"><ResyMascot width={50} score={score} /></span>
  </div>;
}

// What changed since the previous version of this paper (report.revision). Every number comes from the server; nothing is recalculated.
import type { RevisionRecord } from '../../services/v7Result';

const AREAS = [['context_alignment', 'Context'], ['operational_alignment', 'Operational'], ['evidence_consistency', 'Evidence'], ['logical_support', 'Logical']] as const;
const KINDS = [
  ['resolved', 'Resolved', 'text-emerald-800'], ['partial', 'Partly resolved', 'text-amber-800'], ['unresolved', 'Still open', 'text-rose-800'],
  ['introduced', 'New in this version', 'text-rose-800'], ['newly_found', 'Found now, not last time', 'text-gray-800'],
  ['not_verified', 'Could not be re-checked (kept)', 'text-amber-800'], ['not_rechecked', 'Not in this scan', 'text-gray-600'],
] as const;

const show = (value: number | 'N/A' | null | undefined) => (typeof value === 'number' ? Math.round(value) : '–');
const count = (record: RevisionRecord, kind: (typeof KINDS)[number][0]) => (record.locked ? record.counts?.[kind] : record[kind]?.length) ?? 0;

export function RevisionPanel({ revision }: { revision: RevisionRecord }) {
  const { before, after } = revision.scores;
  return <section aria-label="Changes since your last version" data-testid="revision-panel" className="mx-4 mb-1 mt-3 rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 text-xs text-gray-800">
    <h3 className="text-sm font-bold text-[#0b0f3d]">Changes since your last version</h3>
    <p className="mt-1 tabular-nums">Overall {show(before.overall)} → <b>{show(after.overall)}</b>
      {AREAS.map(([key, label]) => <span key={key}>{' · '}{label} {show(before[key])} → <b>{show(after[key])}</b></span>)}</p>
    <ul className="mt-2 space-y-1">
      {KINDS.map(([kind, label, colour]) => {
        const total = count(revision, kind);
        if (!total) return null;
        if (revision.locked) return <li key={kind} className={`font-semibold ${colour}`}>{label}: {total}</li>;
        return <li key={kind}><details open={kind === 'resolved'}>
          <summary className={`cursor-pointer font-semibold ${colour}`}>{label}: {total}</summary>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {revision[kind]!.map((item, index) => <li key={item.id ?? `${kind}-${index}`}>“{item.quote}”{kind === 'partial' && item.remaining ? ` Remaining: ${item.remaining}` : ''}{item.note ? ` ${item.note}` : ''}</li>)}
          </ul>
        </details></li>;
      })}
    </ul>
  </section>;
}

import type { AreaReview, DimensionName, HeldFinding, ProofFinding } from '../../services/v7Result';
import { titleCase } from '../../lib/manuscriptBlocks';

/** The review's internal name for each area. */
export const REVIEW_PART: Record<DimensionName, string> = { context_alignment: 'objectives_alignment', operational_alignment: 'methodology_fit',
  logical_support: 'claim_support', evidence_consistency: 'numeric_consistency' };

const SAME: Record<DimensionName, string> = { context_alignment: 'the same aim or problem', operational_alignment: 'the same method or procedure',
  logical_support: 'a claim and the finding behind it', evidence_consistency: 'the same figure' };

const VERDICT = { agree: { text: 'Agrees', cls: 'bg-emerald-50 text-emerald-800' }, conflict: { text: 'Conflicts', cls: 'bg-rose-50 text-rose-800' },
  unclear: { text: 'Could not tell', cls: 'bg-gray-100 text-gray-700' } };

/** The reason behind an area's score, from this scan: the statements that were compared, quoted from the paper. */
export function ScanProof({ area, review }: { area: DimensionName; review?: AreaReview }) {
  if (!review) return null;
  const compared = review.comparisons ?? [];
  return <section className="mt-4 rounded-xl bg-[#f6f7fb] p-3.5" data-testid="scan-proof">
    <p className="font-bold text-[#0b0f3d]">What this scan compared{compared.length ? ` (${compared.length})` : ''}</p>
    {!compared.length && <p className="mt-1.5 text-[13px]">{review.status === 'failed' ? 'The review of this area did not finish. Scan again.'
      : `No two statements about ${SAME[area]} were found in the scanned sections.`}</p>}
    <ul className="mt-1.5 space-y-2.5">
      {compared.map((item, index) => <li key={index} className="rounded-lg bg-white p-2.5 text-[12.5px] leading-relaxed">
        <p className="flex items-start justify-between gap-2"><b className="text-[#0b0f3d]">{item.what}</b>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${VERDICT[item.verdict]?.cls ?? VERDICT.unclear.cls}`}>{VERDICT[item.verdict]?.text ?? VERDICT.unclear.text}</span></p>
        {([[item.section_a, item.quote_a], [item.section_b, item.quote_b]] as const).map(([section, quote], side) =>
          <p key={side} className="mt-1"><span className="font-semibold">{titleCase(section)}:</span> “{quote}”</p>)}
      </li>)}
    </ul>
  </section>;
}

/** The findings that took points (with both quotes) and the ones held back because they could not be shown. */
export function FindingProof({ proof, held }: { proof?: ProofFinding[]; held?: HeldFinding[] }) {
  return <>
    {!!proof?.length && <section className="mt-4 rounded-xl bg-[#f6f7fb] p-3.5" data-testid="finding-proof">
      <p className="font-bold text-[#0b0f3d]">Findings that took points ({proof.length})</p>
      <ul className="mt-1.5 space-y-2.5">
        {proof.map((finding, index) => <li key={index} className="rounded-lg bg-white p-2.5 text-[12.5px] leading-relaxed">
          <p className="flex items-start justify-between gap-2"><b className="text-[#0b0f3d]">{finding.what}</b>
            <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-800">{finding.severity}</span></p>
          {finding.quotes.map((quote, side) => <p key={side} className="mt-1"><span className="font-semibold">{titleCase(quote.section)}:</span> “{quote.quote}”</p>)}
          {finding.within && <p className="mt-1 text-gray-500">Both parts are inside {titleCase(finding.within)}.</p>}
          {!!finding.searched?.length && <p className="mt-1 text-gray-500">Searched for an answer in: {finding.searched.map(titleCase).join(', ')}.</p>}
          {finding.rationale && <p className="mt-1 text-gray-500">Why these two are compared: {finding.rationale}</p>}
          {finding.basis && <p className="mt-0.5 text-gray-500">{finding.basis}</p>}
        </li>)}
      </ul>
    </section>}
    {!!held?.length && <section className="mt-4 rounded-xl border border-dashed border-gray-300 p-3.5" data-testid="to-check">
      <p className="font-bold text-[#0b0f3d]">To check, no points taken ({held.length})</p>
      <ul className="mt-1.5 space-y-2 text-[12.5px] leading-relaxed">
        {held.map((item, index) => <li key={index}>
          <p><b className="text-[#0b0f3d]">{item.what}</b></p>
          {item.quote && <p>{item.section && <span className="font-semibold">{titleCase(item.section)}: </span>}“{item.quote}”</p>}
          <p className="text-gray-500">{item.reason}</p>
        </li>)}
      </ul>
    </section>}
  </>;
}

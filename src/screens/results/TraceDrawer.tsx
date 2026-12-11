// The detailed traceability view: the rules, the raw outputs and the source locations behind the score or behind one pair.
// Every block starts collapsed, so the reader opens only what they want to check.
import { useEffect, type ReactNode } from 'react';
import type { DimensionBreakdown, ManuscriptFlowPair, V7ScanResponse } from '../../services/v7Result';
import { CATEGORY_ORDER, areaFormula, checkRows, PAIR_TYPE_LABELS, pairVerdict, passageWhere, points, roleGroups, STATUS_LABELS, overallSteps, wholePercent, lostText, ratingPercent, checkLostText, shownLosses, coverageLabel, isEstimate } from './traceability';
import { Chip } from './PairAnalysisTab';

function Block({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  return <details open={open} className="group rounded-xl border border-[#e3e1fa] bg-white">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-[13px] font-bold text-[#0b0f3d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]">
      {title}<svg className="shrink-0 text-gray-400 transition-transform group-open:rotate-180" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </summary>
    <div className="space-y-2 border-t border-[#eeedfb] px-3.5 py-3 text-[12.5px] leading-snug text-[#303746]">{children}</div>
  </details>;
}

function KeyValue({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
    {rows.map(([key, value]) => <div key={key} className="contents"><dt className="text-gray-500">{key}</dt><dd className="min-w-0 break-words font-medium text-[#0b0f3d]">{value}</dd></div>)}
  </dl>;
}

function ReportTrace({ result, breakdown, onPair }: { result: V7ScanResponse; breakdown?: DimensionBreakdown; onPair: (order: number) => void }) {
  const scoring = result.scoring;
  const pairing = result.pairing;
  const steps = overallSteps(result, breakdown);
  return <>
    <Block title="How the overall score was made" open>
      {steps.length ? <ol className="list-decimal space-y-1 pl-5">{steps.map(step => <li key={step}>{step}</li>)}</ol> : <p>This report was saved before the score was traced. Scan again to see every step.</p>}
      {scoring?.formula && <p className="text-[11.5px] text-gray-500">{scoring.formula}</p>}
    </Block>
    {breakdown && <Block title="Each category">
      {CATEGORY_ORDER.map(({ name, label }) => {
        const entry = breakdown[name];
        if (!entry) return null;
        if (entry.score === 'N/A') return <p key={name}><b>{label}:</b> {entry.na_reason ?? 'Not applicable'}.</p>;
        if (isEstimate(entry)) return <p key={name}><b>{label}: {wholePercent(entry.score as number)}%</b> ({coverageLabel(entry)}; {entry.coverage!.counted ? 'counted in' : 'not in'} the overall score). {entry.coverage!.note}</p>;
        const groups = roleGroups(result.manuscript_flow, name);
        const losses = shownLosses(result.manuscript_flow, name, entry);
        return <div key={name} className="space-y-1">
          <p><b>{label}: {wholePercent(entry.score as number)}%</b>{areaFormula(entry) ? ` · ${areaFormula(entry)}` : ''}</p>
          {groups.length > 0 && (groups.some(group => group.pairs.length > 1)
            ? <p className="text-[11.5px] text-gray-600">Grouped far-apart pairs: {groups.filter(group => group.pairs.length > 1).map(group => `${group.group} (${group.pairs.join(', ')}; counted once through ${group.counted || '—'}, keeping ${ratingPercent(group.credit)} of its share)`).join('; ')}.</p>
            : <p className="text-[11.5px] text-gray-600">Each far-apart pair is its own role group ({groups.length} {groups.length === 1 ? 'group' : 'groups'}).</p>)}
          {!!entry.failures?.length && <p className="text-[11.5px] text-rose-800">Lost points: {entry.failures.map(failure => `P${failure.order} (${checkLostText(losses.get(failure.order), (1 - (failure.credit ?? 0)) * 100 / Math.max(1, entry.items ?? 1))})`).join(', ')}.</p>}
        </div>;
      })}
    </Block>}
    {scoring && <Block title="Status of every check">
      <KeyValue rows={Object.entries(scoring.status_counts).map(([status, count]) => [STATUS_LABELS[status as keyof typeof STATUS_LABELS] ?? status, count])} />
      {scoring.grouped_checks > 0 && <p className="text-[11.5px] text-gray-600">{scoring.grouped_checks} far-apart checks were counted through the lowest pair of their role group.</p>}
      {scoring.limitations.length > 0 && <div><p className="font-bold text-[#0b0f3d]">What this score could not cover</p><ul className="list-disc pl-5">{scoring.limitations.map(item => <li key={item}>{item}</li>)}</ul></div>}
    </Block>}
    {scoring && <Block title="Severity rulebook and score caps">
      {Object.entries(scoring.severity_rulebook).map(([grade, rule]) => <p key={grade}><b>{grade}:</b> {rule}</p>)}
      {scoring.caps?.map(cap => <p key={cap.grade}><b>Cap:</b> any verified {cap.grade} finding keeps the overall score at or below {cap.ceiling} ({cap.band}).</p>)}
    </Block>}
    {pairing && <Block title={`Sections left out (${pairing.excluded_sections.length}) and pairs not compared (${pairing.pairs_not_compared.length})`}>
      {pairing.excluded_sections.map(item => <p key={item.name}><b>{item.name}:</b> {item.reason}</p>)}
      {!pairing.excluded_sections.length && <p>No section was left out.</p>}
      <ul className="max-h-48 list-disc overflow-y-auto pl-5 text-[11.5px]">{pairing.pairs_not_compared.map(item => <li key={`${item.section_a}|${item.section_b}`}>{item.section_a} ↔ {item.section_b}: {item.reason}</li>)}</ul>
    </Block>}
    {pairing && <Block title="Pairing rules">
      <KeyValue rows={[['Rules version', pairing.rules_version], ['Scoring version', scoring?.scoring_version ?? '—'], ['Pairs chosen by', pairing.chosen_by]]} />
      <p>{pairing.cross_section_rule}</p>{pairing.cross_section_grouping && <p>{pairing.cross_section_grouping}</p>}<p>{pairing.compared_text}</p>
      <ul className="list-disc pl-5 text-[11.5px]">{pairing.cross_section_pairs.map(rule => <li key={rule.roles.join('|')}><b>{rule.roles.join(' ↔ ')}:</b> {rule.checks}</li>)}</ul>
    </Block>}
    <Block title="Every pair at a glance">
      <ul className="space-y-1">{result.manuscript_flow.map(pair => {
        const verdict = pairVerdict(pair);
        return <li key={pair.order} className="flex items-center gap-2">
          <button type="button" onClick={() => onPair(pair.order)} className="font-bold text-[#2b25c8] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">{pair.pair_id ?? `P${pair.order}`}</button>
          <span className="min-w-0 flex-1 truncate">{pair.section_a} ↔ {pair.section_b}</span><Chip tone={verdict.tone}>{verdict.label}</Chip>
        </li>;
      })}</ul>
    </Block>
  </>;
}

function PairTrace({ pair, flow, breakdown }: { pair: ManuscriptFlowPair; flow: ManuscriptFlowPair[]; breakdown?: DimensionBreakdown }) {
  const verdict = pairVerdict(pair);
  const explanation = pair.explanation;
  const scores = pair.scores;
  return <>
    <Block title="Why this pair was compared" open>
      <KeyValue rows={[['Type', PAIR_TYPE_LABELS[pair.pair_type ?? 'cross_section'] ?? '—'], ['Roles', pair.roles ? `${pair.roles.section_a} ↔ ${pair.roles.section_b}` : '—'],
        ['Result', <span key="v"><Chip tone={verdict.tone}>{verdict.label}</Chip></span>], ['Cost to the overall score', (pair.score_trace?.points_lost ?? 0) > 0.005 ? lostText(pair.score_trace?.points_lost ?? 0) : 'none']]} />
      {pair.pair_reason && <p>{pair.pair_reason}</p>}
      {pair.relationship_checked && <p><b>What is checked:</b> {pair.relationship_checked}</p>}
      {pair.user_modified && <p className="text-[#2b25c8]">You added this pair before the scan.</p>}
    </Block>
    <Block title="Points in each category" open>
      <table className="w-full text-[12px]"><thead><tr className="text-left text-[10.5px] uppercase tracking-wide text-gray-500"><th className="py-1">Category</th><th className="py-1">Status and rule</th><th className="py-1 text-right">Share kept</th><th className="py-1 text-right">Cost</th></tr></thead>
        <tbody>{checkRows(pair).map(row => <tr key={row.name} className="border-t border-gray-100 align-top">
          <td className="py-1.5 pr-2 font-semibold">{row.label}</td>
          <td className="py-1.5 pr-2">{row.check ? `${STATUS_LABELS[row.check.status]} · ${row.rule}` : row.rule}{row.note && <span className="block text-[11px] text-gray-500">{row.note}</span>}</td>
          <td className="py-1.5 text-right tabular-nums">{row.check?.credit != null ? ratingPercent(row.check.credit) : '—'}</td>
          <td className="py-1.5 text-right tabular-nums">{row.check?.counted && (row.check.category_points_lost ?? 0) > 0.005 ? `${checkLostText(shownLosses(flow, row.name, breakdown?.[row.name]).get(pair.order), row.check.category_points_lost ?? 0)} in category` : '—'}</td>
        </tr>)}</tbody></table>
    </Block>
    <Block title="Model ratings (0 to 100%)">
      <KeyValue rows={[['Overall', ratingPercent(scores.overall_coherence)], ['Aims', ratingPercent(scores.objectives_alignment)], ['Methods', ratingPercent(scores.methodology_fit)],
        ['Numbers', ratingPercent(scores.numeric_consistency)], ['Claims', ratingPercent(scores.claim_support)], ['Figures in both sections', pair.figures_in_sections ? 'yes' : 'no'],
        ['Figures where the model reads', pair.numeric_applicable ? 'yes' : 'no']]} />
    </Block>
    <Block title="AI verdict">
      <p>{pair.ai_review?.reason ?? (explanation ? 'Reviewed by the AI.' : 'Not reviewed by the AI.')}</p>
      {explanation && <KeyValue rows={[['Grade', pair.severity ?? '—'], ['Category charged', pair.failed_dimension ?? '—']]} />}
      {explanation?.severity_rule && <p className="text-[11.5px] text-gray-600"><b>Rule applied:</b> {explanation.severity_rule}</p>}
      {explanation?.highlighted_inconsistencies.map(item => <div key={item.quote} className="rounded-lg bg-[#f6f7fb] p-2.5"><p className="font-semibold">{item.what}</p><p className="mt-0.5 font-serif text-[12px] text-gray-700">“{item.quote}” <span className="font-sans text-[11px] text-gray-500">({item.section})</span></p></div>)}
      {explanation?.reference_list.map(item => <p key={item.sentence} className="font-serif text-[12px] text-gray-700">“{item.sentence}” <span className="font-sans text-[11px] text-gray-500">({item.section}, the other side)</span></p>)}
    </Block>
    {pair.subject_check && <Block title="Same-study check">
      <KeyValue rows={[['First AI answer', pair.subject_check.first_ai], ['Topic words shared with the rest of the paper', `${ratingPercent(pair.subject_check.topic_overlap.section_a)} / ${ratingPercent(pair.subject_check.topic_overlap.section_b)} (off-topic below ${ratingPercent(pair.subject_check.off_topic_below)})`],
        ['Second AI answer', pair.subject_check.second_ai ?? 'not asked'], ['Accepted', pair.subject_check.accepted ? 'yes' : 'no']]} />
      {pair.subject_check.reason && <p>{pair.subject_check.reason}</p>}
    </Block>}
    {pair.compared_passages && <Block title="Source locations">
      {(['section_a', 'section_b'] as const).map(side => { const passage = pair.compared_passages![side]; return <div key={side}>
        <p className="font-semibold">{passageWhere(passage)}{passage.char_start != null ? `, characters ${passage.char_start}–${passage.char_end}` : ''}</p>
        {passage.text && <p className="max-h-32 overflow-y-auto font-serif text-[12px] text-gray-700">{passage.text}</p>}
      </div>; })}
    </Block>}
  </>;
}

export function TraceDrawer({ result, breakdown, pairOrder, onPair, onClose }: {
  result: V7ScanResponse;
  breakdown?: DimensionBreakdown;
  /** null shows the trace of the whole score; a number the trace of that pair. */
  pairOrder: number | null;
  onPair: (order: number | null) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const pair = pairOrder == null ? null : result.manuscript_flow.find(item => item.order === pairOrder) ?? null;
  const title = pair ? `${pair.pair_id ?? `P${pair.order}`}: ${pair.section_a} ↔ ${pair.section_b}` : 'How this score was made';
  return <div role="dialog" aria-modal="true" aria-label={`Trace: ${title}`} className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
    <div className="flex h-full w-full max-w-[560px] flex-col bg-[#f6f7fb] shadow-2xl" onClick={event => event.stopPropagation()}>
      <div className="flex items-start justify-between gap-3 border-b border-[#e3e1fa] bg-white px-5 py-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-gray-500">Detailed trace</p>
          <h2 className="text-[16px] font-extrabold leading-snug text-[#0b0f3d]">{title}</h2>
          {pair && <button type="button" onClick={() => onPair(null)} className="mt-1 text-xs font-bold text-[#2b25c8] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">← The whole score</button>}
        </div>
        <button type="button" autoFocus onClick={onClose} aria-label="Close" className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2">Close</button>
      </div>
      <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
        {pair ? <PairTrace pair={pair} flow={result.manuscript_flow} breakdown={breakdown} /> : <ReportTrace result={result} breakdown={breakdown} onPair={order => onPair(order)} />}
      </div>
    </div>
  </div>;
}

// A report made with one Overall Score (scoring-2026-12-15 and later) carries a ledger: one row per pairing. The four categories
// only label those rows. Nothing here adds, averages or shows a category score.
import type { DimensionBreakdown, DimensionName, LedgerResult, LedgerRow, V7ScanResponse } from '../../services/v7Result';

const NAME: Record<string, DimensionName> = { Context: 'context_alignment', Operational: 'operational_alignment', Logical: 'logical_support', Evidence: 'evidence_consistency' };

export const ledgerOf = (result: Pick<V7ScanResponse, 'scoring'>): LedgerRow[] | null => result.scoring?.ledger ?? null;

/** True when the report has one Overall Score and no category scores. */
export const isSingleScore = (result: Pick<V7ScanResponse, 'scoring'>) => !!result.scoring?.ledger;

export const RESULT_LABEL: Record<LedgerResult, string> = {
  aligned: 'Aligned', problem: 'Problem found', duplicate: 'Already counted', held: 'Unverified, no points', not_evaluated: 'Not evaluated',
  not_selected: 'Not reviewed (limit)', outside_lists: 'No verified conflict',
};

/** "Critical (15)" for a problem row, else the result's label. */
export const rowResultText = (row: LedgerRow) => row.result === 'problem' ? `${row.severity} (−${row.points})` : RESULT_LABEL[row.result];

/** Every point of the score, as "−15 Critical" lines in paper order. */
export const deductionsOf = (ledger: LedgerRow[]) => ledger.filter(row => row.result === 'problem' && row.points > 0);

/** The few fields the older result screens read from a breakdown (which pairings lost points, and under which label), taken from the
 *  ledger. It carries no score. Reports without a ledger keep the breakdown they were saved with. */
export function breakdownFor(result: V7ScanResponse): DimensionBreakdown | undefined {
  const ledger = ledgerOf(result);
  if (!ledger) return result.dimension_breakdown ?? result.score_breakdown.dimension_breakdown;
  const out = {} as DimensionBreakdown;
  for (const name of Object.values(NAME)) out[name] = { score: 'N/A', penalty: 0, failures: [] };
  for (const row of deductionsOf(ledger)) {
    const name = NAME[row.charged ?? ''];
    if (name) out[name].failures!.push({ order: row.order, section_a: row.section_a, section_b: row.section_b, reason: 'contradiction', severity: row.severity, rating: 0, credit: 0 });
  }
  return out;
}

/** "5 of 5 listed pairings evaluated; 2 problems; 3 aligned". */
export function coverageLine(result: Pick<V7ScanResponse, 'scoring'>): string | null {
  const c = result.scoring?.coverage;
  if (!c) return null;
  const parts = [`${c.evaluated} of ${c.eligible} ${c.eligible === 1 ? 'pairing' : 'pairings'} checked`, `${c.problems} ${c.problems === 1 ? 'problem' : 'problems'}`];
  return parts.join(' · ');
}

/** "−5 points" for the pairing's cost to the Overall Score, or "" when it cost nothing. */
export function ledgerCost(ledger: LedgerRow[], order: number): string {
  const points = ledger.find(row => row.order === order)?.points ?? 0;
  return points > 0 ? `−${points} ${points === 1 ? 'point' : 'points'}` : '';
}

/** Whether a pairing's finding took points. A report with no ledger has no way to tell, so everything counts. */
export const inScore = (ledger: LedgerRow[] | undefined, order: number): boolean => !ledger || ledger.some(row => row.order === order && row.result === 'problem');

/** The notes a reader needs beside the score: things that could change it. Pairings no list asks about never cost points, so their count is left out. */
export const scoreNotes = (result: Pick<V7ScanResponse, 'scoring'>): string[] => (result.scoring?.coverage?.notes ?? []).filter(note => !/not on any list|found no verified conflict/i.test(note));

// What the student's own browser keeps of the last report, so a rescan can keep the problems whose sentences were not edited.
// Resync keeps no earlier report (Terms and Privacy Policy), so nothing is sent or stored on a server. The browser keeps only a short
// list for the person's own next scan: which two sections each problem was between, how many points it cost and a hash of each quoted
// sentence, never the text of the paper. The score of a report always comes from its own text; this only puts words on the change.
import type { LedgerRow, V7ScanResponse } from '../services/v7Result';

/** `anchors` say which section each quoted sentence is in; the server uses them to keep a problem whose sentences were not edited. */
export interface SavedProblem { pair: string; hashes: string[]; anchors: { section: string; hash: string }[]; part: string; severity: string; points: number; label: string }
export interface Snapshot { version: 1; savedAt: number; runId: string; sections: string[]; overall: number | null; problems: SavedProblem[] }
export const KEEP_DAYS = 30;   // design choice: an older snapshot is ignored and replaced

const squash = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const name = (value: string) => squash(value).replace(/ \d+$/, '');

/** A short non-cryptographic hash (FNV-1a) of a sentence: enough to recognise it again, not to read it back. */
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (const ch of squash(text)) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/** Problems inside one section share one key whatever pairing carries their points. */
export function pairKey(row: Pick<LedgerRow, 'section_a' | 'section_b' | 'within'>): string {
  return row.within ? `in:${name(row.within)}` : [name(row.section_a), name(row.section_b)].sort().join('|');
}

const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+|\n+/).filter(sentence => squash(sentence));

/** The whole sentence of the paper that holds a quote (the AI often quotes only part of one), with the section it is in. */
function anchorOf(result: Pick<V7ScanResponse, 'manuscript_sections'>, item: { section: string; quote: string }): { section: string; hash: string } {
  const wanted = squash(item.quote);
  const sections = result.manuscript_sections ?? [];
  const first = sections.filter(section => name(section.name) === name(item.section));
  for (const section of [...first, ...sections.filter(section => !first.includes(section))]) {
    const hit = wanted && sentencesOf(section.text ?? '').find(sentence => squash(sentence).includes(wanted));
    if (hit) return { section: section.name, hash: hashText(hit) };
  }
  return { section: item.section, hash: hashText(item.quote) };
}

export function problemsOf(result: Pick<V7ScanResponse, 'scoring' | 'manuscript_sections'>): SavedProblem[] {
  return (result.scoring?.ledger ?? []).filter(row => row.result === 'problem' && row.points > 0).map(row => {
    const anchors = row.evidence.map(item => anchorOf(result, item));
    return { pair: pairKey(row), hashes: anchors.map(anchor => anchor.hash), anchors, part: row.charged ?? '', severity: row.severity ?? 'Minor',
      points: row.points, label: row.within ? `Inside ${row.within}` : `${row.section_a} ↔ ${row.section_b}` };
  });
}

export function snapshotOf(result: V7ScanResponse): Snapshot | null {
  if (!result.scoring?.ledger || result.scoring.no_score) return null;   // only a scored report with a ledger can be compared with later
  return { version: 1, savedAt: Date.now(), runId: result.analysis_run_id, sections: (result.manuscript_sections ?? []).map(item => name(item.name)),
    overall: result.overall_coherence_score, problems: problemsOf(result) };
}

// ---- the person's own browser: the last two scored reports of each signed-in user ------------------------------------------------
interface Store { version: 1; current: Snapshot; previous: Snapshot | null }
const storageKey = (userId: string) => `resync.lastScan.${userId}`;

function read(userId: string, storage: Pick<Storage, 'getItem'> | undefined): Store | null {
  try {
    const parsed = JSON.parse(storage?.getItem(storageKey(userId)) ?? 'null');
    return parsed && parsed.version === 1 && parsed.current && Array.isArray(parsed.current.problems) ? parsed as Store : null;
  } catch { return null; }
}

/** Called when a report is opened: remembers it in this browser (sections, grades and sentence hashes only; see previousFindings). */
export function registerReport(userId: string, result: V7ScanResponse, storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage): void {
  const snapshot = snapshotOf(result);
  if (!snapshot || !userId) return;
  try { storage?.setItem(storageKey(userId), JSON.stringify({ version: 1, current: snapshot, previous: null } satisfies Store)); } catch { /* storage is full or switched off: nothing is kept for the next scan */ }
}

/**
 * What a rescan sends with the scan request: the problems of the report this browser opened last (within KEEP_DAYS), as sections, grades
 * and sentence hashes only. The server keeps the ones whose sentences are still, word for word, in the paper and uses the list for that
 * scan only. Nothing is sent when there is no recent report.
 */
export function previousFindings(userId: string, storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage, now = Date.now()):
  { severity: string; part: string; label: string; anchors: { section: string; hash: string }[] }[] | undefined {
  const store = userId ? read(userId, storage) : null;
  if (!store || now - store.current.savedAt > KEEP_DAYS * 86_400_000) return undefined;
  const list = store.current.problems.filter(problem => Array.isArray(problem.anchors) && problem.anchors.length)
    .map(problem => ({ severity: problem.severity, part: problem.part ?? '', label: problem.label, anchors: problem.anchors }));
  return list.length ? list : undefined;
}

export function forgetSnapshot(userId: string, storage: Pick<Storage, 'removeItem'> | undefined = globalThis.localStorage): void {
  try { storage?.removeItem(storageKey(userId)); } catch { /* nothing to forget */ }
}

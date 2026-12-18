// "Since your last scan": what became of the problems of the previous report, worked out in the student's own browser.
// Resync keeps no earlier report (Terms and Privacy Policy), so nothing is sent or stored on a server. The browser keeps only a short
// list for the person's own next scan: which two sections each problem was between, how many points it cost and a hash of each quoted
// sentence, never the text of the paper. The score of a report always comes from its own text; this only puts words on the change.
import type { LedgerRow, V7ScanResponse } from '../services/v7Result';

/** `anchors` say which section each quoted sentence is in; the server uses them to keep a problem whose sentences were not edited. */
export interface SavedProblem { pair: string; hashes: string[]; anchors: { section: string; hash: string }[]; part: string; severity: string; points: number; label: string }
export interface Snapshot { version: 1; savedAt: number; runId: string; sections: string[]; overall: number | null; problems: SavedProblem[] }
export type RevisionStatus = 'still_found' | 'no_longer_found' | 'not_reported' | 'not_compared';
export interface Compared { problem: SavedProblem; status: RevisionStatus }
export interface RevisionSummary {
  items: Compared[]; introduced: SavedProblem[]; pointsRemoved: number; pointsRemaining: number; pointsNew: number;
  /** Points of problems whose quoted sentences are still, word for word, in the paper but that this scan did not report. */
  pointsUnreported: number;
  before: number | null; after: number | null;
}

export const KEEP_DAYS = 30;   // design choice: an older snapshot is ignored and replaced
const SAME_PAPER = 0.6;        // UNTUNED: share of section names two reports have in common to be versions of one paper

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

/** True when the two reports are versions of one paper (most of their section names are shared) and the earlier one is recent. */
export function sameDocument(previous: Snapshot, sections: string[], now = Date.now()): boolean {
  const a = new Set(previous.sections), b = new Set(sections.map(name));
  const shared = [...a].filter(item => b.has(item)).length;
  return now - previous.savedAt <= KEEP_DAYS * 86_400_000 && shared / Math.max(1, Math.min(a.size, b.size)) >= SAME_PAPER;
}

/** Hashes of every sentence of the scanned paper, so a quoted sentence that is still there can be told from one that was changed. */
export function sentenceHashes(result: Pick<V7ScanResponse, 'manuscript_sections'>): Set<string> {
  const found = new Set<string>();
  for (const section of result.manuscript_sections ?? []) {
    const texts = [section.text ?? '', ...(section.blocks ?? []).flatMap(block => block.type === 'paragraph' ? [block.text] : block.rows.flat())];
    for (const text of texts) for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) if (squash(sentence)) found.add(hashText(sentence));
  }
  return found;
}

export function compare(previous: Snapshot, result: V7ScanResponse): RevisionSummary {
  const now = problemsOf(result);
  const present = sentenceHashes(result);
  const scanned = new Set((result.manuscript_sections ?? []).map(item => name(item.name)));
  const used = new Set<number>();
  const items: Compared[] = previous.problems.map(problem => {
    const at = now.findIndex((candidate, i) => !used.has(i) && candidate.pair === problem.pair
      && (candidate.hashes.some(hash => problem.hashes.includes(hash)) || candidate.severity === problem.severity || !problem.hashes.length));
    if (at >= 0) { used.add(at); return { problem, status: 'still_found' as const }; }
    const parts = problem.pair.replace(/^in:/, '').split('|');
    if (!parts.every(part => scanned.has(part))) return { problem, status: 'not_compared' as const };
    // Only a problem whose sentence was changed or removed can have been addressed. If every quoted sentence is still in the paper
    // word for word, this scan simply did not report it again (the AI review varies): it is not called fixed and its points are not
    // counted as removed.
    const untouched = problem.hashes.length > 0 && problem.hashes.every(hash => present.has(hash));
    return { problem, status: untouched ? 'not_reported' as const : 'no_longer_found' as const };
  });
  const introduced = now.filter((_, i) => !used.has(i));
  const sum = (list: SavedProblem[]) => list.reduce((total, item) => total + item.points, 0);
  return { items, introduced,
    pointsRemoved: sum(items.filter(item => item.status === 'no_longer_found').map(item => item.problem)),
    pointsRemaining: sum(items.filter(item => item.status === 'still_found').map(item => item.problem)),
    pointsUnreported: sum(items.filter(item => item.status === 'not_reported').map(item => item.problem)),
    pointsNew: sum(introduced), before: previous.overall, after: result.scoring?.no_score ? null : result.overall_coherence_score };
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

/**
 * Called when a report is opened. Returns the earlier report of the same paper to compare it with (or null), and remembers this one.
 * Opening a report again compares it with the same earlier one; a new report moves the last one to "previous".
 */
export function registerReport(userId: string, result: V7ScanResponse, storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage, now = Date.now()): Snapshot | null {
  const snapshot = snapshotOf(result);
  if (!snapshot || !userId) return null;
  const store = read(userId, storage);
  const sections = snapshot.sections;
  let base: Snapshot | null = null;
  let next: Store = { version: 1, current: snapshot, previous: null };
  if (store && store.current.runId === snapshot.runId) { base = store.previous; next = store; }
  else if (store) { base = store.current; next = { version: 1, current: snapshot, previous: store.current }; }
  try { storage?.setItem(storageKey(userId), JSON.stringify(next)); } catch { /* storage is full or switched off: nothing is compared next time */ }
  return base && sameDocument(base, sections, now) ? base : null;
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

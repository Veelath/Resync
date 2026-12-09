/**
 * Choosing which sections of a manuscript a scan reads. The choice is made in the template (Step 1): the chapters and sections kept in the
 * template are the ones scanned (templateSelection); a person with no template scans every section.
 *
 * The choices are the names the server lists in the outline as `scan_sections`; the same names go back with the scan request as
 * `selected_sections`. Choosing every section sends nothing, so such a scan is the same request it always was.
 */

export const MIN_SECTIONS_TO_SCAN = 2;

export interface OutlineLike {
  sections: { name: string; words?: number; role?: string | null; label?: string | null; excerpt?: string[] }[];
  scan_sections?: string[];
}

/** The sections a person can choose from, in reading order. An older server sends no `scan_sections`: every section but the reference list is offered. */
export function offeredSections(outline: OutlineLike | null | undefined): string[] {
  if (!outline) return [];
  if (outline.scan_sections) return outline.scan_sections;
  return outline.sections.filter(section => section.role !== 'references').map(section => section.name);
}

/** The reference list among the offered sections (choosing it turns on the citation check), or none. */
export function isReferenceList(outline: OutlineLike | null | undefined, name: string): boolean {
  return !!outline?.sections.find(section => section.name === name && section.role === 'references');
}

/** The names that are really chosen: a choice of `null` means every offered section, and a name no longer offered is ignored. */
export function chosenSections(offered: string[], selected: string[] | null): string[] {
  return selected === null ? offered : offered.filter(name => selected.includes(name));
}

/** Tick or untick one section. Starting from "everything", the first untick leaves every other section chosen. */
export function toggleSection(offered: string[], selected: string[] | null, name: string): string[] {
  const current = chosenSections(offered, selected);
  return offered.filter(item => (item === name ? !current.includes(name) : current.includes(item)));
}

/** What to send with the scan: nothing when every section is chosen (as before), otherwise the chosen names. */
export function selectionToSend(offered: string[], selected: string[] | null): string[] | undefined {
  const chosen = chosenSections(offered, selected);
  return chosen.length === offered.length ? undefined : chosen;
}

/** True when a scan can start: a score is how well sections agree with each other, so at least two must be chosen. */
export function enoughSections(offered: string[], selected: string[] | null): boolean {
  return offered.length === 0 || chosenSections(offered, selected).length >= MIN_SECTIONS_TO_SCAN;
}

/** The outline's sections that are chosen, for the preview that shows only them. */
export function chosenOutlineSections<T extends { name: string }>(sections: T[], offered: string[], selected: string[] | null): T[] {
  const chosen = chosenSections(offered, selected);
  return sections.filter(section => chosen.includes(section.name));
}

/** A heading compared by its words only: no case, no "Chapter III", no punctuation. */
export function normalizeHeading(text: string): string {
  return text.toLowerCase()
    .replace(/^\s*chapter\s+([ivxlc]+|\d+)\b[\s:.\-–—]*/i, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

export interface TemplateChapterLike { title: string; sections: string[] }

/** The sections a template keeps: those of the manuscript named by a chapter or a section of the template (the reference list is always kept,
 *  so the citation check still runs). null (scan everything) when there is no template or it names fewer than MIN_SECTIONS_TO_SCAN sections. */
export function templateSelection(chapters: TemplateChapterLike[], outline: OutlineLike | null | undefined): string[] | null {
  const offered = offeredSections(outline);
  const wanted = new Set(chapters.flatMap(chapter => [chapter.title, ...chapter.sections]).map(normalizeHeading).filter(Boolean));
  if (!offered.length || !wanted.size) return null;
  const kept = offered.filter(name => isReferenceList(outline, name) || wanted.has(normalizeHeading(name)));
  const compared = kept.filter(name => !isReferenceList(outline, name));
  return compared.length >= MIN_SECTIONS_TO_SCAN ? kept : null;
}

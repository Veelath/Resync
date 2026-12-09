/**
 * Choosing which sections of a manuscript a scan reads (Step 3 of the upload flow).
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

// A problem whose two quoted sentences are both inside one section (two Android versions in Network Design) is recorded on a
// pairing that section belongs to, because points are charged per pairing. That pairing's other section is not part of the
// problem, so a row like that is named after the one section (found 2026-12-18: it read "Abstract ↔ Network Design").
export interface LabelledRow { section_a: string; section_b: string; within?: string }

export function pairLabel(row: LabelledRow, nameOf: (name: string) => string = name => name): string {
  return row.within ? `Inside ${nameOf(row.within)}` : `${nameOf(row.section_a)} ↔ ${nameOf(row.section_b)}`;
}

const normalize = (value: string) => value.trim()
  .replace(/^(?:(?:chapter|part|section)\s+)?(?:\d+(?:\.\d+)*|[ivxlcdm]+)(?:[\s:.)\-–—]+|$)/i, '')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');

export type Placement = 'start' | 'end';

export function isWithheldSection(locked: boolean, index: number): boolean {
  return locked && index > 0;
}

// Table rows ("1 | Never | 12") and captions ("Table 1. ...") are not prose: a new sentence never goes next to them.
const NOT_PROSE = /\s\|\s|\|.*\||^(table|figure|fig\.|chart|graph|source|note)\s*[\dIVXivx:.]/i;

// A paper's title, author names and e-mail addresses can sit inside the first section (before its first paragraph). They are not
// sentences: no sentence is ever placed next to them or marked as "where" (found 2026-12-18: a version finding marked the title).
function isFrontMatter(line: string): boolean {
  const letters = line.replace(/[^\p{L}]/gu, '');
  return /@/.test(line) || (letters.length > 3 && letters === letters.toUpperCase()) || !/[.!?)"'\u201d\u2019]$/.test(line);
}

/** A paragraph of prose: six words or more, ending like a sentence, not a table row, caption, title, author line or address. */
export function isProseParagraph(text: string | null | undefined): boolean {
  const line = (text ?? '').trim();
  return line.split(/\s+/).length >= 6 && !NOT_PROSE.test(line) && !isFrontMatter(line);
}

export function edgeSentence(text: string | null | undefined, placement: Placement, max = 170): string {
  const lines = (text ?? '').split(/\n+/).map(line => line.trim()).filter(line => line && !NOT_PROSE.test(line));
  const body = lines.filter(line => !isFrontMatter(line));
  const sentences = (body.length ? body : lines)
    .flatMap(line => line.split(/(?<=[.!?])\s+/)).map(item => item.trim()).filter(item => item.split(/\s+/).length >= 4);
  const sentence = (placement === 'end' ? sentences[sentences.length - 1] : sentences[0]) ?? '';
  return sentence.length > max ? (placement === 'end' ? `…${sentence.slice(-max).trimStart()}` : `${sentence.slice(0, max).trimEnd()}…`) : sentence;
}

export function findSectionIndex(names: string[], section: string): number {
  const target = normalize(section);
  if (!target) return -1;
  const exact = names.map((name, index) => name.trim().toLowerCase() === section.trim().toLowerCase() ? index : -1).filter(index => index >= 0);
  if (exact.length) return exact.length === 1 ? exact[0] : -1;
  const matches = names.map((name, index) => normalize(name) === target ? index : -1).filter(index => index >= 0);
  return matches.length === 1 ? matches[0] : -1;
}

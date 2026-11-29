export type ManuscriptItem = { type: 'paragraph'; text: string } | { type: 'table'; rows: string[][] };

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'vs', 'with']);

/** "review of related literature" -> "Review of Related Literature". A heading that already has capitals is kept as written. */
export function titleCase(value: string): string {
  if (value !== value.toLowerCase()) return value;
  return value.replace(/[a-z][a-z'’-]*/g, (word, at: number) => at > 0 && SMALL_WORDS.has(word) ? word : word[0].toUpperCase() + word.slice(1));
}

/** The heading shown for a section in the Resync standard format. */
export function sectionHeading(section: { name: string; display_name?: string | null }): string {
  return titleCase((section.display_name ?? section.name).replace(/ \(\d+\)$/, ''));
}

/** A short line that heads a part of a section ("1.1 Background of the Study", "Research Design"), not a sentence. */
export function isSubheading(line: string): boolean {
  const text = line.trim();
  const words = text.split(/\s+/);
  return words.length >= 1 && words.length <= 12 && text.length <= 90 && !/[.!?;:,]$/.test(text) && /^[A-Z0-9IVX]/.test(text)
    && !/@|https?:\/\/| \| /.test(text) && !/^\d+$/.test(text) && /[A-Za-z]{3}/.test(text);   // a table row is never a subheading
}

/** A numbered or bulleted line ("1. ...", "a) ...", "• ..."), shown with a hanging indent. */
export function isListLine(line: string): boolean {
  return /^\s*(?:[•●▪◦‣\-–]|\(?\d{1,2}[.)]|\(?[a-z][.)])\s+\S/.test(line);
}

/** A lead-in label at the start of a paragraph ("Design:", "Participants:"), shown in bold. */
export function leadLabel(line: string): string | null {
  const match = line.match(/^([A-Z][A-Za-z ()/&'’-]{1,40}):\s/);
  return match && match[1].split(/\s+/).length <= 5 ? `${match[1]}:` : null;
}

export function manuscriptBlocks(section: { blocks?: unknown }): ManuscriptItem[] | null {
  if (!Array.isArray(section.blocks)) return null;
  const items: ManuscriptItem[] = [];
  for (const value of section.blocks) {
    if (!value || typeof value !== 'object') continue;
    const block = value as { type?: unknown; text?: unknown; rows?: unknown };
    if (block.type === 'paragraph' && typeof block.text === 'string') items.push({ type: 'paragraph', text: block.text });
    if (block.type === 'table' && Array.isArray(block.rows)) {
      const rows = block.rows.slice(0, 200).map(row => (Array.isArray(row) ? row : []).slice(0, 20).map(cell => {
        const text = String(cell ?? '');
        return text.length > 500 ? `${text.slice(0, 499)}…` : text;
      }));
      const width = Math.max(0, ...rows.map(row => row.length));
      items.push({ type: 'table', rows: rows.map(row => [...row, ...Array(width - row.length).fill('')]) });
    }
  }
  return items;
}

export function hasTableHeader(rows: string[][]): boolean {
  return rows.length > 1 && rows[0].length > 0 && rows[0].every(cell => cell.trim().length > 0 && cell.length <= 30 && !/\d/.test(cell))
    && rows[1].some(cell => /\d/.test(cell) || cell.length > 30);
}

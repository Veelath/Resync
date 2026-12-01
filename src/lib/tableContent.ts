import { manuscriptBlocks } from './manuscriptBlocks';

type Section = { text?: string | null; blocks?: unknown };

const normalize = (value: string) => value.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();

/** Lines of 2+ cells written as "a | b | c", kept by sections saved before the Word blocks existed. */
const tableLines = (text: string) => text.split(/\r?\n/).filter(line => line.split(' | ').length > 1);

/** True when the section has a table. The results screen leaves such sections out. */
export function sectionHasTable(section: Section): boolean {
  const blocks = manuscriptBlocks(section);
  if (blocks) return blocks.some(block => block.type === 'table');
  return tableLines(section.text ?? '').length >= 2;
}

/** Every table cell and row of the manuscript, normalised, so a finding that quotes a table can be recognised. */
export function tableTexts(sections: Section[]): string[] {
  const found: string[] = [];
  for (const section of sections) {
    const blocks = manuscriptBlocks(section);
    if (blocks) {
      for (const block of blocks) if (block.type === 'table') for (const row of block.rows) { found.push(row.join(' ')); found.push(...row); }
    } else if (tableLines(section.text ?? '').length >= 2) {
      for (const line of tableLines(section.text ?? '')) { found.push(line.split(' | ').join(' ')); found.push(...line.split(' | ')); }
    }
  }
  return found.map(normalize).filter(cell => cell.length >= 8);
}

/** A cell this long is a sentence of its own: a prose sentence that contains it is quoting the table. A shorter cell
 *  ("manuscript", "Web-based", "Turnitin") is an ordinary phrase that prose uses too. */
const LONG_CELL_WORDS = 6;

/** A sentence belongs to a table when it IS a cell or row, lies inside a cell, or contains a long cell. Before
 *  2026-12-02 any sentence that merely contained a cell of 8+ characters counted, so a data-dictionary cell such as
 *  "manuscript" hid 29 of the 35 prose sentences of a Related Studies section, and their findings cost points with no card. */
export function quotesTable(sentence: string | null | undefined, cells: string[]): boolean {
  const text = normalize(sentence ?? '');
  return !!text && cells.some(cell => text === cell || (text.length >= 8 && cell.includes(text))
    || (cell.split(' ').length >= LONG_CELL_WORDS && text.includes(cell)));
}

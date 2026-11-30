import type { ManuscriptFlowPair, V7ScanResponse } from '../../services/v7Result';
import { findSectionIndex } from '../../lib/sectionNavigation';

export type Sections = NonNullable<V7ScanResponse['manuscript_sections']>;

function sectionIndex(names: string[], name: string): number {
  const exact = names.map((value, index) => value.trim().toLowerCase() === name.trim().toLowerCase() ? index : -1).filter(index => index >= 0);
  return exact.length === 1 ? exact[0] : exact.length ? -1 : findSectionIndex(names, name);
}

export function sectionDisplayName(name: string, sections: Sections = []): string {
  const index = sectionIndex(sections.map(section => section.name), name);
  const display = index < 0 ? name : sections[index].display_name?.trim() || sections[index].name;
  const stem = display.replace(/\s+cont['\u2019]d$/i, '');
  if (stem !== stem.toLowerCase() && stem !== stem.toUpperCase()) return display;
  return display.toLowerCase().replace(/[a-z]+(?:['\u2019][a-z]+)?/g, (word, offset: number) =>
    offset > 0 && /^(of|the|and|to|in|for|on|a|an)$/.test(word) ? word : word[0].toUpperCase() + word.slice(1));
}

export function usablePair(pair: ManuscriptFlowPair, sections: Sections = []): boolean {
  const names = sections.map(section => section.name);
  const a = sectionIndex(names, pair.section_a);
  const b = sectionIndex(names, pair.section_b);
  if (!pair.section_a.trim() || !pair.section_b.trim() || sectionIndex([pair.section_a], pair.section_b) === 0 || (a >= 0 && a === b)) return false;
  if ([pair.section_a, pair.section_b].some(name => /^chapter\b/i.test(name.trim()) && /(?:\.{2,}|\s{2,})\s*\d+\s*$/m.test(name))) return false;
  return [a, b].every(index => {
    if (index < 0) return true; // Older reports may not store sections.
    const section = sections[index];
    const text = section.text;
    if (typeof text === 'string' && !text.trim() && !section.blocks?.length) return false;
    return !(/^chapter\b/i.test(section.name.trim()) && /(?:\.{2,}|\s{2,})\s*\d+\s*$/m.test(`${section.name}\n${text ?? ''}`));
  });
}

/** Where a finding sits in the paper, so "To fix" reads from the first page to the last: the section of its first quoted sentence
 *  (or of its first part), then how far into that section the sentence is. Lower comes first. */
export function manuscriptPosition(pair: Pick<ManuscriptFlowPair, 'section_a' | 'section_b'>, items: { section?: string; quote: string | null; placement?: 'start' | 'end' }[],
                                   sections: Sections = []): number {
  const names = sections.map(section => section.name);
  const at = (name: string, quote: string | null, placement?: 'start' | 'end') => {
    const index = sectionIndex(names, name);
    if (index < 0) return Number.MAX_SAFE_INTEGER;
    const text = sections[index].text ?? '';
    const found = quote ? text.indexOf(quote.trim().slice(0, 60)) : -1;
    const offset = found >= 0 ? found : placement === 'end' ? text.length : 0;
    return index * 10_000_000 + Math.min(offset, 9_999_999);
  };
  const positions = items.filter(item => item.section).map(item => at(item.section!, item.quote, item.placement));
  return Math.min(...(positions.length ? positions : [at(pair.section_a, null), at(pair.section_b, null)]));
}

export const severityRank = (severity: ManuscriptFlowPair['severity']) => ({ Critical: 0, Moderate: 1, Minor: 2, None: 3 }[severity ?? 'None']);

export function cardHeading(a: string, b: string, suggestion: boolean): string {
  return `${a} and ${b} ${suggestion ? 'need a clearer connection' : 'may not agree'}.`;
}

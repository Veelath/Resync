/**
 * Before a scan: can each of the four score areas compare anything among the chosen sections? An area needs at least one of its section
 * pairs. This is advice only: it never blocks a scan, and having the sections does not promise the area will be verified.
 *
 * The pairs mirror the backend's PAIR_LISTS (services/applicability.py); change both together. The server files a "Recommendations"
 * heading under "conclusion", so that role stands for both here.
 */

type Pair = [string, string];

export const AREAS: { key: string; label: string; pairs: Pair[] }[] = [
  { key: 'context_alignment', label: 'Context Alignment', pairs: [['objectives', 'results'], ['objectives', 'conclusion'], ['introduction', 'objectives'], ['introduction', 'conclusion'], ['objectives', 'discussion'], ['abstract', 'objectives'], ['abstract', 'conclusion']] },
  { key: 'operational_alignment', label: 'Operational Alignment', pairs: [['objectives', 'methodology'], ['methodology', 'results'], ['methodology', 'discussion'], ['abstract', 'methodology'], ['methodology', 'methodology']] },
  { key: 'evidence_consistency', label: 'Evidence Consistency', pairs: [['methodology', 'results'], ['results', 'conclusion'], ['results', 'discussion'], ['methodology', 'conclusion'], ['methodology', 'discussion'], ['discussion', 'conclusion'], ['abstract', 'results'], ['abstract', 'methodology'], ['abstract', 'conclusion'], ['results', 'results'], ['methodology', 'methodology']] },
  { key: 'logical_support', label: 'Logical Support', pairs: [['results', 'conclusion'], ['results', 'discussion'], ['methodology', 'conclusion'], ['discussion', 'conclusion'], ['discussion', 'literature'], ['abstract', 'results'], ['abstract', 'conclusion'], ['conclusion', 'conclusion']] },
];

const ROLE_WORDS: Record<string, string> = { abstract: 'Abstract', introduction: 'Introduction', objectives: 'Objectives', literature: 'Related Literature', methodology: 'Methodology', results: 'Results', discussion: 'Discussion', conclusion: 'Conclusion or Recommendations' };

export interface AreaGap {
  key: string;
  label: string;
  /** Sections of this paper that, added one at a time, would give the area a comparison. */
  add: { name: string; role: string }[];
  /** When one section is not enough or the paper lacks it: what is needed, in words. */
  need: string;
}

export interface CheckedSection { name: string; role?: string | null }

/** `sections` are every section of the paper, `chosen` the names that will be scanned. */
export function areaGaps(sections: CheckedSection[], chosen: string[]): AreaGap[] {
  const picked = new Set(chosen);
  const count = (role: string) => sections.filter(section => picked.has(section.name) && section.role === role).length;
  const spare = (role: string) => sections.find(section => !picked.has(section.name) && section.role === role);
  /** The roles a pair still lacks among the chosen sections (a role twice means two sections of it). */
  const missing = ([a, b]: Pair) => a === b ? Array<string>(Math.max(0, 2 - count(a))).fill(a) : [a, b].filter(role => !count(role));

  return AREAS.filter(area => area.pairs.every(pair => missing(pair).length > 0)).map(area => {
    const add: AreaGap['add'] = [];
    for (const pair of area.pairs) {
      const lacking = missing(pair);
      const section = lacking.length === 1 ? spare(lacking[0]) : undefined;
      if (section && !add.some(item => item.role === lacking[0])) add.push({ name: section.name, role: lacking[0] });
    }
    // Nothing is one section away: name the first pair, which is the usual one for this area.
    const first = [...new Set(missing(area.pairs[0]))];
    const words = (add.length ? add.map(item => item.role) : first).map(role => ROLE_WORDS[role]);
    const absent = first.filter(role => !sections.some(section => section.role === role)).map(role => ROLE_WORDS[role]);
    const need = add.length ? `Add ${words.join(' or ')}.`
      : absent.length ? `Your paper has no ${absent.join(' or ')} section that we can recognise.`
      : `Add ${words.join(' and ')}.`;
    return { key: area.key, label: area.label, add: add.slice(0, 3), need };
  });
}

/** The fewest sections to add, picked one at a time by how many areas each one settles. Empty when adding sections cannot help. */
export function recommendedSections(sections: CheckedSection[], chosen: string[]): string[] {
  const picked = [...chosen];
  for (;;) {
    const candidates = [...new Set(areaGaps(sections, picked).flatMap(gap => gap.add.map(item => item.name)))];
    if (!candidates.length) return necessary(sections, chosen, picked.slice(chosen.length));
    const left = (name: string) => areaGaps(sections, [...picked, name]).length;
    picked.push(candidates.reduce((best, name) => left(name) < left(best) ? name : best));
  }
}

/** Keeps only the additions that matter: drops any one whose removal leaves the areas no worse, and all of them when they settle nothing. */
function necessary(sections: CheckedSection[], chosen: string[], added: string[]): string[] {
  const open = (extra: string[]) => areaGaps(sections, [...chosen, ...extra]).length;
  if (open(added) >= open([])) return [];
  let kept = [...added];
  for (const name of added) {
    const without = kept.filter(item => item !== name);
    if (open(without) <= open(kept)) kept = without;
  }
  return kept;
}

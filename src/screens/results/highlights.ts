import type { V7Recommendation } from '../../services/v7Result';
import { recommendationCategory, type RecommendationCategory } from './categoryColors';
import { findSectionIndex } from '../../lib/sectionNavigation';

type CategorizedRecommendation = V7Recommendation & { category?: RecommendationCategory };

// Match the backend's verified quotes across whitespace and smart/straight quote differences.
export function verifiedQuoteRanges(text: string, quotes: string[]): { start: number; end: number }[] {
  const normalize = (value: string) => value.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ');
  let normalized = '';
  const starts: number[] = [];
  const ends: number[] = [];
  for (let i = 0; i < text.length;) {
    const char = text[i];
    const next = /\s/.test(char) ? i + (text.slice(i).match(/^\s+/)?.[0].length ?? 1) : i + 1;
    const clean = normalize(text.slice(i, next));
    for (let unit = 0; unit < clean.length; unit++) {
      normalized += clean[unit];
      starts.push(i);
      ends.push(next);
    }
    i = next;
  }
  const matches = quotes.flatMap(quote => {
    const needle = normalize(quote.trim());
    if (!needle) return [];
    const at = normalized.indexOf(needle);
    return at < 0 ? [] : [{ start: starts[at], end: ends[at + needle.length - 1] }];
  }).sort((a, b) => a.start - b.start);
  const ranges: { start: number; end: number }[] = [];
  for (const match of matches) if (!ranges.length || match.start >= ranges[ranges.length - 1].end) ranges.push(match);
  return ranges;
}
export function matchedRecommendations(sections: { name: string; text: string | null }[], recommendations: CategorizedRecommendation[]) {
  return recommendations.map(recommendation => {
    const sentence = recommendation.original_sentence;
    if (recommendation.section) {
      const index = findSectionIndex(sections.map(item => item.name), recommendation.section);
      return index < 0 ? recommendation : { ...recommendation, section: sections[index].name };
    }
    if (!sentence) return recommendation;
    const section = [recommendation.section_a, recommendation.section_b]
      .find(name => sections.find(item => item.name === name)?.text?.includes(sentence));
    return { ...recommendation, section: section ?? '' };
  });
}

/** The passages the manuscript marks for a section: only sentences a recommendation rewrites. A sentence to be added
 * changes no existing words, so nothing is marked for it (the sentence at the section's edge is usually about something
 * else); its card shows where it goes. */
export function recommendationRanges(section: { name: string; text: string | null }, recommendations: CategorizedRecommendation[]) {
  const text = section.text ?? '';
  const ranges: { start: number; end: number; id: string; pair: number; category?: RecommendationCategory }[] = [];
  for (const recommendation of recommendations) {
    const sentence = recommendation.kind === 'add' ? null : recommendation.original_sentence;
    if (!sentence || (recommendation.section && recommendation.section !== section.name)
      || (!recommendation.section && recommendation.section_a !== section.name && recommendation.section_b !== section.name)) continue;
    let start = text.indexOf(sentence);
    while (start >= 0 && ranges.some(range => start < range.end && start + sentence.length > range.start)) start = text.indexOf(sentence, start + 1);
    if (start >= 0) ranges.push({ start, end: start + sentence.length, id: recommendation.id ?? recommendation.recommendation_id, pair: recommendation.pair_order, category: recommendationCategory(recommendation.category) });
  }
  return ranges.sort((a, b) => a.start - b.start);
}

/** The disagreeing quotes to mark: only for a pair with a card that rewrites one of its sentences. A pair whose only
 * advice is a linking sentence would otherwise mark passages no card changes. */
export function quotedIssues<Pair extends { order: number; explanation?: { highlighted_inconsistencies?: { quote?: string | null; source?: string }[] } | null }>(
  pairs: Pair[], recommendations: { pair: number; kind?: string }[]) {
  const rewritten = new Set(recommendations.filter(rec => rec.kind !== 'add').map(rec => rec.pair));
  return pairs.filter(pair => rewritten.has(pair.order)).flatMap(pair => (pair.explanation?.highlighted_inconsistencies ?? [])
    .flatMap((item, index) => item.quote && item.source !== 'objective check' ? [{ id: `issue-${pair.order}-${index}`, text: item.quote }] : []));
}

// Where a sentence to be added belongs in the shown manuscript: next to the first or last sentence of its section,
// never on the section's heading.
import { edgeSentence, type Placement } from './sectionNavigation';
import { contentsRange } from './contentsPage';

const squash = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const KEY_LENGTH = 60;

/**
 * `paragraphs` are the shown paragraphs in reading order. Returns the one the new sentence goes before (placement
 * "start") or after ("end"), or -1 when the section's edge cannot be found among them.
 */
export function placementParagraph(paragraphs: string[], section: string, sectionText: string | null | undefined, placement: Placement, anchor?: string): number {
  // The report names the exact prose sentence when it can (`anchor_sentence`); older reports fall back to the section's edge sentence.
  const sentence = squash(anchor || edgeSentence(sectionText, placement, Number.MAX_SAFE_INTEGER));
  if (!sentence) return -1;
  // The first words of the opening sentence, or the last words of the closing one: a sentence can run over two paragraphs.
  const key = placement === 'start' ? sentence.slice(0, KEY_LENGTH) : sentence.slice(-KEY_LENGTH);
  const contents = contentsRange(paragraphs);
  // Contents lines are blanked, so neither a heading nor a sentence is found among them.
  const texts = paragraphs.map((text, index) => contents && index >= contents[0] && index <= contents[1] ? '' : squash(text));
  const name = squash(section);
  const heading = texts.findIndex(text => text === name || text.replace(/^(chapter)?[0-9ivx]+/, '') === name);
  const found = texts.findIndex((text, index) => index > heading && text.includes(key));
  if (found >= 0) return found;
  const anywhere = texts.findIndex(text => text.includes(key));
  if (anywhere >= 0) return anywhere;
  // A converted file can hold one sentence on several lines: search the lines joined together.
  return placementSpan(texts, sentence)?.[0] ?? -1;
}

/** The first and last paragraph a sentence covers, or null when it is not there. */
export function placementSpan(paragraphs: string[], sentence: string): [number, number] | null {
  const needle = squash(sentence);
  const texts = paragraphs.map(squash);
  const at = needle ? texts.join('').indexOf(needle) : -1;
  if (at < 0) return null;
  const holding = (offset: number) => { let end = 0; return texts.findIndex(text => (end += text.length) > offset); };
  return [holding(at), holding(at + needle.length - 1)];
}

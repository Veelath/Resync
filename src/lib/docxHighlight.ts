// Finds sentences inside a rendered Word document and wraps them in <mark>, even when a sentence is split across
// several formatting runs (bold, italic, links...). Matching ignores differences in whitespace only.

import { contentsRange } from './contentsPage';

export interface HighlightSpec {
  /** Unique id; the first mark of a sentence gets the DOM id `highlight-${id}`. */
  id: string;
  text: string;
  /** Inline colors for the mark. */
  background: string;
  border: string;
  /** Called when the highlight is clicked. */
  onClick?: (id: string) => void;
  title?: string;
}

interface Located { node: Text; offset: number }

// One paragraph: its text with runs of whitespace collapsed, and where each collapsed character came from.
function indexParagraph(paragraph: Element) {
  const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  const map: Located[] = [];
  let text = '';
  let lastWasSpace = true;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const value = node.nodeValue ?? '';
    for (let offset = 0; offset < value.length; offset++) {
      const isSpace = /\s/.test(value[offset]);
      if (isSpace && lastWasSpace) continue;
      text += isSpace ? ' ' : value[offset];
      map.push({ node, offset });
      lastWasSpace = isSpace;
    }
  }
  return { text, map };
}

const collapse = (value: string) => value.replace(/\s+/g, ' ').trim();

function wrap(located: Located[], spec: HighlightSpec, first: boolean) {
  // Group the matched characters by text node, then wrap each node's slice (last node first, so offsets stay valid).
  const slices: { node: Text; start: number; end: number }[] = [];
  for (const { node, offset } of located) {
    const last = slices[slices.length - 1];
    if (last && last.node === node) last.end = offset + 1;
    else slices.push({ node, start: offset, end: offset + 1 });
  }
  slices.reverse().forEach((slice, index) => {
    const range = document.createRange();
    range.setStart(slice.node, slice.start);
    range.setEnd(slice.node, slice.end);
    const mark = document.createElement('mark');
    mark.dataset.highlightFor = spec.id;
    mark.style.cssText = `background:${spec.background};border-bottom:2px solid ${spec.border};border-radius:2px;color:inherit;padding:0${spec.onClick ? ';cursor:pointer' : ''}`;
    if (spec.title) mark.title = spec.title;
    if (first && index === slices.length - 1) { mark.id = `highlight-${spec.id}`; mark.tabIndex = spec.onClick ? 0 : -1; if (spec.onClick) mark.setAttribute('role', 'button'); }
    if (spec.onClick) {
      mark.addEventListener('click', () => spec.onClick?.(spec.id));
      mark.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); spec.onClick?.(spec.id); } });
    }
    range.surroundContents(mark);
  });
}

const PLACE = 'placement';

/** Takes away the highlight made by markPlace. */
export function clearPlace(root: ParentNode): void {
  root.querySelectorAll(`mark[data-highlight-for="${PLACE}"]`).forEach(mark => {
    if ((mark as HTMLElement).dataset.inserted) { mark.remove(); return; }   // a suggested sentence shown in the paper is taken out again
    const parent = mark.parentNode;
    mark.replaceWith(...mark.childNodes);
    parent?.normalize();
  });
}

/**
 * Highlights the sentence of `paragraph` that a new sentence goes next to, and returns the first mark. A sentence that
 * runs on into another paragraph marks all of this one.
 */
export function markPlace(paragraph: Element, sentence: string, title: string): HTMLElement | null {
  const { text, map } = indexParagraph(paragraph);
  const needle = collapse(sentence);
  const at = text.indexOf(needle);
  let located = at < 0 ? map : map.slice(at, at + needle.length);
  if (at < 0) {   // the sentence starts or ends on this line
    for (let size = Math.min(text.length, needle.length); size >= 8; size--) {
      if (needle.startsWith(text.trimEnd().slice(-size))) { located = map.slice(text.trimEnd().length - size); break; }
      if (needle.endsWith(text.slice(0, size))) { located = map.slice(0, size); break; }
    }
  }
  if (!located.length) return null;
  try { wrap(located, { id: PLACE, text: sentence, background: '#fff2a8', border: '#e0a53c', title }, true); }
  catch { return null; }
  return paragraph.querySelector<HTMLElement>(`#highlight-${PLACE}`);
}

/**
 * Shows a suggested sentence inside the paper, where it should be added: right before `anchor` ("start") or right after it ("end").
 * Only the new sentence is highlighted; the student's own text is left as it is. Without the anchor, the sentence goes at the
 * start or the end of the paragraph. clearPlace takes it out again.
 */
export function markInsert(paragraph: Element, anchor: string, sentence: string, placement: 'start' | 'end', title: string): HTMLElement | null {
  const { text, map } = indexParagraph(paragraph);
  const needle = collapse(anchor);
  const at = needle ? text.indexOf(needle) : -1;
  const mark = document.createElement('mark');
  mark.dataset.highlightFor = PLACE;
  mark.dataset.inserted = 'true';
  mark.id = `highlight-${PLACE}`;
  mark.tabIndex = -1;
  mark.title = title;
  mark.className = 'suggested-insert';
  mark.style.cssText = 'background:#d1fae5;border-bottom:2px solid #059669;border-radius:3px;color:#064e3b;padding:1px 3px;margin:0 .3em;font-weight:600';
  mark.textContent = sentence.trim();
  const range = document.createRange();
  try {
    if (at >= 0 && map.length) {
      const edge = placement === 'start' ? map[at] : map[Math.min(at + needle.length, map.length) - 1];
      range.setStart(edge.node, placement === 'start' ? edge.offset : edge.offset + 1);
    } else {
      range.selectNodeContents(paragraph);
      range.collapse(placement === 'start');
    }
    range.collapse(true);
    range.insertNode(mark);   // spaced with a margin, not extra text, so taking it out leaves the paragraph exactly as it was
  } catch { return null; }
  return mark;
}

/** Highlights each sentence once and returns the ids that were found in the document. */
export function highlightSentences(root: HTMLElement, specs: HighlightSpec[]): Set<string> {
  const found = new Set<string>();
  const all = Array.from(root.querySelectorAll('p')).filter(paragraph => !paragraph.closest('mark, .docx-hidden-visual'));
  const contents = contentsRange(all.map(paragraph => paragraph.textContent ?? ''));
  const paragraphs = contents ? all.filter((_, index) => index < contents[0] || index > contents[1]) : all;
  const indexed = paragraphs.map(paragraph => ({ paragraph, ...indexParagraph(paragraph) }));
  const done = new Set<string>();

  for (const spec of specs) {
    const needle = collapse(spec.text);
    if (!needle || done.has(needle)) continue;
    for (const entry of indexed) {
      const at = entry.text.indexOf(needle);
      if (at < 0) continue;
      try { wrap(entry.map.slice(at, at + needle.length), spec, true); }
      catch {
        root.querySelectorAll('mark[data-highlight-for]').forEach(mark => {
          if ((mark as HTMLElement).dataset.highlightFor === spec.id) { const parent = mark.parentNode; mark.replaceWith(...mark.childNodes); parent?.normalize(); }
        });
        Object.assign(entry, indexParagraph(entry.paragraph)); break;
      }
      found.add(spec.id);
      done.add(needle);
      // wrapping split this paragraph's text nodes, so index it again before another sentence is searched in it
      Object.assign(entry, indexParagraph(entry.paragraph));
      break;
    }
  }
  return found;
}

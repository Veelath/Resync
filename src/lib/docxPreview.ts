import JSZip from 'jszip';

export const INITIAL_ELEMENTS = 150;
export const MAX_ELEMENTS = 8000;   // a 300-page thesis has about 3,500
export const canShowWordPreview = (file: File | null, failed: File | null) => file !== null && file !== failed;
export const nextBudget = (n: number) => Math.min(MAX_ELEMENTS, n * 2);

export function createPreviewGuard(_onTimeout: () => void) {
  let active = true;
  return {
    finish: () => { const wasActive = active; active = false; return wasActive; },
    cancel: () => { active = false; },
    isActive: () => active,
  };
}

export function previewAction(error: boolean, truncated: boolean, budget: number): 'show' | 'grow' | 'fail' {
  if (error) return 'fail';
  return truncated && budget < MAX_ELEMENTS ? 'grow' : 'show';
}

// XML is scanned in a worker; elements are never split, including tables.
export function trimDocument(xml: string, limit: number) {
  const body = /<w:body(?:\s[^>]*)?>/.exec(xml);
  const end = xml.lastIndexOf('</w:body>');
  if (!body || end < body.index) throw new Error('Invalid document body');
  const start = body.index + body[0].length;
  const content = xml.slice(start, end);
  const tags = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[^>]*\?>|<[^>]+>/g;
  let depth = 0, elementStart = 0, count = 0, chars = 0, cut = 0, section = '', truncated = false;
  for (const match of content.matchAll(tags)) {
    const tag = match[0], index = match.index;
    if (tag.startsWith('<!') || tag.startsWith('<?')) continue;
    const closing = tag.startsWith('</');
    const selfClosing = /\/\s*>$/.test(tag);
    if (!closing && depth === 0) elementStart = index;
    if (closing) depth--;
    else if (!selfClosing) depth++;
    if (depth < 0) throw new Error('Invalid document structure');
    if (depth === 0) {
      const element = content.slice(elementStart, index + tag.length);
      if (/^<w:sectPr(?:\s|>|\/)/.test(element)) { section = element; continue; }
      // Word also puts other things directly in the body (content controls such as an automatic table of contents,
      // bookmarks, tracked changes). They are measured and kept like paragraphs; refusing them hid the whole document.
      const textLength = [...element.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].reduce((n, m) => n + m[1].length, 0);
      if (truncated || count >= limit || chars + textLength > 60000 * (limit / INITIAL_ELEMENTS) || element.length > 300000 * (limit / INITIAL_ELEMENTS)) { truncated = true; continue; }
      chars += textLength; count++; cut = index + tag.length;
    }
  }
  if (depth !== 0 || (!count && truncated)) throw new Error('Document is too complex to preview');
  return { xml: xml.slice(0, start) + content.slice(0, cut) + section + xml.slice(end), truncated };
}

export async function preparePreview(zip: JSZip, xml: string, budget: number) {
  const trimmed = trimDocument(xml, budget);
  return { bytes: await archiveDocument(zip, trimmed.xml), truncated: trimmed.truncated };
}

// Every part of the file goes into the preview as it is, pictures included: the preview shows the uploaded document, so
// nothing in it is swapped for a stand-in, however large (a thesis with many screenshots passed the old 30 MB budget).
export async function archiveDocument(zip: JSZip, xml: string) {
  const copy = new JSZip();
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    if (name === 'word/document.xml') { copy.file(name, xml); continue; }
    // Passing the compressed entry avoids inflating unrelated parts or large images.
    copy.file(name, (entry as unknown as { _data: Uint8Array })._data);
  }
  return copy.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

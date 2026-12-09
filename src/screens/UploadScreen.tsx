import { notify } from '../lib/notify';
import { createRequestToken } from '../lib/requestToken';
import { useState, useEffect, useRef, Fragment, useMemo } from "react";
import type React from 'react';
import type { Screen, DisplayScan } from '../lib/appTypes';
import { B, BH, BL } from '../lib/brand';
import type { Session } from '@supabase/supabase-js';
import { executeManuscriptScan, ScanLimitError, getCreditBalance, getManuscriptOutline, downloadGoogleDoc, type ManuscriptOutline } from '../services/api';
import './upload-motion.css';
import './upload-flow.css';
import { UploadTour, uploadTourSeen } from './UploadTour';
import { previewParagraphs } from '../lib/previewParagraphs';
import { DocxPreview } from '../components/DocxPreview';
import { ProblemDialog } from './ProblemDialog';
import { keepManuscriptFile, tagManuscriptFile } from '../lib/manuscriptFile';
import { canShowWordPreview } from '../lib/docxPreview';
import { wordOutlineReady, googleOutlineReady } from '../lib/uploadReadiness';
import { chosenOutlineSections, chosenSections, enoughSections, offeredSections, selectionToSend, templateSelection } from '../lib/sectionSelection';

type UploadMode = "file" | "link";

const WORD_EXT_RE = /\.docx?$/i;
const WORD_MIME_TYPES = [
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];
import { isDocx, docxMessage } from '../lib/scanWait';
import { slimDocx } from '../lib/slimDocx';
import { looksLikeManuscript, looksLikeTemplate, MANUSCRIPT_AS_TEMPLATE_MESSAGE, MAX_TEMPLATE_BYTES, NOT_A_TEMPLATE_MESSAGE, TEMPLATE_TOO_LARGE_MESSAGE } from '../lib/templateCheck';
import { fileToData, readSavedTemplate, savedFile, SAVED_TEMPLATE_KEY, type SavedTemplate, type TemplateChapter } from '../lib/savedTemplate';
import { TemplateViewer } from './TemplateViewer';
import { isBoldLine, parseTemplateOutline } from '../lib/templateOutline';
import { isUnreadableDocument, paperProblemTitle } from '../lib/uploadProblem';
import { FIRST_SCAN_FREE_ENABLED } from '../lib/featureFlags';

const GOOGLE_READ_ERROR = "We could not open this Google document. Check the link and that sharing is set to 'Anyone with the link can view', then try again.";
const WORD_READ_ERROR = 'This file could not be read as a Word document. Check that it is a real .docx file, or paste your Google Docs link instead.';

const MAX_MANUSCRIPT_BYTES = 25 * 1024 * 1024;
const SLIM_TEMPLATE_BYTES = 1024 * 1024;   // a larger template is kept without its pictures, so it can be saved in this browser
const WORD_ACCEPT = ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const TEMPLATE_ACCEPT = ".doc,.docx," + WORD_MIME_TYPES.join(",") + ",.txt,text/plain";

// Word documents only (.doc / .docx): checks the extension and, when the browser reports one, the MIME type.
function isWordFile(file: File): boolean {
  if (!WORD_EXT_RE.test(file.name)) return false;
  return !file.type || WORD_MIME_TYPES.includes(file.type);
}

/** The chapters read from a template, and every line of it that can show whether it is a template at all. */
interface ParsedTemplate { chapters: TemplateChapter[]; lines: string[] }

async function parseDocxTemplate(file: File): Promise<ParsedTemplate> {
  const mammoth = await import('mammoth');
  const arrayBuffer = await file.arrayBuffer();
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer });

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const elements = Array.from(doc.body.children);

  const chapters: TemplateChapter[] = [];
  let chapterIndex = 0;

  for (const el of elements) {
    const tag = el.tagName.toLowerCase();
    const text = el.textContent?.trim() || '';
    if (!text) continue;

    const isParagraphHeader = tag === 'p' &&
      (text.toUpperCase().startsWith('CHAPTER') || /^\d+\.\s/.test(text));

    if (tag === 'h1' || isParagraphHeader) {
      chapterIndex = chapters.length;
      const cleanTitle = text.replace(/^["'\s]+|["',\s]+$/g, '').trim();
      chapters.push({ id: `c${chapterIndex + 1}`, title: cleanTitle || text, sections: [] });
    } else if ((tag === 'h2' || tag === 'h3') && chapters.length > 0) {
      const sanitized = text.replace(/^["'\s]+|["',\s]+$/g, '').trim();
      if (sanitized) chapters[chapters.length - 1].sections.push(sanitized);
    }
  }

  const lines = Array.from(doc.body.querySelectorAll('h1, h2, h3, h4, p, li'), element => element.textContent?.trim() ?? '');
  if (chapters.some(chapter => chapter.sections.length)) return { chapters, lines };
  // No sections under heading styles: the template may be an outline or table of contents typed as plain lines or a table.
  const line = (element: Element, text: string) => ({ text, bold: /^H[1-6]$/.test(element.tagName)
    || isBoldLine(text, Array.from(element.querySelectorAll('strong'), part => part.textContent ?? '').join('')) });
  const rows = elements.flatMap(element => /^(table|ul|ol)$/i.test(element.tagName)
    ? Array.from(element.querySelectorAll('tr, li'), row => line(row, row.tagName === 'TR' ? Array.from(row.children, cell => cell.textContent?.trim() ?? '').join('\t') : row.textContent ?? ''))
    : [line(element, element.textContent ?? '')]);
  const outline = parseTemplateOutline(rows);
  return { chapters: outline.length ? outline : chapters, lines };
}

async function parseTextTemplate(file: File): Promise<ParsedTemplate> {
  const headings = (await file.text())
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);
  return { chapters: headings.length > 0 ? [{ id: 'c1', title: 'Template headings', sections: headings }] : [], lines: headings };
}

function buildTemplateToc(chapters: TemplateChapter[]): string[] | undefined {
  // A template of chapter titles alone still says what the paper must contain; one or two stray titles do not.
  if (!chapters.some(chapter => chapter.sections.length) && chapters.length < 3) return undefined;
  // A chapter with no sections under it is a heading of the paper itself.
  const headings = chapters.flatMap(chapter => chapter.sections.length ? chapter.sections : [chapter.title]);
  return headings.some(heading => /^references|bibliography/i.test(heading))
    ? headings
    : [...headings, 'References'];
}

interface DocInfo {
  title: string;
  excerpt: string[];
  words: number;
  pages: number;
  looksStructured: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// A quick look inside a Word file for the confirm step: what it starts with, how long it is, whether it has headings.
async function readDocInfo(file: File): Promise<DocInfo | null> {
  try {
    const mammoth = await import('mammoth');
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    const paragraphs = value.split(/\n+/).map(line => line.trim()).filter(Boolean);
    if (!paragraphs.length) return null;
    const words = value.split(/\s+/).filter(Boolean).length;
    const first = paragraphs[0];
    const hasTitle = first.length <= 90 && !/[.!?]$/.test(first);
    const body = hasTitle ? paragraphs.slice(1) : paragraphs;
    const excerpt: string[] = [];
    let used = 0;
    for (const paragraph of body) {
      if (paragraph.length < 40 && excerpt.length === 0) continue;
      const clipped = paragraph.length > 420 ? `${paragraph.slice(0, 420).trimEnd()}…` : paragraph;
      excerpt.push(clipped);
      used += clipped.length;
      if (used > 1100 || excerpt.length >= 6) break;
    }
    const headingLike = paragraphs.filter(line => line.length <= 80 && /^(chapter\s+\w+|\d+(\.\d+)*\.?\s+[A-Z]|introduction|related (literature|studies)|review of|methodology|methods|results|discussion|conclusion|references)/i.test(line)).length;
    return { title: hasTitle ? first : "", excerpt, words, pages: Math.max(1, Math.ceil(words / 275)), looksStructured: headingLike >= 3 };
  } catch {
    return null;
  }
}

let lastScanError: string | null = null;
// Why the last scan attempt was refused. It belongs to step 3 only, so it never shows as a problem with the document on step 2.
let lastScanRunError: string | null = null;

export function UploadScreen({ onNavigate, onBack, session, onScanComplete, onScanStart, onScanStarted, onScanFailed, onScanRejected, scanBusy }: { onNavigate: (s: Screen) => void; onBack: () => void; session?: Session | null; onScanComplete?: (result: DisplayScan) => void; onScanStart?: (words: number | null) => void; onScanStarted?: (analysisRunId: string) => void; onScanFailed?: (error: unknown) => void; onScanRejected?: () => void; scanBusy?: boolean }) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [tourOpen, setTourOpen] = useState(() => !uploadTourSeen());
  const [mode, setMode] = useState<UploadMode>("file");
  const [drag, setDrag] = useState(false);
  const sourceToken = useRef(createRequestToken());
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedPreviewFile, setUploadedPreviewFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState("");
  const [checkedLink, setCheckedLink] = useState('');
  useEffect(() => { setCheckedLink(''); const timer = setTimeout(() => setCheckedLink(link.trim()), 300); return () => clearTimeout(timer); }, [link]);
  const [scanError, setScanError] = useState<string | null>(lastScanError);
  const [scanRunError, setScanRunError] = useState<string | null>(lastScanRunError);
  const clearScanRunError = () => { lastScanRunError = null; setScanRunError(null); };
  const [isScanning, setIsScanning] = useState(false);
  const scanningRef = useRef(false);

  const [customTemplateFile, setCustomTemplateFile] = useState<File | null>(null);
  const [templateParseError, setTemplateParseError] = useState<string | null>(null);
  const [templateDialog, setTemplateDialog] = useState<string | null>(null);
  const [templateLink, setTemplateLink] = useState("");
  const [templateLinkLoading, setTemplateLinkLoading] = useState(false);
  const customTemplateInputRef = useRef<HTMLInputElement>(null);

  const [templateChapters, setTemplateChapters] = useState<TemplateChapter[]>([]);
  const [editingSection, setEditingSection] = useState<{ cIdx: number; sIdx: number } | null>(null);
  const [newSectionText, setNewSectionText] = useState("");
  const [addingToChapter, setAddingToChapter] = useState<number | null>(null);
  // Selection mode for deleting several sections at once: the ticked sections, as "chapter:section" positions.
  const [pickMode, setPickMode] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  // Saved template state & notification
  const [savedTemplate, setSavedTemplate] = useState<SavedTemplate | null>(null);
  // Which template is open in the viewer: the one attached now, or the saved one.
  const [viewingTemplate, setViewingTemplate] = useState<'current' | 'saved' | null>(null);
  const [templateNotification, setTemplateNotification] = useState<string | null>(null);
  const templateToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const templateToc = buildTemplateToc(templateChapters);
  // The template's headings as one value, so the manuscript is checked again when they change.
  const templateKey = templateToc ? JSON.stringify(templateToc) : "";
  // The same File object between renders, so an open viewer does not redraw it.
  const savedTemplateFile = useMemo(() => savedFile(savedTemplate), [savedTemplate]);
  const savedOn = savedTemplate?.savedAt ? new Date(savedTemplate.savedAt).toLocaleDateString(undefined, { dateStyle: 'medium' }) : null;
  const savedSections = savedTemplate?.chapters.reduce((total, chapter) => total + chapter.sections.length, 0) ?? 0;
  const [docInfo, setDocInfo] = useState<DocInfo | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  const [firstScanFree, setFirstScanFree] = useState(false);

  // The sections the scan will compare, read by the backend so they match what the scan sees.
  const [outline, setOutline] = useState<ManuscriptOutline | null>(null);
  const [outlineLoading, setOutlineLoading] = useState(false);
  const [outlineError, setOutlineError] = useState<string | null>(null);
  // A document with no research-paper structure is not scanned (a school template can supply its own headings, so it is let through).
  // Which sections the scan reads: those the template keeps (Step 1). null = every section (no template, or it names too few).
  const offered = offeredSections(outline);
  const selectedSections = useMemo(() => templateSelection(templateChapters, outline), [templateChapters, outline]);
  const chosen = chosenSections(offered, selectedSections);
  const sectionsToSend = selectionToSend(offered, selectedSections);
  const enoughChosen = enoughSections(offered, selectedSections);
  const notAPaper = outline?.looks_like_paper === false && (isUnreadableDocument(outline.paper_problem) || !templateChapters.some(chapter => chapter.sections.length));
  // On the confirm step a problem is also shown as a pop-up, so it cannot be missed below the preview. Closing it keeps the message on the page.
  const [dismissedProblem, setDismissedProblem] = useState<string | null>(null);
  useEffect(() => { setDismissedProblem(null); }, [uploadedFile, link, mode, step]);   // a new document, or coming back to this step, shows its problem again
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [linkDraft, setLinkDraft] = useState("");
  useEffect(() => { setLinkDraft(link); }, [link, step]);

  // A Google Doc is downloaded as a Word file the moment a valid link is in, so a link then behaves exactly like an upload:
  // same preview, same sections, same scan, same highlighted report.
  const [linkFile, setLinkFile] = useState<File | null>(null);
  const [linkPreviewFile, setLinkPreviewFile] = useState<File | null>(null);
  const [linkState, setLinkState] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const [linkProblem, setLinkProblem] = useState<string | null>(null);
  const downloads = useRef(new Map<string, Promise<{ original: File; slim: File }>>());
  const googleLink = (url: string) => /^https?:\/\/docs\.google\.com\/document\/d\/[\w-]{10,}(?:[/?#]|$)/i.test(url);
  useEffect(() => {
    setLinkFile(null);
    setLinkPreviewFile(null);
    setLinkProblem(null);
    const url = link.trim();
    if (mode !== "link" || !session?.user || !url) { setLinkState("idle"); return; }
    if (!googleLink(url)) { setLinkState("failed"); setLinkProblem(GOOGLE_READ_ERROR); return; }
    let cancelled = false;
    const current = sourceToken.current.current();
    setLinkState("loading");
    const timer = setTimeout(() => {
      let request = downloads.current.get(url);
      if (!request) {
        request = downloadGoogleDoc(url).then(async original => ({ original, slim: await slimDocx(original) }));
        request.catch(() => downloads.current.delete(url));
        downloads.current.set(url, request);
      }
      request.then(({ original, slim }) => { if (!cancelled && current()) { setLinkPreviewFile(original); setLinkFile(slim); setLinkState("ready"); } })
        .catch(error => { if (!cancelled && current()) { setLinkState("failed"); setLinkProblem(error instanceof ScanLimitError ? error.message : GOOGLE_READ_ERROR); if (error instanceof ScanLimitError) setScanError(error.message); } });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  // The user's id, not the user object: coming back to the tab refreshes the session into a new object, and that must not reload the document.
  }, [mode, link, session?.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Whichever document is in play: the uploaded Word file, or the Google Doc downloaded as one.
  const activeFile = mode === "file" ? uploadedFile : linkFile;
  const previewFile = activeFile ? (mode === "file" ? uploadedPreviewFile : linkPreviewFile) : null;
  const [previewFailed, setPreviewFailed] = useState<File | null>(null);

  // Seconds spent waiting for the document, so a slow Google reply does not look like a frozen page.
  const [outlineSeconds, setOutlineSeconds] = useState(0);
  useEffect(() => {
    if (!outlineLoading && linkState !== "loading") { setOutlineSeconds(0); return; }
    const timer = setInterval(() => setOutlineSeconds(seconds => seconds + 1), 1000);
    return () => clearInterval(timer);
  }, [outlineLoading, linkState]);

  useEffect(() => {
    if (mode === "link" && linkState !== "ready") return;
    if (!activeFile && step !== 3) return;
    const source = activeFile ?? (mode === "link" ? link.trim() : null);
    if (!source) { setOutline(null); return; }
    let cancelled = false;
    const current = sourceToken.current.current();
    setOutlineLoading(true);
    setOutline(null);
    setOutlineError(null);
    getManuscriptOutline(activeFile ? { file: activeFile } : { docUrl: link.trim() }, templateKey ? JSON.parse(templateKey) as string[] : undefined)
      .then(result => { if (!cancelled && current()) setOutline(result); })
      .catch(error => { if (!cancelled && current()) { setOutline(null); setOutlineError(error instanceof ScanLimitError ? error.message : mode === "file" ? WORD_READ_ERROR : GOOGLE_READ_ERROR); if (error instanceof ScanLimitError) setScanError(error.message); } })
      .finally(() => { if (!cancelled && current()) setOutlineLoading(false); });
    return () => { cancelled = true; };
  }, [mode, activeFile, link, linkState, templateKey]);

  // Credits left, for the "credits after scan" line on the confirm step.
  useEffect(() => {
    if (!session?.user?.id) return;
    let cancelled = false;
    getCreditBalance(session.user.id).then(result => { if (!cancelled) { setCreditBalance(result.balance); setFirstScanFree(FIRST_SCAN_FREE_ENABLED && result.first_scan_free === true); } }).catch(() => { if (!cancelled) setCreditBalance(null); });
    return () => { cancelled = true; };
  }, [session?.user?.id]);

  // Read the chosen Word file once the person reaches the confirm step.
  useEffect(() => {
    if (step !== 3 || !activeFile) { setDocInfo(null); return; }
    let cancelled = false;
    setDocLoading(true);
    readDocInfo(activeFile).then(info => { if (!cancelled) { setDocInfo(info); setDocLoading(false); } });
    return () => { cancelled = true; };
  }, [step, activeFile]);

  // Check localStorage on mount / when returning to the template step
  useEffect(() => {
    try {
      setSavedTemplate(readSavedTemplate(localStorage));
    } catch {
      setSavedTemplate(null);
    }
  }, [step]);

  // Clean up notification timer on unmount
  useEffect(() => {
    return () => {
      if (templateToastTimerRef.current) {
        clearTimeout(templateToastTimerRef.current);
      }
    };
  }, []);

  function showTemplateToast(msg: string) {
    if (templateToastTimerRef.current) {
      clearTimeout(templateToastTimerRef.current);
    }
    setTemplateNotification(msg);
    templateToastTimerRef.current = setTimeout(() => {
      setTemplateNotification(null);
    }, 2000);
  }

  async function handleSaveTemplate() {
    if (!templateChapters.length) return;   // chapters alone are enough: an uploaded template often has chapters before any sections
    try {
      const existing = localStorage.getItem(SAVED_TEMPLATE_KEY);
      if (existing) {
        const confirmed = window.confirm("Overwrite saved template?");
        if (!confirmed) return;
      }
      const dataToSave: SavedTemplate = {
        chapters: templateChapters,
        checked: true,   // came from a file that passed looksLikeTemplate
        savedAt: new Date().toISOString(),
        // The file is kept too, so the student can look at it again.
        ...(customTemplateFile ? { fileName: customTemplateFile.name, fileData: await fileToData(customTemplateFile) } : {}),
      };
      localStorage.setItem(SAVED_TEMPLATE_KEY, JSON.stringify(dataToSave));
      setSavedTemplate(dataToSave);
      showTemplateToast("Template saved.");
    } catch (e) {
      console.error("Failed to save template to localStorage:", e);
      notify({ kind: 'error', title: "Couldn't save the template", message: 'Please try again.' });
    }
  }

  async function handleUseSavedTemplate() {
    try {
      const saved = readSavedTemplate(localStorage);
      if (!saved) throw new Error('Saved template missing or invalid');
      // A template saved before files were checked may be any document.
      const headings = saved.chapters.flatMap(chapter => [chapter.title, ...chapter.sections]);
      if (!saved.checked && !looksLikeTemplate(headings)) { rejectTemplate(NOT_A_TEMPLATE_MESSAGE); return; }
      // A paper saved as a template before papers were refused is refused now. The saved copy itself is left alone.
      const kept = savedFile(saved);
      if (kept) {
        const parsed = await (/\.txt$/i.test(kept.name) ? parseTextTemplate(kept) : parseDocxTemplate(kept)).catch(() => null);
        if (parsed && looksLikeManuscript(parsed.lines)) { rejectTemplate(MANUSCRIPT_AS_TEMPLATE_MESSAGE); return; }
      }
      setCustomTemplateFile(kept);
      setTemplateParseError(null);
      setTemplateChapters(saved.chapters);
      showTemplateToast("Saved template loaded.");
    } catch (e) {
      console.error("Failed to load saved template from localStorage:", e);
      notify({ kind: 'error', title: "Couldn't load the saved template", message: 'Please try again.' });
    }
  }

  function handleDeleteSavedTemplate() {
    if (!window.confirm("Delete your saved template? This cannot be undone.")) return;
    try {
      localStorage.removeItem(SAVED_TEMPLATE_KEY);
      setSavedTemplate(null);
      showTemplateToast("Saved template deleted.");
    } catch {
      notify({ kind: 'error', title: "Couldn't delete the saved template", message: 'Please try again.' });
    }
  }

  function handleRemoveAllSections() {
    // With an uploaded template the sections come from that file, so removing them removes the template too.
    const ok = window.confirm(customTemplateFile ? "Remove all sections and the uploaded template? This cannot be undone." : "Remove all sections from all chapters? This cannot be undone.");
    if (!ok) return;
    if (customTemplateFile) { handleResetTemplate(); showTemplateToast("Template and its sections removed."); return; }
    setTemplateChapters(prev => prev.map(ch => ({ ...ch, sections: [] })));
    showTemplateToast("All sections removed.");
  }

  /** Drops the template and says why, on the page and in a pop-up. */
  function rejectTemplate(message: string) {
    setCustomTemplateFile(null);
    setTemplateChapters([]);
    setTemplateParseError(message);
    setTemplateDialog(message);
    if (customTemplateInputRef.current) customTemplateInputRef.current.value = '';
  }

  async function handleTemplateFileChange(file: File) {
    setTemplateDialog(null);
    const isTextTemplate = /\.txt$/i.test(file.name);
    if (!isWordFile(file) && !isTextTemplate) {
      setCustomTemplateFile(null);
      setTemplateChapters([]);
      setTemplateParseError('Unsupported template file. Please upload a Word document (.docx) or a text file (.txt).');
      return;
    }
    if (file.size > MAX_TEMPLATE_BYTES) { rejectTemplate(TEMPLATE_TOO_LARGE_MESSAGE); return; }
    // Only the writing of a template is read, so pictures are not kept with a larger Word file.
    if (file.size > SLIM_TEMPLATE_BYTES && !isTextTemplate) file = await slimDocx(file, true);
    setCustomTemplateFile(file);
    setTemplateParseError(null);
    try {
      const parsed = isTextTemplate ? await parseTextTemplate(file) : await parseDocxTemplate(file);
      if (looksLikeManuscript(parsed.lines)) {
        rejectTemplate(MANUSCRIPT_AS_TEMPLATE_MESSAGE);
      } else if (!looksLikeTemplate(parsed.lines, isTextTemplate)) {
        rejectTemplate(NOT_A_TEMPLATE_MESSAGE);
      } else if (parsed.chapters.length === 0) {
        rejectTemplate('No headings found in the template. No template will be sent.');
      } else {
        setTemplateChapters(parsed.chapters);
      }
    } catch {
      rejectTemplate('Could not parse the template file. No template will be sent.');
    }
  }

  // A template shared as a Google Doc is downloaded as a Word file and then read like an uploaded one.
  async function handleTemplateLink() {
    const url = templateLink.trim();
    if (!url || templateLinkLoading) return;
    if (!googleLink(url)) { rejectTemplate("This doesn't look like a Google Docs link."); return; }
    setTemplateLinkLoading(true);
    try {
      const downloaded = await downloadGoogleDoc(url);
      const file = /\.docx$/i.test(downloaded.name) ? downloaded : new File([downloaded], `${downloaded.name}.docx`, { type: downloaded.type });
      await handleTemplateFileChange(file);
    } catch (error) {
      rejectTemplate(error instanceof ScanLimitError ? error.message : GOOGLE_READ_ERROR);
    } finally {
      setTemplateLinkLoading(false);
    }
  }

  function acceptManuscriptFile(file: File) {
    sourceToken.current.invalidate();
    const current = sourceToken.current.current();
    setUploadedPreviewFile(null);
    setUploadedFile(null);
    setOutline(null);
    setOutlineError(null);
    lastScanError = null; clearScanRunError();
    if (!isDocx(file.name)) {
      setUploadedFile(null);
      setScanError(docxMessage(file.name));
      return;
    }
    setScanError(null);
    // Pictures are taken out first (they are not read), so a Word file full of images is judged by its size without them.
    slimDocx(file).then(slim => {
      if (!current()) return;
      if (slim.size > MAX_MANUSCRIPT_BYTES) {
        setUploadedFile(null);
        setScanError("This file is larger than 25 MB even without its pictures. Please upload a smaller Word document.");
        return;
      }
      setUploadedPreviewFile(file);
      setUploadedFile(slim);
    }).catch(() => { if (current()) setScanError("We couldn't prepare this file. Try saving it again in Word and re-upload it."); });
  }

  function handleResetTemplate() {
    setTemplateChapters([]);
    setCustomTemplateFile(null);
    setTemplateParseError(null);
    if (customTemplateInputRef.current) customTemplateInputRef.current.value = '';
  }

  async function handleScan() {
    if (!enoughChosen) return;
    if (notAPaper || scanningRef.current || (mode === "file" ? !wordOutlineReady(outlineLoading, outlineError, !!outline) : !googleOutlineReady(linkState, outlineLoading, outlineError, !!outline))) return;
    if (!session?.user) { onNavigate("login"); return; }
    if (scanBusy) { setDismissedProblem(null); lastScanRunError = "A scan is already running. Wait for it to finish before starting another."; setScanRunError(lastScanRunError); return; }   // one scan at a time
    lastScanError = null; clearScanRunError();
    setScanError(null);
    clearScanRunError();
    setDismissedProblem(null);   // the same failure twice in a row must show its pop-up again
    scanningRef.current = true;
    setIsScanning(true);
    let navigatedToProcessing = false;
    try {
      if (mode === "file") {
        if (!uploadedFile) {
          throw new Error("Please select a manuscript file to upload.");
        }
        if (uploadedFile.size === 0) {
          throw new Error("The uploaded document appears to be empty or contains no extractable text.");
        }
        if (!isDocx(uploadedFile.name)) {
          throw new Error(docxMessage(uploadedFile.name));
        }
        if (uploadedFile.size > MAX_MANUSCRIPT_BYTES) {
          throw new Error("This file is larger than 25 MB. Please upload a smaller Word document.");
        }
      } else if (mode === "link") {
        if (!link.trim() || !link.includes("docs.google.com")) {
          throw new Error("Please provide a valid Google Docs link.");
        }
      }


      // A Google Doc that downloaded as Word is scanned like an upload; only if it could not be downloaded is the link read directly.
      const scanFile = mode === "file" ? uploadedFile : linkFile;
      // The report shows the document as uploaded (pictures and layout included), so the original is kept in memory for it.
      keepManuscriptFile(previewFile ?? scanFile);
      onScanStart?.(outline?.words ?? docInfo?.words ?? null);
      onNavigate("processing");
      await new Promise<void>(resolve => {
        const fallback = setTimeout(resolve, 100);
        requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(fallback); setTimeout(resolve, 0); }));
      });
      const result = await executeManuscriptScan({
        user_id: session.user.id,
        file: scanFile ?? undefined,
        doc_url: mode === "link" ? link : undefined,
        template_toc: templateToc,
        selected_sections: sectionsToSend,
        manuscript_title: scanFile ? scanFile.name.replace(/\.[^/.]+$/, '') : undefined,
      }, { onStarted: id => { tagManuscriptFile(id); onScanStarted?.(id); navigatedToProcessing = true; } });
      if (onScanComplete) onScanComplete({ ...result, template_toc: templateToc });
    } catch (e: any) {
      if (navigatedToProcessing) console.error(e);
      const errMsg = e?.message || "The scan could not be completed.";
      if (navigatedToProcessing) onScanFailed?.(e);
      else onScanRejected?.();
      lastScanRunError = navigatedToProcessing ? null : errMsg;
      setScanRunError(lastScanRunError);
      scanningRef.current = false;
      setIsScanning(false);

    }
  }

  function handleRemoveSection(cIdx: number, sIdx: number) {
    setTemplateChapters(prev => prev.map((ch, i) => i === cIdx ? { ...ch, sections: ch.sections.filter((_, si) => si !== sIdx) } : ch));
  }

  /** Delete a whole chapter (for example Findings or Conclusion) with its sections. */
  function handleRemoveChapter(cIdx: number) {
    const chapter = templateChapters[cIdx];
    if (!chapter || !window.confirm(`Remove "${chapter.title}" and its ${chapter.sections.length} ${chapter.sections.length === 1 ? "section" : "sections"} from the template?`)) return;
    setTemplateChapters(prev => prev.filter((_, i) => i !== cIdx));
    setPicked(new Set());
    showTemplateToast("Chapter removed.");
  }

  /** Delete every section ticked in selection mode. */
  function handleRemovePicked() {
    if (!picked.size) return;
    setTemplateChapters(prev => prev.map((ch, c) => ({ ...ch, sections: ch.sections.filter((_, s) => !picked.has(`${c}:${s}`)) })));
    showTemplateToast(`${picked.size} ${picked.size === 1 ? "section" : "sections"} removed.`);
    setPicked(new Set());
  }

  function togglePicked(key: string) {
    setPicked(prev => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  }

  function handleAddSectionSubmit(cIdx: number) {
    if (!newSectionText.trim()) { setAddingToChapter(null); return; }
    setTemplateChapters(prev => prev.map((ch, i) => i === cIdx ? { ...ch, sections: [...ch.sections, newSectionText.trim()] } : ch));
    setNewSectionText("");
    setAddingToChapter(null);
  }

  function handleUpdateSection(cIdx: number, sIdx: number, val: string) {
    setTemplateChapters(prev => prev.map((ch, i) => i === cIdx ? { ...ch, sections: ch.sections.map((s, si) => si === sIdx ? val : s) } : ch));
  }

  const stepMeta = [
    { n: 1, title: "1. Chapter Template (Optional)", sub: "Attach, edit or use saved headings" },
    { n: 2, title: "2. Upload Manuscript", sub: "Word file or Google Docs link" },
    { n: 3, title: "3. Confirm Document", sub: "Check it is the right file" },
    { n: 4, title: "4. Coherence Scan", sub: "Then review your report" },
  ];
  const stepName = ["Chapter Template", "Manuscript", "Confirm"][step - 1];
  const hasChapters = templateChapters.some(chapter => chapter.sections.length);
  const fileLabel = mode === "file" ? uploadedFile?.name ?? "" : linkFile?.name ?? link.replace(/^https?:\/\//, "");

  function removeSource() {
    sourceToken.current.invalidate();
    setUploadedFile(null); setUploadedPreviewFile(null); setLink(""); setLinkDraft(""); setLinkFile(null); setLinkPreviewFile(null);
    setOutline(null); setOutlineError(null); setOutlineLoading(false); setDocInfo(null);
    setLinkProblem(null); setLinkState("idle"); setScanError(null); lastScanError = null; clearScanRunError();
    if (fileInputRef.current) fileInputRef.current.value = "";
    setStep(2);
  }

  // Step 2 -> 3: make sure there is something to confirm.
  function continueToConfirm() {
    lastScanError = null;
    clearScanRunError();
    setDismissedProblem(null);   // every click shows its problem again as a pop-up
    if (mode === "file" && !uploadedFile) { setScanError("Please select a manuscript file to upload."); return; }
    if (mode === "link" && (!link.trim() || !link.includes("docs.google.com"))) { setScanError("Please provide a valid Google Docs link."); return; }
    if (!linkProblem && !outlineError) setScanError(null);
    setStep(3);
  }

  if (isScanning) return <div role="status">Sending your manuscript...</div>;

  return (
    <div className="uf upload-motion" style={{ ["--um-brand" as string]: B }}>
      <UploadTour open={tourOpen} onStepChange={setStep} onClose={() => setTourOpen(false)} />
      <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur-xl border-b border-[#e6e5f7]">
        <div className="w-full px-6 md:px-10 lg:px-16 h-16 flex items-center justify-between">
          <button onClick={() => step > 1 ? setStep((step - 1) as 1 | 2) : onBack()} className="flex items-center gap-1.5 text-sm text-[#5a5778] hover:text-[#0b0a2e] transition-colors font-semibold rounded-lg px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
            {step > 1 ? `Back to Step ${step - 1}` : "Back"}
          </button>
          <div className="flex items-center gap-2">
            <span className="uf-pill tabular-nums">Step {step} of 4: {stepName}</span>
          </div>
        </div>
      </nav>

      <div className="uf-wrap">
        {/* Four-step progress */}
        <div data-tour="progress" className="uf-card uf-stp" role="list">
          {stepMeta.map((meta, index) => {
            const state = meta.n === 4 ? "" : step === meta.n ? "is-on" : step > meta.n ? "is-done" : "";
            return (
              <Fragment key={meta.n}>
                {index > 0 && <div className={`uf-cn ${step > index ? "is-done" : ""}`} />}
                {meta.n === 4 ? (
                  <div className="uf-si" role="listitem" style={{ cursor: "default", opacity: 0.8 }}>
                    <span className="uf-sn">4</span>
                    <div><b>{meta.title}</b><span className="uf-st">{meta.sub}</span></div>
                  </div>
                ) : (
                  <button type="button" role="listitem" className={`uf-si ${state}`} aria-label={`Go to Step ${meta.n}: ${meta.title.slice(3)}`} aria-current={step === meta.n ? "step" : undefined}
                    onClick={() => { if (meta.n < 3 || fileLabel) setStep(meta.n as 1 | 2 | 3); }}>
                    <span className="uf-sn">
                      {step > meta.n ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="w-3.5 h-3.5" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg> : meta.n}
                    </span>
                    <div><b>{meta.title}</b><span className="uf-st">{meta.sub}</span></div>
                  </button>
                )}
              </Fragment>
            );
          })}
        </div>

        {step === 1 && (
          <div key="step1" className="um-panel flex flex-col gap-[22px]">
            {templateDialog && <ProblemDialog title="We could not use this template" message={templateDialog} actionLabel="Choose another file"
              onAction={() => { setTemplateDialog(null); customTemplateInputRef.current?.click(); }} onClose={() => setTemplateDialog(null)} />}
            <div className="uf-head">
              <div>
                <div className="uf-eb">Step 1 · Chapter template (optional)</div>
                <h1 className="uf-h1">Optional chapter template</h1>
                <p className="uf-sub">Attach, edit or load a saved template to check that your manuscript follows your school's headings, or skip this step.</p>
              </div>
              <div className="uf-actions">
                {templateNotification && (
                  <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5 animate-fade-in">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3 h-3 text-emerald-600"><polyline points="20 6 9 17 4 12" /></svg>
                    {templateNotification}
                  </span>
                )}
                <button type="button" onClick={handleSaveTemplate} disabled={!templateChapters.length} className="uf-btn is-ghost is-sm">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z" /><polyline points="17 21 17 13 7 13 7 21" /><polyline points="7 3 7 8 15 8" /></svg>
                  Save template
                </button>
                <button type="button" onClick={handleUseSavedTemplate} disabled={!savedTemplate} title={!savedTemplate ? "No saved template yet. Save one first." : undefined} className="uf-btn is-ghost is-sm">Use saved template</button>
                <button type="button" onClick={() => { setPickMode(on => !on); setPicked(new Set()); }} disabled={!hasChapters} aria-pressed={pickMode} className="uf-btn is-ghost is-sm">
                  {pickMode ? "Done selecting" : "Select sections"}
                </button>
                {pickMode && <button type="button" onClick={handleRemovePicked} disabled={!picked.size} className="uf-btn is-ghost is-danger is-sm">Delete selected ({picked.size})</button>}
                <button type="button" onClick={handleRemoveAllSections} disabled={!hasChapters && !customTemplateFile} className="uf-btn is-ghost is-danger is-sm">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>
                  Remove all sections
                </button>
                <button type="button" onClick={() => { handleResetTemplate(); showTemplateToast("Template cleared."); }} disabled={!templateChapters.length && !customTemplateFile && !templateParseError} className="uf-btn is-ghost is-sm">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5"><path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
                  Clear
                </button>
              </div>
            </div>

            <div className="uf-grid">
              <div className="uf-col">
                {pickMode && (
                  <div role="status" className="sticky top-2 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm shadow-sm">
                    <span className="font-semibold text-[#0b0f3d]">{picked.size ? `${picked.size} ${picked.size === 1 ? "section" : "sections"} selected` : "Tick the sections you want to delete"}</span>
                    <span className="flex gap-2">
                      <button type="button" onClick={handleRemovePicked} disabled={!picked.size} className="uf-btn is-ghost is-danger is-sm">Delete selected ({picked.size})</button>
                      <button type="button" onClick={() => { setPickMode(false); setPicked(new Set()); }} className="uf-btn is-ghost is-sm">Cancel</button>
                    </span>
                  </div>
                )}
                {templateChapters.map((ch, cIdx) => (
                  <div key={ch.id} className="p-5 rounded-2xl border border-gray-200 bg-white shadow-sm hover:border-gray-300 transition-all">
                    {/* Chapter header */}
                    <div className="flex items-center justify-between mb-3.5">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold text-white shrink-0" style={{ background: B }}>
                          {cIdx + 1}
                        </span>
                        <h3 className="text-sm font-bold text-gray-900">{ch.title}</h3>
                      </div>
                      <div className="flex items-center gap-2">
                        {ch.sections.length > 0 && !pickMode && (
                          <button type="button" onClick={() => { setPickMode(true); setPicked(new Set()); }} className="text-[11px] font-semibold text-gray-500 hover:text-blue-600 underline-offset-2 hover:underline">Select several</button>
                        )}
                        {pickMode && ch.sections.length > 0 && (
                          <button type="button" className="text-[11px] font-semibold text-gray-500 hover:text-blue-600 underline-offset-2 hover:underline"
                            onClick={() => setPicked(prev => { const next = new Set(prev); const all = ch.sections.every((_, sIdx) => next.has(`${cIdx}:${sIdx}`)); ch.sections.forEach((_, sIdx) => (all ? next.delete(`${cIdx}:${sIdx}`) : next.add(`${cIdx}:${sIdx}`))); return next; })}>
                            {ch.sections.every((_, sIdx) => picked.has(`${cIdx}:${sIdx}`)) ? "Unselect all" : "Select all"}
                          </button>
                        )}
                        <span className="text-[11px] font-medium text-gray-400 mono">
                          {ch.sections.length} sections
                        </span>
                        <button type="button" onClick={() => handleRemoveChapter(cIdx)} className="text-gray-400 hover:text-red-500 transition-colors" title="Delete this chapter" aria-label={`Delete chapter ${ch.title}`}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>
                        </button>
                      </div>
                    </div>

                    {/* Section pills / editable chips */}
                    <div className="flex flex-wrap gap-2 mb-3">
                      {ch.sections.map((sec, sIdx) => {
                        const isEditing = editingSection?.cIdx === cIdx && editingSection?.sIdx === sIdx;
                        return (
                          <div
                            key={sIdx}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium bg-gray-50/80 border-gray-200 text-gray-800 transition-colors hover:bg-gray-100/80"
                          >
                            {pickMode && <input type="checkbox" checked={picked.has(`${cIdx}:${sIdx}`)} onChange={() => togglePicked(`${cIdx}:${sIdx}`)} aria-label={`Select ${sec}`} />}
                            {isEditing ? (
                              <input
                                autoFocus
                                value={sec}
                                onChange={e => handleUpdateSection(cIdx, sIdx, e.target.value)}
                                onBlur={() => setEditingSection(null)}
                                onKeyDown={e => { if (e.key === "Enter") setEditingSection(null); }}
                                className="bg-white border border-blue-400 rounded px-1.5 py-0.5 text-xs outline-none min-w-[120px]"
                              />
                            ) : (
                              <span
                                onClick={() => setEditingSection({ cIdx, sIdx })}
                                className="cursor-pointer hover:underline"
                                title="Click to edit heading"
                              >
                                {sec}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveSection(cIdx, sIdx)}
                              className="text-gray-400 hover:text-red-500 transition-colors ml-0.5"
                              title="Remove section"
                            >
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3 h-3"><path d="M18 6L6 18M6 6l12 12" /></svg>
                            </button>
                          </div>
                        );
                      })}

                      {/* Add section button / inline form */}
                      {addingToChapter === cIdx ? (
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            autoFocus
                            placeholder="Section heading name…"
                            value={newSectionText}
                            onChange={e => setNewSectionText(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === "Enter") handleAddSectionSubmit(cIdx);
                              if (e.key === "Escape") setAddingToChapter(null);
                            }}
                            className="h-8 px-2.5 rounded-xl border border-blue-400 text-xs text-gray-800 placeholder:text-gray-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddSectionSubmit(cIdx)}
                            className="h-8 px-2.5 rounded-xl text-xs font-bold text-white"
                            style={{ background: B }}
                          >
                            Add
                          </button>
                          <button
                            type="button"
                            onClick={() => setAddingToChapter(null)}
                            className="h-8 px-2 rounded-xl text-xs font-semibold text-gray-400 hover:text-gray-600 flex items-center justify-center"
                            aria-label="Cancel adding section"
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3.5 h-3.5"><path d="M18 6L6 18M6 6l12 12" /></svg>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => { setAddingToChapter(cIdx); setNewSectionText(""); }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-dashed border-gray-300 text-xs font-semibold text-gray-500 hover:border-blue-400 hover:text-blue-600 transition-colors"
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3.5 h-3.5"><path d="M12 5v14M5 12h14" /></svg>
                          Add section
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <div data-tour="template" className="uf-card" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <span className="uf-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5" aria-hidden="true"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><path d="M14 2v6h6M9 13h6M9 17h4" /></svg></span>
                    <div>
                      <b style={{ fontSize: 15.5 }}>Have an institutional Word template?</b>
                      <div style={{ fontSize: 13, color: "#6b6890" }}>Resync checks that your manuscript follows its headings.</div>
                    </div>
                  </div>
                  <button type="button" className={`uf-dz ${customTemplateFile ? "has-file" : ""}`} onClick={() => customTemplateInputRef.current?.click()} style={{ font: "inherit", color: "inherit" }}>
                    <span className="uf-up um-float"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-6 h-6" aria-hidden="true"><path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg></span>
                    <b style={{ fontSize: 16 }}>{customTemplateFile ? customTemplateFile.name : "Attach your school's template"}</b>
                    <span style={{ fontSize: 13.5, color: "#6b6890" }}>{customTemplateFile ? "Click to replace this file" : "Syllabus or format document · .docx or .txt · max 5 MB"}</span>
                  </button>
                  {templateParseError && <p style={{ margin: 0, fontSize: 12.5, color: "#b7791f" }}>{templateParseError}</p>}
                  <input ref={customTemplateInputRef} type="file" accept={TEMPLATE_ACCEPT} className="hidden"
                    onChange={e => { const f = e.target.files?.[0]; if (f) handleTemplateFileChange(f); e.target.value = ""; }} />
                  <form onSubmit={e => { e.preventDefault(); void handleTemplateLink(); }} style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                    <input type="url" aria-label="Template Google Docs link" value={templateLink} onChange={e => setTemplateLink(e.target.value)} placeholder="Or paste your template's Google Docs link"
                      className="h-11 min-w-[220px] flex-1 rounded-xl border border-[#dad8f2] bg-white px-3 text-sm text-[#0b0a2e] placeholder:text-[#8b89a6] focus-visible:outline-2 focus-visible:outline-[#2b25c8]" />
                    <button type="submit" disabled={!templateLink.trim() || templateLinkLoading} className="uf-btn is-ghost is-sm">{templateLinkLoading ? "Opening…" : "Use link"}</button>
                  </form>
                  {customTemplateFile && templateChapters.length > 0 && <button type="button" onClick={() => setViewingTemplate('current')} className="uf-btn is-ghost is-sm" style={{ alignSelf: "flex-start" }}>View uploaded template</button>}
                </div>

                {savedTemplate && <section aria-label="Your saved template" className="uf-card" style={{ padding: 22, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="uf-eb is-muted">Your saved template</div>
                    <b style={{ display: "block", fontSize: 15.5, overflowWrap: "anywhere" }}>{savedTemplate.fileName ?? "Saved headings"}</b>
                    <span style={{ fontSize: 13, color: "#6b6890" }}>{savedOn ? `Saved ${savedOn} · ` : ""}{savedTemplate.chapters.length} {savedTemplate.chapters.length === 1 ? "chapter" : "chapters"} · {savedSections} {savedSections === 1 ? "section" : "sections"} · kept in this browser</span>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    <button type="button" onClick={() => setViewingTemplate('saved')} className="uf-btn is-ghost is-sm">View</button>
                    <button type="button" onClick={handleUseSavedTemplate} className="uf-btn is-ghost is-sm">Use this template</button>
                    <button type="button" onClick={handleDeleteSavedTemplate} className="uf-btn is-ghost is-danger is-sm">Delete</button>
                  </div>
                </section>}
                {viewingTemplate === 'current' && customTemplateFile && <TemplateViewer name={customTemplateFile.name} detail="The template attached to this scan"
                  file={customTemplateFile} onClose={() => setViewingTemplate(null)} />}
                {viewingTemplate === 'saved' && savedTemplate && <TemplateViewer name={savedTemplate.fileName ?? "Saved template"} detail={savedOn ? `Saved ${savedOn} in this browser` : "Saved in this browser"}
                  file={savedTemplateFile} onClose={() => setViewingTemplate(null)} />}

                <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
                  <button type="button" onClick={() => { handleResetTemplate(); setStep(2); }} className="uf-btn is-ghost is-lg" style={{ padding: "0 26px" }}>Skip, use detected headings</button>
                  <button type="button" onClick={() => setStep(2)} className="uf-btn is-lg is-grow um-cta" style={{ minWidth: 220 }}>
                    Continue to upload manuscript
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="w-4 h-4" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                  </button>
                </div>
              </div>

              <div className="uf-col um-stagger">
                <div className="uf-card" style={{ padding: 22 }}>
                  <div className="uf-eb is-muted">Scan configuration</div>
                  <div style={{ fontSize: 19, fontWeight: 800, margin: "8px 0 6px" }}>Template summary</div>
                  <div className="uf-rows">
                    <div className="uf-row"><span>Template</span><b style={{ color: "#2b25c8" }}>{hasChapters ? "Custom" : "Auto-detect"}</b></div>
                    <div className="uf-row"><span>Chapters</span><b>{templateChapters.length} {templateChapters.length === 1 ? "chapter" : "chapters"}</b></div>
                    <div className="uf-row"><span>Total sections</span><b>{templateToc?.length ?? 0} headings</b></div>
                    <div className="uf-row"><span>Scan preview</span><b style={{ color: "#0b9f6e" }}>Free</b></div>
                  </div>
                </div>
                <div className="uf-tip">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5 shrink-0" aria-hidden="true"><path d="M9 18h6M10 22h4M12 2a7 7 0 00-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0012 2z" /></svg>
                  <div>
                    <b>Template tip</b>
                    {hasChapters ? "Click a heading pill to rename it. Your manuscript must have most of these headings to be scanned." : "No template selected. Resync will detect sections from your manuscript."}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div key="step2" className="um-panel flex flex-col gap-[22px]">
            <div>
              <div className="uf-eb">Step 2 · Manuscript intake</div>
              <h1 className="uf-h1">Upload manuscript</h1>
              <p className="uf-sub">Upload a Word document or add a Google Docs link. If you added a template in Step 1, Resync checks that your manuscript follows it. The score is worked out the same way with or without one.</p>
            </div>

            <div className="uf-grid">
              <div className="uf-col" style={{ gap: 14 }}>
                <div data-tour="source" className="uf-col" style={{ gap: 14 }}>
                  <div className="uf-eb is-muted">Manuscript source</div>
                  <div className="uf-src">
                    {([
                      ["file", "Upload Word file", ".docx · max 25 MB", "M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8"],
                      ["link", "Google Docs", "Shared view link", "M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"],
                    ] as [UploadMode, string, string, string][]).map(([m, label, sub, icon]) => (
                      <button key={m} type="button" aria-pressed={mode === m} className={`uf-sc ${mode === m ? "is-on" : ""}`}
                        onClick={() => { setMode(m); lastScanError = null; setScanError(null); }}>
                        <span className="uf-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5" aria-hidden="true"><path d={icon} /></svg></span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <b>{label}</b>
                          <div style={{ fontSize: 12, color: "#6b6890" }}>{sub}</div>
                        </div>
                        <i className="uf-rd" />
                      </button>
                    ))}
                  </div>

                  {mode === "file" ? (
                    <div role="button" tabIndex={0} aria-label="Choose your Word manuscript"
                      onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
                      onDrop={e => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) acceptManuscriptFile(f); }}
                      onClick={() => fileInputRef.current?.click()}
                      onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInputRef.current?.click(); } }}
                      className={`uf-dz um-drop ${drag ? "is-drag" : ""} ${uploadedFile ? "has-file" : ""}`}>
                      <input ref={fileInputRef} type="file" accept={WORD_ACCEPT} className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) acceptManuscriptFile(f); e.target.value = ""; }} />
                      {uploadedFile ? (
                        <>
                          <span className="uf-up"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-6 h-6" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg></span>
                          <b style={{ fontSize: 16 }}>{uploadedFile.name}</b>
                          <span style={{ fontSize: 13, color: "#6b6890" }}>{formatBytes(uploadedFile.size)} · click to replace this file</span>
                        </>
                      ) : (
                        <>
                          <span className="uf-up um-float"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-6 h-6" aria-hidden="true"><path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg></span>
                          <b style={{ fontSize: 16 }}>Drop your .docx file here</b>
                          <span style={{ fontSize: 13, color: "#6b6890" }}>or click to browse from device · max 25 MB</span>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="uf-card" style={{ minHeight: 190, display: "flex", flexDirection: "column", justifyContent: "center", gap: 14, padding: "20px 26px" }}>
                      <label className="uf-fld">
                        <span className="uf-lab">Google Docs link</span>
                        <span className="uf-inp">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4" aria-hidden="true"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71" /></svg>
                          <input type="url" value={link} onChange={e => { setLink(e.target.value); setOutline(null); setOutlineError(null); lastScanError = null; setScanError(null); }} placeholder="https://docs.google.com/document/d/…" />
                        </span>
                        {checkedLink && <span role={googleLink(checkedLink) ? 'status' : 'alert'} style={{ color: googleLink(checkedLink) ? '#087f5b' : '#b42318', fontSize: 13 }}>{googleLink(checkedLink) ? 'Link looks good' : "This doesn't look like a Google Docs link"}</span>}
                      </label>
                      <div style={{ display: "flex", gap: 10, fontSize: 13, color: "#6b6890", alignItems: "flex-start" }}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="#2b25c8" strokeWidth="2" className="w-4 h-4 shrink-0" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>
                        Set sharing to “Anyone with the link can view” so Resync can read it.
                      </div>
                    </div>
                  )}
                </div>

                <div data-tour="run" className="uf-col" style={{ gap: 12 }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "stretch" }}>
                    {(mode === "file" ? uploadedFile : link) && <button type="button" aria-label={mode === "file" ? "Cancel and remove this file" : "Cancel and remove this link"} onClick={removeSource} className="uf-btn is-ghost is-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700">Cancel</button>}
                    <button type="button" onClick={continueToConfirm} className="uf-btn is-lg um-cta" style={{ flex: 1 }}>
                      Continue to confirm document
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="w-4 h-4" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                    </button>
                  </div>
                  {step === 2 && scanError && scanError !== dismissedProblem && (() => {
                    const noFile = /select a manuscript file/i.test(scanError);
                    return <ProblemDialog title={noFile ? "Choose a file first" : mode === "link" ? "Check your Google Docs link" : "We could not use this document"} message={scanError}
                      actionLabel={noFile ? "Choose a file" : "OK"}
                      onAction={() => { setDismissedProblem(scanError); if (noFile) fileInputRef.current?.click(); }} onClose={() => setDismissedProblem(scanError)} />;
                  })()}
                </div>
              </div>

              <div className="uf-col um-stagger" style={{ gap: 12 }}>
                <div className="uf-prep">
                  <div className="uf-eb">Scan preparation</div>
                  <div>Clear chapter headings help Resync check cross-chapter coherence.</div>
                </div>
                {[
                  ["1", "Chapter template (optional)", "In Step 1, attach, edit or load saved headings. You can skip to use detected headings."],
                  ["2", "Upload manuscript", ".docx under 25 MB, or a Google Docs link set to “Anyone with the link can view”."],
                  ["3", "Confirm your document", "Check the file name and preview, then run the scan. The preview is free; unlocking the full report costs 1 credit."],
                ].map(([n, title, body]) => {
                  // The highlight follows the person: step 1 is done once they are here, step 2 is current until a file or link is added, then step 3.
                  const current = (mode === "file" ? !!uploadedFile : !!link.trim()) ? 3 : 2;
                  const state = Number(n) < current ? "is-done" : Number(n) === current ? "is-on" : "";
                  return <div key={n} className={`uf-card uf-side-step ${state}`} aria-current={state === "is-on" ? "step" : undefined}><span className="uf-n">{state === "is-done" ? "✓" : n}</span><div><b>{title}</b><p>{body}</p></div></div>;
                })}
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div key="step3" className="um-panel flex flex-col gap-5">
            <div className="uf-head">
              <div>
                <div className="uf-eb">Step 3 · Confirm document</div>
                <h1 className="uf-h1">Is this the right document?</h1>
              </div>
              <div className="uf-toggle" role="group" aria-label="Manuscript source">
                <button type="button" className={mode === "file" ? "is-on" : ""} onClick={() => { setMode("file"); if (!uploadedFile) setStep(2); }} aria-pressed={mode === "file"}>Word file</button>
                <button type="button" className={mode === "link" ? "is-on" : ""} onClick={() => { setMode("link"); if (!link.trim()) setStep(2); }} aria-pressed={mode === "link"}>Google Docs link</button>
              </div>
            </div>

            <div className="uf-grid is-wide">
              <div className="uf-col" style={{ gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div className="uf-eb is-muted">{mode === "file" ? "Your paper" : "Your Google Doc"}</div>
                </div>

                  <div className="uf-paper" style={canShowWordPreview(previewFile, previewFailed) && !(sectionsToSend && outline) ? { height: "auto", minHeight: 320, padding: 10, overflow: "clip" } : { height: "auto", minHeight: 260, maxHeight: "calc(100vh - 260px)", overflow: "auto" }} role={canShowWordPreview(previewFile, previewFailed) && !(sectionsToSend && outline) ? undefined : "region"} tabIndex={canShowWordPreview(previewFile, previewFailed) && !(sectionsToSend && outline) ? undefined : 0} aria-label={canShowWordPreview(previewFile, previewFailed) && !(sectionsToSend && outline) ? undefined : "Simplified document preview"}>
                    {sectionsToSend && outline ? (
                      <div data-testid="selected-sections-preview">
                        <b>Preview of the {chosen.length === 1 ? "section" : "sections"} you chose</b>
                        {chosenOutlineSections<ManuscriptOutline["sections"][number]>(outline.sections, offered, selectedSections).map((section, index) => (
                          <div key={`${section.name}-${index}`}>
                            <h3 style={{ textTransform: "capitalize" }}>{section.label || section.name}</h3>
                            {previewParagraphs(section.excerpt ?? []).map((paragraph, at) => <p key={at}>{paragraph}</p>)}
                          </div>
                        ))}
                      </div>
                    ) : canShowWordPreview(previewFile, previewFailed) && previewFile ? (
                      <DocxPreview file={previewFile} onFailed={() => setPreviewFailed(previewFile)} />
                    ) : linkState === "loading" || outlineLoading ? (
                      <div className="uf-loading" role="status" aria-live="polite">
                        <span className="uf-spinner" aria-hidden="true" />
                        <b>{mode === "link" ? "Opening your Google Doc" : "Reading your document"}</b>
                        <span className="uf-loading-step">
                          {outlineSeconds < 4 ? "Connecting…" : outlineSeconds < 10 ? "Fetching your manuscript…" : "Preparing your pages. Long papers take a little longer."}
                        </span>
                        <span className="uf-skeleton" aria-hidden="true"><i style={{ width: "92%" }} /><i style={{ width: "78%" }} /><i style={{ width: "86%" }} /><i style={{ width: "54%" }} /></span>
                      </div>
                    ) : mode === "link" && linkState === "failed" ? (
                      <p style={{ color: "#8f1d36", fontWeight: 600 }}>{linkProblem ?? GOOGLE_READ_ERROR}</p>
                    ) : outline ? (
                      <>
                        <b>Simplified preview</b>
                        {outline.title && <h3>{outline.title}</h3>}
                        {previewParagraphs(outline.excerpt).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                      </>
                    ) : docInfo ? (
                      <>
                        <b>Simplified preview</b>
                        {docInfo.title && <h3>{docInfo.title}</h3>}
                        {previewParagraphs(docInfo.excerpt).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                      </>
                    ) : (
                      <p style={{ color: "#514d72" }}><b>Simplified preview</b><br />{outlineError ?? "We could not read a preview of this document, but it can still be scanned. Check the name on the right."}</p>
                    )}
                  </div>
              </div>

              <div className="uf-col uf-col-offset uf-side-compact">
                <div className="uf-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    <span className="uf-ic" style={{ width: 44, height: 44, borderRadius: 12, flex: "none" }}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-7 h-7" aria-hidden="true"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M16 13H8M16 17H8" /></svg>
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <b style={{ fontSize: 16.5, wordBreak: "break-word" }}>{fileLabel || "No document chosen"}</b>
                      <div style={{ fontSize: 11.5, color: "#6b6890", fontFamily: "ui-monospace, monospace" }}>
                        {activeFile ? `${mode === "link" ? "Google Doc · " : ""}${formatBytes(activeFile.size)}${(outline?.words ?? docInfo?.words) ? ` · ~${(outline?.words ?? docInfo?.words ?? 0).toLocaleString("en-US")} words` : ""}` : mode === "link" ? "Google Docs link" : ""}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" aria-label={mode === "file" ? "Cancel and remove this file" : "Cancel and remove this link"} onClick={removeSource} className="uf-btn is-ghost is-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700" style={{ flex: 1 }}>Cancel</button>
                  {mode === "file" ? (
                    <>
                      <button type="button" className="uf-btn is-ghost is-sm" style={{ flex: 1 }} disabled={isScanning} onClick={() => replaceInputRef.current?.click()}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-4 h-4" aria-hidden="true"><path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
                        Replace file
                      </button>
                      <input ref={replaceInputRef} type="file" accept={WORD_ACCEPT} className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) acceptManuscriptFile(f); e.target.value = ""; }} />
                    </>
                  ) : (
                    <div className="uf-fld">
                      <span className="uf-lab">Edit the link</span>
                      <span className="uf-inp">
                        <input type="url" aria-label="Google Docs link" value={linkDraft} onChange={e => setLinkDraft(e.target.value)} placeholder="https://docs.google.com/document/d/…" />
                      </span>
                      <button type="button" className="uf-btn is-ghost is-sm" disabled={isScanning || !linkDraft.trim() || linkDraft.trim() === link.trim()}
                        onClick={() => {
                          if (!linkDraft.includes("docs.google.com")) { setScanError("Please provide a valid Google Docs link."); return; }
                          setScanError(null); setOutline(null); setOutlineError(null); setLink(linkDraft.trim());
                        }}>Update link</button>
                    </div>
                  )}
                  </div>
                </div>

                <div className="uf-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div className="uf-eb is-muted">Sections to scan</div>
                    {outline && <span className="uf-pill" data-testid="sections-count">{chosen.length} of {offered.length} {offered.length === 1 ? "section" : "sections"}</span>}
                  </div>
                  {outlineLoading ? (
                    <p style={{ margin: 0, fontSize: 13.5, color: "#6b6890" }}>Finding the sections the scan will compare…</p>
                  ) : outline ? (
                    <>
                      <p style={{ margin: 0, fontSize: 13, color: "#4d4a78" }}>
                        {sectionsToSend ? "These come from your template. Only they are previewed, scanned and reported." : hasChapters ? "Your template names too few sections of this paper, so every section is scanned." : "No template, so every section is scanned. To scan only some sections, keep just those in the template."}
                      </p>
                      <ol className="uf-outline" role="list" aria-label="Sections to scan">
                        {chosen.map((name, index) => (
                          <li key={`${name}-${index}`}><span className="uf-outline-n">{index + 1}</span><span className="uf-outline-name">{name}</span></li>
                        ))}
                      </ol>
                      <button type="button" className="uf-btn is-ghost is-sm" disabled={isScanning} style={{ alignSelf: "flex-start" }} onClick={() => setStep(1)}>Change in the template</button>
                      {!enoughChosen && <p role="alert" style={{ margin: 0, fontSize: 12.5, color: "#8f1d36", fontWeight: 600 }}>At least two sections are needed. A score is how well sections agree with each other.</p>}
                      {outline.structure !== "headings" && (
                        <p style={{ margin: 0, fontSize: 12.5, color: "#8a5a12" }}>
                          {outline.structure === "split" ? "No headings found, so the scan will read it in equal parts." : "Headings were found by their shape, not their name."}
                        </p>
                      )}
                    </>
                  ) : (
                    <p style={{ margin: 0, fontSize: 13.5, color: "#6b6890" }}>{mode === "link" && outlineError ? outlineError : "The sections will be found when the scan starts."}</p>
                  )}
                </div>

                <div className="uf-card" style={{ padding: 16 }}>
                  <div className="uf-eb is-muted">Scan summary</div>
                  <div className="uf-rows" style={{ borderTop: 0, marginTop: 4 }}>
                    <div className="uf-row"><span>Sections scanned</span><b data-testid="summary-sections">{offered.length ? (sectionsToSend ? `${chosen.length} of ${offered.length}` : "All") : "Auto-detect"}</b></div>
                    <div className="uf-row"><span>Chapter template</span><b style={{ color: "#2b25c8" }}>{hasChapters ? "Custom" : "Auto-detect"}</b></div>
                    <div className="uf-row"><span>Scan preview</span><b style={{ color: "#0b9f6e" }}>Free</b></div>
                    <div className="uf-row"><span>Full report unlock</span><b>{firstScanFree ? "Free (your first scan)" : "1 credit"}</b></div>
                    <div className="uf-row"><span>Your credits</span><b>{creditBalance ?? "—"}</b></div>
                  </div>
                </div>
              </div>
            </div>

            {(() => {
              const problem = scanRunError ?? scanError ?? (notAPaper ? outline?.paper_problem ?? null : null) ?? ((mode === "file" ? outlineError : linkProblem || outlineError) || null);
              if (!problem || problem === dismissedProblem) return null;
              const title = scanRunError ? "The scan could not start" : scanError ? "We could not use this document" : notAPaper ? paperProblemTitle(problem) : "We could not read this document";
              // A refused scan attempt is retried from this step, so its button only closes the pop-up; a problem with the document goes back to step 2.
              const refused = problem === scanRunError;
              return <ProblemDialog title={title} message={problem} actionLabel={refused ? "OK" : "Choose a different document"}
                onAction={() => { setDismissedProblem(problem); if (!refused) setStep(2); }} onClose={() => setDismissedProblem(problem)} />;
            })()}
            <div className="uf-actionbar">
              <button type="button" onClick={() => setStep(2)} disabled={isScanning} className="uf-btn is-ghost is-lg" style={{ padding: "0 26px" }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-4 h-4" aria-hidden="true"><path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
                Choose a different document
              </button>
              <button type="button" onClick={handleScan} disabled={isScanning || notAPaper || !enoughChosen || (mode === "file" ? !uploadedFile || !wordOutlineReady(outlineLoading, outlineError, !!outline) : !link.trim() || !googleOutlineReady(linkState, outlineLoading, outlineError, !!outline))} className="uf-btn is-lg is-grow um-cta">
                {isScanning ? "Scanning manuscript…" : "Yes, run coherence scan"}
                {!isScanning && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="w-4 h-4" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

import { notify } from '../../lib/notify';
import { tableTexts, quotesTable } from '../../lib/tableContent';
﻿import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type { Screen } from '../../lib/appTypes';
import { withoutNeighbours, type V7ScanResponse } from '../../services/v7Result';
import { reviewUnfinished } from './reviewComplete';
import { discardScan, getCreditBalance, getScanResult, unlockScan } from '../../services/api';
import { forgetOpenReport, rememberOpenReport } from '../../lib/openReport';
import { dropManuscriptFile, keepManuscriptFile, loadManuscriptFile, manuscriptFileFor, tagManuscriptFile } from '../../lib/manuscriptFile';
import { sameDocument } from '../../lib/sameDocument';
import { TextManuscript } from './TextManuscript';
import { DocxManuscript, type DocxManuscriptHandle } from './DocxManuscript';
import type { HighlightSpec } from '../../lib/docxHighlight';
import { SAMPLE_PAPERS, sampleById, type Citation } from '../../data/sampleReport';
import { ResultsHeader } from './ResultsHeader';
import { BackToTop } from '../../components/AppPrimitives';
import { ResultsScorePanel } from './ResultsScorePanel';
import { PairAnalysisTab } from './PairAnalysisTab';
import { TraceDrawer } from './TraceDrawer';
import { breakdownFor, inScore, ledgerOf } from './ledger';
import { LeaveNotice } from './LeaveNotice';
import { reportFileName, reportPdfBlob } from '../../lib/reportPdf';
import { PdfPreview } from './PdfPreview';
import { readDocxStructure } from '../../lib/docxStructure';
import { CitationsTab } from './CitationsTab';
import { FixSummary } from './FixSummary';
import { hasNoScore } from './traceability';
import { ManuscriptSections, ManuscriptViewer } from './ManuscriptViewer';
import { citationAccess, citationHasNoLink, citationLinkRange, citationContains, citationText, usableTitle } from './helpers';
import { edgeSentence, findSectionIndex, isProseParagraph, isWithheldSection, type Placement } from '../../lib/sectionNavigation';
import { matchedRecommendations, quotedIssues, recommendationRanges } from './highlights';
import { placementParagraph, placementSpan } from '../../lib/placement';
import { contentsRange, contentsSections } from '../../lib/contentsPage';
import { clearPlace, markInsert, markPlace } from '../../lib/docxHighlight';
import { ResultsCheckout } from './ResultsCheckout';
import { recommendationCategory, type RecommendationCategory } from './categoryColors';
import { RecommendationsList, inconsistencyTone, isRateLimited, levelOf, missingLinkWithoutAdvice, severityTones } from './RecommendationsList';
import { usablePair } from './recommendationPresentation';
import { plainText } from './helpers';
import { registerReport } from '../../lib/revisionLabels';

import './report-design.css';
import { FIRST_SCAN_FREE_ENABLED } from '../../lib/featureFlags';

type Tab = 'recommendations' | 'pairs' | 'citations';

export function ResultsScreen({ onNavigate, onBack, scan, isSample, onScanUpdated }: { onNavigate: (screen: Screen, asSample?: boolean, resultId?: string) => void; onBack: () => void; scan?: V7ScanResponse | null; isSample?: boolean; onScanUpdated?: (scan: V7ScanResponse) => void }) {
  const [currentScan, setCurrentScan] = useState(scan);
  const manuscriptScroll = useRef<HTMLDivElement>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashedTarget = useRef<HTMLElement | null>(null);
  const [sampleId, setSampleId] = useState(() => sampleById(new URLSearchParams(window.location.search).get('paper')).id);
  const shownScan = isSample ? sampleById(sampleId).result : currentScan;
  const result = useMemo(() => shownScan ? withoutNeighbours(shownScan) : shownScan, [shownScan]);   // an old saved report never shows neighbour pairs
  const isGoogleDoc = /^https?:\/\/docs\.google\.com\//i.test(result?.doc_url ?? '');
  const locked = !isSample && result?.access?.unlocked === false;
  // Remembered in this browser only, so a rescan can keep the problems whose sentences were not edited (lib/revisionLabels.ts).
  useEffect(() => { if (result && !isSample && !locked) registerReport(result.user_id, result); }, [result, isSample, locked]);
  const [balance, setBalance] = useState<number | null>(null);
  const [buyCredits, setBuyCredits] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const unlockPending = useRef(false);
  const unlockedId = useRef<string | null>(null);
  const [unlockError, setUnlockError] = useState('');
  const [unlockedToast, setUnlockedToast] = useState(false);
  const unlockNotice = useRef<string>('No credit was used.');
  const [placementMessage, setPlacementMessage] = useState('');
  // Leaving a real report: it is not kept, so the student is told first and can download the PDF.
  const [leaveAction, setLeaveAction] = useState<(() => void) | null>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!isSample && result?.analysis_run_id) rememberOpenReport(result.analysis_run_id);
  }, [isSample, result?.analysis_run_id]);
  useEffect(() => {
    if (isSample) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isSample]);
  useEffect(() => setCurrentScan(scan), [scan]);
  useEffect(() => () => { if (flashTimer.current) clearTimeout(flashTimer.current); }, []);
  useEffect(() => {
    if (!locked || !result?.user_id) return;
    getCreditBalance(result.user_id).then(value => setBalance(value.balance)).catch(() => setBalance(null));
  }, [locked, result?.user_id]);
  const [activeTab, setActiveTab] = useState<Tab>('recommendations');
  // The manuscript is always shown in the Resync standard format (the scanned text, section by section), so highlights land on the
  // exact sentence whatever the Word file's tables and layout. Only a report without scanned text falls back to drawing the file.
  // The detailed traceability view: undefined = closed, null = the whole score, a number = one pair.
  const [traceFor, setTraceFor] = useState<number | null | undefined>(undefined);
  const [revealId, setRevealId] = useState<string | null>(null);
  // The finding that is open in the side panel (its pair's order), or null when the whole list shows.
  const [selectedOrder, setSelectedOrder] = useState<number | null>(null);
  const [citationFilter, setCitationFilter] = useState<Citation['status'] | null>(null);
  // The manuscript as the student uploaded it (Word file, or the Google Doc downloaded as Word), kept in this tab's memory only.
  // If it is not there (a refresh, an older .doc, a link that could not be downloaded) or cannot be drawn, the stored text view is used.
  const docxView = useRef<DocxManuscriptHandle>(null);
  // The PDF is shown in a preview first; it is downloaded only from there.
  const [pdfPreview, setPdfPreview] = useState<{ url: string | null; name: string } | null>(null);
  const closePdfPreview = () => setPdfPreview(previous => { if (previous?.url) URL.revokeObjectURL(previous.url); return null; });
  // A view that could not be drawn is remembered for that report and lock state only: what fails while the report is
  // locked (finding where the free part ends) must be tried again once it is unlocked.
  const viewKey = `${result?.analysis_run_id}|${locked}`;
  const [docxFailedIn, setDocxFailedIn] = useState('');
  const [docxLinked, setDocxLinked] = useState<Set<string> | null>(null);
  const [textFailedIn, setTextFailedIn] = useState('');
  const docxFailed = docxFailedIn === viewKey;
  const textFailed = textFailedIn === viewKey;
  const [storedFile, setStoredFile] = useState<File | null>(null);
  // The sample report shows its manuscript the same way a real report does: the Word file it was scanned from, with its highlights.
  const [sampleFile, setSampleFile] = useState<File | null>(null);
  useEffect(() => {
    setSampleFile(null);
    if (!isSample) return;
    let cancelled = false;
    fetch(`/samples/${sampleId}.docx`).then(response => response.ok ? response.blob() : Promise.reject(new Error('missing')))
      .then(blob => { if (!cancelled) setSampleFile(new File([blob], `${sampleId}.docx`)); })
      .catch(() => { if (!cancelled) setSampleFile(null); });
    return () => { cancelled = true; };
  }, [isSample, sampleId]);
  // After a refresh the file is no longer in memory: it comes back from this browser's own storage, so the report still shows the exact copy.
  useEffect(() => {
    setStoredFile(null);
    if (isSample || !result?.analysis_run_id || manuscriptFileFor(result.analysis_run_id)) return;
    let cancelled = false;
    void loadManuscriptFile(result.analysis_run_id).then(file => { if (!cancelled) setStoredFile(file); });
    return () => { cancelled = true; };
  }, [isSample, result?.analysis_run_id]);
  const [attachProblem, setAttachProblem] = useState('');
  // The student can hand the scanned file back, for example after opening the report in a new tab.
  async function attachDocument(file: File) {
    setAttachProblem('');
    try {
      const { value } = await (await import('mammoth')).extractRawText({ arrayBuffer: await file.arrayBuffer() });
      if (!sameDocument(value, result?.manuscript_sections ?? [])) { setAttachProblem('This is not the manuscript this report was made from. Choose the file you scanned.'); return; }
    } catch { setAttachProblem('This file could not be opened. Choose the Word file you scanned.'); return; }
    setDocxFailedIn(''); setTextFailedIn(''); setStoredFile(file);
    keepManuscriptFile(file);
    if (result?.analysis_run_id) tagManuscriptFile(result.analysis_run_id);
  }
  const ownFile = isSample ? sampleFile : manuscriptFileFor(result?.analysis_run_id) ?? storedFile;
  const isDocx = !!ownFile && /\.docx$/i.test(ownFile.name);
  // The text fallback is reserved for an unsafe locked-heading match.
  const wantsWord = !result?.manuscript_sections?.length;   // no scanned text (an old report): only the file can be shown
  const wordFile = wantsWord && isDocx && !docxFailed ? ownFile : null;
  const textFile = wantsWord && isDocx && docxFailed && !textFailed ? ownFile : null;
  const docxFile = wordFile ?? textFile;
  useEffect(() => { setDocxLinked(null); }, [viewKey]);
  if (!result) return null;

  const unfinished = locked && reviewUnfinished(result.ai_synthesis?.review_status);
  // Nothing to reveal: no recommendation, section or citation is waiting behind the lock, so there is nothing to pay for. A report with
  // no recommendations still hides the rest of the manuscript and the citation checks, so it can be unlocked like any other.
  const lockedCounts = result.access?.locked_counts;
  const emptyReport = locked && !unfinished && (result.recommendations?.length ?? 0) === 0 && (lockedCounts?.recommendations ?? 0) === 0
    && (lockedCounts?.sections ?? 0) === 0 && (lockedCounts?.citations ?? 0) === 0;
  const firstFree = FIRST_SCAN_FREE_ENABLED && !isSample && (result as { access?: { first_free?: boolean } }).access?.first_free === true;
  useEffect(() => {
    if (firstFree && locked && !unfinished && !emptyReport && !unlockPending.current && unlockedId.current !== result.analysis_run_id) void handleUnlock();
  }, [firstFree, locked, unfinished, result.analysis_run_id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Credits are used automatically: a student who has credits sees the full report at once (1 credit is deducted, and the server
  // never charges twice for the same report). With no credits left, the buy-credits window opens by itself, once per report.
  // A provisional report (AI review unfinished) or one with nothing to unlock is never charged.
  const promptedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!locked || firstFree || unfinished || emptyReport || balance == null || unlockPending.current) return;
    if (balance >= (result.access?.unlock_cost ?? 1)) {
      if (unlockedId.current !== result.analysis_run_id) void handleUnlock();
    } else if (promptedFor.current !== result.analysis_run_id && unlockedId.current !== result.analysis_run_id) {   // not after spending the last credit on this report
      promptedFor.current = result.analysis_run_id;
      setBuyCredits(true);
    }
  }, [locked, firstFree, unfinished, emptyReport, balance, result.analysis_run_id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleUnlock() {
    if (!result || !locked || unfinished || unlockPending.current) return;
    if (balance === 0 && !firstFree && unlockedId.current !== result.analysis_run_id) { setBuyCredits(true); return; }
    unlockPending.current = true;
    setUnlocking(true);
    setUnlockError('');
    try {
      if (unlockedId.current !== result.analysis_run_id) {
        const response = await unlockScan(result.analysis_run_id);
        unlockedId.current = result.analysis_run_id;
        setBalance(response.credits_remaining);
        unlockNotice.current = !response.charged ? 'No credit was used.' : response.credits_remaining == null ? '1 credit used.' : `1 credit used. You have ${response.credits_remaining} credits left.`;
      }
      const full = await getScanResult(result.analysis_run_id);
      if (full.result_version !== 'v7') throw new Error('The full report is not ready. Refresh and try again.');
      setCurrentScan(full as V7ScanResponse);
      onScanUpdated?.(full as V7ScanResponse);
      notify({ kind: 'success', title: 'Full report unlocked', message: unlockNotice.current });
      setUnlockedToast(true);
      window.setTimeout(() => setUnlockedToast(false), 4000);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unlock failed. Try again.';
      setUnlockError(message);
      if (/not enough credits/i.test(message)) setBalance(0);
    } finally { unlockPending.current = false; setUnlocking(false); }
  }

  // What the full report adds, naming only what is really behind the lock ("0 more suggestions" said nothing useful).
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const lockedSummary = 'The full report adds ' + [
    lockedCounts?.recommendations ? plural(lockedCounts.recommendations, 'more suggestion', 'more suggestions') : '',
    lockedCounts?.sections ? plural(lockedCounts.sections, 'section of your paper', 'sections of your paper') : '',
    lockedCounts?.citations ? plural(lockedCounts.citations, 'citation check', 'citation checks') : '',
  ].filter(Boolean).join(', ');
  const unlockControl = unfinished ? <div className="space-y-2"><p className="text-sm text-[#4b5563]">The AI review did not finish, so this score is provisional. Scan again to retry.</p><button type="button" onClick={() => onNavigate('upload')} className="w-full rounded-xl bg-[#1a1fcc] px-4 py-3 text-sm font-bold text-white">Scan again</button></div> : emptyReport ? <p className="text-sm text-[#4b5563]">This report has nothing more to show, so there is nothing to pay for. Your score and the breakdown on this page are the full result.</p> : <div className="space-y-2">
    <button type="button" onClick={handleUnlock} disabled={unlocking} className="w-full rounded-xl bg-[#1a1fcc] px-4 py-3 text-sm font-bold text-white hover:bg-[#1115a5] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1fcc]">
      {unlocking ? 'Unlocking…' : firstFree ? 'Open your free report' : balance === 0 ? 'Buy credits' : 'Unlock full report (1 credit)'}
    </button>
    <p className="text-center text-xs text-[#4b5563]">{balance == null ? 'Checking credit balance' : `You have ${balance} ${balance === 1 ? 'credit' : 'credits'}`}</p>
    {unlockError && <p role="alert" className="text-sm text-[#9f1239]">{unlockError} {balance === 0 ? 'Buy credits to continue.' : 'Try again.'}</p>}
  </div>;

  const displayTitle = isSample ? sampleById(sampleId).result.manuscript_title : usableTitle(result.manuscript_title)
    || (isGoogleDoc ? 'Google Docs manuscript' : result.doc_url.split(/[\\/]/).pop()?.replace(/\.(docx|pdf|doc)$/i, '')) || 'Document Coherence Scan';
  // A report saved while the contents page was still read as sections: advice drawn from those lines is not shown.
  const fromContents = contentsSections(result.manuscript_sections ?? []);
  const matched = matchedRecommendations(result.manuscript_sections ?? [], result.recommendations)
    .filter(rec => ![rec.section, rec.section_a, rec.section_b].some(name => !!name && fromContents.has(name)));
  const tableCells = tableTexts(result.manuscript_sections ?? []);
  const recommendations = matched.filter(rec => plainText(rec.recommended_revision).trim() && !quotesTable(rec.original_sentence, tableCells)).slice(0, locked ? 2 : undefined).map(rec => ({ id: rec.id ?? rec.recommendation_id, section: rec.section ?? rec.section_b, quote: rec.original_sentence, issue: rec.issue, kind: rec.kind, foundBy: rec.found_by, placement: rec.placement, pair: rec.pair_order, pairLabel: `${rec.section_a} → ${rec.section_b}`, evidence: rec.passages?.find(item => item.role === 'evidence' && item.text) as { section: string; text: string } | undefined, anchor: rec.kind === 'add' ? rec.anchor_sentence || edgeSentence(result.manuscript_sections?.find(section => section.name === (rec.section ?? rec.section_b))?.text, rec.placement === 'start' ? 'start' : 'end') || undefined : undefined, revision: rec.recommended_revision, category: recommendationCategory((rec as typeof rec & { category?: RecommendationCategory }).category) }));
  // Pairs with a real issue (a severity above None); reports saved before severity existed count the pairs with advice.
  const hasAdvice = (order: number) => recommendations.some(rec => rec.pair === order);
  const visiblePairs = result.manuscript_flow.filter(pair => usablePair(pair, result.manuscript_sections));
  const counted = visiblePairs.filter(pair => inScore(ledgerOf(result) ?? undefined, pair.order));   // "To fix" counts what the score counts
  const issueCount = counted.filter(pair => pair.scores.overall_coherence != null && hasAdvice(pair.order) && levelOf(pair, true) !== null).length
    + counted.filter(pair => missingLinkWithoutAdvice(pair, hasAdvice(pair.order))).length;   // missing links with no sentence count too
  const breakdown = breakdownFor(result);   // reports with one Overall Score carry no category scores; this only says which pairings lost points
  const lockedOrders = locked ? new Set<number>(recommendations.map(rec => rec.pair)) : undefined;
  const linkedIds = docxFile
    ? new Set<string>(recommendations.filter(rec => rec.kind !== 'add' ? (locked ? docxLinked?.has(`${rec.pair}-${rec.id}`) : !!rec.quote) : false).map(rec => `${rec.pair}:${rec.id}`))
    : new Set<string>(result.manuscript_sections?.flatMap(section => recommendationRanges(section, matched).map(range => `${range.pair}:${range.id}`)));
  // Colors follow the pair's grade, so a highlight in the paper matches the card that explains it. Ids match the text view: highlight-<pair>-<id>.
  const docxHighlights: HighlightSpec[] = docxFile ? [
    ...recommendations.flatMap(rec => {
      const pair = result.manuscript_flow.find(entry => entry.order === rec.pair);
      const tone = severityTones[(pair?.severity && pair.severity !== 'None' ? pair.severity : 'Moderate') as keyof typeof severityTones];
      const id = `${rec.pair}-${rec.id}`;
      return rec.kind !== 'add' && rec.quote ? [{ id, text: rec.quote, ...tone, title: 'Click to see why this was flagged', onClick: () => focusLinked('recommendation', rec.id, rec.pair) }] : [];
    }),
    // Only a pair with a rewrite card is highlighted: every mark in the paper belongs to advice about those words.
    ...quotedIssues(result.manuscript_flow, recommendations).map(item => ({ ...item, ...inconsistencyTone, title: 'Part of an inconsistency between sections' })),
  ] : [];
  const rateLimited = isRateLimited(result.ai_synthesis?.review_status);

  function scrollToTarget(target: HTMLElement | null, flash = 1600) {
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    const scroller = target?.closest<HTMLElement>('.results-scroll');
    if (target && scroller && window.matchMedia('(min-width: 1024px)').matches) {
      scroller.scrollTo({ top: scroller.scrollTop + target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - (scroller.clientHeight - target.clientHeight) / 2, behavior });
    } else target?.scrollIntoView({ block: 'center', behavior });
    target?.focus({ preventScroll: true });
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashedTarget.current?.classList.remove('result-focus');
    if (target) void target.offsetWidth;
    target?.classList.add('result-focus');
    flashedTarget.current = target;
    flashTimer.current = setTimeout(() => target?.classList.remove('result-focus'), flash);
  }

  async function focusLinked(kind: 'recommendation' | 'highlight', id: string, pair?: number) {
    if (kind === 'recommendation') {
      setActiveTab('recommendations'); setRevealId(id);
      const found = recommendations.find(item => item.id === id && (pair === undefined || item.pair === pair));
      if (found) setSelectedOrder(found.pair);
    }
    const order = pair ?? recommendations.find(item => item.id === id)?.pair;
    if (kind === 'highlight' && docxFile && !locked) {   // pages of a long file are drawn in turns: load until the passage is there
      while (!document.getElementById(`highlight-${order}-${id}`) && await docxView.current?.loadNext()) { /* load until found */ }
    }
    requestAnimationFrame(() => {
      const target = kind === 'highlight' ? (manuscriptScroll.current?.querySelector<HTMLElement>(`[id="highlight-${order}-${CSS.escape(id)}"]`) ?? (docxFile ? manuscriptScroll.current?.querySelector<HTMLElement>(`mark[data-highlight-for$="-${CSS.escape(id)}"]`) : null)) : document.querySelector<HTMLElement>(`[aria-label="Analysis panel"] [data-pair-order="${order}"] [id="recommendation-${CSS.escape(id)}"]`);
      if (target) scrollToTarget(target);
      else if (kind === 'highlight') {
        const item = recommendations.find(rec => rec.id === id && rec.pair === order);
        if (item?.section) void showPlacement(item.section, item.placement ?? 'start');
      }
    });
  }

  // The highlight of the open finding gets a ring in the Word view.
  useEffect(() => {
    const ids = new Set(recommendations.filter(item => item.pair === selectedOrder).map(item => `${item.pair}-${item.id}`));
    document.querySelectorAll<HTMLElement>('.docx-host mark[data-highlight-for]').forEach(mark => {
      if (selectedOrder != null && ids.has(mark.dataset.highlightFor ?? '')) mark.dataset.selected = 'true'; else delete mark.dataset.selected;
    });
  });

  // Choosing a finding opens it and takes the reader to the matching spot in the paper.
  function selectFinding(order: number) {
    setActiveTab('recommendations');
    setSelectedOrder(order);
    const first = recommendations.find(item => item.pair === order);
    if (!first) return;
    if (linkedIds.has(`${first.pair}:${first.id}`)) focusLinked('highlight', first.id, first.pair);
    else if (first.kind === 'add' && first.section && first.placement) showPlacement(first.section, first.placement, first.revision);
    else if (first.section) showPlacement(first.section, 'start');
  }

  // The paragraph a new sentence goes beside, loading more pages of a long file until it is drawn.
  async function placementElement(section: string, placement: Placement, anchor?: string) {
    const sectionText = result?.manuscript_sections?.[findSectionIndex((result?.manuscript_sections ?? []).map(item => item.name), section)]?.text;
    for (;;) {
      const paragraphs = [...(manuscriptScroll.current?.querySelectorAll<HTMLElement>(docxFile ? '.docx-host p, .docx-host h1, .docx-host h2, .docx-host h3, .docx-host h4, .docx-host li' : '[data-section-index] p, [data-section-index] li, [data-section-index] h2, [data-section-index] td, [data-section-index] th') ?? [])]
        .filter(element => !element.closest('.docx-hidden-visual'));
      const at = placementParagraph(paragraphs.map(element => element.textContent ?? ''), section, sectionText, placement, anchor);
      if (at >= 0) {
        // A quoted sentence may run over the next lines too: they are marked with it.
        const span = anchor ? placementSpan(paragraphs.slice(at, at + 8).map(element => element.textContent ?? ''), anchor) : null;
        return paragraphs.slice(at, at + (span?.[0] === 0 ? span[1] + 1 : 1));
      }
      if (!(docxFile && !locked && await docxView.current?.loadNext())) return null;
    }
  }

  // A passage the report quotes (the text a pair compared, or the sentence a finding disagrees with): its first sentence for text taken
  // from the start of a section, its last sentence for text taken from the end.
  function showPassage(section: string, text: string, part: Placement = 'start', where = 'This is the text that was compared.') {
    const anchor = edgeSentence(text, part, Number.MAX_SAFE_INTEGER) || text;
    void showPlacement(section, part, undefined, { anchor, where });
  }

  // Take the reader to where the sentence belongs and mark that spot; the section's heading is only the last resort.
  async function showPlacement(section: string, placement: Placement, sentence?: string, passage?: { anchor: string; where: string }) {
    const names = (result?.manuscript_sections ?? []).map(item => item.name);
    const index = findSectionIndex(names, section);
    if (isWithheldSection(locked, index)) {
      setPlacementMessage('This part is in the full report. Unlock it to see where.');
      const unlock = manuscriptScroll.current?.querySelector<HTMLElement>('.locked-manuscript-card');
      if (unlock) { unlock.tabIndex = -1; scrollToTarget(unlock); }
      window.setTimeout(() => setPlacementMessage(''), 6000);
      return;
    }
    if (manuscriptScroll.current) clearPlace(manuscriptScroll.current);
    // The exact prose sentence the report names for this spot (never a table row, caption or heading).
    const anchor = passage?.anchor ?? recommendations.find(rec => rec.kind === 'add' && rec.section === section && rec.placement === placement && rec.anchor)?.anchor;
    const lines = await placementElement(section, placement, anchor);
    const beside = lines?.[0];
    if (beside) {
      const sectionText = result?.manuscript_sections?.[index]?.text;
      const spot = anchor || edgeSentence(sectionText, placement, Number.MAX_SAFE_INTEGER);
      // A sentence to add is shown in the paper itself, in green, exactly where it goes; nothing of the student's text is marked.
      const where = passage?.where ?? (sentence ? 'The suggested sentence is shown in green, where it goes in your paper.' : placement === 'start' ? 'Add the new sentence just before the highlighted one.' : 'Add the new sentence just after the highlighted one.');
      const mark = sentence && !passage ? markInsert(beside, spot, sentence, placement, where) ?? markPlace(beside, spot, where) : markPlace(beside, spot, where);
      if (passage && anchor) lines.slice(1).forEach(line => markPlace(line, anchor, where));
      setPlacementMessage(where);
      scrollToTarget(mark ?? beside, 2400);
      window.setTimeout(() => setPlacementMessage(''), 6000);
      return;
    }
    // The exact sentence was not found: show the section's first paragraph after its heading ("start") or its last paragraph
    // before the next section ("end"), never the heading itself, and say so.
    const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const isHeading = (element: HTMLElement, name: string) => normalize(element.textContent ?? '') === normalize(name) || normalize(element.textContent ?? '').replace(/^(chapter )?[0-9ivx.]+ /, '') === normalize(name);
    let target: HTMLElement | null = null;
    if (docxFile) {
      const shown = [...(manuscriptScroll.current?.querySelectorAll<HTMLElement>('.docx-host p, .docx-host h1, .docx-host h2, .docx-host h3, .docx-host h4, .docx-host li') ?? [])]
        .filter(element => !element.closest('.docx-hidden-visual'));
      const contents = contentsRange(shown.map(element => element.textContent ?? ''));   // a heading listed there is not the heading
      const outside = (at: number) => !(contents && at >= contents[0] && at <= contents[1]);
      const prose = (element: HTMLElement) => isProseParagraph(element.textContent ?? '');
      const start = shown.findIndex((element, at) => outside(at) && isHeading(element, section));
      if (start >= 0) {
        const others = names.filter(name => normalize(name) !== normalize(section));
        const next = shown.findIndex((element, at) => at > start && outside(at) && others.some(name => isHeading(element, name)));
        const body = shown.slice(start + 1, next > start ? next : undefined).filter(prose);
        target = (placement === 'end' ? body[body.length - 1] : body[0]) ?? null;
      }
    } else if (index >= 0) {
      const sectionElement = manuscriptScroll.current?.querySelector<HTMLElement>(`[data-section-index="${index}"]`);
      const body = [...(sectionElement?.querySelectorAll<HTMLElement>('p, li') ?? [])].filter(element => isProseParagraph(element.textContent ?? ''));
      target = (placement === 'end' ? body[body.length - 1] : body[0]) ?? null;
    }
    if (target) {
      const where = passage ? `We could not find the exact sentence, so this shows the ${placement === 'end' ? 'end' : 'start'} of the ${section} section.`
        : sentence ? `The suggested sentence is shown in green at the ${placement === 'end' ? 'end' : 'start'} of the ${section} section.`
        : `We could not find the exact sentence, so this shows the ${placement === 'end' ? 'end' : 'start'} of the ${section} section. Add the new sentence ${placement === 'end' ? 'after its last sentence' : 'before its first sentence'}.`;
      const edge = edgeSentence(target.textContent, placement, Number.MAX_SAFE_INTEGER);
      const mark = sentence && !passage ? markInsert(target, edge, sentence, placement, where) ?? markPlace(target, edge, where) : markPlace(target, edge, where);
      setPlacementMessage(where);
      scrollToTarget(mark ?? target, 2400);
      window.setTimeout(() => setPlacementMessage(''), 8000);
      return;
    }
    setPlacementMessage(`We could not find the ${section} section in the page. Look for it by its heading and add the sentence there.`);
    window.setTimeout(() => setPlacementMessage(''), 6000);
  }
  const citations: Citation[] = result.citations.map((citation, index) => ({
    id: `cit-${index}`, ref: citationText(citation.citation_raw_reference_text), url: citation.citation_primary_link || '',
    status: citationAccess(citation), noLink: citationHasNoLink(citation), title: citationText(citation.citation_crossref_title),
    authors: citationText(citation.citation_authors_parsed), year: citation.citation_year_parsed,
  }));
  const displayedCitations = citationFilter ? citations.filter(citation => citation.status === citationFilter) : citations;
  const citeCount = (status: Citation['status']) => citations.filter(citation => citation.status === status).length;
  const askToLeave = (action: () => void) => setLeaveAction(() => action);
  async function downloadPdf() {
    const name = reportFileName(displayTitle);
    setPdfPreview({ url: null, name });
    let exactText: string | null = null;
    let structure: Awaited<ReturnType<typeof readDocxStructure>> | null = null;
    if (ownFile && /\.docx$/i.test(ownFile.name) && !locked) {   // an exact copy of the uploaded document, taken from the file itself
      try { structure = await readDocxStructure(ownFile); } catch { /* the plain text is used instead */ }
      if (!structure) try {   // the text of the paragraphs only: tables and pictures are not part of the report's copy
        const { value } = await (await import('mammoth')).convertToHtml({ arrayBuffer: await ownFile.arrayBuffer() });
        const page = new DOMParser().parseFromString(value, 'text/html');
        page.querySelectorAll('table, img').forEach(element => element.remove());
        exactText = [...page.body.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li')].map(element => (element.textContent ?? '').trim()).filter(Boolean).join('\n');
      } catch { /* the stored sections are printed instead */ }
    }
    await new Promise(resolve => setTimeout(resolve, 30));   // let the "Preparing" state paint before the PDF is built
    try {
      const blob = reportPdfBlob(result!, displayTitle, citations.map(citation => ({ ref: citation.ref, status: citation.status, noLink: citation.noLink })), locked, exactText, structure);
      setPdfPreview({ url: URL.createObjectURL(blob), name });
    } catch {   // never leave the preview stuck on "Preparing"
      setPdfPreview(null);
      notify({ kind: 'error', title: "Couldn't prepare the PDF", message: 'Please try again.' });
    }
  }
  // "No issues" was merged into "What we checked", now "Pairings" (2026-11-29): that tab already lists every pair with its result, fine ones included.
  const tabs: { id: Tab; label: string; on: string }[] = [
    { id: 'recommendations', label: 'To fix', on: 'bg-[#34468f]' },
    { id: 'pairs', label: 'Pairings', on: 'bg-[#34468f]' },
    { id: 'citations', label: 'Citations', on: 'bg-[#34468f]' },
  ];

  function renderCitation(citation: Citation) {
    const linkRange = citationLinkRange(citation.ref, citation.url);
    return <div className="flex-1 min-w-0 citation-text text-[13px] text-gray-800 leading-relaxed">
      {citation.title && !citationContains(citation.ref, citation.title) && <p className="font-bold">{citation.title}</p>}
      {citation.authors && !citationContains(citation.ref, citation.authors) && <p>{citation.authors}</p>}
      {citation.year && !citationContains(citation.ref, citation.year) && <p>{citation.year}</p>}
      <p>{linkRange ? <>{citation.ref.slice(0, linkRange[0])}<a href={citation.url} target="_blank" rel="noopener noreferrer" className="text-indigo-700 hover:underline break-all">{citation.ref.slice(...linkRange)}</a>{citation.ref.slice(linkRange[1])}</> : citation.ref}</p>
      {!linkRange && /^https?:\/\//i.test(citation.url) && <a href={citation.url} target="_blank" rel="noopener noreferrer" className="text-indigo-700 hover:underline break-all">{citation.url}</a>}
    </div>;
  }

  return <div className="results-screen min-h-screen bg-[#f6f7fb] font-sans text-[#0b0f3d] lg:flex lg:h-dvh lg:min-h-0 lg:flex-col lg:overflow-hidden print:block print:h-auto print:overflow-visible print:bg-white">
    <ResultsHeader onNavigate={target => isSample ? onNavigate(target) : askToLeave(() => onNavigate(target))} onBack={() => isSample ? onBack() : askToLeave(onBack)}
      isSample={isSample} displayTitle={displayTitle} onDownload={downloadPdf} sampleId={sampleId} onSampleChange={id => { setSampleId(id); setActiveTab('recommendations'); setSelectedOrder(null); manuscriptScroll.current?.scrollTo({ top: 0 }); }} onClose={isSample ? undefined : () => askToLeave(() => onNavigate('dashboard'))} />
    {pdfPreview && <PdfPreview url={pdfPreview.url} fileName={pdfPreview.name} onClose={closePdfPreview} />}
    {leaveAction && <LeaveNotice title={displayTitle} score={result.overall_coherence_score} leaving={leaving} onStay={() => setLeaveAction(null)} onDownload={downloadPdf} onLeave={async () => {
      setLeaving(true);
      const deleted = !!result?.analysis_run_id && await discardScan(result.analysis_run_id);
      if (deleted) forgetOpenReport();
      notify(deleted ? { kind: 'success', title: 'Report deleted', message: 'Your report was removed from our servers.' } : { kind: 'error', title: "Couldn't delete this report", message: 'It will be removed on your next visit.' });
      dropManuscriptFile();
      const go = leaveAction;
      setLeaving(false); setLeaveAction(null);
      go();
    }} />}
    {placementMessage && <div role="status" className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl bg-[#0b0f3d] px-5 py-3 text-sm font-semibold text-white shadow-lg print:hidden">{placementMessage}</div>}
    {traceFor !== undefined && <TraceDrawer result={result} breakdown={breakdown} pairOrder={traceFor} onPair={order => setTraceFor(order)} onClose={() => setTraceFor(undefined)} />}
    {buyCredits && <ResultsCheckout onNavigate={onNavigate} onClose={() => setBuyCredits(false)} />}
    <main className="mx-auto flex w-full max-w-[1480px] flex-col gap-5 px-4 pb-12 sm:px-6 lg:min-h-0 lg:max-w-none lg:flex-1 lg:flex-row lg:items-stretch lg:gap-px lg:bg-[#dfe5f5] lg:px-0 lg:pb-0 print:hidden">
      <div ref={manuscriptScroll} tabIndex={0} aria-label="Manuscript" className="results-scroll manuscript-scroll order-2 min-w-0 flex-1 rounded-2xl bg-white shadow-[0_10px_35px_#0b0f3d08] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1a1fcc] lg:order-1 lg:rounded-none lg:shadow-none lg:overflow-y-auto print:overflow-visible print:shadow-none">
        <div className={wordFile ? 'w-full px-2 py-3 sm:px-4' : 'mx-auto w-full max-w-[74ch] px-5 py-7 sm:px-8 sm:py-9 lg:px-10'}>
          {wantsWord && !isSample && !isDocx && <div className="mb-4 rounded-xl border border-[#dad8f2] bg-[#f6f5ff] p-4 text-sm text-[#0b0a2e] print:hidden">
            <b className="block">This is a text copy of your manuscript.</b>
            <span className="text-[#5a5778]">Your uploaded file is no longer held in this browser. Choose it again to see it exactly as it looks.</span>
            <label className="mt-3 inline-block cursor-pointer rounded-lg bg-[#2b25c8] px-4 py-2 font-bold text-white focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#2b25c8]">Show my document
              <input type="file" accept=".docx" className="sr-only" onChange={event => { const chosen = event.target.files?.[0]; event.target.value = ''; if (chosen) void attachDocument(chosen); }} />
            </label>
            {attachProblem && <p role="alert" className="mt-2 font-semibold text-[#9f1239]">{attachProblem}</p>}
          </div>}
          {wantsWord && !isSample && isDocx && !docxFile && !locked && <div role="alert" className="mb-4 rounded-xl border border-[#dad8f2] bg-[#f6f5ff] p-4 text-sm text-[#0b0a2e] print:hidden">
            <b className="block">This is a text copy of your manuscript.</b>
            <span className="text-[#5a5778]">Your uploaded file could not be drawn here.</span>
            <button type="button" onClick={() => { setDocxFailedIn(''); setTextFailedIn(''); }} className="mt-3 block rounded-lg bg-[#2b25c8] px-4 py-2 font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]">Try again</button>
          </div>}
          {wordFile ? <DocxManuscript ref={docxView} file={wordFile} highlights={docxHighlights} locked={locked} secondSection={result.manuscript_sections?.[1]?.name} unlockControl={unlockControl} onLinked={setDocxLinked} onFailed={() => setDocxFailedIn(viewKey)} /> : textFile ? <TextManuscript file={textFile} highlights={docxHighlights} locked={locked} secondSection={result.manuscript_sections?.[1]?.name} unlockControl={unlockControl} onLinked={setDocxLinked} onFailed={() => setTextFailedIn(viewKey)} /> : result.manuscript_sections ? <ManuscriptSections result={result} onHighlight={(id, pair) => focusLinked('recommendation', id, pair)} locked={locked} unlockControl={unlockControl} revealed={unlockedToast} /> : locked ? <p>The available manuscript text is not shown for this report.</p> : <ManuscriptViewer result={result} />}
          <BackToTop container={manuscriptScroll} label="Back to top of the manuscript" />
        </div>
      </div>
      <aside tabIndex={0} aria-label="Analysis panel" className="results-scroll order-1 w-full min-w-0 shrink-0 rounded-2xl bg-white shadow-[0_10px_35px_#0b0f3d08] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1a1fcc] lg:order-2 lg:w-[clamp(420px,33vw,580px)] lg:rounded-none lg:shadow-none lg:overflow-y-auto print:hidden">
        <div>
          <ResultsScorePanel result={result} items={recommendations} linkedIds={linkedIds} revealId={revealId} onShowInManuscript={(id, pair) => focusLinked('highlight', id, pair)} onShowPlacement={showPlacement} hideBreakdown={selectedOrder != null && activeTab === 'recommendations'} onOpenTrace={() => setTraceFor(null)}
            onShowPairs={() => { setActiveTab('pairs'); setSelectedOrder(null); document.getElementById('results-tab-pairs')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }} />
            {/* No "What is wrong" panel above the score (removed 2026-11-29): every finding is listed once, in the "To fix" tab. */}
            {fromContents.size > 0 && <div role="alert" className="mx-4 mb-1 mt-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <b className="block">This report is out of date.</b>
              It read your contents page as part of the paper, so its score is not reliable. Advice from those lines is hidden.
              <button type="button" onClick={() => askToLeave(() => onNavigate('upload'))} className="mt-2 block rounded-lg bg-[#2b25c8] px-4 py-2 font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8]">Scan the paper again (free)</button>
            </div>}
            {result.rescan_unchanged && <p role="note" className="mx-4 mb-1 mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900">No changes detected since your last scan of this manuscript, so this report matches the previous one.</p>}
            {result.structure_note && <p role="note" className="mx-4 mb-1 mt-3 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs leading-relaxed text-indigo-900 print:hidden">{result.structure_note}</p>}
            {selectedOrder != null && activeTab === 'recommendations' && <button type="button" onClick={() => setSelectedOrder(null)} className="mx-4 mt-3 flex items-center gap-2 text-[13.5px] font-extrabold text-[#2b25c8] focus-visible:outline-2 focus-visible:outline-offset-2 print:hidden">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" width="16" height="16" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>Back to all findings</button>}
            <div className="mx-4 mt-3 flex gap-1.5 rounded-2xl border border-[#e9e8f1] bg-white p-[5px] lg:sticky lg:top-2 lg:z-20 lg:shadow-[0_6px_16px_#0b0f3d14] print:hidden" role="tablist" aria-label="Results tabs">
              {tabs.map((tab, index) => <button key={tab.id} type="button" role="tab" id={`results-tab-${tab.id}`} aria-selected={activeTab === tab.id} aria-controls="results-tab-panel" tabIndex={activeTab === tab.id ? 0 : -1}
                onClick={() => { setActiveTab(tab.id); setSelectedOrder(null); }} onKeyDown={event => {
                  const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
                  if (next < 0) return;
                  event.preventDefault();
                  setActiveTab(tabs[next].id);
                  setSelectedOrder(null);
                  document.getElementById(`results-tab-${tabs[next].id}`)?.focus();
                }} className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-[12.5px] font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b25c8] ${activeTab === tab.id ? `${tab.on} text-white` : 'text-[#5c5a74]'}`}>{tab.label}</button>)}
            </div>
            <div id="results-tab-panel" role="tabpanel" aria-labelledby={`results-tab-${activeTab}`} tabIndex={0} className="px-4 py-5">
              {activeTab === 'recommendations' && <div className="space-y-4">
                <FixSummary count={issueCount} score={Math.round(result.overall_coherence_score)} lost={ledgerOf(result) && !hasNoScore(result) ? (result.scoring?.coverage?.points_lost ?? 0) : 0} />
                <RecommendationsList sections={result.manuscript_sections} items={recommendations} pairs={result.manuscript_flow} scoreBreakdown={breakdown} ledger={ledgerOf(result) ?? undefined} linkedIds={linkedIds} onShowInManuscript={(id, pair) => focusLinked('highlight', id, pair)} onShowPlacement={showPlacement} onShowPassage={(section, text) => showPassage(section, text, 'start', 'This is the sentence this finding is about.')} revealId={revealId} onlyOrders={lockedOrders} rateLimited={rateLimited} selectedOrder={selectedOrder} onSelect={selectFinding} />
              </div>}
              {activeTab === 'pairs' && <PairAnalysisTab result={result} onShowPassage={(section, text, part) => showPassage(section, text, part)} onOpenTrace={order => setTraceFor(order)} />}
              {activeTab === 'citations' && (locked ? <div className="rounded-xl border border-[#dfe5f5] bg-[#e9edf8] p-4 text-sm text-[#0b0f3d]"><p className="font-semibold">{result.access!.locked_counts.citations} {result.access!.locked_counts.citations === 1 ? 'citation' : 'citations'} checked in the full report</p></div> : <CitationsTab citationFilter={citationFilter} setCitationFilter={setCitationFilter} displayedCitations={displayedCitations}
                citationsCount={citations.length} citeCount={citeCount} renderCitation={renderCitation} scan={result} />)}
            </div>
        </div>
        {locked && <div className="rp-unlock print:hidden">
          {!emptyReport && <p className="rp-unlock-title">{lockedSummary}</p>}
          {unlockControl}
        </div>}
      </aside>
    </main>
  </div>;
}


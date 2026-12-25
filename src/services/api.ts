import { limitErrorMessage } from '../lib/limitErrorMessage';
import {
  checkoutRequestBody, parseCheckoutSession, parseCheckoutState, payRequestBody,
  type CheckoutMethod, type CheckoutSession, type CheckoutState, type CheckoutStatus, type ReturnTo,
} from '../lib/checkout';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { backoffMs, waitState, notFoundIsFinal, safeScanMessage, scanStatusMessage, withRequestTimeout, MAX_POLL_MS, RECONNECT_MESSAGE, UNREACHABLE_MESSAGE, CEILING_MESSAGE, NOT_FOUND_MESSAGE } from '../lib/scanWait';
import { supabase } from '../lib/supabase.js';
import { adaptScanResult, type ScanResult } from './v7Result';
import { reviewUnfinished } from '../screens/results/reviewComplete';

export const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '');

const sessionEndedListeners = new Set<() => void>();
export function subscribeSessionEnded(listener: () => void): () => void {
  sessionEndedListeners.add(listener);
  return () => { sessionEndedListeners.delete(listener); };
}
export function notifySessionEnded() { sessionEndedListeners.forEach(listener => listener()); }
export function checkAuthError(error: { status?: number; code?: string; message?: string } | null) {
  if (error && (error.status === 401 || error.code === 'session_not_found' || /session.*(missing|expired|not found)/i.test(error.message ?? ''))) notifySessionEnded();
}
async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status === 401) notifySessionEnded();
  return response;
}


/**
 * The backend now verifies the caller's Supabase session server-side and
 * rejects any request whose bearer token doesn't match the user_id /
 * X-User-Id being acted on -- previously those fields were trusted as-is.
 * This attaches the current session's access token so authenticated calls
 * keep working; an expired/missing session just omits the header and lets
 * the backend's 401 surface naturally.
 */
export async function authHeaders(extra?: Record<string, string>): Promise<HeadersInit> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) notifySessionEnded();
  return {
    ...extra,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export interface ScanRequest {
  user_id: string;
  manuscript_id?: string;
  manuscript_title?: string;
  doc_url?: string;
  file?: File;
  template_toc?: string[];
  style_reference_url?: string;
  /** Names of the sections to scan (from the outline's scan_sections). Leave out to scan every section. */
  selected_sections?: string[];
}

export interface CitationReport {
  citation_raw_reference_text: string;
  citation_is_accessible: boolean;
  citation_status?: string;
  citation_primary_link?: string;
  citation_authors_parsed?: string;
  citation_year_parsed?: number;
  citation_crossref_title?: string;
  citation_title_match_score?: number;
  citation_is_cited_in_text?: boolean;
}

export interface AITextIndicatorResponse {
  overall_score?: number | null;
  section_scores?: Record<string, number | null>;
  flagged_sections?: string[];
  disclaimer?: string;
}

export interface ScanOptions {
  signal?: AbortSignal;
  startedAt?: number;
  /** Called once the server has accepted the scan, so it can be found again after a page refresh. */
  onStarted?: (analysisRunId: string) => void;
  onProcessing?: () => void;
}

/** Thrown when POST /api/scans/start returns 402 — the user has no scan
 * credits left. Callers should catch this specifically to open the top-up
 * flow instead of showing a generic error message. */
export class InsufficientCreditsError extends Error {
  balance: number;
  constructor(balance: number) {
    super('No scan credits remaining.');
    this.name = 'InsufficientCreditsError';
    this.balance = balance;
  }
}

/** A notice the backend attaches while a scan runs, e.g. when the AI rate limit makes it wait. */
export interface ScanStatusNotice {
  message: string;
  level: 'info' | 'wait';
  completed?: boolean;
  elapsedSeconds?: number | null;
  /** How far the scan really is (0-99), from the backend's steps; null when the backend does not know (older backend, restart). */
  progress?: number | null;
  reconnecting?: boolean;
  info?: string;
  failure?: { message: string; kind?: string; scanId: string };
}

let currentScanStatus: ScanStatusNotice | null = null;
const scanStatusListeners = new Set<() => void>();

function setScanStatus(next: ScanStatusNotice | null) {
  currentScanStatus = next;
  scanStatusListeners.forEach(listener => listener());
}

export function getScanStatus(): ScanStatusNotice | null {
  return currentScanStatus;
}

/** Forget the last scan's status, so a new scan never starts from the previous one's "completed" (which showed 100% at once). */
export function resetScanStatus(): void {
  setScanStatus(null);
}

export function subscribeScanStatus(listener: () => void): () => void {
  scanStatusListeners.add(listener);
  return () => scanStatusListeners.delete(listener);
}

/** Reads status fields defensively; they may be absent on older backends. */
function readScanStatus(job: unknown): ScanStatusNotice | null {
  if (!job || typeof job !== 'object') return null;
  const record = job as Record<string, unknown>;
  const message = typeof record.status_message === 'string' ? record.status_message.trim() : '';

  return {
    message: scanStatusMessage(message),
    elapsedSeconds: typeof record.elapsed_seconds === 'number' ? record.elapsed_seconds : null,
    progress: typeof record.progress === 'number' ? record.progress : null,
    level: record.status_message_level === 'wait' ? 'wait' : 'info',
  };
}

/**
 * Extracts the most useful human-readable message from a failed response.
 */
async function extractErrorDetail(response: Response): Promise<string> {
  let errorDetail = `Backend returned status ${response.status} (${response.statusText})`;
  try {
    const errorJson = await response.json();
    if (errorJson.detail) {
      if (typeof errorJson.detail === 'string') {
        errorDetail = errorJson.detail;
      } else if (Array.isArray(errorJson.detail)) {
        // Pydantic validation errors
        errorDetail = errorJson.detail
          .map((e: any) => `${e.loc ? e.loc.join('.') + ': ' : ''}${e.msg}`)
          .join(' | ');
      } else {
        errorDetail = JSON.stringify(errorJson.detail);
      }
    } else if (errorJson.error) {
      errorDetail = errorJson.error;
    } else if (errorJson.message) {
      errorDetail = errorJson.message;
    }
  } catch {
    // Body not JSON
  }
  return errorDetail;
}

export class ScanLimitError extends Error {}
async function responseError(response: Response): Promise<Error> {
  if (response.status === 429 || response.status === 413) {
    let body: unknown;
    try { body = await response.json(); } catch { /* use safe fallback */ }
    return new ScanLimitError(limitErrorMessage(body));
  }
  return new Error(await extractErrorDetail(response));
}

/** Resolves after `ms`, or rejects early if `signal` aborts. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Scan was cancelled.'));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Executes a full manuscript scan via the live FastAPI backend.
 *
 * Runs as an asynchronous job: POSTs to `/api/scans/start` (which returns
 * immediately with an analysis_run_id) and then polls
 * `GET /api/scans/{id}` until the pipeline finishes.
 *
 * A scan can take minutes, which is longer than the request timeout of the
 * dev tunnel relay and of most production proxies (Render/Vercel cap around
 * 30-60s). Keeping every individual HTTP request short is what stops those
 * intermediaries returning 504 mid-scan. Because the browser reports such a
 * 504 as a CORS failure (the proxy's own error page carries no
 * Access-Control-Allow-Origin header), that timeout used to surface as a
 * misleading "blocked by CORS policy" message.
 *
 * The signature and return value are unchanged from the previous synchronous
 * implementation, so callers need no modification.
 */
export async function executeManuscriptScan(
  payload: ScanRequest,
  options?: ScanOptions
): Promise<ScanResult> {
  setScanStatus(null);
  return runManuscriptScan(payload, options);
}

async function runManuscriptScan(
  payload: ScanRequest,
  options?: ScanOptions
): Promise<ScanResult> {
  const signal = options?.signal;

  // ---- 1. Start the job (short request, safe through any proxy) ----------
  let startResponse: Response;
  try {
    if (payload.file) {
      const formData = new FormData();
      formData.append('file', payload.file);
      formData.append('user_id', payload.user_id);
      if (payload.doc_url) formData.append('doc_url', payload.doc_url);
      if (payload.manuscript_title) {
        formData.append('manuscript_title', payload.manuscript_title);
      }
      if (payload.manuscript_id) {
        formData.append('manuscript_id', payload.manuscript_id);
      }
      if (payload.template_toc && payload.template_toc.length > 0) {
        formData.append('template_toc', JSON.stringify(payload.template_toc));
      }
      if (payload.style_reference_url) {
        formData.append('style_reference_url', payload.style_reference_url);
      }
      if (payload.selected_sections && payload.selected_sections.length > 0) {
        formData.append('selected_sections', JSON.stringify(payload.selected_sections));
      }

      startResponse = await apiFetch(`${API_BASE_URL}/api/scans/upload`, {
        method: 'POST',
        headers: await authHeaders(),
        body: formData,
        signal,
      });
    } else {
      const jsonPayload = {
        user_id: payload.user_id,
        manuscript_id: payload.manuscript_id,
        manuscript_title: payload.manuscript_title,
        doc_url: payload.doc_url,
        template_toc: payload.template_toc,
        style_reference_url: payload.style_reference_url,
        selected_sections: payload.selected_sections?.length ? payload.selected_sections : undefined,
      };

      startResponse = await apiFetch(`${API_BASE_URL}/api/scans/start`, {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(jsonPayload),
        signal,
      });
    }
  } catch (netErr: any) {
    if (netErr?.name === 'AbortError' || signal?.aborted) {
      throw new Error('Scan was cancelled.');
    }
    throw new Error('Could not connect. Please check your connection and try again.');
  }

  if (startResponse.status === 404) {
    throw new Error(
      'We could not start this scan. Please try again.'
    );
  }
  if (startResponse.status === 402) {
    let balance = 0;
    try {
      const body = await startResponse.json();
      balance = body?.detail?.balance ?? 0;
    } catch {
      // ignore — default to 0
    }
    throw new InsufficientCreditsError(balance);
  }
  if (!startResponse.ok) {
    throw await responseError(startResponse);
  }

  const { analysis_run_id: analysisRunId } = await startResponse.json();
  if (!analysisRunId) {
    throw new Error('Backend accepted the scan but returned no analysis_run_id.');
  }

  options?.onStarted?.(analysisRunId);
  return pollScanJob(analysisRunId, signal, Date.now());
}

export const PROVISIONAL_SCAN_MESSAGE = "The AI review could not finish, so the score would only be provisional. Please scan again in a little while.";

export class ScanOutcome extends Error {
  constructor(message: string, public scanId: string, public kind: string, public failureKind?: string) { super(message); }
}

/** Follow an accepted job without treating a lost connection as a failed scan. */
async function pollScanJob(id: string, signal: AbortSignal | undefined, startedAt: number, onProcessing?: () => void): Promise<ScanResult> {
  let failures = 0;
  let unreachableSince: number | null = null;
  let delay = 0;
  let lastStatus: ScanStatusNotice = { message: '', level: 'info' };
  while (true) {
    if (waitState(Date.now(), startedAt, unreachableSince) === 'ceiling') throw new ScanOutcome(CEILING_MESSAGE, id, 'info');
    if (delay) await sleep(Math.min(delay, Math.max(0, startedAt + MAX_POLL_MS - Date.now())), signal);
    if (Date.now() - startedAt >= MAX_POLL_MS) throw new ScanOutcome(CEILING_MESSAGE, id, 'info');
    const requestStartedAt = Date.now();
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) controller.abort();
    let response: Response | undefined;
    let job: any;
    try {
      const result = await withRequestTimeout(async () => {
        const headers = await authHeaders();
        if (controller.signal.aborted) throw new Error('Request cancelled');
        const response = await apiFetch(`${API_BASE_URL}/api/scans/${encodeURIComponent(id)}`, { headers, signal: controller.signal });
        return { response, job: response.ok ? await response.json() : undefined };
      }, controller, Math.min(20000, Math.max(0, startedAt + MAX_POLL_MS - Date.now())));
      response = result.response;
      job = result.job;
    } catch {
      response = undefined;
      if (signal?.aborted) throw new Error('Scan was cancelled.');
    } finally {
      signal?.removeEventListener('abort', abort);
    }
    if (response?.status === 404) {
      if (notFoundIsFinal(Date.now(), startedAt)) throw new ScanOutcome(NOT_FOUND_MESSAGE, id, 'info');
      failures = 0; unreachableSince = null; delay = 5000;
      onProcessing?.(); onProcessing = undefined;
      setScanStatus({ ...lastStatus, reconnecting: false, info: undefined });
      continue;
    }
    if (!response || response.status === 429 || response.status >= 500) {
      unreachableSince ??= requestStartedAt;
      delay = backoffMs(++failures);
      onProcessing?.(); onProcessing = undefined;
      setScanStatus({ ...lastStatus, reconnecting: true, info: waitState(Date.now(), startedAt, unreachableSince) === 'unreachable' ? UNREACHABLE_MESSAGE : undefined });
      continue;
    }
    if (!response.ok) throw new ScanOutcome('We cannot confirm this scan. Please check your dashboard again.', id, 'info');
    failures = 0; unreachableSince = null; delay = 5000;
    if (job.status === 'completed' && job.result) {
      setScanStatus({ ...lastStatus, completed: true });
      await sleep(300, signal);
      const adapted = adaptScanResult(job.result);
      // A score the AI review did not finish is provisional: treat it as a failed scan so the person returns to the confirm step to retry.
      if (reviewUnfinished('ai_synthesis' in adapted ? adapted.ai_synthesis?.review_status : undefined)) throw new ScanOutcome(PROVISIONAL_SCAN_MESSAGE, id, 'failed');
      return adapted;
    }
    if (job.status === 'failed') {
      const raw = typeof job.error === 'string' ? job.error : '';
      const message = safeScanMessage(raw);
      throw new ScanOutcome(message || 'We could not finish this scan. Please try again.', id, 'failed', job.failure_kind);
    }
    onProcessing?.(); onProcessing = undefined;
    lastStatus = readScanStatus(job) ?? lastStatus;
    setScanStatus(lastStatus);
  }
}

export async function resumeManuscriptScan(analysisRunId: string, options?: ScanOptions): Promise<ScanResult> {
  setScanStatus(null);
  return pollScanJob(analysisRunId, options?.signal, options?.startedAt ?? Date.now(), options?.onProcessing);
}

// ---------------------------------------------------------------------------
// Credits API — pay-per-scan ledger
// ---------------------------------------------------------------------------

export interface CreditBalanceResponse {
  user_id: string;
  balance: number;
  /** The user has not had a scan yet, so their first scan is free. */
  first_scan_free?: boolean;
}

export interface CreditLedgerEntry {
  ledger_id: string;
  kind: 'grant' | 'purchase' | 'debit' | 'refund';
  delta: number;
  balance_after: number;
  analysis_run_id?: string;
  note?: string;
  created_at: string;
}

export interface CreditHistoryResponse {
  user_id: string;
  entries: CreditLedgerEntry[];
}

function creditHeaders(userId: string, authorization: HeadersInit): HeadersInit {
  return { 'Content-Type': 'application/json', 'X-User-Id': userId, ...authorization };
}

export async function getCreditBalance(userId: string): Promise<CreditBalanceResponse> {
  const resp = await apiFetch(`${API_BASE_URL}/api/credits/balance`, {
    headers: creditHeaders(userId, await authHeaders()),
  });
  if (!resp.ok) throw new Error(await extractErrorDetail(resp));
  return resp.json();
}

export async function unlockScan(analysisRunId: string): Promise<{ unlocked: true; charged: boolean; credits_remaining: number | null }> {
  const response = await apiFetch(`${API_BASE_URL}/api/scans/${encodeURIComponent(analysisRunId)}/unlock`, {
    method: 'POST', headers: await authHeaders(),
  });
  if (!response.ok) throw new Error(await extractErrorDetail(response));
  return response.json();
}

/** Delete the stored report when the user leaves it. Best effort: leaving never fails because of this. */
export async function discardScan(analysisRunId: string): Promise<boolean> {
  try {
    return (await apiFetch(`${API_BASE_URL}/api/scans/${encodeURIComponent(analysisRunId)}/discard`, { method: 'POST', headers: await authHeaders() })).ok;
  } catch (error) {
    console.warn('Could not delete the report on the server.', error);
    return false;
  }
}

export async function getScanResult(analysisRunId: string): Promise<ScanResult> {
  const response = await apiFetch(`${API_BASE_URL}/api/scans/${encodeURIComponent(analysisRunId)}`, { headers: await authHeaders() });
  if (!response.ok) throw new Error(await extractErrorDetail(response));
  const body = await response.json();
  if (body.status === 'failed' && typeof body.error === 'string' && body.error) throw new Error(body.error);   // for example a report that was deleted when it was closed
  if (body.status !== 'completed' || !body.result) throw new Error('The full report is not ready. Refresh and try again.');
  return adaptScanResult(body.result);
}

export interface ManuscriptOutline {
  title: string; words: number; pages: number; structure: 'headings' | 'structure' | 'split';
  sections: { name: string; words: number; role?: string | null; label?: string | null; excerpt?: string[] }[]; excerpt: string[];
  /** The section names a scan can be limited to, in reading order. Missing on an older server. */
  scan_sections?: string[];
  /** The sections the template keeps, matched by meaning (newer servers, when switched on). */
  template_sections?: string[];
  /** False when the document has no research-paper structure; paper_problem says why, in words for the student. */
  looks_like_paper?: boolean; paper_problem?: string | null;
}

/** The sections a scan would compare, read before the scan so the person can check the paper is the right one. */
export async function getManuscriptOutline(source: { file: File } | { docUrl: string }, templateToc?: string[]): Promise<ManuscriptOutline> {
  const form = new FormData();
  if ('file' in source) form.append('file', source.file); else form.append('doc_url', source.docUrl);
  // With a template, the server also says whether the manuscript was written to it.
  if (templateToc?.length) form.append('template_toc', JSON.stringify(templateToc));
  const resp = await apiFetch(`${API_BASE_URL}/api/manuscripts/outline`, { method: 'POST', headers: await authHeaders(), body: form });
  if (!resp.ok) throw await responseError(resp);
  return resp.json();
}

/** A public Google Doc as a Word file, so a link behaves exactly like an uploaded document. */
/** Keep the original Word file on the server (when the server has storage on) so the report can show it on any device. Best effort. */
export async function uploadSourceFile(scanId: string, file: File): Promise<void> {
  try {
    const form = new FormData();
    form.append('file', file, file.name);
    await apiFetch(`${API_BASE_URL}/api/scans/${encodeURIComponent(scanId)}/source-file`, { method: 'PUT', headers: await authHeaders(), body: form });
  } catch (error) {
    console.warn('Could not keep the original file on the server.', error);
  }
}

/** The stored original Word file of a scan, or null when the server has none. */
export async function fetchSourceFile(scanId: string): Promise<File | null> {
  try {
    const resp = await apiFetch(`${API_BASE_URL}/api/scans/${encodeURIComponent(scanId)}/source-file`, { headers: await authHeaders() });
    if (!resp.ok) return null;
    return new File([await resp.blob()], 'manuscript.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  } catch {
    return null;
  }
}

export async function downloadGoogleDoc(docUrl: string): Promise<File> {
  const form = new FormData();
  form.append('doc_url', docUrl);
  const resp = await apiFetch(`${API_BASE_URL}/api/manuscripts/google-docx`, { method: 'POST', headers: await authHeaders(), body: form });
  if (!resp.ok) throw await responseError(resp);
  const name = decodeURIComponent(resp.headers.get('X-Doc-Filename') || 'Google Doc.docx');
  return new File([await resp.blob()], name, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/** Does this email belong to an account? Forgot password uses it to say "Email not found". */
export async function isEmailRegistered(email: string): Promise<boolean> {
  const resp = await fetch(`${API_BASE_URL}/api/auth/email-registered`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
  });
  if (!resp.ok) throw new Error(await extractErrorDetail(resp));
  return (await resp.json()).registered === true;
}

// Simulated checkout (test mode). The student pays on Resync's own checkout page; the server adds the credits once the payment is verified.

/** Start a purchase for a credit package. The server answers with the checkout address (/pay/<session_id>). */
export async function createCheckout(creditAmount: number, returnTo: ReturnTo = 'web'): Promise<CheckoutSession> {
  const resp = await apiFetch(`${API_BASE_URL}/api/payments/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: checkoutRequestBody(creditAmount, returnTo),
  });
  if (!resp.ok) throw new Error(await extractErrorDetail(resp));
  return parseCheckoutSession(await resp.json());
}

async function checkoutCall(sessionId: string, action: '' | 'pay' | 'cancel', method: 'GET' | 'POST', body?: string): Promise<CheckoutState> {
  const suffix = action ? `/${action}` : '';
  const resp = await apiFetch(`${API_BASE_URL}/api/payments/${encodeURIComponent(sessionId)}${suffix}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    ...(body !== undefined ? { body } : {}),
  });
  if (!resp.ok) throw new Error(await extractErrorDetail(resp));
  return parseCheckoutState(await resp.json());
}

/** The checkout as the owner sees it now. */
export function getCheckout(sessionId: string): Promise<CheckoutState> {
  return checkoutCall(sessionId, '', 'GET');
}

/** Pay in test mode with the chosen method. Paying a session that is already paid changes nothing. */
export function payCheckout(sessionId: string, method: CheckoutMethod): Promise<CheckoutState> {
  return checkoutCall(sessionId, 'pay', 'POST', payRequestBody(method));
}

/** Cancel a checkout that is still pending. Nothing is charged. */
export function cancelCheckout(sessionId: string): Promise<CheckoutState> {
  return checkoutCall(sessionId, 'cancel', 'POST');
}

/** One of a student's own purchases, as the server lists it. Simulated purchases have provider "simulated" and a gateway status. */
export interface MyPayment {
  pymt_txn_id: string; reference: string; status: string; credit_amount: number; amount: number; method: string | null;
  reference_number: string; payer_name: string | null; has_proof: boolean; submitted_at: string; reviewed_at: string | null;
  reject_reason: string | null; review_state: string; credits_taken_back: number;
  /** "receipt" for purchases made with a GCash receipt before the simulated checkout; "simulated" for checkout purchases. */
  provider?: 'receipt' | 'simulated';
  gateway_status?: CheckoutStatus | null;
  session_id?: string | null;
  paid_at?: string | null;
}

export async function getMyPayments(userId: string): Promise<MyPayment[]> {
  const resp = await apiFetch(`${API_BASE_URL}/api/credits/payments`, { headers: creditHeaders(userId, await authHeaders()) });
  if (!resp.ok) throw new Error(await extractErrorDetail(resp));
  return (await resp.json()).items;
}

/** Opens a receipt in a new tab. The tab opens first so the browser does not block it as a pop-up. */
export async function viewReceipt(path: string): Promise<void> {
  const tab = window.open('about:blank', '_blank');
  if (!tab) throw new Error('Your browser blocked the receipt. Allow pop-ups for Resync and try again.');
  try {
    const resp = await apiFetch(`${API_BASE_URL}${path}`, { headers: await authHeaders() });
    if (!resp.ok) throw new Error(await extractErrorDetail(resp));
    const url = URL.createObjectURL(await resp.blob());
    tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    tab.close();
    throw error;
  }
}

export async function getCreditHistory(userId: string, limit = 50): Promise<CreditHistoryResponse> {
  const resp = await apiFetch(`${API_BASE_URL}/api/credits/history?limit=${limit}`, {
    headers: creditHeaders(userId, await authHeaders()),
  });
  if (!resp.ok) throw new Error(await extractErrorDetail(resp));
  return resp.json();
}

// ---------------------------------------------------------------------------
// Administrator API. The server checks every call; a 403 means the account is not an administrator.
// ---------------------------------------------------------------------------

async function adminJson<T>(path: string, options: { method?: 'POST'; body?: unknown } = {}): Promise<T> {
  const hasBody = options.body !== undefined;
  const resp = await apiFetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers: { ...(hasBody ? { 'Content-Type': 'application/json' } : {}), ...(await authHeaders()) },
    ...(hasBody ? { body: JSON.stringify(options.body) } : {}),
  });
  if (!resp.ok) throw new Error(await extractErrorDetail(resp));
  return resp.json();
}

export async function isAdministrator(): Promise<boolean> {
  return (await adminJson<{ is_admin: boolean }>('/api/admin/me')).is_admin === true;
}

export interface AdminTotals { count: number; credits: number; amount: number }

export interface AdminOverview {
  philippine_date: string;
  all_time: AdminTotals;
  today: AdminTotals;
  by_status: Record<string, number>;
  by_review_state: Record<string, number>;
  /** Counts of simulated checkouts by gateway status. Missing on an older server. */
  by_gateway_status?: Record<string, number>;
  unreviewed_count: number;
}

export interface PaymentAuditEntry { action: string; reason: string | null; credits_taken_back: number | null; at: string; by: string | null }

export interface AdminPayment extends MyPayment {
  user_name: string; user_email: string; reviewed_by: string | null; audit: PaymentAuditEntry[];
}

export interface AdminPaymentsPage { items: AdminPayment[]; total: number; limit: number; offset: number; pending_count: number }

export function getAdminOverview(): Promise<AdminOverview> {
  return adminJson<AdminOverview>('/api/admin/overview');
}

/** `query` comes from paymentsQuery() in lib/paymentReview.ts. */
export function getAdminPayments(query: string): Promise<AdminPaymentsPage> {
  return adminJson<AdminPaymentsPage>(`/api/admin/payments?${query}`);
}

/** Old receipts only: simulated purchases have no receipt. */
export function viewAdminReceipt(pymtTxnId: string): Promise<void> {
  return viewReceipt(`/api/admin/payments/${encodeURIComponent(pymtTxnId)}/proof`);
}

export interface ManuscriptResponse {
  available: boolean;
  text?: string;
  reason?: string;
  status?: number;
  fetched_at?: string;
}

const MANUSCRIPT_PREVIEW_TIMEOUT_MS = 15_000;

export async function fetchManuscript(analysisRunId: string): Promise<ManuscriptResponse> {
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const request = (async () => {
      const response = await apiFetch(`${API_BASE_URL}/api/scans/${analysisRunId}/manuscript`, {
        method: 'GET',
        headers: await authHeaders(),
        signal: controller.signal,
      });

      if (response.status === 400) {
        return { available: false, reason: 'non_gdocs' };
      }

      if (!response.ok) {
        return { available: false, reason: 'http_error', status: response.status };
      }

      return await response.json();
    })();

    const timeout = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        controller.abort();
        reject(new Error('manuscript-preview-timeout'));
      }, MANUSCRIPT_PREVIEW_TIMEOUT_MS);
    });

    return await Promise.race([request, timeout]);
  } catch (e) {
    console.error('fetchManuscript failed:', e);
    return {
      available: false,
      reason: e instanceof Error && e.message === 'manuscript-preview-timeout' ? 'timeout' : 'unreachable',
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

// ── Saved templates: the student's own school formats, kept on the account (several, each with its original file) ──

export interface SavedTemplateChapter { title: string; sections: string[] }
export interface SavedTemplateRecord {
  id: string;
  name: string;
  department: string | null;
  institution: string | null;
  file_name: string;
  file_size: number;
  chapters: SavedTemplateChapter[];
  created_at: string;
  updated_at: string;
}

/** A 404 from these routes means the server is older than this feature, not that a template is missing. */
async function templateError(resp: Response): Promise<Error> {
  const error = await responseError(resp);
  if (resp.status === 404 && /^not found$/i.test(error.message.trim())) return new Error("Saved templates aren't available on this server yet. Please try again later.");
  return error;
}

export async function listSavedTemplates(): Promise<SavedTemplateRecord[]> {
  const resp = await apiFetch(`${API_BASE_URL}/api/templates`, { headers: await authHeaders() });
  if (!resp.ok) throw await templateError(resp);
  return (await resp.json()).items as SavedTemplateRecord[];
}

/** Keeps the file exactly as uploaded under a name. Another template is never replaced. */
export async function saveTemplateToAccount(input: { file: File; name: string; department?: string; institution?: string; chapters: SavedTemplateChapter[] }): Promise<SavedTemplateRecord> {
  const form = new FormData();
  form.append('file', input.file, input.file.name);
  form.append('name', input.name);
  if (input.department) form.append('department', input.department);
  if (input.institution) form.append('institution', input.institution);
  form.append('chapters', JSON.stringify(input.chapters));
  const resp = await apiFetch(`${API_BASE_URL}/api/templates`, { method: 'POST', headers: await authHeaders(), body: form });
  if (!resp.ok) throw await templateError(resp);
  return await resp.json() as SavedTemplateRecord;
}

export async function updateSavedTemplate(id: string, changes: { name?: string; department?: string; institution?: string }): Promise<SavedTemplateRecord> {
  const resp = await apiFetch(`${API_BASE_URL}/api/templates/${encodeURIComponent(id)}`, {
    method: 'PATCH', headers: await authHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(changes),
  });
  if (!resp.ok) throw await templateError(resp);
  return await resp.json() as SavedTemplateRecord;
}

export async function deleteSavedTemplate(id: string): Promise<void> {
  const resp = await apiFetch(`${API_BASE_URL}/api/templates/${encodeURIComponent(id)}`, { method: 'DELETE', headers: await authHeaders() });
  if (!resp.ok) throw await templateError(resp);
}

/** The saved file, as it was uploaded. */
export async function fetchSavedTemplateFile(id: string, fileName: string): Promise<File> {
  const resp = await apiFetch(`${API_BASE_URL}/api/templates/${encodeURIComponent(id)}/file`, { headers: await authHeaders() });
  if (!resp.ok) throw await templateError(resp);
  return new File([await resp.blob()], fileName, { type: resp.headers.get('Content-Type') || undefined });
}

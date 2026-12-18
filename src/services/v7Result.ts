import type { CitationReport, AITextIndicatorResponse } from './api';

export type DimensionKey = 'objectives_alignment' | 'methodology_fit' | 'numeric_consistency' | 'claim_support';
export type DimensionName = 'context_alignment' | 'operational_alignment' | 'evidence_consistency' | 'logical_support';
export interface DimensionDeduction { order: number | null; section_a: string; section_b: string; /** 'Missing link' since scoring-2026-11-30.3. */ severity: 'Critical' | 'Moderate' | 'Minor' | 'Missing link'; points: number }
/** One failed check: a pair of sections that did not pass a category, because the AI review quoted a contradiction or because neighbors were only loosely linked (`rating` is the model's 0 to 1 rating). */
export interface DimensionFailure { order: number | null; section_a: string; section_b: string; reason: 'contradiction' | 'loose_link' | 'estimate'; /** The scoring rule that decided the points. */ rule?: string; severity: 'Critical' | 'Moderate' | 'Minor' | null; rating: number; /** Points this check earned out of 1, and which kind of check it was. Missing in older reports. */ credit?: number; kind?: 'flow' | 'cross' }
/** `score` is the percentage of the category's checks that passed. Reports saved before checks were counted carry `baseline`/`penalty` instead of `items`/`passed`/`failures`. */
/** Checks of one kind: how many there were and how many passed. */
export interface CheckCount { items: number; passed: number; /** Points earned by these checks: 1 for a pass, partial credit for a failed one. Missing in older reports. */ credit?: number; /** Far-apart only: how many pairs were compared, and how many role groups they make (each group is one check). */ pairs?: number; groups?: number }
/** Every check is worth one point. */
export interface CheckPoints { perfect: number; partial: number; zero: number; earned: number; total: number }
export interface ProofFinding { part: string; severity: string; section_a: string; section_b: string; what?: string; rationale?: string | null; /** The published source behind comparing these two, or that it is Resync's own rule. */ basis?: string | null; within?: string | null; searched?: string[]; quotes: { section: string; quote: string }[] }
export interface HeldFinding { part: string; section_a: string; section_b: string; section?: string | null; quote?: string | null; what?: string | null; reason: string }

export interface AreaReview { status: string; comparisons?: { what: string; verdict: 'agree' | 'conflict' | 'unclear'; section_a: string; quote_a: string; section_b: string; quote_b: string }[] }

/** Newer reports only: how far an area's number can be trusted. 'insufficient' and 'incomplete' numbers are model estimates. */
export interface AreaCoverage { /** False when the manuscript has no pairing this area could compare. */ applicable?: boolean; state: 'inconsistency' | 'checked' | 'insufficient' | 'incomplete' | 'partial'; confidence: 'checked' | 'limited' | 'estimate' | 'not_verified'; /** Only a verified area has a number (profile proof_v1). */ verified_only?: boolean; /** 'deductions': the overall is 100 minus every point found. */ overall?: 'deductions'; eligible?: number; evaluated?: number; agreements: number; conflicts: number; note: string; /** An estimate that is part of the overall score (profile count_estimates_v1). */ counted?: boolean }
export type DimensionBreakdown = Record<DimensionName, { coverage?: AreaCoverage; score: number | 'N/A'; items?: number; passed?: number; /** True when flow and chapter checks are weighed as two halves; with too few checks they are pooled. */ halves?: boolean; flow?: CheckCount; cross?: CheckCount; points?: CheckPoints; /** 'balanced' = flow and chapters each count half; otherwise only one kind of check existed. */ basis?: 'balanced' | 'flow_only' | 'chapters_only' | 'points_over_checks' | 'fixed_cost' | 'severity_penalty' | null; /** A kind of check had fewer than 3 checks, so one check moves this score a lot. */ limited?: boolean; /** Checks that rest on the model's rating alone because the AI review did not finish. */ estimated?: number; failures?: DimensionFailure[]; /** Why the category is N/A, e.g. "Not applicable: no numerical data". */ na_reason?: string; baseline?: number | null; penalty: number; issues?: number; pairs?: number; deductions?: DimensionDeduction[] }>;
export interface RevisionItem { id?: string; quote: string; remaining?: string; note?: string }
export type RevisionScores = Partial<Record<DimensionName | 'overall', number | 'N/A' | null>>;
/** What became of the previous version's findings. A locked report holds only counts and scores. */
export interface RevisionRecord {
  scores: { before: RevisionScores; after: RevisionScores }; locked?: boolean; counts?: Record<string, number>;
  resolved?: RevisionItem[]; partial?: RevisionItem[]; unresolved?: RevisionItem[]; introduced?: RevisionItem[];
  newly_found?: RevisionItem[]; not_verified?: RevisionItem[]; not_rechecked?: RevisionItem[];
}
export type PairScores = Record<DimensionKey | 'overall_coherence', number | null>;

/** How one check (a pair judged for one category) earned its point. See docs/SCORING.md in the backend. */
export interface TraceCheck {
  status: 'evaluated' | 'ai_failed' | 'not_applicable' | 'insufficient_evidence' | 'same_issue';
  rule: string;
  credit: number | null;
  severity?: 'Critical' | 'Moderate' | 'Minor' | null;
  rating?: number | null;
  kind?: 'flow' | 'cross';
  counted: boolean;
  /** Far-apart pairs: the role group this check belongs to, and the pair that represents the group when it is not this one. */
  group?: string;
  group_size?: number;
  represented_by?: string;
  category_points?: number;
  category_points_lost?: number;
  overall_points_lost?: number;
}
export interface ComparedPassage { section: string; part: 'start' | 'end'; text: string | null; paragraph_start: number | null; paragraph_end: number | null; char_start: number | null; char_end: number | null }
export interface SubjectCheck { first_ai: string; topic_overlap: { section_a: number | null; section_b: number | null }; off_topic_below: number; words_agree: boolean; second_ai: string | null; accepted: boolean; reason?: string }
export interface ScoreCap { score: number; uncapped: number; applied: boolean; grade: 'Critical' | 'Moderate' | null; ceiling: number | null; band: string | null; pairs: string[]; note: string }
export interface ScoringInfo {
  scoring_version: string;
  /** Nothing could be scored: show "No score", never the 0 in overall_coherence_score. */
  no_score?: boolean;
  severity_rulebook: Record<string, string>;
  check_rules: Record<string, string>;
  check_statuses: Record<string, string>;
  status_counts: Record<string, number>;
  grouped_checks: number;
  not_applicable_categories: Record<string, string>;
  limitations: string[];
  /** One pairing per row, with why it was compared and what it cost. Only reports made with one Overall Score have it. */
  ledger?: LedgerRow[];
  coverage?: ScoreCoverage;
  score_cap?: ScoreCap;
  caps?: { grade: string; ceiling: number; band: string }[];
  formula: string;
}
/** One pairing in the ledger of a report made with one Overall Score (scoring-2026-12-15 and later). The categories only label the pairing. */
export type LedgerResult = 'aligned' | 'problem' | 'duplicate' | 'held' | 'not_evaluated' | 'not_selected' | 'outside_lists';
export interface LedgerRow {
  /** A Whole-Manuscript Cross-Check: a pair on no scored list, read for contradictions (marked from 2026-12-17). */
  cross_check?: boolean;
  /** The AI answered for this pairing (older reports do not say). */
  reviewed?: boolean;
  order: number | null; section_a: string; section_b: string;
  /** The categories this pairing is listed under, and the one a problem was charged to. Labels, never scores. */
  categories: string[]; charged: string | null;
  why: string; relationship: string;
  /** Why the comparison is valid: a published source, or Resync's own rule awaiting expert validation. */
  basis: { kind: 'literature' | 'design-decision'; strength: 'direct' | 'indirect' | null; sources: string[]; note: string };
  result: LedgerResult; severity: 'Critical' | 'Moderate' | 'Minor' | null; points: number; counts: boolean;
  evidence: { section: string; quote: string }[]; within?: string;
}
export interface ScoreCoverage { critical_issues?: number; state: 'complete' | 'limited' | 'incomplete' | 'none'; eligible: number; evaluated: number; aligned: number; problems: number; duplicates: number; held: number; not_evaluated: number; not_selected: number; outside_lists: number; points_lost: number; notes: string[] }
export interface ObjectiveAim { kind: 'general' | 'abstract' | 'specific'; number: string | null; text: string; section: string; terms: string[];
  found: { methods: boolean | null; results: boolean | null; conclusion: boolean | null }; answered: boolean | null }
export interface ObjectiveTrace { aims: ObjectiveAim[]; sections: { methods: string[]; results: string[]; conclusion: string[] } }
export interface PairingInfo {
  /** The sentence stating the paper's general objective and the section it is in, found by its wording (services/objectives.py). */
  general_objective?: { section: string; sentence: string } | null;
  /** Every stated aim and where its key terms were found (services/objective_trace.py). Missing in older reports. */
  objective_trace?: ObjectiveTrace;
  rules_version: string;
  chosen_by: string;
  /** Reports saved before 2026-12-09 only: two sections that follow each other are no longer compared. */
  neighbour_rule?: string;
  cross_section_rule: string;
  cross_section_grouping?: string;
  cross_section_pairs: { roles: string[]; checks: string }[];
  compared_text: string;
  sections_compared: { name: string; role: string }[];
  excluded_sections: { name: string; reason: string }[];
  /** How many sections that could have been compared were left out by the person's choice (for example by a template). */
  sections_not_scanned_count?: number;
  pairs_compared: number;
  pairs_by_type: Record<string, number>;
  pairs_not_compared: { section_a: string; section_b: string; reason: string }[];
  user_changes: { added: string[][]; removed: string[][]; notes: string[]; warnings: string[] };
  [key: string]: unknown;
}

export interface ManuscriptFlowPair {
  order: number;
  /** Left out by the review limit: not sent to the AI, and not counted in any score. */
  not_selected?: boolean;
  section_a: string;
  section_b: string;
  pair_weight: number | null;
  pair_score?: number | null;
  numeric_applicable?: boolean;
  severity?: 'Critical' | 'Moderate' | 'Minor' | 'None' | null;
  index_a?: number;
  index_b?: number;
  /** false for a pair of sections that are not neighbors (a cross-chapter check) */
  adjacent?: boolean;
  failed_dimension?: DimensionKey | 'none' | null;
  scores: PairScores;
  skipped_reason: string | null;
  culprit_sentences: { section_a: { sentence: string; delta: number }[]; section_b: { sentence: string; delta: number }[] };
  explanation: {
    coherence_scores: { overall: number; objectives: number; methodology: number; numeric: number; claims: number };
    link_summary?: string;
    comparison?: { a_says?: string; b_says?: string };
    highlighted_inconsistencies: { section: string; quote: string; what: string; why: string }[];
    recommendations: { section: string; original_sentence: string | null; recommended_revision: string }[];
    reference_list: { section: string; sentence: string }[];
    /** Which rule of the severity rulebook decided the grade. */
    severity_rule?: string;
  } | null;
  /** Phase 1: why the pair was compared, what it checks, the exact text compared and the AI review. */
  pair_id?: string;
  /** 'neighbour' only in reports saved before 2026-12-09; those pairs are never shown (see withoutNeighbours). */
  pair_type?: 'neighbour' | 'cross_section' | 'user' | 'whole_paper';
  pair_reason?: string;
  relationship_checked?: string;
  /** Why this pair is compared: 'literature' (a checklist or study that asks the same or a nearby question) or 'design-decision' (Resync's own rule). */
  rule_basis?: { basis: 'literature' | 'design-decision'; strength: 'direct' | 'indirect' | null; sources: string[]; note: string };
  roles?: { section_a: string; section_b: string };
  compared_passages?: { section_a: ComparedPassage; section_b: ComparedPassage };
  ai_review?: { reviewed: boolean; reason: string };
  user_modified?: 'included' | null;
  /** Phase 2: every category's check, and what the pair cost the overall score. */
  score_trace?: { checks: Partial<Record<DimensionName, TraceCheck>>; points_lost: number };
  figures_in_sections?: boolean;
  subject_check?: SubjectCheck;
}

export interface V7Inconsistency {
  section_a: string;
  section_b: string;
  pair_order: number;
  coherence_score: number;
  explanation_what: string;
  explanation_why: string;
  suggested_fix: string;
  inconsistency_id: string;
  evidence_a: string;
  evidence_b: string;
  evidence_quotes: { section: string; text: string }[];
  evidence_verified: boolean;
  finding_status: 'material_issue';
}

export interface V7Recommendation {
  id?: string;
  section?: string;
  recommendation_id: string;
  section_a: string;
  section_b: string;
  pair_order: number;
  original_sentence: string | null;
  issue?: string;
  /** edit: replace a sentence; add: a linking sentence; note: something to report that no single sentence can carry. */
  kind?: 'edit' | 'add' | 'note';
  /** Where the finding came from: a named fixed rule, or the AI review of the two parts. Missing in older reports. */
  found_by?: string;
  placement?: 'start' | 'end';
  /** For a linking sentence to add: the prose sentence it goes right after ("end") or right before ("start"). */
  anchor_sentence?: string;
  /** Phase 2: what, why, what to do, and where the quoted passages are. */
  title?: string;
  severity?: 'Critical' | 'Moderate' | 'Minor' | 'Suggestion';
  sections?: string[];
  problem?: string;
  why_it_matters?: string;
  action?: string;
  /** Why the copy-ready text settles the problem (kept apart from the text to copy). */
  reason?: string;
  passages?: { role: 'to_change' | 'evidence' | 'anchor'; section: string; text: string | null; paragraph?: number | null; char_start?: number | null; char_end?: number | null }[];
  recommended_revision: string;
  recommendation_text: string;
  recommendation_priority: 'High' | 'Medium' | 'Low';
}

export interface PairPointer {
  order: number;
  section_a: string;
  section_b: string;
  overall_coherence: number;
  score: number;
}

export interface V7ScanResponse {
  status: string;
  analysis_run_id: string;
  user_id: string;
  manuscript_id: string;
  doc_url: string;
  manuscript_title?: string | null;
  result_version: 'v7';
  access?: { unlocked: boolean; unlock_cost: number; locked_counts: { sections: number; recommendations: number; citations: number; all_clear?: number; minor_points?: number } };
  manuscript_sections?: { name: string; text: string | null; display_name?: string | null; blocks?: ({ type: 'paragraph'; text: string } | { type: 'table'; rows: string[][] })[] | null; placeholder?: { heading: string; paragraphs: string[] } }[];
  display_counts?: { all_clear?: number; minor_points?: number };
  overall_coherence_score: number;
  /** Set when the paper had no usual headings, saying how it was split into sections. */
  structure_note?: string | null;
  rescan_unchanged?: boolean;
  /** Newer servers, when this paper is a revised version of an earlier scan. */
  revision?: RevisionRecord;
  dimension_breakdown?: DimensionBreakdown;
  /** How the pairs were chosen (Phase 1) and how the points were given (Phase 2). Missing in older reports. */
  pairing?: PairingInfo;
  scoring?: ScoringInfo;
  sections_analyzed: string[];
  /** Set only when the student chose which sections to scan; the report then holds only those. */
  selected_sections?: string[];
  manuscript_flow: ManuscriptFlowPair[];
  inconsistencies_found: number;
  inconsistencies: V7Inconsistency[];
  recommendations: V7Recommendation[];
  ai_synthesis: { summary: string | null; strongest_pair: PairPointer | null; weakest_pair: PairPointer | null; review_status?: { /** Per area (keyed by the part's internal name): what the review compared, with both quotes. Empty in a locked preview. */ area_review?: Record<string, AreaReview>; /** What each charge rests on, and findings held back without points (profile proof_v1). */ proof?: ProofFinding[]; to_check?: HeldFinding[]; status: 'complete' | 'partial' | 'daily_limit'; unreviewed: number; /** complete: every weak pair was AI-reviewed. degraded: some were not. incomplete: under half were, so the score is an ML-only estimate. Missing in older reports. */ analysis?: 'complete' | 'degraded' | 'incomplete'; basis?: 'ai_verified' | 'mixed' | 'ml_estimate'; reviewed?: number; needs_review?: number; whole_paper_check?: 'ran' | 'skipped'; unverified?: number } };
  citations_audited: number;
  citations: CitationReport[];
  score_breakdown: {
    overall_score: number;
    band: 'Strong' | 'Solid' | 'Needs Revision';
    cross_chapter_coherence_score: number;
    citation_integrity_score: number | null;
    dimensions: Record<DimensionKey, number | null>;
    dimension_weights?: Partial<Record<DimensionKey, number>> | null;
    dimension_breakdown?: DimensionBreakdown;
    citation_detail: { well_formed_ratio: number; link_resolution_rate: number; cross_match_score: number; total_entries: number };
  };
  ai_text_indicator: AITextIndicatorResponse | null;
  db_save_status: string;
  notification_dispatched: boolean;
  credits_remaining: number | null;
}

export type LegacyScanResponse = { result_version?: string | null; analysis_run_id?: string; sections_analyzed?: string[]; citations_audited?: number };
export type ScanResult = V7ScanResponse | LegacyScanResponse;

// One API-to-UI boundary: only the explicit version marker makes a result renderable.
export function adaptScanResult(raw: unknown): ScanResult {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid scan result.');
  const result = raw as LegacyScanResponse;
  return result.result_version === 'v7' ? result as V7ScanResponse : result;
}

/** A pair of two sections that merely follow each other. Since 2026-12-09 only cross-section pairs are compared; a report saved before
 *  that still holds neighbour pairs, which are never shown. */
export const isNeighbourPair = (pair: ManuscriptFlowPair): boolean => pair.pair_type === 'neighbour' || (pair.pair_type == null && pair.adjacent !== false);

/** The report without its neighbour pairs (and the findings and advice that sit on them), so an old saved report opens and shows only
 *  cross-section pairs. A new report has none to remove and is returned as it is. */
export function withoutNeighbours<T extends { manuscript_flow?: ManuscriptFlowPair[]; inconsistencies?: V7Inconsistency[]; recommendations?: V7Recommendation[] }>(result: T): T {
  const flow = result.manuscript_flow;
  if (!Array.isArray(flow) || !flow.some(isNeighbourPair)) return result;
  const dropped = new Set(flow.filter(isNeighbourPair).map(pair => pair.order));
  return { ...result, manuscript_flow: flow.filter(pair => !dropped.has(pair.order)),
    inconsistencies: result.inconsistencies?.filter(item => !dropped.has(item.pair_order)),
    recommendations: result.recommendations?.filter(item => !dropped.has(item.pair_order)) };
}

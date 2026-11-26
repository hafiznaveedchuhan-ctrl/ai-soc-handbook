/**
 * Shapes of the soc-worker gateway API, copied from its source (read-only):
 * ../soc-worker/backend/services/api-gateway/src/api_gateway/app.py and
 * ../soc-worker/backend/packages/soc-shared/src/soc_shared/models/{answer,note}.py.
 * Types only — this file has no runtime code, so `node --test` can strip it.
 */

/** "user" = signed in with no SOC role: Ask only, no Triage (soc-worker ADR-0013). */
export type Role = "user" | "analyst" | "admin";

export interface Me {
  readonly id: number;
  readonly sub: string;
  readonly email: string | null;
  readonly role: Role | "";
}

/** One row of GET /alerts — a summary only (no full_log). `id` is what POST /triage/{id} takes. */
export interface LabAlert {
  readonly id: string;
  readonly timestamp: string;
  readonly rule_id: string;
  readonly rule_level: number;
  readonly rule_description: string;
  readonly agent_name: string;
}

export interface AlertList {
  readonly count: number;
  readonly alerts: readonly LabAlert[];
}

export interface WebSource {
  readonly url: string;
  readonly title?: string | null;
  readonly label?: "unverified";
}

export interface AskAnswer {
  readonly answer: string;
  readonly scope?: string;
  /** KSoR stable ids only, e.g. knowledge/windows-events/event-4625. */
  readonly citations: readonly string[];
  readonly web_sources: readonly WebSource[];
  readonly not_in_record?: boolean;
  readonly confidence?: number;
}

export interface AskStatusEvent {
  readonly conversation_id: string;
  readonly status: string;
}

export interface AskFinalEvent {
  readonly status: string;
  readonly request_id: string;
  readonly conversation_id: string;
  readonly answer: AskAnswer;
}

export interface Evidence {
  readonly fact: string;
  readonly source: string;
}

export type Verdict = "TP" | "benign_TP" | "FP" | "needs_info";
export type Severity = "Low" | "Medium" | "High" | "Critical";

export interface TriageNote {
  readonly alert_id: string;
  readonly rule_id: string;
  readonly rule_level: number;
  readonly time_window_start: string;
  readonly time_window_end: string;
  readonly summary: string;
  readonly evidence: readonly Evidence[];
  readonly inference?: readonly string[];
  readonly mitre_ids?: readonly string[];
  readonly citations?: readonly string[];
  readonly web_sources?: readonly WebSource[];
  readonly verdict_suggestion: Verdict;
  readonly confidence: number;
  readonly severity: Severity;
  readonly escalate: boolean;
  readonly escalate_condition?: number | null;
  readonly escalate_reason?: string | null;
  readonly missing_info?: readonly string[];
  readonly final_decision_by: "human";
}

export interface TriageResult {
  readonly note_id: number;
  readonly status: string;
  readonly alert_id: string;
  readonly note_text: string;
  readonly note: TriageNote | null;
  readonly tickets: readonly unknown[];
  readonly final_decision_by: "human";
}

export type DecisionAction = "approve" | "change" | "escalate";

export interface DecisionResult {
  readonly decision_id: number;
  readonly note_id: number;
  readonly action: DecisionAction;
  readonly decided_by: string;
}

/** Every failure the UI distinguishes. */
export type ApiErrorKind =
  | "unauthorized" // 401 — sign in again
  | "budget" // 402 — LLM budget reached
  | "forbidden" // 403 — no role (or not your item)
  | "not_found" // 404
  | "invalid" // 422
  | "rate_limited" // 429
  | "server" // 5xx
  | "unavailable" // 502 from GET /alerts — the Wazuh lab is not running
  | "network" // fetch failed / offline / CORS
  | "aborted" // the user cancelled
  | "protocol" // the response was not what the API promises
  | "not_configured"; // no API URL or no sign-in configured in this build

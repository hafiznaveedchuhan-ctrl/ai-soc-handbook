/**
 * Client for the soc-worker gateway (Feature 07 — SOC Analyst Assistant).
 *
 * Plain `fetch` only. `/ask` is Server-Sent Events over a POST with an
 * Authorization header, which `EventSource` cannot send, so the stream is read
 * with `response.body.getReader()` + `TextDecoder` and parsed here
 * (event-stream format: WHATWG HTML "Server-sent events" — fields `event:` and
 * `data:`, events separated by a blank line).
 *
 * Runtime code lives in THIS file only and imports nothing at runtime, so the
 * unit tests run it directly with `node --test` (Node strips the types).
 */

import type {
  AlertList,
  ApiErrorKind,
  AskFinalEvent,
  AskStatusEvent,
  DecisionAction,
  DecisionResult,
  Me,
  TriageResult,
} from "./types";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  constructor(kind: ApiErrorKind, message: string, status: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }
}

/** The friendly sentence the UI shows for each failure. */
export function friendlyMessage(kind: ApiErrorKind, detail = ""): string {
  switch (kind) {
    case "unauthorized":
      return "Your sign-in has expired. Please sign in again.";
    case "budget":
      return "The assistant's budget has been reached. Please try again later or contact the admin.";
    case "forbidden":
      return /role/i.test(detail)
        ? "Your account has no SOC role yet. Ask the admin to give you the analyst role."
        : "You do not have access to this item.";
    case "not_found":
      return "That item was not found.";
    case "invalid":
      return "The request was not accepted. Check what you entered.";
    case "rate_limited":
      return "Too many requests right now. Please wait a minute and try again.";
    case "server":
      return "The assistant had a problem. Please try again.";
    case "unavailable":
      return "Wazuh lab is not running (soc-worker: make up-live).";
    case "network":
      return "Cannot reach the assistant. Check your connection and try again.";
    case "aborted":
      return "Cancelled.";
    case "protocol":
      return "The assistant sent an unexpected reply. Please try again.";
    case "not_configured":
      return "The SOC assistant is not configured on this site yet.";
  }
}

export function kindForStatus(status: number): ApiErrorKind {
  if (status === 401) return "unauthorized";
  if (status === 402) return "budget";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 422 || status === 400) return "invalid";
  if (status === 429) return "rate_limited";
  return "server";
}

async function errorFrom(response: Response): Promise<ApiError> {
  let detail = "";
  try {
    const body: unknown = await response.json();
    const d = (body as { detail?: unknown } | null)?.detail;
    if (typeof d === "string") detail = d;
  } catch {
    /* not JSON — the status alone decides */
  }
  const kind = kindForStatus(response.status);
  return new ApiError(kind, friendlyMessage(kind, detail), response.status);
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof DOMException && error.name === "AbortError") {
    return new ApiError("aborted", friendlyMessage("aborted"));
  }
  return new ApiError("network", friendlyMessage("network"));
}

export interface ApiOptions {
  /** Gateway base URL, e.g. http://127.0.0.1:8000 (no trailing slash needed). */
  readonly baseUrl: string;
  /** Bearer token; null means "not signed in". */
  readonly token: string | null;
  readonly signal?: AbortSignal;
}

function url(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}${path}`;
}

async function call<T>(options: ApiOptions, path: string, init: RequestInit = {}): Promise<T> {
  if (options.baseUrl === "") throw new ApiError("not_configured", friendlyMessage("not_configured"));
  if (options.token === null) throw new ApiError("unauthorized", friendlyMessage("unauthorized"), 401);
  let response: Response;
  try {
    response = await fetch(url(options.baseUrl, path), {
      ...init,
      signal: options.signal,
      headers: {
        Authorization: `Bearer ${options.token}`,
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
    });
  } catch (error) {
    throw toApiError(error);
  }
  if (!response.ok) throw await errorFrom(response);
  try {
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw toApiError(error);
    throw new ApiError("protocol", friendlyMessage("protocol"));
  }
}

export function getMe(options: ApiOptions): Promise<Me> {
  return call<Me>(options, "/me");
}

export interface AlertQuery {
  /** 1–720. */
  readonly hours?: number;
  /** 0–15. */
  readonly minLevel?: number;
  /** 1–100. */
  readonly limit?: number;
}

/**
 * GET /alerts — recent lab alerts for the Triage list. FREE: no LLM call.
 * A 502 here means the Wazuh lab is down, so it becomes "unavailable" (other
 * endpoints keep "server" for 5xx).
 */
export async function listAlerts(options: ApiOptions, query: AlertQuery = {}): Promise<AlertList> {
  const params = new URLSearchParams({
    hours: String(query.hours ?? 24),
    min_level: String(query.minLevel ?? 3),
    limit: String(query.limit ?? 20),
  });
  let list: AlertList;
  try {
    list = await call<AlertList>(options, `/alerts?${params.toString()}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 502) {
      throw new ApiError("unavailable", friendlyMessage("unavailable"), 502);
    }
    throw error;
  }
  if (!Array.isArray((list as { alerts?: unknown } | null)?.alerts)) {
    throw new ApiError("protocol", friendlyMessage("protocol"));
  }
  return list;
}

/** Badge tone for a Wazuh rule level: >= 10 high (red), 7–9 medium (amber), else low (grey). */
export function levelTone(level: number): "high" | "medium" | "low" {
  if (level >= 10) return "high";
  if (level >= 7) return "medium";
  return "low";
}

export function runTriage(
  options: ApiOptions,
  alertId: string,
  analystContext: string,
): Promise<TriageResult> {
  return call<TriageResult>(options, `/triage/${encodeURIComponent(alertId)}`, {
    method: "POST",
    body: JSON.stringify({ analyst_context: analystContext, approve_escalation_ticket: false }),
  });
}

export function decide(
  options: ApiOptions,
  noteId: number,
  action: DecisionAction,
  comment?: string,
): Promise<DecisionResult> {
  return call<DecisionResult>(options, `/notes/${noteId}/decision`, {
    method: "POST",
    body: JSON.stringify(comment ? { action, comment } : { action }),
  });
}

// ── Server-Sent Events ──────────────────────────────────────────────────────

export interface SseEvent {
  readonly event: string;
  readonly data: string;
}

/**
 * Incremental parser: feed it decoded text chunks in any split; it returns the
 * complete events found so far. Handles CRLF/LF, multi-line `data:`, comment
 * lines (`:`), a single optional space after the colon, and a default event
 * name of "message".
 */
export function createSseParser(): (chunk: string, flush?: boolean) => SseEvent[] {
  let buffer = "";
  return (chunk: string, flush = false): SseEvent[] => {
    buffer += chunk;
    const events: SseEvent[] = [];
    const blocks = buffer.replace(/\r\n?/g, "\n").split("\n\n");
    buffer = flush ? "" : (blocks.pop() ?? "");
    for (const block of blocks) {
      if (block.trim() === "") continue;
      let event = "message";
      const data: string[] = [];
      for (const line of block.split("\n")) {
        if (line === "" || line.startsWith(":")) continue;
        const colon = line.indexOf(":");
        const field = colon === -1 ? line : line.slice(0, colon);
        let value = colon === -1 ? "" : line.slice(colon + 1);
        if (value.startsWith(" ")) value = value.slice(1);
        if (field === "event") event = value;
        else if (field === "data") data.push(value);
      }
      events.push({ event, data: data.join("\n") });
    }
    return events;
  };
}

export interface AskHandlers {
  readonly onStatus?: (status: AskStatusEvent) => void;
}

/**
 * POST /ask and read the stream to the end. Resolves with the `final` event;
 * rejects with an ApiError (HTTP errors arrive as real status codes because the
 * gateway checks budget/role BEFORE the stream starts).
 */
export async function ask(
  options: ApiOptions,
  question: string,
  conversationId: string | null,
  handlers: AskHandlers = {},
): Promise<AskFinalEvent> {
  if (options.baseUrl === "") throw new ApiError("not_configured", friendlyMessage("not_configured"));
  if (options.token === null) throw new ApiError("unauthorized", friendlyMessage("unauthorized"), 401);
  let response: Response;
  try {
    response = await fetch(url(options.baseUrl, "/ask"), {
      method: "POST",
      signal: options.signal,
      headers: {
        Authorization: `Bearer ${options.token}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify(
        conversationId === null ? { question } : { question, conversation_id: conversationId },
      ),
    });
  } catch (error) {
    throw toApiError(error);
  }
  if (!response.ok) throw await errorFrom(response);
  if (response.body === null) throw new ApiError("protocol", friendlyMessage("protocol"));

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parse = createSseParser();
  let final: AskFinalEvent | null = null;

  const handle = (events: SseEvent[]): void => {
    for (const e of events) {
      if (e.event === "status") {
        const parsed = safeJson(e.data) as AskStatusEvent | null;
        if (parsed !== null) handlers.onStatus?.(parsed);
      } else if (e.event === "final") {
        const parsed = safeJson(e.data) as AskFinalEvent | null;
        if (parsed === null || typeof parsed.answer?.answer !== "string") {
          throw new ApiError("protocol", friendlyMessage("protocol"));
        }
        final = parsed;
      }
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      handle(parse(decoder.decode(value, { stream: true })));
    }
    handle(parse(decoder.decode(), true));
  } catch (error) {
    throw toApiError(error);
  }
  if (final === null) throw new ApiError("protocol", friendlyMessage("protocol"));
  return final;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// ── Pure helpers ────────────────────────────────────────────────────────────

/**
 * A handbook citation (`knowledge/<path>`) → this site's page path
 * (`/docs/<path>/`; trailing slash matches next.config `trailingSlash: true`;
 * Next's Link prepends any basePath). Anything else → null (shown as text).
 */
export function citationHref(stableId: string): string | null {
  const m = /^knowledge\/([a-z0-9-]+(?:\/[a-z0-9-]+)*)$/.exec(stableId.trim());
  return m === null ? null : `/docs/${m[1]}/`;
}

/**
 * An alert id the gateway accepts, or null.
 * - Fixture ids: EV-A001 … EV-A040 (normalised to upper case); any other "EV-…" is a typo → null.
 * - Live Wazuh ids (e.g. 1795675687.6788): the gateway's own rule, [A-Za-z0-9._-]{1,64}.
 */
export function normaliseAlertId(input: string): string | null {
  const id = input.trim();
  if (/^EV-/i.test(id)) {
    const m = /^EV-A(\d{3})$/i.exec(id);
    if (m === null) return null;
    const n = Number(m[1]);
    return n >= 1 && n <= 40 ? `EV-A${m[1]}` : null;
  }
  return /^[A-Za-z0-9._-]{1,64}$/.test(id) ? id : null;
}

/** The exact decline text the gateway returns for out-of-scope questions. */
export const DECLINE_TEXT =
  "This is a SOC Analyst Lab. Please ask only cybersecurity-related questions. JazakAllah.";

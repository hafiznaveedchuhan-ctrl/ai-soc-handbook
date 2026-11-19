// Unit tests for the SOC assistant's API client (Feature 07). Offline — `fetch`
// is replaced per test; no network, no paid call.
// Run: node --test tests/unit/   (Node >= 24 strips the TypeScript types)
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ApiError,
  ask,
  citationHref,
  createSseParser,
  decide,
  DECLINE_TEXT,
  getMe,
  kindForStatus,
  normaliseAlertId,
  runTriage,
} from "../../system/site/lib/soc-api/index.ts";

const API = { baseUrl: "http://api.test.invalid", token: "tok" };

function sseResponse(chunks: string[], status = 200): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
  return new Response(body, { status, headers: { "content-type": "text/event-stream" } });
}

const FINAL = {
  status: "ok",
  request_id: "req-1",
  conversation_id: "conv-1",
  answer: {
    answer: "Event 4625 records a failed logon.",
    scope: "in_scope",
    citations: ["knowledge/windows-events/event-4625"],
    web_sources: [{ url: "https://example.org/x", title: "X", label: "unverified" }],
    not_in_record: false,
    confidence: 0.9,
  },
};
const STREAM =
  'event: status\ndata: {"conversation_id":"conv-1","status":"thinking"}\n\n' +
  `event: final\ndata: ${JSON.stringify(FINAL)}\n\n` +
  "event: done\ndata: [DONE]\n\n";

test("SSE parser handles events split at any byte", () => {
  for (let cut = 1; cut < STREAM.length; cut += 7) {
    const parse = createSseParser();
    const events = [...parse(STREAM.slice(0, cut)), ...parse(STREAM.slice(cut), true)];
    assert.deepEqual(
      events.map((e) => e.event),
      ["status", "final", "done"],
      `cut at ${cut}`,
    );
    assert.equal(events[2]?.data, "[DONE]");
  }
});

test("SSE parser: CRLF, comments, multi-line data, default event name", () => {
  const parse = createSseParser();
  const ev = parse(": keepalive\r\ndata: a\r\ndata: b\r\n\r\n", true);
  assert.deepEqual(ev, [{ event: "message", data: "a\nb" }]);
});

test("ask() returns the final event, reports status, sends conversation_id", async () => {
  let sent: unknown = null;
  let auth = "";
  globalThis.fetch = (async (_u: string, init: RequestInit) => {
    sent = JSON.parse(String(init.body));
    auth = String((init.headers as Record<string, string>)["Authorization"]);
    return sseResponse([STREAM.slice(0, 40), STREAM.slice(40)]);
  }) as typeof fetch;
  const statuses: string[] = [];
  const final = await ask(API, "What is 4625?", "conv-1", { onStatus: (s) => statuses.push(s.status) });
  assert.equal(final.answer.citations[0], "knowledge/windows-events/event-4625");
  assert.deepEqual(statuses, ["thinking"]);
  assert.deepEqual(sent, { question: "What is 4625?", conversation_id: "conv-1" });
  assert.equal(auth, "Bearer tok");
});

test("ask() without a final event is a protocol error", async () => {
  globalThis.fetch = (async () => sseResponse(["event: status\ndata: {}\n\n"])) as typeof fetch;
  await assert.rejects(ask(API, "q", null), (e: unknown) => e instanceof ApiError && e.kind === "protocol");
});

test("HTTP status → error kind, with the 403 role message", async () => {
  assert.equal(kindForStatus(401), "unauthorized");
  assert.equal(kindForStatus(402), "budget");
  assert.equal(kindForStatus(429), "rate_limited");
  assert.equal(kindForStatus(503), "server");
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ detail: "no soc-worker role assigned" }), { status: 403 })) as typeof fetch;
  await assert.rejects(getMe(API), (e: unknown) => {
    assert.ok(e instanceof ApiError);
    assert.equal(e.kind, "forbidden");
    assert.match(e.message, /no SOC role/);
    return true;
  });
});

test("network failure and abort map to their kinds", async () => {
  globalThis.fetch = (async () => {
    throw new TypeError("Failed to fetch");
  }) as typeof fetch;
  await assert.rejects(getMe(API), (e: unknown) => e instanceof ApiError && e.kind === "network");
  globalThis.fetch = (async () => {
    throw new DOMException("aborted", "AbortError");
  }) as typeof fetch;
  await assert.rejects(runTriage(API, "EV-A001", ""), (e: unknown) => e instanceof ApiError && e.kind === "aborted");
});

test("not signed in / not configured never call fetch", async () => {
  let called = false;
  globalThis.fetch = (async () => {
    called = true;
    return new Response("{}");
  }) as typeof fetch;
  await assert.rejects(getMe({ ...API, token: null }), (e: unknown) => e instanceof ApiError && e.kind === "unauthorized");
  await assert.rejects(getMe({ ...API, baseUrl: "" }), (e: unknown) => e instanceof ApiError && e.kind === "not_configured");
  assert.equal(called, false);
});

test("triage and decision send the gateway's body shapes", async () => {
  const bodies: unknown[] = [];
  const urls: string[] = [];
  globalThis.fetch = (async (u: string, init: RequestInit) => {
    urls.push(u);
    bodies.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;
  await runTriage(API, "EV-A007", "user on leave");
  await decide(API, 12, "change", "wrong host");
  await decide(API, 12, "approve");
  assert.deepEqual(urls, [
    "http://api.test.invalid/triage/EV-A007",
    "http://api.test.invalid/notes/12/decision",
    "http://api.test.invalid/notes/12/decision",
  ]);
  assert.deepEqual(bodies, [
    { analyst_context: "user on leave", approve_escalation_ticket: false },
    { action: "change", comment: "wrong host" },
    { action: "approve" },
  ]);
});

test("citationHref maps stable ids and rejects anything else", () => {
  assert.equal(citationHref("knowledge/windows-events/event-4625"), "/docs/windows-events/event-4625/");
  assert.equal(citationHref("knowledge/rules-map/severity-model"), "/docs/rules-map/severity-model/");
  assert.equal(citationHref("https://evil.example/x"), null);
  assert.equal(citationHref("knowledge/../etc"), null);
  assert.equal(citationHref("javascript:alert(1)"), null);
});

test("alert ids EV-A001…EV-A040 only", () => {
  assert.equal(normaliseAlertId(" ev-a007 "), "EV-A007");
  assert.equal(normaliseAlertId("EV-A040"), "EV-A040");
  assert.equal(normaliseAlertId("EV-A000"), null);
  assert.equal(normaliseAlertId("EV-A041"), null);
  assert.equal(normaliseAlertId("EV-7"), null);
});

test("decline text matches the gateway's exact sentence", () => {
  assert.equal(DECLINE_TEXT, "This is a SOC Analyst Lab. Please ask only cybersecurity-related questions. JazakAllah.");
});

// Mock of the soc-worker gateway for the assistant tests (shapes: fixtures/README.txt).
import { readFileSync } from "node:fs";
import path from "node:path";

import type { Page, Route } from "@playwright/test";

import { API } from "./playwright.config";

const FIX = path.join(import.meta.dirname, "fixtures");
export const fixture = (name: string): string => readFileSync(path.join(FIX, name), "utf8");
export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "Authorization, Content-Type",
  "access-control-allow-methods": "GET, POST",
};

interface Captured {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
  readonly auth: string | null;
}

export type Handler = (route: Route, path: string, body: unknown) => Promise<void> | void;

/** Mock the gateway. Default answers: /me analyst, /alerts 3 live alerts, /ask final, /triage note, decisions echo. */
export async function mockApi(page: Page, overrides: Record<string, Handler> = {}): Promise<Captured[]> {
  const calls: Captured[] = [];
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const p = new URL(req.url()).pathname;
    const raw = req.postData();
    const body: unknown = raw ? JSON.parse(raw) : null;
    calls.push({ method: req.method(), path: p, body, auth: req.headers()["authorization"] ?? null });
    const key = Object.keys(overrides).find((k) => p === k || (k.endsWith("*") && p.startsWith(k.slice(0, -1))));
    if (key !== undefined) return overrides[key]!(route, p, body);
    if (p === "/me") return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: fixture("me-analyst.json") });
    if (p === "/alerts") return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: fixture("alerts-live.json") });
    if (p === "/ask") return route.fulfill({ status: 200, headers: CORS, contentType: "text/event-stream", body: fixture("ask-final.sse") });
    if (p.startsWith("/triage/")) return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: fixture("triage-ev-a001.json") });
    const m = /^\/notes\/(\d+)\/decision$/.exec(p);
    if (m) {
      const action = (body as { action: string }).action;
      return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({ decision_id: 9, note_id: Number(m[1]), action, decided_by: "auth0|test-analyst" }) });
    }
    return route.fulfill({ status: 404, headers: CORS, contentType: "application/json", body: '{"detail":"not found"}' });
  });
  return calls;
}

export const status = (code: number, detail: string): Handler => (route) =>
  route.fulfill({ status: code, headers: CORS, contentType: "application/json", body: JSON.stringify({ detail }) });


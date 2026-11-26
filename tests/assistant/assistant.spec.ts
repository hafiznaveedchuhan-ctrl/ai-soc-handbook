// SOC Analyst Assistant — mocked e2e (Feature 07). See playwright.config.ts.
import { expect, test, type Page } from "@playwright/test";

import { CORS, fixture, mockApi, status, type Handler } from "./mock";
import { AUTH, ORIGIN } from "./playwright.config";

const DOC = "/docs/windows-events/event-4625/";

async function signIn(page: Page): Promise<void> {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      "ksor.session",
      JSON.stringify({ subject: "auth0|test-analyst", name: "Test Analyst", email: "analyst@example.test", accessToken: "test-access-token", expiresAt: Date.now() + 3_600_000 }),
    );
  });
}

async function openPanel(page: Page): Promise<void> {
  await page.getByTestId("assistant-launcher").click();
  await expect(page.getByTestId("assistant-panel")).toBeVisible();
}

test("the panel is not loaded until the launcher is used", async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto(DOC);
  await expect(page.getByTestId("assistant-launcher")).toBeVisible();
  await expect(page.getByTestId("assistant-panel")).toHaveCount(0);
  expect(calls).toHaveLength(0);
});

test("signed out: sign-in state, and the Auth0 round trip returns to the same page", async ({ page }) => {
  await mockApi(page);
  let authorizeUrl: URL | null = null;
  await page.route(`${AUTH}/.well-known/oauth-authorization-server`, (r) => r.fulfill({ status: 404, headers: CORS, body: "" }));
  await page.route(`${AUTH}/.well-known/openid-configuration`, (r) =>
    r.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({ issuer: `${AUTH}/`, authorization_endpoint: `${AUTH}/authorize`, token_endpoint: `${AUTH}/oauth/token` }) }),
  );
  await page.route(`${AUTH}/authorize**`, (r) => {
    authorizeUrl = new URL(r.request().url());
    const back = new URL(`${ORIGIN}/auth/callback/`);
    back.searchParams.set("code", "test-code");
    back.searchParams.set("state", authorizeUrl.searchParams.get("state") ?? "");
    return r.fulfill({ status: 302, headers: { location: back.toString() } });
  });
  const idToken = ["e30", Buffer.from(JSON.stringify({ sub: "auth0|test-analyst", email: "analyst@example.test" })).toString("base64url"), "sig"].join(".");
  await page.route(`${AUTH}/oauth/token`, (r) =>
    r.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({ access_token: "test-access-token", id_token: idToken, expires_in: 3600 }) }),
  );

  await page.goto(DOC);
  await openPanel(page);
  await expect(page.getByText("Sign in to ask the SOC assistant")).toBeVisible();
  const toAuth0 = page.waitForRequest((r) => r.url().startsWith(`${AUTH}/authorize`));
  await page.getByTestId("assistant-panel").getByRole("button", { name: "Sign in" }).click();
  await toAuth0;
  await page.waitForURL("**/auth/callback/**");
  await page.waitForURL((url) => url.pathname === DOC);
  const u = authorizeUrl as URL | null;
  expect(u?.searchParams.get("audience")).toBe("https://soc-worker-api");
  expect(u?.searchParams.get("client_id")).toBe("test-spa-client");
  expect(u?.searchParams.get("code_challenge_method")).toBe("S256");
  expect(u?.searchParams.get("response_type")).toBe("code");

  await openPanel(page);
  await expect(page.getByTestId("assistant-account")).toContainText("analyst@example.test");
  await expect(page.getByTestId("assistant-role")).toHaveText("analyst");
});

test("Ask: streamed answer with clickable citations, unverified web source, follow-up keeps the conversation", async ({ page }) => {
  await signIn(page);
  const calls = await mockApi(page);
  await page.goto(DOC);
  await openPanel(page);
  const input = page.getByLabel("Your question");
  await input.fill("What does 0xC000006A mean?");
  await input.press("Enter");
  const answer = page.getByTestId("ask-answer").first();
  await expect(answer).toContainText("misspelled or bad password");
  const cite = answer.getByTestId("ask-citation").first();
  await expect(cite).toHaveAttribute("href", "/docs/windows-events/event-4625/");
  await expect(answer).toContainText("unverified web source");

  await input.fill("And for a service account?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByTestId("ask-answer")).toHaveCount(2);
  const asks = calls.filter((c) => c.path === "/ask");
  expect(asks[0]?.body).toEqual({ question: "What does 0xC000006A mean?" });
  expect(asks[1]?.body).toEqual({ question: "And for a service account?", conversation_id: "conv-test-1" });
  expect(asks[0]?.auth).toBe("Bearer test-access-token");

  await cite.click();
  await expect(page).toHaveURL(/\/docs\/windows-events\/event-4625\/$/);
});

test("Ask: the out-of-scope decline is shown exactly as sent", async ({ page }) => {
  await signIn(page);
  await mockApi(page, {
    "/ask": (r) => r.fulfill({ status: 200, headers: CORS, contentType: "text/event-stream", body: fixture("ask-decline.sse") }),
  });
  await page.goto(DOC);
  await openPanel(page);
  await page.getByLabel("Your question").fill("Write me a poem");
  await page.getByLabel("Your question").press("Enter");
  await expect(page.getByTestId("ask-answer")).toHaveText(
    "This is a SOC Analyst Lab. Please ask only cybersecurity-related questions. JazakAllah.",
  );
});

test("Triage: id validation, note, and all three human decisions", async ({ page }) => {
  await signIn(page);
  const calls = await mockApi(page);
  await page.goto(DOC);
  await openPanel(page);
  await page.getByRole("tab", { name: "Triage" }).click();
  const id = page.getByLabel("Alert id");
  await id.fill("EV-A099");
  await expect(page.getByText("Not a valid alert id.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Run triage" })).toBeDisabled();
  await id.fill("ev-a001");
  await page.getByLabel("Analyst context").fill("user is on leave");
  await page.getByRole("button", { name: "Run triage" }).click();
  const note = page.getByTestId("triage-note");
  await expect(note).toContainText("Triage note #42");
  await expect(note).toContainText("Needs more information");
  await expect(note).toContainText("Final decision: human analyst");
  expect(calls.find((c) => c.path === "/triage/EV-A001")?.body).toEqual({ analyst_context: "user is on leave", approve_escalation_ticket: false });

  await note.getByRole("button", { name: "Change" }).click();
  await expect(note.getByRole("button", { name: "Submit change" })).toBeDisabled();
  await note.getByLabel("What should change? (required)").fill("Source is our VPN");
  await note.getByRole("button", { name: "Submit change" }).click();
  await expect(page.getByTestId("triage-decision")).toContainText("Recorded: change");
  expect(calls.find((c) => c.path === "/notes/42/decision")?.body).toEqual({ action: "change", comment: "Source is our VPN" });
});

for (const action of ["Approve", "Escalate"] as const) {
  test(`Triage: ${action} records the decision`, async ({ page }) => {
    await signIn(page);
    const calls = await mockApi(page);
    await page.goto(DOC);
    await openPanel(page);
    await page.getByRole("tab", { name: "Triage" }).click();
    await page.getByLabel("Alert id").fill("EV-A001");
    await page.getByRole("button", { name: "Run triage" }).click();
    await page.getByTestId("triage-note").getByRole("button", { name: action }).click();
    await expect(page.getByTestId("triage-decision")).toContainText(`Recorded: ${action.toLowerCase()}`);
    expect(calls.filter((c) => c.path === "/notes/42/decision").map((c) => c.body)).toEqual([{ action: action.toLowerCase() }]);
  });
}

const ERRORS: { name: string; on: string; handler: Handler; kind: string; text: RegExp }[] = [
  { name: "403 no role", on: "/me", handler: status(403, "no soc-worker role assigned"), kind: "forbidden", text: /no SOC role yet/ },
  { name: "401 expired", on: "/ask", handler: status(401, "invalid token"), kind: "unauthorized", text: /sign in again/i },
  { name: "402 budget", on: "/ask", handler: status(402, "LLM budget reached ($5.00)"), kind: "budget", text: /budget has been reached/ },
  { name: "429 rate limit", on: "/ask", handler: status(429, "rate limit"), kind: "rate_limited", text: /wait a minute/ },
  { name: "5xx", on: "/ask", handler: status(503, "upstream"), kind: "server", text: /had a problem/ },
  { name: "network", on: "/ask", handler: (r) => r.abort("internetdisconnected"), kind: "network", text: /Cannot reach the assistant/ },
];

for (const e of ERRORS) {
  test(`error state: ${e.name}`, async ({ page }) => {
    await signIn(page);
    await mockApi(page, { [e.on]: e.handler });
    await page.goto(DOC);
    await openPanel(page);
    if (e.on === "/ask") {
      await page.getByLabel("Your question").fill("What is 4625?");
      await page.getByLabel("Your question").press("Enter");
    }
    const alert = page.locator(`[data-error-kind="${e.kind}"]`);
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(e.text);
    if (e.kind === "unauthorized") await expect(alert.getByRole("button", { name: "Sign in again" })).toBeVisible();
    if (["rate_limited", "server", "network"].includes(e.kind)) await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
  });
}

test("keyboard only: open, focus is inside the dialog, Esc closes and returns focus", async ({ page }) => {
  await signIn(page);
  await mockApi(page);
  await page.goto(DOC);
  await page.getByTestId("assistant-launcher").focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "SOC Analyst Assistant" });
  await expect(dialog).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
  await page.getByRole("tab", { name: "Ask" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Triage" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("assistant-launcher")).toBeFocused();
});

test.describe("mobile", () => {
  // A phone has no reserved scrollbar gutter; emulate one rather than shrinking a desktop window.
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
test("mobile: the panel fills the screen", async ({ page }) => {
  await signIn(page);
  await mockApi(page);
  await page.goto(DOC);
  await openPanel(page);
  const box = await page.getByTestId("assistant-panel").boundingBox();
  const viewport = await page.evaluate(() => document.documentElement.clientWidth);
  expect(box?.width).toBeGreaterThanOrEqual(viewport - 1);
});
});

test("light and dark: the panel follows the site theme", async ({ page }) => {
  await mockApi(page);
  const bg = async (theme: string): Promise<string> => {
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    await page.goto(DOC);
    await openPanel(page);
    return page.getByTestId("assistant-panel").evaluate((el) => getComputedStyle(el).backgroundColor);
  };
  const dark = await bg("dark");
  const light = await bg("light");
  expect(dark).not.toBe(light);
});

test("Create account opens the issuer's sign-up screen", async ({ page }) => {
  await mockApi(page);
  await page.route(`${AUTH}/.well-known/oauth-authorization-server`, (r) => r.fulfill({ status: 404, headers: CORS, body: "" }));
  await page.route(`${AUTH}/.well-known/openid-configuration`, (r) =>
    r.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({ issuer: `${AUTH}/`, authorization_endpoint: `${AUTH}/authorize`, token_endpoint: `${AUTH}/oauth/token` }) }),
  );
  await page.route(`${AUTH}/authorize**`, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<h1>signup</h1>" }));
  await page.goto(DOC);
  await page.getByTestId("assistant-launcher").click();
  const req = page.waitForRequest((r) => r.url().startsWith(`${AUTH}/authorize`));
  await page.getByTestId("assistant-panel").getByRole("button", { name: "Create account" }).click();
  const u = new URL((await req).url());
  expect(u.searchParams.get("screen_hint")).toBe("signup");
  expect(u.searchParams.get("prompt")).toBe("login");
  expect(u.searchParams.get("audience")).toBe("https://soc-worker-api");
});

test("Sign out ends the issuer session with id_token_hint and returns to the site root", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("ksor.session", JSON.stringify({ subject: "auth0|t", name: null, email: "analyst@example.test", accessToken: "test-access-token", idToken: "test-id-token", expiresAt: Date.now() + 3_600_000 }));
  });
  await mockApi(page);
  await page.route(`${AUTH}/.well-known/oauth-authorization-server`, (r) => r.fulfill({ status: 404, headers: CORS, body: "" }));
  await page.route(`${AUTH}/.well-known/openid-configuration`, (r) =>
    r.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({ issuer: `${AUTH}/`, authorization_endpoint: `${AUTH}/authorize`, token_endpoint: `${AUTH}/oauth/token`, end_session_endpoint: `${AUTH}/oidc/logout` }) }),
  );
  await page.route(`${AUTH}/oidc/logout**`, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<h1>logged out</h1>" }));
  await page.goto(DOC);
  await page.getByTestId("assistant-launcher").click();
  const req = page.waitForRequest((r) => r.url().startsWith(`${AUTH}/oidc/logout`));
  await page.getByTestId("assistant-account").getByRole("button", { name: "Sign out" }).click();
  const u = new URL((await req).url());
  expect(u.searchParams.get("id_token_hint")).toBe("test-id-token");
  expect(u.searchParams.get("post_logout_redirect_uri")).toBe(`${ORIGIN}/`);
  expect(u.searchParams.get("client_id")).toBe("test-spa-client");
});

// ---- Owner-reported auth bugs (2026-11-19) -------------------------------------------------

/** Mock the issuer. `autoReturn`: authorize answers straight back to the callback with a code. */
async function mockIssuer(page: Page, opts: { claims?: Record<string, unknown>; autoReturn?: boolean } = {}): Promise<string[]> {
  const states: string[] = [];
  await page.route(`${AUTH}/.well-known/oauth-authorization-server`, (r) => r.fulfill({ status: 404, headers: CORS, body: "" }));
  await page.route(`${AUTH}/.well-known/openid-configuration`, (r) =>
    r.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({ issuer: `${AUTH}/`, authorization_endpoint: `${AUTH}/authorize`, token_endpoint: `${AUTH}/oauth/token` }) }),
  );
  await page.route(`${AUTH}/authorize**`, (r) => {
    const state = new URL(r.request().url()).searchParams.get("state") ?? "";
    states.push(state);
    if (opts.autoReturn !== true) return r.fulfill({ status: 200, contentType: "text/html", body: "<h1>issuer login page</h1>" });
    const back = new URL(`${ORIGIN}/auth/callback/`);
    back.searchParams.set("code", "test-code");
    back.searchParams.set("state", state);
    return r.fulfill({ status: 302, headers: { location: back.toString() } });
  });
  const claims = { sub: "auth0|test-analyst", email: "analyst@example.test", ...opts.claims };
  const idToken = ["e30", Buffer.from(JSON.stringify(claims)).toString("base64url"), "sig"].join(".");
  await page.route(`${AUTH}/oauth/token`, (r) =>
    r.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({ access_token: "test-access-token", id_token: idToken, expires_in: 3600 }) }),
  );
  return states;
}

test("bug: sign-in started twice in one tab — the issuer answering the FIRST attempt still signs in", async ({ page }) => {
  await mockApi(page);
  const states = await mockIssuer(page);
  await page.goto(DOC);
  await page.getByRole("button", { name: "Sign in" }).first().click();
  await page.waitForURL(`${AUTH}/authorize**`);
  await page.goto(DOC); // back to the site, and Sign in again
  await page.getByRole("button", { name: "Sign in" }).first().click();
  await page.waitForURL(`${AUTH}/authorize**`);
  expect(states).toHaveLength(2);
  expect(states[0]).not.toBe(states[1]);

  await page.goto(`${ORIGIN}/auth/callback/?code=test-code&state=${states[0]}`);
  await page.waitForURL((url) => url.pathname === DOC);
  await expect(page.getByRole("button", { name: /Signed in as/ })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("ksor.oauth.pending"))).toBeNull();
});

test("bug: a double click on Sign in starts ONE flow", async ({ page }) => {
  await mockApi(page);
  const states = await mockIssuer(page);
  await page.goto(DOC);
  const button = page.getByRole("button", { name: "Sign in" }).first();
  await button.dblclick();
  await page.waitForURL(`${AUTH}/authorize**`);
  expect(states).toHaveLength(1);
});

test("bug: consent not accepted — a clear message, a Sign in again button, no stale state left", async ({ page }) => {
  await mockApi(page);
  await mockIssuer(page);
  await page.goto(DOC);
  await page.evaluate(() => sessionStorage.setItem("ksor.oauth.pending", JSON.stringify([{ verifier: "v", state: "s", returnTo: "/" }])));
  await page.goto(`${ORIGIN}/auth/callback/?error=access_denied&error_description=User%20did%20not%20authorize%20the%20request&state=s`);
  await expect(page.getByRole("heading", { name: "Sign-in did not complete" })).toBeVisible();
  await expect(page.getByText(/choose Accept/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in again" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("ksor.oauth.pending"))).toBeNull();
});

test("bug: Create account → back signed in WITH an 'Account created' notice, shown once", async ({ page }) => {
  await mockApi(page);
  await mockIssuer(page, { autoReturn: true });
  await page.goto(DOC);
  await page.getByTestId("assistant-launcher").click();
  await page.getByTestId("assistant-panel").getByRole("button", { name: "Create account" }).click();
  await page.waitForURL((url) => url.pathname === DOC);
  const notice = page.getByTestId("auth-notice");
  await expect(notice).toContainText("Account created");
  await expect(notice).toContainText("analyst@example.test");
  await page.reload();
  await expect(page.getByRole("button", { name: /Signed in as/ })).toBeVisible();
  await expect(page.getByTestId("auth-notice")).toHaveCount(0);
});

test("bug: sign-up from the issuer's own 'Sign up' link is announced when the first-login claim is sent", async ({ page }) => {
  await mockApi(page);
  await mockIssuer(page, { autoReturn: true, claims: { "https://soc-worker/first_login": true } });
  await page.goto(DOC);
  await page.getByRole("button", { name: "Sign in" }).first().click();
  await page.waitForURL((url) => url.pathname === DOC);
  await expect(page.getByTestId("auth-notice")).toContainText("Account created");
});

test("an ordinary sign-in shows no 'Account created' notice", async ({ page }) => {
  await mockApi(page);
  await mockIssuer(page, { autoReturn: true, claims: { "https://soc-worker/first_login": false } });
  await page.goto(DOC);
  await page.getByRole("button", { name: "Sign in" }).first().click();
  await page.waitForURL((url) => url.pathname === DOC);
  await expect(page.getByRole("button", { name: /Signed in as/ })).toBeVisible();
  await expect(page.getByTestId("auth-notice")).toHaveCount(0);
});

test("navbar Create account: opens the sign-up form directly and returns with 'Account created'", async ({ page }) => {
  await mockApi(page);
  await mockIssuer(page, { autoReturn: true, claims: { "https://soc-worker/first_login": true } });
  await page.goto(DOC);
  const req = page.waitForRequest((r) => r.url().startsWith(`${AUTH}/authorize`));
  await page.getByTestId("nav-create-account").click();
  const u = new URL((await req).url());
  expect(u.searchParams.get("screen_hint")).toBe("signup");
  await page.waitForURL((url) => url.pathname === DOC);
  await expect(page.getByTestId("auth-notice")).toContainText("Account created");
});

// ── Recent lab alerts + role `user` (specs/07-soc-assistant/followup-lab-alerts.txt) ──────────

async function openTriage(page: Page): Promise<void> {
  await page.goto(DOC);
  await openPanel(page);
  await page.getByRole("tab", { name: "Triage" }).click();
}

test("lab alerts: not fetched until the Triage tab is opened, then listed with level badges", async ({ page }) => {
  await signIn(page);
  const calls = await mockApi(page);
  await page.goto(DOC);
  await openPanel(page);
  await expect(page.getByRole("tab", { name: "Triage" })).toBeVisible();
  expect(calls.filter((c) => c.path === "/alerts")).toHaveLength(0);

  await page.getByRole("tab", { name: "Triage" }).click();
  const rows = page.getByTestId("lab-alert");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("5712");
  await expect(rows.nth(0)).toContainText("sshd: brute force");
  await expect(rows.nth(0)).toContainText("lab-target");
  await expect(rows.nth(0).locator("[data-tone]")).toHaveAttribute("data-tone", "high");
  await expect(rows.nth(1).locator("[data-tone]")).toHaveAttribute("data-tone", "low");
  await expect(rows.nth(2).locator("[data-tone]")).toHaveAttribute("data-tone", "medium");
  const req = calls.find((c) => c.path === "/alerts");
  expect(req?.method).toBe("GET");
  expect(req?.auth).toBe("Bearer test-access-token");
});

test("lab alerts: clicking a row fills the id and does NOT start a triage", async ({ page }) => {
  await signIn(page);
  const calls = await mockApi(page);
  await openTriage(page);
  await page.getByTestId("lab-alert").first().click();
  await expect(page.getByLabel("Alert id")).toHaveValue("1795675687.6788");
  await expect(page.getByLabel("Alert id")).toBeFocused();
  await expect(page.getByTestId("lab-alert").first()).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Run triage" })).toBeEnabled();
  await page.waitForTimeout(300);
  expect(calls.filter((c) => c.path.startsWith("/triage/"))).toHaveLength(0);

  // Only the analyst's own click on Run triage spends money.
  await page.getByRole("button", { name: "Run triage" }).click();
  await expect(page.getByTestId("triage-note")).toBeVisible();
  expect(calls.filter((c) => c.path.startsWith("/triage/")).map((c) => c.path)).toEqual(["/triage/1795675687.6788"]);
});

test("lab alerts: Refresh fetches again; nothing polls on its own", async ({ page }) => {
  await signIn(page);
  const calls = await mockApi(page);
  await openTriage(page);
  await expect(page.getByTestId("lab-alert")).toHaveCount(3);
  await page.waitForTimeout(1500);
  expect(calls.filter((c) => c.path === "/alerts")).toHaveLength(1);
  await page.getByTestId("lab-alerts").getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByTestId("lab-alert")).toHaveCount(3);
  expect(calls.filter((c) => c.path === "/alerts")).toHaveLength(2);
});

test("lab alerts: 403 hides the list, the id input still works", async ({ page }) => {
  await signIn(page);
  await mockApi(page, { "/alerts": status(403, "this action needs the analyst role") });
  await openTriage(page);
  await expect(page.getByLabel("Alert id")).toBeVisible();
  await expect(page.getByTestId("lab-alerts")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("lab alerts: 502 shows the 'lab is not running' hint", async ({ page }) => {
  await signIn(page);
  await mockApi(page, { "/alerts": status(502, "alerts unavailable") });
  await openTriage(page);
  await expect(page.getByTestId("lab-alerts-down")).toHaveText("Wazuh lab is not running (soc-worker: make up-live).");
});

test("lab alerts: other errors use the usual error notice; empty list says so", async ({ page }) => {
  await signIn(page);
  await mockApi(page, { "/alerts": status(500, "boom") });
  await openTriage(page);
  await expect(page.getByTestId("lab-alerts").getByRole("alert")).toHaveAttribute("data-error-kind", "server");

  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockApi(page, {
    "/alerts": (route) => route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: '{"count":0,"alerts":[]}' }),
  });
  await page.getByTestId("lab-alerts").getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("No lab alerts in the last 24 hours.")).toBeVisible();
});

test("role user: Ask only — no Triage tab, no /alerts call, a 'needs the analyst role' line", async ({ page }) => {
  await signIn(page);
  const calls = await mockApi(page, {
    "/me": (route) => route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: fixture("me-user.json") }),
  });
  await page.goto(DOC);
  await openPanel(page);
  await expect(page.getByTestId("assistant-role")).toHaveText("user");
  await expect(page.getByRole("tab", { name: "Ask" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Triage" })).toHaveCount(0);
  await expect(page.getByTestId("triage-needs-role")).toHaveText("Triage needs the analyst role.");
  await page.getByRole("tab", { name: "Ask" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Ask" })).toBeFocused();
  expect(calls.filter((c) => c.path === "/alerts" || c.path.startsWith("/triage/"))).toHaveLength(0);
});

/**
 * The two halves of an authorization-code flow, as plain functions.
 *
 * Everything is `fetch` and `window.location`. Nothing here needs a server on
 * this origin, which is why a static export can do it at all.
 */

import { authConfig, OAUTH_SCOPE, type AuthConfig } from "./config";
import { discover } from "./discovery";
import { createPkcePair, createState } from "./pkce";
import { clearSession, readSession, setAuthNotice, writeSession, type Session } from "./session";

/**
 * The verifier and state, held across the redirect.
 *
 * `sessionStorage`, not a variable: the browser leaves this origin entirely and
 * comes back to a fresh page load, so anything in memory is gone. It is also
 * not `localStorage` — this is single-flow, single-tab state that should not
 * outlive the tab that started it.
 *
 * Keyed BY STATE, holding the last few attempts, not just one. With a single
 * slot, a second "Sign in" click in the same tab (or Back to the site and
 * Sign in again while the first issuer page was still loading) overwrote the
 * first attempt's state; the issuer then answered the FIRST attempt and the
 * callback reported "Sign-in could not be verified" although the reader had
 * signed in fine (reported by the owner, 2026-11-19). Every attempt this tab
 * started can now complete; one from anywhere else still cannot.
 */
const PENDING = "ksor.oauth.pending";
const MAX_PENDING = 5;

interface Pending {
  readonly verifier: string;
  readonly state: string;
  /** Where the reader was, so sign-in returns them there. */
  readonly returnTo: string;
  /** Started from "Create account" (screen_hint=signup). */
  readonly signup?: boolean;
}

function readPending(): Pending[] {
  try {
    const raw = sessionStorage.getItem(PENDING);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    // Older builds stored one object, not a list.
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return list.filter(
      (p): p is Pending =>
        typeof p === "object" && p !== null && typeof (p as Pending).state === "string" && typeof (p as Pending).verifier === "string",
    );
  } catch {
    return [];
  }
}

function clearPending(): void {
  try {
    sessionStorage.removeItem(PENDING);
  } catch {
    /* nothing to clear */
  }
}

/**
 * Epoch ms of the last start, so a double click does not start two flows.
 * A time window, not a boolean: a boolean set before `location.assign` would
 * survive in the back-forward cache, and Back would return to a button that
 * never works again.
 */
let lastStart = 0;
const START_WINDOW_MS = 3000;

/**
 * The custom claim an Auth0 post-login Action may set on the id_token when this
 * is the user's FIRST login (`event.stats.logins_count === 1`). Optional: when
 * the tenant does not send it, only "Create account" sign-ups are announced.
 */
const FIRST_LOGIN_CLAIM = "https://soc-worker/first_login";

/**
 * Send the reader to the issuer. Returns only if it could not start.
 *
 * `signup: true` opens the issuer's SIGN-UP screen instead of the login screen
 * (Auth0 Universal Login: `screen_hint=signup`, with `prompt=login` so the page
 * shows even when a session already exists — Auth0 docs, "Universal Login →
 * Signup"). The account and its password live in the issuer's user database;
 * this site never sees or stores a password.
 */
export async function beginSignIn(returnTo: string, options: { signup?: boolean } = {}): Promise<void> {
  const config: AuthConfig | null = authConfig;
  if (config === null) return;
  const now = Date.now();
  if (now - lastStart < START_WINDOW_MS) return;
  lastStart = now;

  const { verifier, challenge } = await createPkcePair();
  const state = createState();
  const pending: Pending = { verifier, state, returnTo, ...(options.signup === true ? { signup: true } : {}) };
  sessionStorage.setItem(PENDING, JSON.stringify([...readPending(), pending].slice(-MAX_PENDING)));

  const endpoints = await discover(config.issuer);
  if (endpoints === null) {
    lastStart = 0;
    return;
  }

  const url = new URL(endpoints.authorization_endpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("scope", OAUTH_SCOPE);
  if (config.audience !== null) url.searchParams.set("audience", config.audience);
  if (options.signup === true) {
    url.searchParams.set("screen_hint", "signup");
    url.searchParams.set("prompt", "login");
  }
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  window.location.assign(url.toString());
}

export type CallbackResult =
  | { readonly ok: true; readonly returnTo: string }
  | { readonly ok: false; readonly reason: string };

interface TokenResponse {
  readonly access_token?: unknown;
  readonly id_token?: unknown;
  readonly expires_in?: unknown;
}

/** Claims this site reads. Everything else in the token is ignored. */
interface IdClaims {
  readonly sub?: unknown;
  readonly name?: unknown;
  readonly email?: unknown;
  readonly [FIRST_LOGIN_CLAIM]?: unknown;
}

/** Decode a JWT payload WITHOUT verifying it. Read the caveat before using. */
function decodeClaims(idToken: string): IdClaims | null {
  try {
    const payload = idToken.split(".")[1];
    if (payload === undefined) return null;
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const parsed: unknown = JSON.parse(json);
    return typeof parsed === "object" && parsed !== null ? (parsed as IdClaims) : null;
  } catch {
    return null;
  }
}

const str = (value: unknown): string | null => (typeof value === "string" ? value : null);

/**
 * Redeem the code the issuer sent back, and store the session.
 *
 * The id_token's claims are decoded, NOT verified, and that is deliberate: they
 * are used only to render a name in this browser's own navbar. A forged token
 * would let a reader lie to themselves about their own display name and nothing
 * else — no content is gated on it, and the ACCESS token is verified by the
 * server that actually accepts it (the door checks signature, issuer and
 * audience per request). Verifying here would mean shipping a JWKS client to
 * defend against the reader's own devtools.
 */
export async function completeSignIn(params: URLSearchParams): Promise<CallbackResult> {
  const config: AuthConfig | null = authConfig;
  if (config === null) return { ok: false, reason: "This record does not offer sign-in." };

  // Read once and clear on EVERY outcome, errors included, so a failed attempt
  // never leaves stale state behind for the next one.
  const attempts = readPending();
  clearPending();

  const issuerError = params.get("error");
  if (issuerError !== null) {
    if (issuerError === "access_denied") {
      return {
        ok: false,
        reason:
          "The sign-in page was closed or its permission request was not accepted. Sign in again and choose Accept.",
      };
    }
    return { ok: false, reason: params.get("error_description") ?? issuerError };
  }

  if (attempts.length === 0) {
    return { ok: false, reason: "This sign-in did not start in this tab. Sign in again from here." };
  }

  // CSRF: the state must be one this tab generated. Checked before the code is
  // sent anywhere, so a planted code is never redeemed.
  const pending = attempts.find((p) => p.state === params.get("state"));
  if (pending === undefined) {
    return { ok: false, reason: "Sign-in could not be verified (it was started in another tab). Sign in again." };
  }
  const code = params.get("code");
  if (code === null) return { ok: false, reason: "The issuer returned no authorization code." };

  // No `credentials: "include"`: a public PKCE client sends no cookies, and
  // sending them is refused outright by browsers against a wildcard CORS origin.
  const endpoints = await discover(config.issuer);
  if (endpoints === null) {
    return { ok: false, reason: "The authorization server published no metadata document." };
  }

  const response = await fetch(endpoints.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: config.redirectUri,
      client_id: config.clientId,
      code_verifier: pending.verifier,
    }),
  });
  if (!response.ok) {
    return { ok: false, reason: `The issuer refused the exchange (${response.status}).` };
  }

  const token = (await response.json()) as TokenResponse;
  const accessToken = str(token.access_token);
  if (accessToken === null) return { ok: false, reason: "The issuer returned no access token." };

  const claims = typeof token.id_token === "string" ? decodeClaims(token.id_token) : null;
  const lifetime = typeof token.expires_in === "number" ? token.expires_in : 3600;
  const session: Session = {
    subject: str(claims?.sub) ?? "unknown",
    name: str(claims?.name),
    email: str(claims?.email),
    accessToken,
    expiresAt: Date.now() + lifetime * 1000,
    idToken: str(token.id_token),
  };
  writeSession(session);

  // "Account created" notice. Auth0 signs a new account straight in, so
  // without this the reader sees no sign that sign-up worked. The claim wins
  // when the tenant sends it (it also covers a sign-up started from the
  // issuer's own "Sign up" link); otherwise "Create account" is the signal.
  const firstLogin = claims?.[FIRST_LOGIN_CLAIM];
  const created = typeof firstLogin === "boolean" ? firstLogin : pending.signup === true;
  if (created) setAuthNotice({ kind: "account-created", who: session.name ?? session.email });

  return { ok: true, returnTo: pending.returnTo };
}

/**
 * Forget the session here AND end it at the issuer, then come back to `returnTo`.
 *
 * Clearing only this tab would leave the issuer's own session alive, so the
 * next "Sign in" would return silently as the same person — wrong on a shared
 * analyst machine. OpenID RP-initiated logout is used when the provider
 * publishes `end_session_endpoint`; otherwise Auth0's `/v2/logout`
 * (`client_id` + `returnTo`; returnTo must be in the application's Allowed
 * Logout URLs — Auth0 docs: Authentication API → Logout).
 */
export async function signOut(returnTo: string): Promise<void> {
  const idToken = readSession()?.idToken ?? null;
  clearSession();
  const config: AuthConfig | null = authConfig;
  if (config === null) return;
  const endpoints = await discover(config.issuer);
  if (endpoints?.end_session_endpoint !== undefined) {
    const url = new URL(endpoints.end_session_endpoint);
    url.searchParams.set("client_id", config.clientId);
    url.searchParams.set("post_logout_redirect_uri", returnTo);
    if (idToken !== null) url.searchParams.set("id_token_hint", idToken);
    window.location.assign(url.toString());
    return;
  }
  const url = new URL("v2/logout", config.issuer.endsWith("/") ? config.issuer : `${config.issuer}/`);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("returnTo", returnTo);
  window.location.assign(url.toString());
}

/**
 * Where the issuer returns the reader after sign-out: the site root. Auth0 only
 * redirects to an exact entry in the application's Allowed Logout URLs, so the
 * root (registered) is used rather than the current page (not registered).
 */
export function signOutReturnUrl(): string {
  const base = process.env["NEXT_PUBLIC_KSOR_BASE_PATH"] ?? "";
  return `${window.location.origin}${base}/`;
}

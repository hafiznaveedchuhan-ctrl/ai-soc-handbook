/**
 * The reader's identity, for as long as the tab is open.
 *
 * Storage is `sessionStorage`, deliberately, and it is the one decision here
 * worth arguing about. The alternative — `localStorage` with long-lived tokens
 * — is what the predecessor did and is what NOT to copy: a token readable by
 * any script on the origin, surviving for days, for a feature that grants no
 * access to anything on this site. The blast radius should match the benefit.
 *
 * So: per-tab, gone when the tab closes, and no refresh token is requested at
 * all. Signing in again is one redirect through an issuer that already knows
 * the reader; it is not worth holding a long-lived credential to avoid.
 */

const KEY = "ksor.session";

export interface Session {
  /** The `sub` claim — the issuer's stable identifier for this reader. */
  readonly subject: string;
  readonly name: string | null;
  readonly email: string | null;
  /**
   * The access token. When NEXT_PUBLIC_KSOR_OAUTH_AUDIENCE is set it is issued
   * for that API, and the SOC assistant sends it as a Bearer token to the
   * soc-worker gateway, which verifies it. Without an audience it is the
   * issuer's own token and only names the reader.
   */
  readonly accessToken: string;
  /** Epoch milliseconds. A session past this is treated as absent. */
  readonly expiresAt: number;
  /**
   * The id_token, kept only to send as `id_token_hint` on sign-out, so the
   * issuer ends the session without an extra "are you sure?" page (OpenID
   * RP-Initiated Logout). Optional: older sessions do not have it.
   */
  readonly idToken?: string | null;
}

function isSession(value: unknown): value is Session {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v["subject"] === "string" &&
    typeof v["accessToken"] === "string" &&
    typeof v["expiresAt"] === "number" &&
    (v["name"] === null || typeof v["name"] === "string") &&
    (v["email"] === null || typeof v["email"] === "string")
  );
}

/**
 * The stored session, or null.
 *
 * Every failure returns null rather than throwing: storage can be unavailable
 * (private windows, blocked site data), the value can be another version's
 * shape, and none of those are worth breaking a page render over.
 */
export function readSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isSession(parsed)) return null;
    if (Date.now() >= parsed.expiresAt) {
      sessionStorage.removeItem(KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeSession(session: Session): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    /* storage unavailable: the reader stays signed out, which is honest */
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing to do — a session that cannot be read cannot be used */
  }
}

/**
 * A one-time message for the next page this tab shows after the callback —
 * today only "account created". Same storage and lifetime as the session; it
 * is read once and removed, so a reload never repeats it.
 */
const NOTICE_KEY = "ksor.auth.notice";

export interface AuthNotice {
  readonly kind: "account-created";
  /** Name or email to greet, when the token carried one. */
  readonly who: string | null;
}

export function setAuthNotice(notice: AuthNotice): void {
  try {
    sessionStorage.setItem(NOTICE_KEY, JSON.stringify(notice));
  } catch {
    /* storage unavailable: the reader is still signed in, just not told so */
  }
}

export function takeAuthNotice(): AuthNotice | null {
  try {
    const raw = sessionStorage.getItem(NOTICE_KEY);
    sessionStorage.removeItem(NOTICE_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as Partial<AuthNotice>;
    if (parsed.kind !== "account-created") return null;
    return {
      kind: "account-created",
      who: typeof parsed.who === "string" ? parsed.who : null,
    };
  } catch {
    return null;
  }
}

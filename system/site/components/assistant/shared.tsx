"use client";

/**
 * Shared pieces of the SOC Analyst Assistant (Feature 07): configuration, the
 * signed-in session, the caller's role from GET /me, and the error notice every
 * tab uses. Loaded only with the panel (never on page load).
 */

import { AlertTriangle, LogIn, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";

import { Button } from "@/components/ui/button";
import { authConfig } from "@/lib/auth/config";
import { beginSignIn } from "@/lib/auth/flow";
import { readSession, type Session } from "@/lib/auth/session";
import { ApiError, friendlyMessage, getMe, type ApiOptions } from "@/lib/soc-api";
import type { Me } from "@/lib/soc-api/types";

/** Gateway base URL, inlined at build time. Empty → assistant not configured. */
export const SOC_API_URL: string = process.env["NEXT_PUBLIC_SOC_API_URL"]?.trim() ?? "";

/** Sign-in and the API both configured in this build. */
export const assistantConfigured: boolean = authConfig !== null && SOC_API_URL !== "";

export function currentPath(): string {
  return window.location.pathname + window.location.search;
}

export function signInHere(): void {
  void beginSignIn(currentPath());
}

/** Open the issuer's sign-up form; the new account returns to this page signed in. */
export function signUpHere(): void {
  void beginSignIn(currentPath(), { signup: true });
}

/** The tab's session, read after mount (sessionStorage is client-only). */
export function useSession(): { session: Session | null; ready: boolean; refresh: () => void } {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(() => setSession(readSession()), []);
  useEffect(() => {
    setSession(readSession());
    setReady(true);
  }, []);
  return { session, ready, refresh };
}

export function useApiOptions(session: Session | null): ApiOptions {
  return useMemo(
    () => ({ baseUrl: SOC_API_URL, token: session?.accessToken ?? null }),
    [session],
  );
}

export type MeState =
  | { readonly state: "idle" }
  | { readonly state: "loading" }
  | { readonly state: "ok"; readonly me: Me }
  | { readonly state: "error"; readonly error: ApiError };

/** GET /me — free (no LLM call); the role badge and the 403 check come from here. */
export function useMe(session: Session | null): MeState {
  const options = useApiOptions(session);
  const [me, setMe] = useState<MeState>({ state: "idle" });
  useEffect(() => {
    if (session === null || !assistantConfigured) {
      setMe({ state: "idle" });
      return;
    }
    const controller = new AbortController();
    setMe({ state: "loading" });
    getMe({ ...options, signal: controller.signal })
      .then((value) => setMe({ state: "ok", me: value }))
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.kind === "aborted") return;
        setMe({
          state: "error",
          error: error instanceof ApiError ? error : new ApiError("network", friendlyMessage("network")),
        });
      });
    return () => controller.abort();
  }, [session, options]);
  return me;
}

export function ErrorNotice({
  error,
  onRetry,
}: {
  error: ApiError;
  onRetry?: () => void;
}): ReactElement {
  const signIn = error.kind === "unauthorized";
  const retry = onRetry !== undefined && ["rate_limited", "server", "network", "protocol"].includes(error.kind);
  return (
    <div
      role="alert"
      data-error-kind={error.kind}
      className="border-destructive/40 bg-destructive/10 text-foreground flex flex-col gap-2 rounded-lg border p-3 text-sm"
    >
      <p className="flex items-start gap-2">
        <AlertTriangle className="text-destructive mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{error.message}</span>
      </p>
      {signIn || retry ? (
        <div className="flex gap-2">
          {signIn ? (
            <Button size="sm" onClick={signInHere}>
              <LogIn aria-hidden />
              Sign in again
            </Button>
          ) : null}
          {retry ? (
            <Button size="sm" variant="outline" onClick={onRetry}>
              <RotateCcw aria-hidden />
              Try again
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

"use client";

/**
 * Where the issuer sends the reader back.
 *
 * A PAGE, not a route handler. Under `output: "export"` a route handler cannot
 * share a segment with a page, and more to the point there is no server to run
 * one — the whole exchange happens in the browser, which is what lets a static
 * site be an OAuth client at all.
 */

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  beginSignIn,
  completeSignIn,
  type CallbackResult,
} from "@/lib/auth/flow";

/**
 * ONE exchange per page load. React StrictMode (dev) runs effects twice: the
 * first run consumed the single-use pending state and its result was then
 * discarded by the cleanup, so the second run reported "did not start here"
 * even though the issuer had signed the user in (found live, 2026-11-19). Both
 * runs now await the same promise.
 */
let exchange: Promise<CallbackResult> | null = null;

export default function CallbackPage(): React.ReactElement {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      exchange ??= completeSignIn(new URLSearchParams(window.location.search));
      const result = await exchange;
      if (cancelled) return;
      if (result.ok) {
        // replace(), not assign(): the callback URL carries a spent
        // authorization code, and leaving it in history means Back re-runs a
        // flow that can only fail the second time.
        window.location.replace(result.returnTo || "/");
        return;
      }
      setError(result.reason);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center gap-3 px-6 text-center">
      {error === null ? (
        <p className="text-muted-foreground text-sm">Signing you in…</p>
      ) : (
        <>
          <h1 className="text-lg font-semibold">Sign-in did not complete</h1>
          <p className="text-muted-foreground text-sm">{error}</p>
          <div className="flex items-center justify-center gap-4">
            <Button
              size="sm"
              onClick={() => {
                // The page the reader started from is not known here (the
                // failed attempt's state is already cleared), so return home.
                void beginSignIn("/");
              }}
            >
              Sign in again
            </Button>
            <a className="text-sm underline underline-offset-4" href="/">
              Back to the record
            </a>
          </div>
        </>
      )}
    </main>
  );
}

"use client";

/**
 * The navbar's sign-in control.
 *
 * With an issuer configured (NEXT_PUBLIC_KSOR_SSO_URL + client id + redirect
 * URI) it runs the real OAuth flow. Without one it still shows a "Sign in"
 * button (owner decision, 2026-11-11) that only explains sign-in is not
 * connected yet — no request is made and no session is created.
 *
 * What it does NOT do, said here because a sign-in control implies it: gate
 * anything. The record's pages are static files the host serves to whoever
 * asks. This names a reader; it does not decide what they may read.
 */

import { CheckCircle2, LogIn, LogOut, User, UserPlus, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authConfig } from "@/lib/auth/config";
import { beginSignIn, signOut, signOutReturnUrl } from "@/lib/auth/flow";
import { readSession, takeAuthNotice, type AuthNotice, type Session } from "@/lib/auth/session";

/**
 * "Account created — you are signed in", shown once after a sign-up. Auth0
 * signs a new account straight in, so without this the reader cannot tell
 * sign-up worked (owner report, 2026-11-19). Closes itself after 10 seconds.
 */
function AuthNoticeBanner({ notice, onClose }: { notice: AuthNotice; onClose: () => void }): React.ReactElement {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 10_000);
    return () => window.clearTimeout(timer);
  }, [onClose]);
  return (
    <div
      role="status"
      data-testid="auth-notice"
      className="bg-background text-foreground fixed top-16 left-1/2 z-50 flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 items-start gap-2 rounded-lg border p-3 text-sm shadow-lg"
    >
      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-600 dark:text-green-400" aria-hidden />
      <p className="flex-1">
        <span className="block font-medium">Account created</span>
        <span className="text-muted-foreground block">
          {notice.who !== null ? `You are signed in as ${notice.who}.` : "You are signed in."}
        </span>
      </p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="text-muted-foreground hover:text-foreground -m-1 rounded p-1"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

function SignInNotConnected(): React.ReactElement {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <LogIn className="size-4" aria-hidden />
          Sign in
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal">
          <span className="block text-sm font-medium">Sign-in is not connected yet</span>
          <span className="text-muted-foreground block text-xs">
            The handbook is open to read. A login provider will be added in a later phase.
          </span>
        </DropdownMenuLabel>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function SignIn(): React.ReactElement | null {
  // Read AFTER mount, never during render: the session lives in sessionStorage,
  // which the prerender has no access to. Reading it during render would make
  // the server-rendered HTML and the first client render disagree, and React
  // would blow the tree away with a hydration error.
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<AuthNotice | null>(null);
  const [starting, setStarting] = useState(false);
  const closeNotice = useCallback(() => setNotice(null), []);

  useEffect(() => {
    const current = readSession();
    setSession(current);
    if (current !== null) setNotice(takeAuthNotice());
    setReady(true);
    // Back from the issuer's page restores this one from the back-forward
    // cache with `starting` still true; re-enable the button.
    const onShow = (event: PageTransitionEvent): void => {
      if (event.persisted) setStarting(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // Owner decision (2026-11-11): show the button before a provider exists. With
  // no issuer configured it opens a notice instead of a login — it never fakes
  // an identity, and the provider is wired in a later phase.
  if (authConfig === null) return <SignInNotConnected />;

  // Hold the space until mounted, so the navbar does not jump when the session
  // resolves one frame later.
  if (!ready) return <div className="h-8 w-20" aria-hidden />;

  if (session === null) {
    // One click, one flow: a second click used to start a second flow whose
    // state replaced the first (owner report, 2026-11-19).
    const start = (signup: boolean): void => {
      setStarting(true);
      void beginSignIn(window.location.pathname + window.location.search, { signup });
    };
    return (
      <div className="flex items-center gap-2">
        {/* A new reader needs a way in that is not "Sign in" and then a link on
            the issuer's page (owner, 2026-11-19). Opens the sign-up form
            directly; hidden on the narrowest screens, where the assistant
            panel still offers it. */}
        <Button
          size="sm"
          className="hidden sm:inline-flex"
          data-testid="nav-create-account"
          disabled={starting}
          onClick={() => start(true)}
        >
          <UserPlus className="size-4" aria-hidden />
          Create account
        </Button>
        <Button variant="outline" size="sm" disabled={starting} onClick={() => start(false)}>
          <LogIn className="size-4" aria-hidden />
          {starting ? "Opening…" : "Sign in"}
        </Button>
      </div>
    );
  }

  const label = session.name ?? session.email ?? "Signed in";
  return (
    <>
    {notice !== null ? <AuthNoticeBanner notice={notice} onClose={closeNotice} /> : null}
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={`Signed in as ${label}`}>
          <User className="size-4" aria-hidden />
          <span className="max-w-32 truncate">{label}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate text-sm font-medium">{label}</span>
          {session.email !== null && session.email !== label ? (
            <span className="text-muted-foreground block truncate text-xs">{session.email}</span>
          ) : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => {
            setSession(null);
            void signOut(signOutReturnUrl());
          }}
        >
          <LogOut className="size-4" aria-hidden />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  );
}

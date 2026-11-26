"use client";

/**
 * The assistant panel: a Radix Dialog "Sheet" (focus trap, Esc to close,
 * aria-modal, labelled by its title). Right-hand panel on desktop, full screen
 * on phones. Colours come only from the site's theme tokens, so light and dark
 * follow the site's own toggle.
 */

import { LogIn, LogOut, ShieldCheck, UserPlus } from "lucide-react";
import { useId, useState, type ReactElement, type RefObject } from "react";

import { AskTab } from "@/components/assistant/ask-tab";
import {
  assistantConfigured,
  ErrorNotice,
  signInHere,
  signUpHere,
  useMe,
  useSession,
  type MeState,
} from "@/components/assistant/shared";
import { TriageTab } from "@/components/assistant/triage-tab";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { signOut, signOutReturnUrl } from "@/lib/auth/flow";
import type { Session } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

type TabId = "ask" | "triage";

export default function AssistantPanel({
  open,
  onOpenChange,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The launcher lives outside the dialog, so Radix cannot return focus to it on its own. */
  returnFocusTo?: RefObject<HTMLElement | null>;
}): ReactElement {
  const { session, ready } = useSession();
  const me = useMe(session);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        data-testid="assistant-panel"
        onCloseAutoFocus={(event) => {
          if (returnFocusTo?.current) {
            event.preventDefault();
            returnFocusTo.current.focus();
          }
        }}
        className="flex h-dvh w-full flex-col gap-0 p-0 motion-reduce:animate-none sm:max-w-md"
      >
        <SheetHeader className="border-b px-4 pt-4 pb-3 pr-12">
          <SheetTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="text-primary size-5" aria-hidden />
            SOC Analyst Assistant
          </SheetTitle>
          <SheetDescription className="text-xs">
            The AI suggests, you decide. Answers cite this handbook.
          </SheetDescription>
          {ready ? <AccountBar session={session} me={me} /> : null}
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col">
          {!assistantConfigured ? (
            <Centered>The SOC assistant is not configured on this site yet.</Centered>
          ) : !ready ? null : session === null ? (
            <SignedOut />
          ) : me.state === "error" ? (
            <div className="p-4">
              <ErrorNotice error={me.error} />
            </div>
          ) : me.state === "ok" ? (
            <Tabs session={session} canTriage={me.me.role === "analyst" || me.me.role === "admin"} />
          ) : (
            <Centered>Checking your access…</Centered>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Centered({ children }: { children: React.ReactNode }): ReactElement {
  return (
    <div className="text-muted-foreground flex flex-1 items-center justify-center p-6 text-center text-sm">
      <p>{children}</p>
    </div>
  );
}

function SignedOut(): ReactElement {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-sm font-medium">Sign in to ask the SOC assistant</p>
      <p className="text-muted-foreground max-w-xs text-xs">
        Ask SOC L1 questions with answers cited from this handbook, or run a triage on a lab alert.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={signInHere}>
          <LogIn aria-hidden />
          Sign in
        </Button>
        <Button variant="outline" onClick={signUpHere}>
          <UserPlus aria-hidden />
          Create account
        </Button>
      </div>
      <p className="text-muted-foreground max-w-xs text-[11px]">
        Sign-in and sign-up are handled by Auth0. Your password is stored by Auth0, never by this site.
      </p>
    </div>
  );
}

function AccountBar({ session, me }: { session: Session | null; me: MeState }): ReactElement | null {
  if (session === null || !assistantConfigured) return null;
  const email = me.state === "ok" ? (me.me.email ?? session.email) : session.email;
  const role = me.state === "ok" ? me.me.role : "";
  return (
    <div className="mt-2 flex items-center gap-2 text-xs" data-testid="assistant-account">
      <span className="text-muted-foreground min-w-0 truncate">{email ?? "Signed in"}</span>
      {role !== "" ? (
        <Badge variant={role === "admin" ? "default" : "secondary"} data-testid="assistant-role">
          {role}
        </Badge>
      ) : null}
      <Button
        variant="ghost"
        size="xs"
        className="ml-auto"
        onClick={() => void signOut(signOutReturnUrl())}
      >
        <LogOut aria-hidden />
        Sign out
      </Button>
    </div>
  );
}

/**
 * Ask is for everyone signed in. Triage needs the analyst or admin role
 * (soc-worker ADR-0013): for anyone else the tab is not rendered at all, and
 * one muted line says why.
 */
function Tabs({ session, canTriage }: { session: Session; canTriage: boolean }): ReactElement {
  const [tab, setTabState] = useState<TabId>("ask");
  // Triage mounts the first time it is opened (its alert list fetches on mount), then stays mounted.
  const [triageOpened, setTriageOpened] = useState(false);
  const setTab = (next: TabId): void => {
    if (next === "triage") setTriageOpened(true);
    setTabState(next);
  };
  const base = useId();
  const tabs: { id: TabId; label: string }[] = canTriage
    ? [
        { id: "ask", label: "Ask" },
        { id: "triage", label: "Triage" },
      ]
    : [{ id: "ask", label: "Ask" }];
  return (
    <>
      <div role="tablist" aria-label="Assistant mode" className="flex gap-1 border-b px-4 pt-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${base}-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`${base}-panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => {
              if (canTriage && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
                const next: TabId = tab === "ask" ? "triage" : "ask";
                setTab(next);
                document.getElementById(`${base}-tab-${next}`)?.focus();
              }
            }}
            className={cn(
              "focus-visible:ring-ring/60 -mb-px rounded-t-md border-b-2 px-3 py-2 text-sm outline-none focus-visible:ring-[3px]",
              tab === t.id
                ? "border-primary text-foreground font-medium"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {!canTriage ? (
        <p data-testid="triage-needs-role" className="text-muted-foreground border-b px-4 py-1.5 text-xs">
          Triage needs the analyst role.
        </p>
      ) : null}
      {/* Once opened, both panels stay mounted so switching tabs never loses work. */}
      <div
        role="tabpanel"
        id={`${base}-panel-ask`}
        aria-labelledby={`${base}-tab-ask`}
        hidden={tab !== "ask"}
        className="flex min-h-0 flex-1 flex-col"
      >
        <AskTab session={session} />
      </div>
      {canTriage ? (
        <div
          role="tabpanel"
          id={`${base}-panel-triage`}
          aria-labelledby={`${base}-tab-triage`}
          hidden={tab !== "triage"}
          className="flex min-h-0 flex-1 flex-col"
        >
          {triageOpened ? <TriageTab session={session} /> : null}
        </div>
      ) : null}
    </>
  );
}

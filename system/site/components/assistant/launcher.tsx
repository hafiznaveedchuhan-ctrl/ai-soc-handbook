"use client";

/**
 * The SOC Analyst Assistant's launcher — the ONLY assistant code shipped with
 * every page. The panel (and everything it imports: the API client, the Sheet,
 * the tabs) is React.lazy-loaded on the first click, the same pattern as
 * components/lazy-search-dialog.tsx, so page load and mobile Total Blocking
 * Time are unchanged (specs/07-soc-assistant/spec.txt N3).
 */

import { MessageSquareText } from "lucide-react";
import { lazy, Suspense, useRef, useState, type ReactElement } from "react";

const AssistantPanel = lazy(() => import("@/components/assistant/panel"));

export function AssistantLauncher(): ReactElement {
  const [open, setOpen] = useState(false);
  // Mount the panel only after the first open; keep it mounted afterwards so a
  // conversation survives closing and reopening the panel.
  const [loaded, setLoaded] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setLoaded(true);
          setOpen(true);
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Open the SOC analyst assistant"
        data-testid="assistant-launcher"
        className="bg-primary text-primary-foreground focus-visible:ring-ring/60 fixed right-4 bottom-4 z-40 inline-flex h-12 items-center gap-2 rounded-full px-4 text-sm font-medium shadow-lg transition-transform outline-none hover:scale-[1.03] focus-visible:ring-[3px] motion-reduce:transition-none motion-reduce:hover:scale-100 sm:right-6 sm:bottom-6"
      >
        <MessageSquareText className="size-5" aria-hidden />
        <span className="hidden sm:inline">Ask SOC assistant</span>
      </button>
      {loaded ? (
        <Suspense fallback={null}>
          <AssistantPanel open={open} onOpenChange={setOpen} returnFocusTo={buttonRef} />
        </Suspense>
      ) : null}
    </>
  );
}

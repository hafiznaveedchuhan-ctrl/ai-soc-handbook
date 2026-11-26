"use client";

/**
 * "Recent lab alerts" — the Triage tab's pick list (Feature 07 follow-up,
 * specs/07-soc-assistant/followup-lab-alerts.txt). GET /alerts is FREE (no LLM
 * call). It loads once when mounted and again only on Refresh — never polls.
 * Picking a row only hands its id back; it NEVER starts a triage (that is paid).
 */

import { Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";

import { ErrorNotice, useApiOptions } from "@/components/assistant/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Session } from "@/lib/auth/session";
import { ApiError, friendlyMessage, levelTone, listAlerts } from "@/lib/soc-api";
import type { LabAlert } from "@/lib/soc-api/types";
import { cn } from "@/lib/utils";

const HOURS = 24;

type State =
  | { readonly state: "loading" }
  | { readonly state: "ok"; readonly alerts: readonly LabAlert[] }
  | { readonly state: "hidden" } // 403 — this account may not list alerts
  | { readonly state: "error"; readonly error: ApiError };

const TONE: Record<ReturnType<typeof levelTone>, string> = {
  high: "",
  medium: "border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  low: "",
};

function localTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function AlertList({
  session,
  selectedId,
  onPick,
}: {
  session: Session;
  selectedId: string | null;
  onPick: (id: string) => void;
}): ReactElement | null {
  const options = useApiOptions(session);
  const [list, setList] = useState<State>({ state: "loading" });
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(() => {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setList({ state: "loading" });
    listAlerts({ ...options, signal: c.signal }, { hours: HOURS, minLevel: 3, limit: 20 })
      .then((value) => setList({ state: "ok", alerts: value.alerts }))
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.kind === "aborted") return;
        const e = error instanceof ApiError ? error : new ApiError("network", friendlyMessage("network"));
        setList(e.kind === "forbidden" ? { state: "hidden" } : { state: "error", error: e });
      });
  }, [options]);

  useEffect(() => {
    load();
    return () => controller.current?.abort();
  }, [load]);

  if (list.state === "hidden") return null;

  return (
    <section aria-labelledby="lab-alerts-title" data-testid="lab-alerts" className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h3 id="lab-alerts-title" className="text-sm font-medium">
          Recent lab alerts
        </h3>
        <span className="text-muted-foreground text-xs">last {HOURS} h</span>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          className="ml-auto"
          onClick={load}
          disabled={list.state === "loading"}
        >
          {list.state === "loading" ? (
            <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
          ) : (
            <RefreshCw aria-hidden />
          )}
          Refresh
        </Button>
      </div>

      {list.state === "loading" ? (
        <p role="status" className="text-muted-foreground text-xs">
          Loading lab alerts…
        </p>
      ) : list.state === "error" ? (
        list.error.kind === "unavailable" ? (
          <p role="alert" data-testid="lab-alerts-down" className="bg-muted/60 rounded-md p-2 text-xs">
            {list.error.message}
          </p>
        ) : (
          <ErrorNotice error={list.error} onRetry={load} />
        )
      ) : list.alerts.length === 0 ? (
        <p className="text-muted-foreground text-xs">No lab alerts in the last {HOURS} hours.</p>
      ) : (
        <>
          <p className="text-muted-foreground text-xs">Pick one to fill the alert id. Triage starts only when you click Run triage.</p>
          <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto pr-1">
            {list.alerts.map((a) => {
              const tone = levelTone(a.rule_level);
              const selected = a.id === selectedId;
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    data-testid="lab-alert"
                    aria-pressed={selected}
                    onClick={() => onPick(a.id)}
                    className={cn(
                      "focus-visible:ring-ring/60 hover:bg-muted/70 flex w-full flex-col gap-0.5 rounded-md border px-2 py-1.5 text-left text-xs outline-none focus-visible:ring-[3px]",
                      selected ? "border-primary bg-muted/60" : "border-transparent",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Badge
                        variant={tone === "high" ? "destructive" : tone === "medium" ? "outline" : "secondary"}
                        className={TONE[tone]}
                        data-tone={tone}
                      >
                        L{a.rule_level}
                      </Badge>
                      <span className="font-mono">{a.rule_id}</span>
                      <time dateTime={a.timestamp} className="text-muted-foreground ml-auto">
                        {localTime(a.timestamp)}
                      </time>
                    </span>
                    <span className="line-clamp-2">{a.rule_description}</span>
                    <span className="text-muted-foreground">{a.agent_name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

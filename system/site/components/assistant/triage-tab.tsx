"use client";

/**
 * Triage — run the AI triage on a lab alert, read the note, make the HUMAN
 * decision (Feature 07 F4). POST /triage/{id} takes 2–6 minutes: the UI shows
 * elapsed time and a Cancel button, and never retries on its own (each run is
 * a paid backend call). The decision is always the analyst's: Approve, Change
 * (with a comment) or Escalate → POST /notes/{id}/decision.
 */

import { BookOpen, CheckCircle2, Loader2, Pencil, Play, Siren, Square } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";

import { AlertList } from "@/components/assistant/alert-list";
import { ErrorNotice, useApiOptions } from "@/components/assistant/shared";
import Link from "@/components/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Session } from "@/lib/auth/session";
import { ApiError, citationHref, decide, friendlyMessage, normaliseAlertId, runTriage } from "@/lib/soc-api";
import type { DecisionAction, DecisionResult, TriageResult } from "@/lib/soc-api/types";

const VERDICT: Record<string, string> = {
  TP: "True positive",
  benign_TP: "Benign true positive",
  FP: "False positive",
  needs_info: "Needs more information",
};

function asError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError("network", friendlyMessage("network"));
}

export function TriageTab({ session }: { session: Session }): ReactElement {
  const options = useApiOptions(session);
  const [alertInput, setAlertInput] = useState("");
  const [context, setContext] = useState("");
  const [running, setRunning] = useState<{ alertId: string; startedAt: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<TriageResult | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const controller = useRef<AbortController | null>(null);
  const alertInputRef = useRef<HTMLInputElement | null>(null);

  const alertId = normaliseAlertId(alertInput);
  const invalid = alertInput.trim() !== "" && alertId === null;

  useEffect(() => {
    if (running === null) return;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - running.startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [running]);
  useEffect(() => () => controller.current?.abort(), []);

  async function start(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (alertId === null || running !== null) return;
    const c = new AbortController();
    controller.current = c;
    setError(null);
    setResult(null);
    setElapsed(0);
    setRunning({ alertId, startedAt: Date.now() });
    try {
      setResult(await runTriage({ ...options, signal: c.signal }, alertId, context.trim()));
    } catch (err) {
      setError(asError(err));
    } finally {
      controller.current = null;
      setRunning(null);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <AlertList
        session={session}
        selectedId={alertId}
        onPick={(id) => {
          if (running !== null) return;
          setAlertInput(id);
          alertInputRef.current?.focus();
        }}
      />
      <form onSubmit={(e) => void start(e)} className="flex flex-col gap-2">
        <label htmlFor="triage-alert" className="text-sm font-medium">
          Alert id
        </label>
        <input
          id="triage-alert"
          ref={alertInputRef}
          value={alertInput}
          onChange={(e) => setAlertInput(e.target.value)}
          placeholder="e.g. 1795675687.6788 or EV-A001"
          autoComplete="off"
          aria-invalid={invalid}
          aria-describedby="triage-alert-hint"
          disabled={running !== null}
          className="border-input bg-background focus-visible:ring-ring/50 aria-invalid:border-destructive rounded-md border px-3 py-2 font-mono text-sm outline-none focus-visible:ring-[3px]"
        />
        <p id="triage-alert-hint" className={invalid ? "text-destructive text-xs" : "text-muted-foreground text-xs"}>
          {invalid
            ? "Not a valid alert id. Pick one from the list above, or use EV-A001 to EV-A040."
            : "Pick a lab alert above, or type its id."}
        </p>
        <label htmlFor="triage-context" className="text-sm font-medium">
          Analyst context <span className="text-muted-foreground font-normal">(optional)</span>
        </label>
        <textarea
          id="triage-context"
          value={context}
          maxLength={4000}
          rows={2}
          onChange={(e) => setContext(e.target.value)}
          disabled={running !== null}
          placeholder="e.g. the user is on leave this week"
          className="border-input bg-background focus-visible:ring-ring/50 resize-none rounded-md border px-3 py-2 text-sm outline-none focus-visible:ring-[3px]"
        />
        <div className="flex gap-2">
          {running === null ? (
            <Button type="submit" size="sm" disabled={alertId === null}>
              <Play aria-hidden />
              Run triage
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => controller.current?.abort()}>
              <Square aria-hidden />
              Cancel
            </Button>
          )}
        </div>
      </form>

      {running !== null ? (
        <div role="status" data-testid="triage-progress" className="bg-muted/60 flex flex-col gap-1 rounded-lg p-3 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
            Triaging {running.alertId}… {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
          </p>
          <p className="text-muted-foreground text-xs">
            This usually takes 2–6 minutes. Keep this tab open. Cancel stops waiting here; the server may
            still finish the note.
          </p>
        </div>
      ) : null}

      {error !== null ? <ErrorNotice error={error} /> : null}
      {result !== null ? <NoteView key={result.note_id} result={result} session={session} /> : null}
    </div>
  );
}

function NoteView({ result, session }: { result: TriageResult; session: Session }): ReactElement {
  const note = result.note;
  return (
    <article data-testid="triage-note" className="flex flex-col gap-3 rounded-lg border p-3 text-sm">
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">Triage note #{result.note_id}</h3>
        <span className="text-muted-foreground font-mono text-xs">{result.alert_id}</span>
        {note !== null ? (
          <>
            <Badge variant="secondary">{VERDICT[note.verdict_suggestion] ?? note.verdict_suggestion}</Badge>
            <Badge variant={note.severity === "Critical" || note.severity === "High" ? "destructive" : "outline"}>
              {note.severity}
            </Badge>
            <span className="text-muted-foreground text-xs">confidence {Math.round(note.confidence * 100)}%</span>
          </>
        ) : null}
      </header>

      {note !== null ? (
        <>
          <p>{note.summary}</p>
          {note.escalate ? (
            <p className="text-destructive text-xs font-medium">
              Suggests escalation{note.escalate_condition ? ` (condition ${note.escalate_condition})` : ""}
              {note.escalate_reason ? ` — ${note.escalate_reason}` : ""}
            </p>
          ) : null}
          {note.evidence.length > 0 ? (
            <section>
              <h4 className="text-muted-foreground mb-1 text-xs font-medium">Evidence</h4>
              <ul className="list-disc space-y-0.5 pl-5">
                {note.evidence.map((ev, i) => (
                  <li key={i}>
                    {ev.fact} <span className="text-muted-foreground font-mono text-xs">({ev.source})</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {(note.missing_info?.length ?? 0) > 0 ? (
            <section>
              <h4 className="text-muted-foreground mb-1 text-xs font-medium">Missing information</h4>
              <ul className="list-disc pl-5">
                {note.missing_info?.map((m, i) => <li key={i}>{m}</li>)}
              </ul>
            </section>
          ) : null}
          {(note.mitre_ids?.length ?? 0) > 0 ? (
            <p className="text-xs">
              <span className="text-muted-foreground">MITRE ATT&amp;CK: </span>
              <span className="font-mono">{note.mitre_ids?.join(", ")}</span>
            </p>
          ) : null}
          {(note.citations?.length ?? 0) > 0 ? (
            <ul className="flex flex-col gap-1">
              {note.citations?.map((id) => {
                const href = citationHref(id);
                return (
                  <li key={id} className="flex items-center gap-1.5 text-xs">
                    <BookOpen className="text-primary size-3.5" aria-hidden />
                    {href !== null ? (
                      <Link href={href} className="text-primary underline-offset-4 hover:underline">
                        {id.replace(/^knowledge\//, "")}
                      </Link>
                    ) : (
                      <span>{id}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </>
      ) : null}

      <details>
        <summary className="text-muted-foreground cursor-pointer text-xs">Full note text</summary>
        {/* Rendered as text, never as HTML: the note comes from a model. */}
        <pre className="bg-muted/60 mt-2 max-h-72 overflow-auto rounded-md p-2 text-xs whitespace-pre-wrap">
          {result.note_text}
        </pre>
      </details>

      <p className="text-xs font-medium">Final decision: human analyst (you).</p>
      <Decision noteId={result.note_id} session={session} />
    </article>
  );
}

function Decision({ noteId, session }: { noteId: number; session: Session }): ReactElement {
  const options = useApiOptions(session);
  const [changing, setChanging] = useState(false);
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState<DecisionAction | null>(null);
  const [done, setDone] = useState<DecisionResult | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  async function send(action: DecisionAction): Promise<void> {
    if (pending !== null) return;
    setPending(action);
    setError(null);
    try {
      setDone(await decide(options, noteId, action, action === "change" ? comment.trim() : undefined));
    } catch (err) {
      setError(asError(err));
    } finally {
      setPending(null);
    }
  }

  if (done !== null) {
    return (
      <p role="status" data-testid="triage-decision" className="flex items-center gap-2 text-sm font-medium">
        <CheckCircle2 className="text-primary size-4" aria-hidden />
        Recorded: {done.action} (decision #{done.decision_id}).
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Your decision">
        <Button size="sm" onClick={() => void send("approve")} disabled={pending !== null}>
          <CheckCircle2 aria-hidden />
          Approve
        </Button>
        <Button size="sm" variant="outline" onClick={() => setChanging((v) => !v)} aria-expanded={changing} disabled={pending !== null}>
          <Pencil aria-hidden />
          Change
        </Button>
        <Button size="sm" variant="destructive" onClick={() => void send("escalate")} disabled={pending !== null}>
          <Siren aria-hidden />
          Escalate
        </Button>
      </div>
      {changing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (comment.trim() !== "") void send("change");
          }}
        >
          <label htmlFor={`change-${noteId}`} className="text-xs font-medium">
            What should change? (required)
          </label>
          <textarea
            id={`change-${noteId}`}
            value={comment}
            maxLength={4000}
            rows={2}
            onChange={(e) => setComment(e.target.value)}
            className="border-input bg-background focus-visible:ring-ring/50 resize-none rounded-md border px-3 py-2 text-sm outline-none focus-visible:ring-[3px]"
          />
          <Button type="submit" size="sm" variant="secondary" disabled={comment.trim() === "" || pending !== null} className="self-start">
            Submit change
          </Button>
        </form>
      ) : null}
      {pending !== null ? (
        <p role="status" className="text-muted-foreground text-xs">
          Recording {pending}…
        </p>
      ) : null}
      {error !== null ? <ErrorNotice error={error} /> : null}
    </div>
  );
}

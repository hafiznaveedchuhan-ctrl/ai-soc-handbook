"use client";

/**
 * Ask — a cited chat about SOC L1 topics (Feature 07 F3).
 *
 * POST /ask is read as a stream (lib/soc-api `ask`). The gateway sends a
 * `status` event ("thinking") and then one `final` event with the whole answer,
 * so the UI shows a live status and then the answer. Citations are handbook
 * stable ids rendered as links to this site's pages; web sources are labelled
 * "unverified web source". The out-of-scope decline is shown exactly as sent.
 */

import { BookOpen, ExternalLink, Loader2, Plus, SendHorizontal, Square } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactElement } from "react";

import { ErrorNotice, useApiOptions } from "@/components/assistant/shared";
import Link from "@/components/link";
import { Button } from "@/components/ui/button";
import type { Session } from "@/lib/auth/session";
import { ApiError, ask, citationHref, DECLINE_TEXT, friendlyMessage } from "@/lib/soc-api";
import type { AskAnswer } from "@/lib/soc-api/types";

type Turn =
  | { readonly id: number; readonly role: "user"; readonly text: string }
  | { readonly id: number; readonly role: "assistant"; readonly answer: AskAnswer }
  | { readonly id: number; readonly role: "error"; readonly error: ApiError; readonly question: string };

const MAX = 4000;

export function AskTab({ session }: { session: Session }): ReactElement {
  const options = useApiOptions(session);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<null | string>(null); // status text while waiting
  const [conversationId, setConversationId] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [turns, busy]);
  useEffect(() => () => controller.current?.abort(), []);

  async function send(question: string): Promise<void> {
    const q = question.trim();
    if (q === "" || busy !== null) return;
    const c = new AbortController();
    controller.current = c;
    setTurns((t) => [...t, { id: nextId.current++, role: "user", text: q }]);
    setDraft("");
    setBusy("Sending…");
    try {
      const final = await ask({ ...options, signal: c.signal }, q, conversationId, {
        onStatus: (s) => {
          setConversationId(s.conversation_id);
          setBusy(s.status === "thinking" ? "Thinking — searching the handbook…" : s.status);
        },
      });
      setConversationId(final.conversation_id);
      setTurns((t) => [...t, { id: nextId.current++, role: "assistant", answer: final.answer }]);
    } catch (error) {
      const e = error instanceof ApiError ? error : new ApiError("network", friendlyMessage("network"));
      setTurns((t) => [...t, { id: nextId.current++, role: "error", error: e, question: q }]);
    } finally {
      controller.current = null;
      setBusy(null);
    }
  }

  function onSubmit(e: FormEvent): void {
    e.preventDefault();
    void send(draft);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4" aria-live="polite">
        {turns.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Ask about Windows events, Wazuh rules, MITRE techniques, playbooks or triage. Answers cite
            the handbook page they come from.
          </p>
        ) : null}
        {turns.map((t) =>
          t.role === "user" ? (
            <div key={t.id} className="bg-primary text-primary-foreground ml-8 self-end rounded-2xl rounded-br-sm px-3 py-2 text-sm whitespace-pre-wrap">
              {t.text}
            </div>
          ) : t.role === "assistant" ? (
            <AnswerView key={t.id} answer={t.answer} />
          ) : (
            <ErrorNotice key={t.id} error={t.error} onRetry={() => void send(t.question)} />
          ),
        )}
        {busy !== null ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm" role="status" data-testid="ask-status">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
            {busy}
          </p>
        ) : null}
        <div ref={endRef} />
      </div>

      <form onSubmit={onSubmit} className="border-t p-3">
        <label htmlFor="ask-input" className="sr-only">
          Your question
        </label>
        <textarea
          id="ask-input"
          value={draft}
          maxLength={MAX}
          rows={2}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send(draft);
            }
          }}
          placeholder="e.g. What does event 4625 status 0xC000006A mean?"
          className="border-input bg-background focus-visible:ring-ring/50 w-full resize-none rounded-md border px-3 py-2 text-sm outline-none focus-visible:ring-[3px]"
        />
        <div className="mt-2 flex items-center gap-2">
          <span className="text-muted-foreground text-xs">Enter to send · Shift+Enter for a new line</span>
          <div className="ml-auto flex gap-2">
            {turns.length > 0 && busy === null ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setTurns([]);
                  setConversationId(null);
                }}
              >
                <Plus aria-hidden />
                New conversation
              </Button>
            ) : null}
            {busy !== null ? (
              <Button type="button" variant="outline" size="sm" onClick={() => controller.current?.abort()}>
                <Square aria-hidden />
                Stop
              </Button>
            ) : (
              <Button type="submit" size="sm" disabled={draft.trim() === ""}>
                <SendHorizontal aria-hidden />
                Ask
              </Button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

function AnswerView({ answer }: { answer: AskAnswer }): ReactElement {
  const declined = answer.answer.trim() === DECLINE_TEXT;
  const cites = answer.citations.map((id) => ({ id, href: citationHref(id) }));
  return (
    <div
      data-testid="ask-answer"
      className="bg-muted/60 mr-4 flex flex-col gap-2 rounded-2xl rounded-bl-sm px-3 py-2 text-sm"
    >
      <p className="whitespace-pre-wrap">{answer.answer}</p>
      {!declined && answer.not_in_record === true ? (
        <p className="text-muted-foreground text-xs">This is not covered by the handbook.</p>
      ) : null}
      {cites.length > 0 ? (
        <div>
          <p className="text-muted-foreground mb-1 text-xs font-medium">Handbook sources</p>
          <ul className="flex flex-col gap-1">
            {cites.map((c) => (
              <li key={c.id} className="flex items-center gap-1.5 text-xs">
                <BookOpen className="text-primary size-3.5 shrink-0" aria-hidden />
                {c.href !== null ? (
                  <Link href={c.href} className="text-primary underline-offset-4 hover:underline" data-testid="ask-citation">
                    {c.id.replace(/^knowledge\//, "")}
                  </Link>
                ) : (
                  <span>{c.id}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {answer.web_sources.length > 0 ? (
        <div>
          <p className="text-muted-foreground mb-1 text-xs font-medium">Web sources</p>
          <ul className="flex flex-col gap-1">
            {answer.web_sources.map((w) => (
              <li key={w.url} className="flex items-center gap-1.5 text-xs">
                <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                <a
                  href={/^https?:\/\//.test(w.url) ? w.url : undefined}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="underline-offset-4 hover:underline"
                >
                  {w.title ?? w.url}
                </a>
                <span className="border-border text-muted-foreground rounded border px-1 text-[10px]">
                  unverified web source
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import type { ReactElement } from "react";

import type { Session } from "@/lib/auth/session";

/** Filled in by T4. */
export function AskTab({ session: _session }: { session: Session }): ReactElement {
  return <p className="text-muted-foreground p-4 text-sm">Ask — coming in the next step.</p>;
}

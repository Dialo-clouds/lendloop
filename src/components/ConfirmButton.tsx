"use client";

import { useState } from "react";
import { useSubmit } from "@/lib/useSubmit";

/** For actions that can't be undone: the first press asks, the second one acts. */
export function ConfirmButton({ label, question, action }: { label: string; question: string; action: () => Promise<unknown> }) {
  const [asking, setAsking] = useState(false);
  const { busy, error, submit } = useSubmit();
  if (!asking) return <button className="btn-warn" onClick={() => setAsking(true)}>{label}</button>;
  return (
    <div role="group" aria-label={question} className="flex w-full flex-wrap items-center gap-2">
      <span className="text-sm font-semibold">{question}</span>
      <button className="btn-warn" autoFocus disabled={busy} onClick={() => submit(action)}>Yes, {label.toLowerCase()}</button>
      <button className="btn-quiet" onClick={() => setAsking(false)}>Keep it</button>
      {error && <p role="alert" className="w-full text-sm text-warn">{error}</p>}
    </div>
  );
}

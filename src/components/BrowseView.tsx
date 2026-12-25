"use client";

import { api } from "@convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { categories, entries } from "@/lib/labels";
import { useSubmit } from "@/lib/useSubmit";
import { ToolCard, type Tool } from "./ToolCard";

export function BrowseView() {
  const [category, setCategory] = useState<Tool["category"] | "">("");
  const tools = useQuery(api.tools.list, category ? { category } : {});
  return (
    <>
      <label className="block max-w-xs text-sm font-semibold">
        Category
        <select className="field" value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
          <option value="">All categories</option>
          {entries(categories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      {tools?.length === 0 && <p className="mt-8 text-soft">No tools here yet.</p>}
      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {tools?.map((tool) => <ToolCard key={tool._id} tool={tool}>{!tool.mine && <Borrow tool={tool} />}</ToolCard>)}
      </ul>
    </>
  );
}

function Borrow({ tool }: { tool: Tool }) {
  const request = useMutation(api.loans.request);
  const { busy, error, submit } = useSubmit();
  const [step, setStep] = useState<"closed" | "open" | "sent">("closed");
  const [startDate, setStart] = useState("");
  const [endDate, setEnd] = useState("");
  const today = new Date().toISOString().slice(0, 10);

  if (step === "sent") return <p role="status" className="text-sm font-semibold text-brand">Request sent. You&apos;ll find it in My requests.</p>;
  if (step === "closed") return <button className="btn-quiet w-full" onClick={() => setStep("open")}>Ask to borrow</button>;

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await submit(() => request({ toolId: tool._id, startDate, endDate }))) setStep("sent");
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">From<input required type="date" className="field" min={today} value={startDate} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="text-sm font-semibold">Until<input required type="date" className="field" min={startDate || today} value={endDate} onChange={(e) => setEnd(e.target.value)} /></label>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-warn">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button className="btn-main" disabled={busy}>{busy ? "Sending…" : "Send request"}</button>
        <button type="button" className="btn-quiet" onClick={() => setStep("closed")}>Cancel</button>
      </div>
    </form>
  );
}

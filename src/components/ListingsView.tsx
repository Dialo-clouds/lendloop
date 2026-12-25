"use client";

import { api } from "@convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { categories, conditions, entries } from "@/lib/labels";
import { useSubmit } from "@/lib/useSubmit";
import { ConfirmButton } from "./ConfirmButton";
import { ToolCard, type Tool } from "./ToolCard";

type Draft = Pick<Tool, "name" | "category" | "condition" | "description">;
const blank: Draft = { name: "", category: "power-tools", condition: "good", description: "" };

export function ListingsView() {
  const tools = useQuery(api.tools.mine);
  const create = useMutation(api.tools.create);
  const [adding, setAdding] = useState(false);
  return (
    <>
      {adding
        ? <div className="card max-w-xl p-5"><ToolForm start={blank} save={create} done={() => setAdding(false)} /></div>
        : <button className="btn-main" onClick={() => setAdding(true)}>List a tool</button>}
      {tools?.length === 0 && !adding && <p className="mt-8 text-soft">You haven&apos;t listed anything yet.</p>}
      <ul className="mt-6 grid gap-4 sm:grid-cols-2">{tools?.map((tool) => <Listing key={tool._id} tool={tool} />)}</ul>
    </>
  );
}

function Listing({ tool }: { tool: Tool }) {
  const update = useMutation(api.tools.update);
  const remove = useMutation(api.tools.remove);
  const [editing, setEditing] = useState(false);
  if (editing) {
    return <li className="card p-5"><ToolForm start={tool} save={(draft) => update({ toolId: tool._id, ...draft })} done={() => setEditing(false)} /></li>;
  }
  return (
    <ToolCard tool={tool}>
      <div className="flex flex-wrap gap-2">
        <button className="btn-quiet" onClick={() => setEditing(true)}>Edit</button>
        <ConfirmButton label="Delete" question="Delete this listing?" action={() => remove({ toolId: tool._id })} />
      </div>
    </ToolCard>
  );
}

function ToolForm({ start, save, done }: { start: Draft; save: (draft: Draft) => Promise<unknown>; done: () => void }) {
  const [draft, setDraft] = useState<Draft>({ name: start.name, category: start.category, condition: start.condition, description: start.description });
  const { busy, error, submit } = useSubmit();
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await submit(() => save(draft))) done(); }}>
      <label className="block text-sm font-semibold">Name<input required minLength={2} maxLength={80} className="field" value={draft.name} onChange={(e) => set("name", e.target.value)} /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold">Category
          <select className="field" value={draft.category} onChange={(e) => set("category", e.target.value as Draft["category"])}>
            {entries(categories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold">Condition
          <select className="field" value={draft.condition} onChange={(e) => set("condition", e.target.value as Draft["condition"])}>
            {entries(conditions).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm font-semibold">Short description<textarea required minLength={5} maxLength={500} rows={3} className="field" value={draft.description} onChange={(e) => set("description", e.target.value)} /></label>
      {error && <p role="alert" className="text-sm text-warn">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-main" disabled={busy}>{busy ? "Saving…" : "Save tool"}</button>
        <button type="button" className="btn-quiet" onClick={done}>Cancel</button>
      </div>
    </form>
  );
}

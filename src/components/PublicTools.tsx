"use client";

import { api } from "@convex/_generated/api";
import { useQuery } from "convex/react";
import { categories } from "@/lib/labels";

export function PublicTools() {
  const tools = useQuery(api.tools.listPublic);
  return (
    <section aria-labelledby="available">
      <h2 id="available" className="text-xl font-bold">Available now</h2>
      {tools === undefined && <p className="mt-4 text-soft">Loading tools…</p>}
      {tools?.length === 0 && <p className="mt-4 text-soft">Nothing is available right now. Sign in to list the first tool.</p>}
      {!!tools?.length && (
        <ul className="card mt-4 divide-y divide-line">
          {tools.map((tool, i) => (
            <li key={i} className="flex items-baseline justify-between gap-4 px-4 py-3.5 sm:px-5">
              <span className="min-w-0 break-words font-semibold">{tool.name}</span>
              <span className="shrink-0 text-sm text-soft">{categories[tool.category]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

import type { api } from "@convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { categories, conditions } from "@/lib/labels";

export type Tool = FunctionReturnType<typeof api.tools.list>[number];

export function ToolCard({ tool, children }: { tool: Tool; children?: React.ReactNode }) {
  return (
    <li className="card flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 break-words text-lg font-bold leading-snug">{tool.name}</h2>
        <span className={`tag shrink-0 ${tool.available ? "bg-brand-tint text-brand-dark" : "bg-page text-soft"}`}>
          {tool.available ? "Available" : "On loan"}
        </span>
      </div>
      <p className="mt-1 text-sm text-soft">{categories[tool.category]} · {conditions[tool.condition]}</p>
      <p className="mt-3 break-words">{tool.description}</p>
      <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-soft">
        {tool.mine ? "Your listing" : `Lent by ${tool.owner.firstName}`}
        {tool.owner.trusted && <span className="tag bg-brand text-white">Trusted Lender</span>}
      </p>
      {children && <div className="mt-auto pt-5">{children}</div>}
    </li>
  );
}

"use client";

import { api } from "@convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { ago, events } from "@/lib/labels";
import { useSubmit } from "@/lib/useSubmit";
import { ConfirmButton } from "./ConfirmButton";
import { LoanList } from "./LoanViews";
import { ToolCard, type Tool } from "./ToolCard";

export function AdminView() {
  const tools = useQuery(api.tools.list, {});
  const loans = useQuery(api.loans.adminList);
  return (
    <div className="space-y-12">
      <Health />
      <section>
        <h2 className="mb-4 text-xl font-bold">All loans</h2>
        <LoanList loans={loans} empty="No loans yet." who={(loan) => `${loan.ownerName} to ${loan.borrowerName}`} />
      </section>
      <section>
        <h2 className="mb-4 text-xl font-bold">All listings</h2>
        {tools?.length === 0 && <p className="text-soft">No listings yet.</p>}
        <ul className="grid gap-4 sm:grid-cols-2">{tools?.map((tool) => <Listing key={tool._id} tool={tool} />)}</ul>
      </section>
    </div>
  );
}

function Listing({ tool }: { tool: Tool }) {
  const setTrusted = useMutation(api.users.setTrustedLender);
  const remove = useMutation(api.tools.adminRemove);
  const { busy, error, submit } = useSubmit();
  const { ownerId } = tool;
  return (
    <ToolCard tool={tool}>
      <div className="flex flex-wrap gap-2">
        {ownerId && (
          <button className="btn-quiet" disabled={busy} onClick={() => submit(() => setTrusted({ userId: ownerId, trusted: !tool.owner.trusted }))}>
            {tool.owner.trusted ? "Remove Trusted Lender" : "Make Trusted Lender"}
          </button>
        )}
        <ConfirmButton label="Remove" question="Remove this listing?" action={() => remove({ toolId: tool._id })} />
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-warn">{error}</p>}
    </ToolCard>
  );
}

function Health() {
  const health = useQuery(api.automation.adminHealth);
  const retry = useMutation(api.automation.adminRetryDelivery);
  const { busy, error, submit } = useSubmit();
  if (!health) return null;
  const { failedDeliveries, failedRuns } = health;
  return (
    <section>
      <h2 className="mb-4 text-xl font-bold">Automation problems</h2>
      {failedDeliveries.length + failedRuns.length === 0 && <p className="text-soft">No failures recorded.</p>}
      <ul className="space-y-2">
        {failedDeliveries.map((d) => (
          <li key={d._id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
            <span>Not sent after {d.attempts} tries: {events[d.kind]} ({ago(d._creationTime)})</span>
            <button className="btn-quiet" disabled={busy} onClick={() => submit(() => retry({ deliveryId: d._id }))}>Try again</button>
          </li>
        ))}
        {failedRuns.map((run) => <li key={run._id} className="card p-4">The n8n workflow &ldquo;{run.workflow}&rdquo; failed at &ldquo;{run.node}&rdquo; {ago(run.at)}</li>)}
      </ul>
      {error && <p role="alert" className="mt-3 text-sm text-warn">{error}</p>}
    </section>
  );
}

"use client";

import { api } from "@convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ago, events, showDay } from "@/lib/labels";
import { useSubmit } from "@/lib/useSubmit";

export type Loan = FunctionReturnType<typeof api.loans.mine>[number];

function statusOf(loan: Loan) {
  if (loan.overdue) return { text: "Overdue", style: "bg-warn-tint text-warn" };
  if (loan.out) return { text: "On loan", style: "bg-brand-tint text-brand-dark" };
  const text = { pending: "Waiting for an answer", approved: "Approved", declined: "Declined", cancelled: "Cancelled", returned: "Returned" }[loan.status];
  return { text, style: loan.status === "approved" ? "bg-brand-tint text-brand-dark" : "bg-page text-soft" };
}

export function LoanList({ loans, empty, who, actions }: {
  loans: Loan[] | undefined; empty: string; who: (loan: Loan) => string; actions?: (loan: Loan) => React.ReactNode;
}) {
  if (!loans) return <p className="text-soft">Loading…</p>;
  if (loans.length === 0) return <p className="text-soft">{empty}</p>;
  return (
    <ul className="card divide-y divide-line">
      {loans.map((loan) => {
        const status = statusOf(loan);
        return (
          <li key={loan._id} className="p-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="min-w-0 break-words text-lg font-bold">{loan.toolName}</h2>
              <span className={`tag ${status.style}`}>{status.text}</span>
            </div>
            <p className="mt-1 text-soft">{who(loan)} · {showDay(loan.startDate)} to {showDay(loan.endDate)}</p>
            {loan.activity.length > 0 && (
              <ul className="mt-2 text-sm text-soft">
                {loan.activity.map((item) => <li key={`${item.kind}${item.at}`}>{events[item.kind]} {ago(item.at)}</li>)}
              </ul>
            )}
            {actions?.(loan)}
          </li>
        );
      })}
    </ul>
  );
}

export function RequestsView() {
  const cancel = useMutation(api.loans.cancel);
  return (
    <LoanList
      loans={useQuery(api.loans.mine)}
      empty="You haven't asked to borrow anything yet."
      who={(loan) => `From ${loan.ownerName}`}
      actions={(loan) => loan.canCancel && <Actions items={[{ label: "Cancel request", run: () => cancel({ loanId: loan._id }) }]} />}
    />
  );
}

export function IncomingView() {
  const approve = useMutation(api.loans.approve);
  const decline = useMutation(api.loans.decline);
  const markReturned = useMutation(api.loans.markReturned);
  return (
    <LoanList
      loans={useQuery(api.loans.incoming)}
      empty="Nobody has asked for your tools yet."
      who={(loan) => `For ${loan.borrowerName}`}
      actions={({ _id: loanId, status, out }) => {
        if (status === "pending") {
          return <Actions items={[{ label: "Approve", main: true, run: () => approve({ loanId }) }, { label: "Decline", run: () => decline({ loanId }) }]} />;
        }
        return out && <Actions items={[{ label: "Mark as returned", main: true, run: () => markReturned({ loanId }) }]} />;
      }}
    />
  );
}

function Actions({ items }: { items: { label: string; main?: boolean; run: () => Promise<unknown> }[] }) {
  const { busy, error, submit } = useSubmit();
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      {items.map(({ label, main, run }) => (
        <button key={label} className={main ? "btn-main" : "btn-quiet"} disabled={busy} onClick={() => submit(run)}>{label}</button>
      ))}
      {error && <p role="alert" className="w-full text-sm text-warn">{error}</p>}
    </div>
  );
}

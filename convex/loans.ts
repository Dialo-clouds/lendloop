import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { currentUser, invalid, notFound, requireAdmin, requireLoanAs, requireUser } from "./lib/auth";
import { checkRange, DAY_MS, isOut, isOverdue, overlaps, today } from "./lib/dates";
import { queueNotification } from "./lib/notify";

const PAGE = 200;
/** Each request notifies an owner, so asking and cancelling in a loop would be a way to spam people. */
export const MAX_REQUESTS_PER_DAY = 20;
export const MAX_REQUESTS_PER_TOOL = 3;

async function assertFree(ctx: MutationCtx, loan: Pick<Doc<"loans">, "toolId" | "startDate" | "endDate">) {
  const approved = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", loan.toolId).eq("status", "approved"))
    .collect();
  if (approved.some((other) => overlaps(other, loan.startDate, loan.endDate))) {
    throw invalid("The tool is already lent out for some of those days.");
  }
}

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const user = await requireUser(ctx);
    checkRange(startDate, endDate);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined) throw notFound("Listing");
    if (tool.ownerId === user._id) throw invalid("This is your own tool.");
    await assertFree(ctx, { toolId, startDate, endDate });
    const recent = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id).gt("_creationTime", Date.now() - DAY_MS))
      .take(MAX_REQUESTS_PER_DAY);
    if (recent.length === MAX_REQUESTS_PER_DAY) throw invalid("You've sent a lot of requests today. Please try again tomorrow.");
    if (recent.filter((loan) => loan.toolId === toolId).length >= MAX_REQUESTS_PER_TOOL) {
      throw invalid("You've already asked for this tool several times today. Please try again tomorrow.");
    }
    const waiting = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
      .collect();
    if (waiting.some((loan) => loan.borrowerId === user._id)) {
      throw invalid("You already have a request waiting for this tool.");
    }
    const loanId = await ctx.db.insert("loans", {
      toolId, ownerId: tool.ownerId, borrowerId: user._id, startDate, endDate, status: "pending",
    });
    await queueNotification(ctx, (await ctx.db.get(loanId))!, "request_created");
    return loanId;
  },
});

export const approve = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const { loan } = await requireLoanAs(ctx, loanId, "owner");
    if (loan.status !== "pending") throw invalid("This request has already been answered.");
    if (loan.endDate < today()) throw invalid("These dates have already passed.");
    // Checked again here: another request may have been approved since this one was made.
    await assertFree(ctx, loan);
    await ctx.db.patch(loanId, { status: "approved" });
    await queueNotification(ctx, loan, "request_approved");
    return null;
  },
});

export const decline = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const { loan } = await requireLoanAs(ctx, loanId, "owner");
    if (loan.status !== "pending") throw invalid("This request has already been answered.");
    await ctx.db.patch(loanId, { status: "declined" });
    await queueNotification(ctx, loan, "request_declined");
    return null;
  },
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const { loan } = await requireLoanAs(ctx, loanId, "borrower");
    const notStarted = loan.status === "approved" && loan.startDate > today();
    if (loan.status !== "pending" && !notStarted) throw invalid("This loan can no longer be cancelled.");
    await ctx.db.patch(loanId, { status: "cancelled" });
    await queueNotification(ctx, loan, "request_cancelled");
    return null;
  },
});

/** Only the owner can do this, because only they know the tool is really back. */
export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const { loan } = await requireLoanAs(ctx, loanId, "owner");
    if (!isOut(loan)) throw invalid("This tool is not out on loan.");
    await ctx.db.patch(loanId, { status: "returned", returnedAt: Date.now() });
    await queueNotification(ctx, loan, "loan_returned");
    return null;
  },
});

async function toRow(ctx: QueryCtx, loan: Doc<"loans">) {
  const [tool, owner, borrower, deliveries, reminders] = await Promise.all([
    ctx.db.get(loan.toolId),
    ctx.db.get(loan.ownerId),
    ctx.db.get(loan.borrowerId),
    ctx.db.query("deliveries").withIndex("by_loan", (q) => q.eq("loanId", loan._id)).order("desc").take(5),
    ctx.db.query("reminders").withIndex("by_loan", (q) => q.eq("loanId", loan._id)).order("desc").take(5),
  ]);
  const activity = [
    ...deliveries.flatMap((d) => (d.notifiedAt ? [{ kind: d.kind as string, at: d.notifiedAt }] : [])),
    ...reminders.flatMap((r) => (r.sentAt ? [{ kind: "reminder", at: r.sentAt }] : [])),
  ];
  return {
    _id: loan._id,
    toolName: tool?.name ?? "Removed tool",
    ownerName: owner?.firstName ?? "Neighbour",
    borrowerName: borrower?.firstName ?? "Neighbour",
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    out: isOut(loan),
    overdue: isOverdue(loan),
    canCancel: loan.status === "pending" || (loan.status === "approved" && loan.startDate > today()),
    activity: activity.sort((a, b) => b.at - a.at).slice(0, 3),
  };
}

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return [];
    const loans = await ctx.db.query("loans").withIndex("by_borrower", (q) => q.eq("borrowerId", user._id)).order("desc").take(PAGE);
    return await Promise.all(loans.map((loan) => toRow(ctx, loan)));
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return [];
    const loans = await ctx.db.query("loans").withIndex("by_owner", (q) => q.eq("ownerId", user._id)).order("desc").take(PAGE);
    return await Promise.all(loans.map((loan) => toRow(ctx, loan)));
  },
});

export const adminList = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(PAGE);
    return await Promise.all(loans.map((loan) => toRow(ctx, loan)));
  },
});

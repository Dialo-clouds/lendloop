import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { DAY_MS, today } from "./lib/dates";

/** A claim that never finished can be taken over after this long. */
const CLAIM_MS = 10 * 60_000;
/** Reminders handed to n8n in one run. */
const BATCH = 200;
/** Overdue loans checked in one run, which keeps the query inside Convex's read limits. */
const MAX_SCAN = 2_000;

/** What n8n needs to write a reminder, and nothing else. Loans already reminded today are left out. */
export const overdue = internalQuery({
  args: {},
  handler: async (ctx) => {
    const day = today();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", day))
      .take(MAX_SCAN);
    const reminded = await Promise.all(
      loans.map((loan) =>
        ctx.db.query("reminders").withIndex("by_key", (q) => q.eq("key", `${loan._id}:${day}`)).unique(),
      ),
    );
    // Drop finished ones before cutting the batch, so a second run carries on where the first stopped.
    const due = loans.filter((_, i) => reminded[i]?.status !== "sent").slice(0, BATCH);
    return await Promise.all(
      due.map(async (loan) => {
        const [tool, borrower] = await Promise.all([ctx.db.get(loan.toolId), ctx.db.get(loan.borrowerId)]);
        return {
          loanId: loan._id,
          borrowerName: borrower?.firstName ?? "Neighbour",
          toolName: tool?.name ?? "a tool",
          endDate: loan.endDate,
          daysOverdue: Math.round((Date.parse(day) - Date.parse(loan.endDate)) / DAY_MS),
        };
      }),
    );
  },
});

/** Reserves today's reminder before it goes out. A second run gets `claimed: false` and stops. */
export const claimReminder = internalMutation({
  args: { loanId: v.string() },
  handler: async (ctx, args) => {
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    const loan = loanId && (await ctx.db.get(loanId));
    const day = today();
    if (!loan || loan.status !== "approved" || loan.endDate >= day) return { claimed: false };
    const key = `${loan._id}:${day}`;
    const existing = await ctx.db.query("reminders").withIndex("by_key", (q) => q.eq("key", key)).unique();
    if (!existing) {
      await ctx.db.insert("reminders", { key, loanId: loan._id, day, status: "claimed", claimedAt: Date.now() });
      return { claimed: true, key };
    }
    if (existing.status === "sent" || Date.now() - existing.claimedAt < CLAIM_MS) return { claimed: false };
    await ctx.db.patch(existing._id, { claimedAt: Date.now() });
    return { claimed: true, key };
  },
});

export const completeReminder = internalMutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const reminder = await ctx.db.query("reminders").withIndex("by_key", (q) => q.eq("key", key)).unique();
    if (!reminder) return { ok: false };
    if (reminder.status !== "sent") await ctx.db.patch(reminder._id, { status: "sent", sentAt: Date.now() });
    return { ok: true };
  },
});

export const confirmNotification = internalMutation({
  args: { eventId: v.string() },
  handler: async (ctx, { eventId }) => {
    const id = ctx.db.normalizeId("deliveries", eventId);
    const delivery = id && (await ctx.db.get(id));
    if (!delivery) return { ok: false };
    if (!delivery.notifiedAt) await ctx.db.patch(delivery._id, { status: "delivered", notifiedAt: Date.now() });
    return { ok: true };
  },
});

export const recordFailure = internalMutation({
  args: { executionId: v.string(), workflow: v.string(), node: v.string() },
  handler: async (ctx, args) => {
    const seen = await ctx.db
      .query("automationFailures")
      .withIndex("by_execution", (q) => q.eq("executionId", args.executionId))
      .unique();
    if (!seen) await ctx.db.insert("automationFailures", { ...args, at: Date.now() });
    return { ok: true };
  },
});

export const adminHealth = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const [failed, runs] = await Promise.all([
      ctx.db.query("deliveries").withIndex("by_status", (q) => q.eq("status", "failed")).order("desc").take(20),
      ctx.db.query("automationFailures").order("desc").take(20),
    ]);
    return {
      failedDeliveries: failed.map(({ _id, _creationTime, kind, attempts }) => ({ _id, _creationTime, kind, attempts })),
      failedRuns: runs.map(({ _id, workflow, node, at }) => ({ _id, workflow, node, at })),
    };
  },
});

export const adminRetryDelivery = mutation({
  args: { deliveryId: v.id("deliveries") },
  handler: async (ctx, { deliveryId }) => {
    await requireAdmin(ctx);
    const delivery = await ctx.db.get(deliveryId);
    if (delivery?.status !== "failed") throw new ConvexError({ code: "invalid", message: "Nothing to retry." });
    await ctx.db.patch(deliveryId, { status: "pending", attempts: 0 });
    await ctx.scheduler.runAfter(0, internal.outbound.send, { deliveryId });
    return null;
  },
});

import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export type NotificationKind = Doc<"deliveries">["kind"];

const goesToOwner: Record<NotificationKind, boolean> = {
  request_created: true,
  request_cancelled: true,
  request_approved: false,
  request_declined: false,
  loan_returned: false,
};

/**
 * Saves the event and schedules the webhook in the same transaction as the change itself.
 * Either both happen or neither does, so a notification can't be lost or sent for a change that failed.
 */
export async function queueNotification(ctx: MutationCtx, loan: Doc<"loans">, kind: NotificationKind) {
  const deliveryId = await ctx.db.insert("deliveries", {
    loanId: loan._id,
    kind,
    recipientId: goesToOwner[kind] ? loan.ownerId : loan.borrowerId,
    status: "pending",
    attempts: 0,
  });
  await ctx.scheduler.runAfter(0, internal.outbound.send, { deliveryId });
}

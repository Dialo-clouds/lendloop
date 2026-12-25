import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { category, condition, deliveryStatus, loanStatus, notificationKind, role } from "./lib/validators";

export default defineSchema({
  users: defineTable({
    /** Clerk's stable identifier for this person. The only link back to Clerk. */
    tokenIdentifier: v.string(),
    /** First name only. We never copy the email address or surname out of Clerk. */
    firstName: v.string(),
    role,
    trustedLender: v.boolean(),
  }).index("by_token", ["tokenIdentifier"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category,
    condition,
    description: v.string(),
    /** Soft delete, so past loans keep their history. */
    removedAt: v.optional(v.number()),
  })
    .index("by_removed", ["removedAt"])
    .index("by_removed_category", ["removedAt", "category"])
    .index("by_owner", ["ownerId"])
    .index("by_owner_removed", ["ownerId", "removedAt"]),

  loans: defineTable({
    toolId: v.id("tools"),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    /** Calendar days, "YYYY-MM-DD" in UTC. Both ends are included. */
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatus,
    returnedAt: v.optional(v.number()),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_status_end", ["status", "endDate"]),

  /** One row per webhook Convex sends to n8n. This is the outbox: nothing is lost if n8n is down. */
  deliveries: defineTable({
    loanId: v.id("loans"),
    kind: notificationKind,
    recipientId: v.id("users"),
    status: deliveryStatus,
    attempts: v.number(),
    /** Set once n8n confirms that it notified the person. */
    notifiedAt: v.optional(v.number()),
  })
    .index("by_loan", ["loanId"])
    .index("by_status", ["status"]),

  /** One row per overdue reminder. `key` is unique per loan and day, which makes write-backs idempotent. */
  reminders: defineTable({
    key: v.string(),
    loanId: v.id("loans"),
    day: v.string(),
    status: v.union(v.literal("claimed"), v.literal("sent")),
    claimedAt: v.number(),
    sentAt: v.optional(v.number()),
  })
    .index("by_key", ["key"])
    .index("by_loan", ["loanId"]),

  /** Failed n8n runs, reported by the error workflow and shown to admins. */
  automationFailures: defineTable({
    executionId: v.string(),
    workflow: v.string(),
    node: v.string(),
    at: v.number(),
  }).index("by_execution", ["executionId"]),
});

import { v } from "convex/values";

export const role = v.union(v.literal("user"), v.literal("admin"));

export const category = v.union(
  v.literal("power-tools"),
  v.literal("hand-tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("other"),
);

export const condition = v.union(v.literal("like-new"), v.literal("good"), v.literal("worn"));

export const loanStatus = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export const notificationKind = v.union(
  v.literal("request_created"),
  v.literal("request_approved"),
  v.literal("request_declined"),
  v.literal("request_cancelled"),
  v.literal("loan_returned"),
);

export const deliveryStatus = v.union(v.literal("pending"), v.literal("delivered"), v.literal("failed"));

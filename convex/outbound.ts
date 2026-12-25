import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { sign, SIGNATURE_HEADER } from "./lib/signing";

const MAX_ATTEMPTS = 6;
const TIMEOUT_MS = 10_000;
/** 30 s, 2 min, 8 min, 32 min, about 2 h. */
const backoff = (attempts: number) => 30_000 * 4 ** (attempts - 1);

/** The only personal detail n8n receives is a first name. No email, no ids for people, no descriptions. */
export const payload = internalQuery({
  args: { deliveryId: v.id("deliveries") },
  handler: async (ctx, { deliveryId }) => {
    const delivery = await ctx.db.get(deliveryId);
    if (!delivery || delivery.status !== "pending") return null;
    const loan = await ctx.db.get(delivery.loanId);
    if (!loan) return null;
    const [tool, recipient] = await Promise.all([ctx.db.get(loan.toolId), ctx.db.get(delivery.recipientId)]);
    return {
      eventId: delivery._id,
      kind: delivery.kind,
      recipientName: recipient?.firstName ?? "Neighbour",
      toolName: tool?.name ?? "a tool",
      startDate: loan.startDate,
      endDate: loan.endDate,
    };
  },
});

export const send = internalAction({
  args: { deliveryId: v.id("deliveries") },
  handler: async (ctx, { deliveryId }) => {
    const event = await ctx.runQuery(internal.outbound.payload, { deliveryId });
    if (!event) return null;
    const ok = await post({ ...event, sentAt: Date.now() });
    await ctx.runMutation(internal.outbound.record, { deliveryId, ok });
    return null;
  },
});

async function post(event: object) {
  const url = process.env.N8N_WEBHOOK_URL;
  const secret = process.env.CONVEX_TO_N8N_SECRET;
  if (!url || !secret) {
    console.error("N8N_WEBHOOK_URL or CONVEX_TO_N8N_SECRET is not set.");
    return false;
  }
  const body = JSON.stringify(event);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", [SIGNATURE_HEADER]: await sign(body, secret) },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) console.error(`n8n webhook answered ${response.status}`);
    return response.ok;
  } catch (error) {
    console.error("n8n webhook could not be reached:", error instanceof Error ? error.name : "unknown error");
    return false;
  }
}

export const record = internalMutation({
  args: { deliveryId: v.id("deliveries"), ok: v.boolean() },
  handler: async (ctx, { deliveryId, ok }) => {
    const delivery = await ctx.db.get(deliveryId);
    if (!delivery || delivery.status !== "pending") return null;
    const attempts = delivery.attempts + 1;
    if (ok) {
      await ctx.db.patch(deliveryId, { status: "delivered", attempts });
    } else if (attempts >= MAX_ATTEMPTS) {
      await ctx.db.patch(deliveryId, { status: "failed", attempts });
    } else {
      await ctx.db.patch(deliveryId, { attempts });
      await ctx.scheduler.runAfter(backoff(attempts), internal.outbound.send, { deliveryId });
    }
    return null;
  },
});

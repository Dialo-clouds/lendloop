import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import { isFresh, SIGNATURE_HEADER, verify } from "./lib/signing";

/**
 * The only doors n8n can use. Each request must be signed with N8N_TO_CONVEX_SECRET, which is
 * different from the secret Convex signs with, so leaking one does not open the other direction.
 */
const http = httpRouter();
const MAX_BODY = 4_096;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

type Body = Record<string, unknown>;

function route(path: string, handler: (ctx: ActionCtx, body: Body) => Promise<Response>) {
  http.route({
    path,
    method: "POST",
    handler: httpAction(async (ctx, request) => {
      const secret = process.env.N8N_TO_CONVEX_SECRET;
      if (!secret) return json({ error: "Not configured" }, 503);
      const raw = await request.text();
      if (raw.length > MAX_BODY) return json({ error: "Too large" }, 413);
      if (!(await verify(raw, request.headers.get(SIGNATURE_HEADER), secret))) return json({ error: "Unauthorized" }, 401);
      let body: Body;
      try {
        body = JSON.parse(raw);
      } catch {
        return json({ error: "Bad request" }, 400);
      }
      if (!isFresh(body?.sentAt)) return json({ error: "Unauthorized" }, 401);
      return await handler(ctx, body);
    }),
  });
}

const text = (value: unknown, max = 200) => (typeof value === "string" && value ? value.slice(0, max) : null);

route("/n8n/overdue", async (ctx) => json({ loans: await ctx.runQuery(internal.automation.overdue, {}) }));

route("/n8n/reminders/claim", async (ctx, body) => {
  const loanId = text(body.loanId);
  return loanId ? json(await ctx.runMutation(internal.automation.claimReminder, { loanId })) : json({ error: "Bad request" }, 400);
});

route("/n8n/reminders/complete", async (ctx, body) => {
  const key = text(body.key);
  if (!key) return json({ error: "Bad request" }, 400);
  const result = await ctx.runMutation(internal.automation.completeReminder, { key });
  return json(result, result.ok ? 200 : 404);
});

route("/n8n/notifications/confirm", async (ctx, body) => {
  const eventId = text(body.eventId);
  if (!eventId) return json({ error: "Bad request" }, 400);
  const result = await ctx.runMutation(internal.automation.confirmNotification, { eventId });
  return json(result, result.ok ? 200 : 404);
});

route("/n8n/failures", async (ctx, body) => {
  const executionId = text(body.executionId);
  if (!executionId) return json({ error: "Bad request" }, 400);
  // The error message itself is not stored, because it can contain personal data.
  return json(
    await ctx.runMutation(internal.automation.recordFailure, {
      executionId, workflow: text(body.workflow) ?? "Unknown", node: text(body.node) ?? "Unknown",
    }),
  );
});

export default http;

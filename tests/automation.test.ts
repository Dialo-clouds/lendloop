import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import { SIGNATURE_HEADER, verify } from "../convex/lib/signing";
import { day, TO_CONVEX, TO_N8N, world } from "./setup";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("N8N_TO_CONVEX_SECRET", TO_CONVEX);
  vi.stubEnv("CONVEX_TO_N8N_SECRET", TO_N8N);
  vi.stubEnv("N8N_WEBHOOK_URL", "https://n8n.test/webhook/lendloop");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const stubN8n = (...statuses: number[]) => {
  const mock = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: statuses.shift() ?? 200 }));
  vi.stubGlobal("fetch", mock);
  return mock;
};

describe("Convex to n8n", () => {
  test("a new request sends one signed event with only the needed fields", async () => {
    const n8n = stubN8n();
    const { t, borrower, toolId } = await world();
    await borrower.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(n8n).toHaveBeenCalledTimes(1);
    const init = n8n.mock.calls[0][1];
    const body = init.body as string;
    expect(await verify(body, new Headers(init.headers).get(SIGNATURE_HEADER), TO_N8N)).toBe(true);
    expect(Object.keys(JSON.parse(body)).sort()).toEqual(
      ["endDate", "eventId", "kind", "recipientName", "sentAt", "startDate", "toolName"]);
    expect(JSON.parse(body)).toMatchObject({ kind: "request_created", recipientName: "Olu" });
  });

  test("a failed webhook is retried until it works", async () => {
    const n8n = stubN8n(500, 503, 200);
    const { t, borrower, toolId } = await world();
    await borrower.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(n8n).toHaveBeenCalledTimes(3);
    expect((await t.run((ctx) => ctx.db.query("deliveries").unique()))?.status).toBe("delivered");
  });

  test("a webhook that keeps failing becomes visible to admins, who can retry it", async () => {
    const n8n = stubN8n(500, 500, 500, 500, 500, 500, 200);
    const { t, admin, borrower, toolId } = await world();
    await borrower.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(n8n).toHaveBeenCalledTimes(6);
    const { failedDeliveries } = await admin.query(api.automation.adminHealth, {});
    expect(failedDeliveries).toHaveLength(1);
    await admin.mutation(api.automation.adminRetryDelivery, { deliveryId: failedDeliveries[0]._id });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await admin.query(api.automation.adminHealth, {})).failedDeliveries).toEqual([]);
  });
});

describe("n8n to Convex", () => {
  test("unsigned, wrongly signed, wrong-direction and old requests are refused", async () => {
    const { t, n8n } = await world();
    expect((await t.fetch("/n8n/overdue", { method: "POST", body: "{}" })).status).toBe(401);
    expect((await n8n("/n8n/overdue", {}, { signature: "0".repeat(64) })).status).toBe(401);
    expect((await n8n("/n8n/overdue", {}, { secret: TO_N8N })).status).toBe(401);
    expect((await n8n("/n8n/overdue", {}, { sentAt: Date.now() - 6 * 60_000 })).status).toBe(401);
    expect((await n8n("/n8n/overdue", {})).status).toBe(200);
  });

  test("lists only overdue loans, without private details", async () => {
    const { loan, n8n } = await world();
    const late = await loan(day(-6), day(-3));
    await loan(day(-1), day(0));
    const { loans } = await (await n8n("/n8n/overdue", {})).json();
    expect(loans).toEqual([{ loanId: late, borrowerName: "Bea", toolName: "Cordless drill", endDate: day(-3), daysOverdue: 3 }]);
  });

  test("retries never create a second reminder on the same day", async () => {
    const { t, loan, n8n } = await world();
    const loanId = await loan(day(-6), day(-3));
    const claim = async () => (await n8n("/n8n/reminders/claim", { loanId })).json();
    const first = await claim();
    expect(first.claimed).toBe(true);
    expect((await claim()).claimed).toBe(false);
    for (let i = 0; i < 3; i++) expect((await n8n("/n8n/reminders/complete", { key: first.key })).status).toBe(200);
    expect((await claim()).claimed).toBe(false);
    expect(await t.run((ctx) => ctx.db.query("reminders").collect())).toHaveLength(1);
    expect((await (await n8n("/n8n/overdue", {})).json()).loans).toEqual([]);
  });

  test("a claim that crashed can be taken over, and the next day gets a new reminder", async () => {
    const { loan, n8n } = await world();
    const loanId = await loan(day(-6), day(-3));
    const claim = async () => (await n8n("/n8n/reminders/claim", { loanId })).json();
    const first = await claim();
    vi.setSystemTime(Date.now() + 11 * 60_000);
    expect((await claim()).claimed).toBe(true);
    await n8n("/n8n/reminders/complete", { key: first.key });
    vi.setSystemTime(Date.now() + 86_400_000);
    expect((await claim()).claimed).toBe(true);
  });

  test("a returned loan is never reminded", async () => {
    const { owner, loan, n8n } = await world();
    const loanId = await loan(day(-6), day(-3));
    await owner.mutation(api.loans.markReturned, { loanId });
    expect((await (await n8n("/n8n/reminders/claim", { loanId })).json()).claimed).toBe(false);
  });

  test("confirmed notifications and reminders show up on the loan", async () => {
    stubN8n();
    const { t, borrower, owner, n8n, loan } = await world();
    const loanId = await loan(day(-6), day(-3));
    const { key } = await (await n8n("/n8n/reminders/claim", { loanId })).json();
    await n8n("/n8n/reminders/complete", { key });
    await owner.mutation(api.loans.markReturned, { loanId });
    const eventId = await t.run(async (ctx) => (await ctx.db.query("deliveries").unique())!._id);
    await n8n("/n8n/notifications/confirm", { eventId });
    const [row] = await borrower.query(api.loans.mine, {});
    expect(row.activity.map((a) => a.kind).sort()).toEqual(["loan_returned", "reminder"]);
  });

  test("a failed n8n run is recorded once", async () => {
    const { admin, n8n } = await world();
    for (let i = 0; i < 2; i++) await n8n("/n8n/failures", { executionId: "42", workflow: "Overdue reminders", node: "Claim" });
    expect((await admin.query(api.automation.adminHealth, {})).failedRuns).toHaveLength(1);
  });
});


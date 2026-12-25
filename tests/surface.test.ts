import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import { day, drill, world } from "./setup";

const modules = import.meta.glob("../convex/*.ts", { eager: true }) as Record<string, Record<string, { isPublic?: boolean }>>;

/** Every function a browser can reach, and what someone who isn't signed in gets from it. */
const visitorGets: Record<string, "error" | "nothing" | "public data"> = {
  "automation:adminHealth": "error",
  "automation:adminRetryDelivery": "error",
  "loans:adminList": "error",
  "loans:approve": "error",
  "loans:cancel": "error",
  "loans:decline": "error",
  "loans:incoming": "nothing",
  "loans:markReturned": "error",
  "loans:mine": "nothing",
  "loans:request": "error",
  "tools:adminRemove": "error",
  "tools:create": "error",
  "tools:list": "nothing",
  "tools:listPublic": "public data",
  "tools:mine": "nothing",
  "tools:remove": "error",
  "tools:update": "error",
  "users:ensure": "error",
  "users:me": "nothing",
  "users:setTrustedLender": "error",
};

test("no function is public by accident", () => {
  const found = Object.entries(modules).flatMap(([file, exports]) =>
    Object.entries(exports)
      .filter(([, value]) => value?.isPublic)
      .map(([name]) => `${file.replace(/^.*\/|\.ts$/g, "")}:${name}`),
  );
  expect(found.sort()).toEqual(Object.keys(visitorGets).sort());
});

test("a visitor is refused, or gets nothing, everywhere except the public list", async () => {
  const { t, owner, toolId, loan } = await world();
  const loanId = await loan(day(0), day(2), "pending");
  const deliveryId = await t.run((ctx) =>
    ctx.db.insert("deliveries", { loanId, kind: "request_created", recipientId: owner.id, status: "failed", attempts: 6 }));
  const args: Record<string, object> = {
    "automation:adminRetryDelivery": { deliveryId },
    "loans:approve": { loanId }, "loans:cancel": { loanId }, "loans:decline": { loanId }, "loans:markReturned": { loanId },
    "loans:request": { toolId, startDate: day(5), endDate: day(6) },
    "tools:adminRemove": { toolId }, "tools:remove": { toolId }, "tools:create": drill, "tools:update": { toolId, ...drill },
    "users:setTrustedLender": { userId: owner.id, trusted: true },
  };
  for (const [name, expected] of Object.entries(visitorGets)) {
    const [file, fn] = name.split(":");
    const reference = (api as any)[file][fn];
    const isQuery = (modules[`../convex/${file}.ts`][fn] as any).isQuery;
    const call = () => (isQuery ? t.query(reference, args[name] ?? {}) : t.mutation(reference, args[name] ?? {}));
    if (expected === "error") await expect(call(), name).rejects.toThrow(/sign in/);
    if (expected === "nothing") expect((await call()) ?? [], name).toEqual([]);
  }
});

test("asking and cancelling in a loop is stopped", async () => {
  const { borrower, toolId } = await world();
  const ask = () => borrower.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) });
  for (let i = 0; i < 3; i++) await borrower.mutation(api.loans.cancel, { loanId: await ask() });
  await expect(ask()).rejects.toThrow("several times today");
});

test("one account can't flood owners or the board", async () => {
  const { owner, borrower } = await world();
  const tools = [];
  for (let i = 0; i < 29; i++) tools.push(await owner.mutation(api.tools.create, drill));
  await expect(owner.mutation(api.tools.create, drill)).rejects.toThrow("tomorrow");
  const ask = (i: number) => borrower.mutation(api.loans.request, { toolId: tools[i], startDate: day(1), endDate: day(2) });
  for (let i = 0; i < 20; i++) await ask(i);
  await expect(ask(20)).rejects.toThrow("a lot of requests");
});

test("exported n8n workflows hold no secret values", () => {
  for (const file of readdirSync("n8n/workflows")) {
    const text = readFileSync(`n8n/workflows/${file}`, "utf8");
    expect(text, file).not.toMatch(/[0-9a-f]{40,}|hmacSecret|"secret"/i);
  }
});

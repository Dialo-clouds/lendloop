/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { sign, SIGNATURE_HEADER } from "../convex/lib/signing";

const modules = import.meta.glob("../convex/**/*.ts");
const DAY_MS = 86_400_000;

export const TO_CONVEX = "test-secret-n8n-to-convex";
export const TO_N8N = "test-secret-convex-to-n8n";
export const day = (offset: number) => new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);
export const drill = { name: "Cordless drill", category: "power-tools", condition: "good", description: "18V with two batteries" } as const;

export async function world() {
  const t = convexTest(schema, modules);
  const person = async (name: string) => {
    const as = t.withIdentity({ subject: name, issuer: "https://clerk.test", tokenIdentifier: `clerk|${name}`, givenName: name });
    await as.mutation(api.users.ensure, {});
    const id = await t.run(async (ctx) =>
      (await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", `clerk|${name}`)).unique())!._id);
    return Object.assign(as, { id });
  };
  const [owner, borrower, stranger, admin] = [await person("Olu"), await person("Bea"), await person("Sam"), await person("Ada")];
  await t.mutation(internal.users.setRole, { userId: admin.id, role: "admin" });
  const toolId = await owner.mutation(api.tools.create, drill);

  /** Puts a loan straight into the database, e.g. one that is already overdue. */
  const loan = (startDate: string, endDate: string, status: "pending" | "approved" = "approved") =>
    t.run((ctx) => ctx.db.insert("loans", { toolId, ownerId: owner.id, borrowerId: borrower.id, startDate, endDate, status }));

  const n8n = async (path: string, body: object, options: { secret?: string; sentAt?: number; signature?: string } = {}) => {
    const raw = JSON.stringify({ ...body, sentAt: options.sentAt ?? Date.now() });
    const signature = options.signature ?? (await sign(raw, options.secret ?? TO_CONVEX));
    return await t.fetch(path, { method: "POST", body: raw, headers: { [SIGNATURE_HEADER]: signature } });
  };

  return { t, owner, borrower, stranger, admin, toolId, loan, n8n };
}

export type LoanId = Id<"loans">;

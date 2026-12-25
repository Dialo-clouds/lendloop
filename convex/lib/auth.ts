import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

/**
 * Every permission check in the app goes through this file. The browser is never trusted:
 * the caller's identity comes from the verified Clerk token, never from a function argument.
 */

export const deny = (message: string) => new ConvexError({ code: "forbidden", message });
export const invalid = (message: string) => new ConvexError({ code: "invalid", message });
/** The same answer for "missing" and "not yours", so ids cannot be probed. */
export const notFound = (what: string) => new ConvexError({ code: "not_found", message: `${what} not found.` });

export async function currentUser(ctx: QueryCtx | MutationCtx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

export async function requireUser(ctx: QueryCtx | MutationCtx) {
  const user = await currentUser(ctx);
  if (!user) throw new ConvexError({ code: "unauthenticated", message: "Please sign in first." });
  return user;
}

export async function requireAdmin(ctx: QueryCtx | MutationCtx) {
  const user = await requireUser(ctx);
  if (user.role !== "admin") throw deny("Only an admin can do that.");
  return user;
}

export async function requireOwnTool(ctx: MutationCtx, toolId: Id<"tools">) {
  const user = await requireUser(ctx);
  const tool = await ctx.db.get(toolId);
  if (!tool || tool.removedAt !== undefined || tool.ownerId !== user._id) throw notFound("Listing");
  return { user, tool };
}

export async function requireLoanAs(ctx: MutationCtx, loanId: Id<"loans">, side: "owner" | "borrower") {
  const user = await requireUser(ctx);
  const loan = await ctx.db.get(loanId);
  const allowed = side === "owner" ? loan?.ownerId : loan?.borrowerId;
  if (!loan || allowed !== user._id) throw notFound("Request");
  return { user, loan };
}

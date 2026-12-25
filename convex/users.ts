import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { currentUser, deny, notFound, requireAdmin } from "./lib/auth";
import { role } from "./lib/validators";

export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    return user && { firstName: user.firstName, role: user.role, trustedLender: user.trustedLender };
  },
});

/** Creates the caller's row on first sign-in. Everyone starts as a plain user. */
export const ensure = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw deny("Please sign in first.");
    const firstName = (identity.givenName ?? identity.name?.split(" ")[0] ?? "").trim().slice(0, 40) || "Neighbour";
    const user = await currentUser(ctx);
    if (!user) {
      await ctx.db.insert("users", {
        tokenIdentifier: identity.tokenIdentifier,
        firstName,
        role: "user",
        trustedLender: false,
      });
    } else if (user.firstName !== firstName) {
      await ctx.db.patch(user._id, { firstName });
    }
    return null;
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    if (!(await ctx.db.get(userId))) throw notFound("Person");
    await ctx.db.patch(userId, { trustedLender: trusted });
    return null;
  },
});

/** Internal, so no browser can call it. Run it from the Convex dashboard or CLI to make the first admin. */
export const setRole = internalMutation({
  args: { userId: v.id("users"), role },
  handler: async (ctx, { userId, role }) => {
    await ctx.db.patch(userId, { role });
    return null;
  },
});

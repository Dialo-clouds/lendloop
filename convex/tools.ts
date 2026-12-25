import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { currentUser, deny, invalid, notFound, requireAdmin, requireOwnTool, requireUser } from "./lib/auth";
import { DAY_MS, isOut } from "./lib/dates";
import { queueNotification } from "./lib/notify";
import { category, condition } from "./lib/validators";

const PAGE = 200;
/** Stops one account from flooding the board. */
export const MAX_LISTINGS_PER_DAY = 30;
const fields = { name: v.string(), category, condition, description: v.string() };

function clean<T extends { name: string; description: string }>(input: T): T {
  const name = input.name.trim();
  const description = input.description.trim();
  if (name.length < 2 || name.length > 80) throw invalid("Give the tool a name between 2 and 80 characters.");
  if (description.length < 5 || description.length > 500) throw invalid("Describe the tool in 5 to 500 characters.");
  return { ...input, name, description };
}

const approvedLoans = (ctx: QueryCtx | MutationCtx, toolId: Id<"tools">) =>
  ctx.db.query("loans").withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved")).collect();

const isAvailable = async (ctx: QueryCtx, toolId: Id<"tools">) => !(await approvedLoans(ctx, toolId)).some(isOut);

/** Public page. Name and category only: no ids, owners, conditions or descriptions leave the server. */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").withIndex("by_removed", (q) => q.eq("removedAt", undefined)).order("desc").take(PAGE);
    const available = await Promise.all(tools.map((tool) => isAvailable(ctx, tool._id)));
    return tools.filter((_, i) => available[i]).map(({ name, category }) => ({ name, category }));
  },
});

export const list = query({
  args: { category: v.optional(category) },
  handler: async (ctx, args) => {
    const user = await currentUser(ctx);
    if (!user) return [];
    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_removed_category", (q) => q.eq("removedAt", undefined).eq("category", args.category!))
          .order("desc")
          .take(PAGE)
      : await ctx.db.query("tools").withIndex("by_removed", (q) => q.eq("removedAt", undefined)).order("desc").take(PAGE);
    return await Promise.all(tools.map((tool) => toCard(ctx, tool, user)));
  },
});

async function toCard(ctx: QueryCtx, tool: Doc<"tools">, viewer: Doc<"users">) {
  const owner = await ctx.db.get(tool.ownerId);
  return {
    _id: tool._id,
    name: tool.name,
    category: tool.category,
    condition: tool.condition,
    description: tool.description,
    available: await isAvailable(ctx, tool._id),
    mine: tool.ownerId === viewer._id,
    owner: { firstName: owner?.firstName ?? "Neighbour", trusted: owner?.trustedLender ?? false },
    // Admins need the id to mark someone as a trusted lender. Nobody else gets it.
    ownerId: viewer.role === "admin" ? tool.ownerId : null,
  };
}

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return [];
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner_removed", (q) => q.eq("ownerId", user._id).eq("removedAt", undefined))
      .order("desc")
      .take(PAGE);
    return await Promise.all(tools.map((tool) => toCard(ctx, tool, user)));
  },
});

export const create = mutation({
  args: fields,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const recent = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id).gt("_creationTime", Date.now() - DAY_MS))
      .take(MAX_LISTINGS_PER_DAY);
    if (recent.length === MAX_LISTINGS_PER_DAY) throw invalid("You've listed a lot of tools today. Please try again tomorrow.");
    return await ctx.db.insert("tools", { ...clean(args), ownerId: user._id });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...fields },
  handler: async (ctx, { toolId, ...input }) => {
    await requireOwnTool(ctx, toolId);
    await ctx.db.patch(toolId, clean(input));
    return null;
  },
});

/** Hides the listing and turns down anyone still waiting for an answer. */
async function takeDown(ctx: MutationCtx, toolId: Id<"tools">) {
  await ctx.db.patch(toolId, { removedAt: Date.now() });
  const waiting = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
    .collect();
  for (const loan of waiting) {
    await ctx.db.patch(loan._id, { status: "declined" });
    await queueNotification(ctx, loan, "request_declined");
  }
}

export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    await requireOwnTool(ctx, toolId);
    if ((await approvedLoans(ctx, toolId)).length > 0) {
      throw deny("This tool has an approved loan. Mark it as returned before deleting the listing.");
    }
    await takeDown(ctx, toolId);
    return null;
  },
});

/** Admins can remove any listing. An approved loan carries on, so the tool can still be marked returned. */
export const adminRemove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    await requireAdmin(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined) throw notFound("Listing");
    await takeDown(ctx, toolId);
    return null;
  },
});

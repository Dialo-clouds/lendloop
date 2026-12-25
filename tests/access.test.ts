import { beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import { day, drill, world } from "./setup";

// Webhooks are covered in automation.test.ts. Here they stay queued.
beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout"] }); });

describe("visitors who are not signed in", () => {
  test("see only the name and category of available tools", async () => {
    const { t } = await world();
    expect(await t.query(api.tools.listPublic, {})).toEqual([{ name: "Cordless drill", category: "power-tools" }]);
  });

  test("cannot read member data or change anything", async () => {
    const { t, toolId } = await world();
    expect(await t.query(api.tools.list, {})).toEqual([]);
    expect(await t.query(api.loans.mine, {})).toEqual([]);
    await expect(t.mutation(api.tools.create, drill)).rejects.toThrow("sign in");
    await expect(t.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) })).rejects.toThrow("sign in");
    await expect(t.query(api.loans.adminList, {})).rejects.toThrow("sign in");
  });
});

describe("listings", () => {
  test("only the owner can edit or delete a listing", async () => {
    const { stranger, admin, owner, toolId } = await world();
    for (const other of [stranger, admin]) {
      await expect(other.mutation(api.tools.update, { toolId, ...drill, name: "Hacked" })).rejects.toThrow("not found");
      await expect(other.mutation(api.tools.remove, { toolId })).rejects.toThrow("not found");
    }
    await owner.mutation(api.tools.update, { toolId, ...drill, name: "Hammer drill" });
    expect((await owner.query(api.tools.mine, {}))[0].name).toBe("Hammer drill");
  });

  test("the owner cannot delete a tool that is lent out", async () => {
    const { owner, loan, toolId } = await world();
    await loan(day(-1), day(2));
    await expect(owner.mutation(api.tools.remove, { toolId })).rejects.toThrow("approved loan");
  });

  test("deleting a listing declines waiting requests", async () => {
    const { owner, borrower, toolId } = await world();
    await borrower.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await owner.mutation(api.tools.remove, { toolId });
    expect((await borrower.query(api.loans.mine, {}))[0].status).toBe("declined");
  });
});

describe("admin powers", () => {
  test("a normal user has none of them", async () => {
    const { owner, stranger, toolId } = await world();
    await expect(stranger.mutation(api.tools.adminRemove, { toolId })).rejects.toThrow("Only an admin");
    await expect(stranger.mutation(api.users.setTrustedLender, { userId: owner.id, trusted: true })).rejects.toThrow("Only an admin");
    await expect(owner.mutation(api.users.setTrustedLender, { userId: owner.id, trusted: true })).rejects.toThrow("Only an admin");
    await expect(stranger.query(api.loans.adminList, {})).rejects.toThrow("Only an admin");
    await expect(stranger.query(api.automation.adminHealth, {})).rejects.toThrow("Only an admin");
  });

  test("an admin can remove a listing, see all loans and mark a trusted lender", async () => {
    const { admin, owner, stranger, borrower, toolId } = await world();
    await borrower.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    expect(await admin.query(api.loans.adminList, {})).toHaveLength(1);
    await admin.mutation(api.users.setTrustedLender, { userId: owner.id, trusted: true });
    expect((await stranger.query(api.tools.list, {}))[0].owner.trusted).toBe(true);
    await admin.mutation(api.tools.adminRemove, { toolId });
    expect(await stranger.query(api.tools.list, {})).toEqual([]);
  });

  test("signing in again never changes a role", async () => {
    const { admin, stranger } = await world();
    await admin.mutation(api.users.ensure, {});
    await stranger.mutation(api.users.ensure, {});
    expect((await admin.query(api.users.me, {}))?.role).toBe("admin");
    expect((await stranger.query(api.users.me, {}))?.role).toBe("user");
  });
});

describe("loans", () => {
  test("only the tool's owner can approve, decline or mark a return", async () => {
    const { owner, borrower, stranger, admin, loan } = await world();
    const pending = await loan(day(0), day(2), "pending");
    for (const other of [borrower, stranger, admin]) {
      await expect(other.mutation(api.loans.approve, { loanId: pending })).rejects.toThrow("not found");
      await expect(other.mutation(api.loans.decline, { loanId: pending })).rejects.toThrow("not found");
      await expect(other.mutation(api.loans.markReturned, { loanId: pending })).rejects.toThrow("not found");
    }
    await owner.mutation(api.loans.approve, { loanId: pending });
    expect((await owner.query(api.tools.mine, {}))[0].available).toBe(false);
    await owner.mutation(api.loans.markReturned, { loanId: pending });
    expect((await owner.query(api.tools.mine, {}))[0].available).toBe(true);
  });

  test("only the borrower can cancel, and not after the loan has started", async () => {
    const { owner, borrower, stranger, loan } = await world();
    const later = await loan(day(3), day(4));
    await expect(owner.mutation(api.loans.cancel, { loanId: later })).rejects.toThrow("not found");
    await expect(stranger.mutation(api.loans.cancel, { loanId: later })).rejects.toThrow("not found");
    await borrower.mutation(api.loans.cancel, { loanId: later });
    const started = await loan(day(0), day(1));
    await expect(borrower.mutation(api.loans.cancel, { loanId: started })).rejects.toThrow("no longer");
  });

  test("two people cannot be approved for the same days", async () => {
    const { owner, borrower, stranger, toolId } = await world();
    const first = await borrower.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(3) });
    const second = await stranger.mutation(api.loans.request, { toolId, startDate: day(3), endDate: day(5) });
    await owner.mutation(api.loans.approve, { loanId: first });
    await expect(owner.mutation(api.loans.approve, { loanId: second })).rejects.toThrow("already lent out");
  });

  test("an overdue tool stays unavailable until it is returned", async () => {
    const { stranger, loan, toolId } = await world();
    await loan(day(-5), day(-2));
    await expect(stranger.mutation(api.loans.request, { toolId, startDate: day(0), endDate: day(1) })).rejects.toThrow("already lent out");
    expect((await stranger.query(api.tools.list, {}))[0].available).toBe(false);
  });

  test.each([
    ["in the past", day(-1), day(1), "already passed"],
    ["backwards", day(3), day(1), "on or after"],
    ["too long", day(1), day(40), "up to 30 days"],
    ["not real dates", "2030-02-31", "2030-03-02", "valid dates"],
  ])("dates that are %s are refused", async (_, startDate, endDate, message) => {
    const { borrower, toolId } = await world();
    await expect(borrower.mutation(api.loans.request, { toolId, startDate, endDate })).rejects.toThrow(message);
  });

  test("you cannot borrow your own tool or ask twice", async () => {
    const { owner, borrower, toolId } = await world();
    const dates = { startDate: day(1), endDate: day(2) };
    await expect(owner.mutation(api.loans.request, { toolId, ...dates })).rejects.toThrow("your own tool");
    await borrower.mutation(api.loans.request, { toolId, ...dates });
    await expect(borrower.mutation(api.loans.request, { toolId, ...dates })).rejects.toThrow("already have a request");
  });

  test("people see only loans they are part of", async () => {
    const { owner, borrower, stranger, loan } = await world();
    await loan(day(0), day(2));
    expect(await owner.query(api.loans.incoming, {})).toHaveLength(1);
    expect(await borrower.query(api.loans.mine, {})).toHaveLength(1);
    expect(await stranger.query(api.loans.mine, {})).toEqual([]);
    expect(await stranger.query(api.loans.incoming, {})).toEqual([]);
  });
});

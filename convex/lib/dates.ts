import type { Doc } from "../_generated/dataModel";
import { invalid } from "./auth";

/** Longest loan we allow, in days. */
export const MAX_DAYS = 30;
export const DAY_MS = 86_400_000;

export const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

function parseDay(day: string) {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : NaN;
  // The second check rejects dates like 2027-02-31, which some engines roll over.
  if (Number.isNaN(ms) || today(ms) !== day) throw invalid("Please choose valid dates.");
  return ms;
}

export function checkRange(startDate: string, endDate: string) {
  const start = parseDay(startDate);
  const end = parseDay(endDate);
  if (startDate < today()) throw invalid("The start date has already passed.");
  if (end < start) throw invalid("The return date must be on or after the start date.");
  if ((end - start) / DAY_MS + 1 > MAX_DAYS) throw invalid(`You can borrow a tool for up to ${MAX_DAYS} days.`);
}

/** An overdue tool is still out, so it blocks new loans until it comes back. */
const lastDayOut = (loan: Doc<"loans">) => (loan.endDate < today() ? today() : loan.endDate);

export const overlaps = (loan: Doc<"loans">, startDate: string, endDate: string) =>
  loan.startDate <= endDate && startDate <= lastDayOut(loan);

export const isOut = (loan: Doc<"loans">) => loan.status === "approved" && loan.startDate <= today();
export const isOverdue = (loan: Doc<"loans">) => loan.status === "approved" && loan.endDate < today();

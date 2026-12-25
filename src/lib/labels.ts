import type { Doc } from "@convex/_generated/dataModel";

type Tool = Doc<"tools">;

export const categories: Record<Tool["category"], string> = {
  "power-tools": "Power tools",
  "hand-tools": "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  other: "Other",
};

export const conditions: Record<Tool["condition"], string> = { "like-new": "Like new", good: "Good", worn: "Worn but works" };

export const events: Record<string, string> = {
  request_created: "Owner told about the request",
  request_approved: "Borrower told it was approved",
  request_declined: "Borrower told it was declined",
  request_cancelled: "Owner told it was cancelled",
  loan_returned: "Borrower told the return was confirmed",
  reminder: "Reminder sent",
};

export const entries = <K extends string, V>(map: Record<K, V>) => Object.entries(map) as [K, V][];

export const showDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
export function ago(at: number) {
  const minutes = Math.round((at - Date.now()) / 60_000);
  if (minutes > -1) return "just now";
  if (minutes > -60) return relative.format(minutes, "minute");
  if (minutes > -60 * 24) return relative.format(Math.round(minutes / 60), "hour");
  return relative.format(Math.round(minutes / 1440), "day");
}

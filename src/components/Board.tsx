"use client";

import { api } from "@convex/_generated/api";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { useSubmit } from "@/lib/useSubmit";
import { AdminView } from "./AdminView";
import { BrowseView } from "./BrowseView";
import { ListingsView } from "./ListingsView";
import { IncomingView, RequestsView } from "./LoanViews";

const views = [
  { id: "browse", label: "All tools", View: BrowseView },
  { id: "listings", label: "My listings", View: ListingsView },
  { id: "requests", label: "My requests", View: RequestsView },
  { id: "incoming", label: "Incoming requests", View: IncomingView },
  { id: "admin", label: "Admin", View: AdminView },
];

export function Board() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const ensure = useMutation(api.users.ensure);
  const { error, submit } = useSubmit();
  const wanted = useSearchParams().get("view");
  const current = useRef<HTMLAnchorElement>(null);
  const ready = !!me;

  useEffect(() => {
    if (isAuthenticated) void submit(() => ensure({}));
    // Runs once per sign-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  // On a phone the tabs scroll sideways, so bring the open one into sight.
  useEffect(() => {
    void current.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [ready, wanted]);

  if (error) return <p role="alert" className="py-16 text-warn">{error}</p>;
  if (!isLoading && !isAuthenticated) return <p role="alert" className="py-16 text-soft">We couldn&apos;t confirm your sign-in. Please sign out and in again.</p>;
  if (!me) return <p className="py-16 text-soft">Opening the tool board…</p>;

  const allowed = views.filter((view) => view.id !== "admin" || me.role === "admin");
  const { id, label, View } = allowed.find((view) => view.id === wanted) ?? allowed[0];

  return (
    <>
      <nav aria-label="Tool board" className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
        {allowed.map((view) => (
          <Link
            key={view.id}
            href={`/board?view=${view.id}`}
            ref={view.id === id ? current : undefined}
            aria-current={view.id === id ? "page" : undefined}
            className="flex min-h-11 shrink-0 items-center border-b-2 border-transparent px-3 text-sm font-semibold text-soft hover:text-ink aria-[current=page]:border-brand aria-[current=page]:text-ink"
          >
            {view.label}
          </Link>
        ))}
      </nav>
      <h1 className="mt-8 text-3xl font-extrabold tracking-tight">{label}</h1>
      <div className="mt-6"><View /></div>
    </>
  );
}

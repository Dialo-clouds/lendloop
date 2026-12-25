import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Board } from "@/components/Board";

export const metadata: Metadata = { title: "Tool board | LendLoop" };

export default async function BoardPage() {
  // Sends signed-out visitors to sign in. Every Convex function checks again.
  await auth.protect();
  return <Suspense><Board /></Suspense>;
}

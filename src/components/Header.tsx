"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import Link from "next/link";

export function Header() {
  return (
    <header className="mx-auto flex h-20 max-w-5xl items-center justify-between px-4 sm:px-6">
      <Link href="/" className="text-xl font-extrabold tracking-tight">LendLoop</Link>
      <div className="flex min-h-11 items-center gap-4">
        <Show when="signed-in">
          <Link href="/board" className="text-sm font-semibold underline-offset-4 hover:underline">Tool board</Link>
          <UserButton />
        </Show>
        <Show when="signed-out">
          <SignInButton mode="modal" forceRedirectUrl="/board" signUpForceRedirectUrl="/board"><button className="btn-quiet">Sign in</button></SignInButton>
        </Show>
      </div>
    </header>
  );
}

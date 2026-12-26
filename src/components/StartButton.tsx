"use client";

import { Show, SignInButton } from "@clerk/nextjs";
import Link from "next/link";

export function StartButton() {
  return (
    <>
      <Show when="signed-out">
        <SignInButton mode="modal" forceRedirectUrl="/board" signUpForceRedirectUrl="/board"><button className="btn-main px-6 text-base">Sign in to lend or borrow</button></SignInButton>
      </Show>
      <Show when="signed-in"><Link href="/board" className="btn-main px-6 text-base">Open the tool board</Link></Show>
    </>
  );
}

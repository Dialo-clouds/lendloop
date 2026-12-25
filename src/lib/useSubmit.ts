import { ConvexError } from "convex/values";
import { useState } from "react";

/** Runs one mutation at a time and turns a failure into a message a person can read. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (e) {
      const data = e instanceof ConvexError ? (e.data as { message?: string }) : null;
      setError(data?.message ?? "That didn't work. Check your connection and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, submit };
}

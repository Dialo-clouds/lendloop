/**
 * HMAC-SHA256 over the exact bytes of the request body. The body always carries `sentAt`,
 * so a captured request stops working after MAX_AGE_MS.
 */
export const SIGNATURE_HEADER = "x-lendloop-signature";
export const MAX_AGE_MS = 5 * 60_000;

const encoder = new TextEncoder();

const importKey = (secret: string, usage: "sign" | "verify") =>
  crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [usage]);

export async function sign(body: string, secret: string) {
  const mac = await crypto.subtle.sign("HMAC", await importKey(secret, "sign"), encoder.encode(body));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** `crypto.subtle.verify` compares in constant time, so timing gives nothing away. */
export async function verify(body: string, signature: string | null, secret: string) {
  if (!signature || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const mac = Uint8Array.from(signature.match(/../g)!, (pair) => parseInt(pair, 16));
  return await crypto.subtle.verify("HMAC", await importKey(secret, "verify"), mac, encoder.encode(body));
}

export const isFresh = (sentAt: unknown, now = Date.now()) =>
  typeof sentAt === "number" && Math.abs(now - sentAt) <= MAX_AGE_MS;

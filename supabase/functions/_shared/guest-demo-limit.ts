/**
 * One free working demo per guest, then an account. Guests are told apart by
 * network address, kept only as a keyed hash.
 */
type Admin = { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }> };

export const GUEST_LIMIT_CODE = "SIGNUP_REQUIRED";

/** The address our host saw. The first x-forwarded-for entry can be written by the visitor, so it comes last. */
export function visitorAddress(headers: Headers): string {
  const raw = (headers.get("cf-connecting-ip") || headers.get("x-real-ip") || headers.get("x-forwarded-for")?.split(",")[0] || "").trim().toLowerCase();
  if (!raw.includes(":") || raw.includes(".")) return raw.replace(/^::ffff:/, "") || "unknown";
  // One home gets a whole IPv6 block and its devices change address inside it, so the block is what counts.
  const [head, tail] = raw.split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const full = tail === undefined ? start : [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill("0"), ...end];
  return `${full.slice(0, 4).map((part) => part.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

export async function visitorHash(address: string, secret: string): Promise<string> {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", bytes.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, bytes.encode(`demo-guest:${address}`));
  return [...new Uint8Array(signed)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Null when the guest has used what is free. Otherwise, tells how it ended once it is over. */
export async function claimGuestDemo(admin: Admin, headers: Headers, secret: string, kind: "demo" | "change"): Promise<((made: boolean) => Promise<void>) | null> {
  const address = visitorAddress(headers);
  // Without an address every guest would share one free demo. The per-minute cap still applies.
  if (address === "unknown") return async () => {};
  const visitor = await visitorHash(address, secret);
  const { data, error } = await admin.rpc("claim_guest_demo_v1", { p_visitor: visitor, p_kind: kind });
  if (error) throw new Error(error.message || "guest limit unavailable");
  if (data !== true) return null;
  return async (made) => {
    if (kind === "change") return;
    const { error: failed } = await admin.rpc("finish_guest_demo_v1", { p_visitor: visitor, p_made: made });
    if (failed) console.error("guest demo limit: could not record the outcome", failed.message);
  };
}

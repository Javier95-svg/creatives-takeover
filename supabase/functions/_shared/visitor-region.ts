/**
 * Where the visitor is, for the one provider rule that depends on it.
 *
 * Our Google AI key is on the free plan, and Google's terms allow only the paid
 * plan in apps used by people in the EEA, the UK or Switzerland. Those visitors
 * (and visitors whose country is unknown) are answered by Lovable and Groq.
 * If billing is ever turned on for the key, set GOOGLE_AI_PAID_PLAN=true.
 *
 * Every function that can reach Google wraps its handler in withVisitorRegion
 * (tests/visitor-region.test.ts checks that), so nothing has to pass the country
 * around. Supabase does not pass the country on, only the IP address (checked
 * 2026-12-30), so the site adds ?visitor_country= (src/lib/visitorCountry.ts).
 * A function that calls another one adds visitorRegionHeaders(): seen
 * from the second function, the call comes from our own data centre.
 */
import { AsyncLocalStorage } from "node:async_hooks";

const PAID_PLAN_ONLY = new Set([
  // EU
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU",
  "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  // EU territories with a country code of their own
  "AX", "GF", "GP", "MF", "MQ", "RE", "YT",
  // Rest of the EEA, then Switzerland and the UK
  "IS", "LI", "NO", "CH", "GB",
]);
const HEADER = "x-visitor-country";
const UNKNOWN = "XX";

const region = new AsyncLocalStorage<string>();

function countryOf(request: Request): string {
  const value = (request.headers.get(HEADER)
    ?? new URL(request.url).searchParams.get("visitor_country")
    ?? request.headers.get("cf-ipcountry") ?? "").trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(value)) return value;
  if (request.method !== "OPTIONS") console.warn("visitor-region: no country on this request; Google AI is skipped");
  return UNKNOWN;
}

/** Wraps a request handler, so the AI helpers it calls know the visitor's country. */
export function withVisitorRegion<A extends unknown[], R>(handler: (request: Request, ...rest: A) => R) {
  return (request: Request, ...rest: A): R => region.run(countryOf(request), () => handler(request, ...rest));
}

/** Background work for a member we cannot place: treated as an unknown country. */
export function withUnknownRegion<A extends unknown[], R>(handler: (...args: A) => R) {
  return (...args: A): R => region.run(UNKNOWN, () => handler(...args));
}

/** False when this visitor may not be served by Google's free plan. Work with no visitor at all is allowed. */
export function googleAllowed(): boolean {
  const country = region.getStore();
  return country === undefined || isPaidPlan() || (country !== UNKNOWN && !PAID_PLAN_ONLY.has(country));
}
const isPaidPlan = () => Deno.env.get("GOOGLE_AI_PAID_PLAN")?.trim() === "true";

/** Headers for a call to another of our functions on this visitor's behalf. */
export function visitorRegionHeaders(): Record<string, string> {
  const country = region.getStore();
  return country ? { [HEADER]: country } : {};
}

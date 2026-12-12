// The program pilot offer on /enterprise.
//
// Rule (Javier, 2026-12-11): no program price is published anywhere public.
// Programs differ in size, length and what they need reported, so every pilot
// is a proposal scoped after a call. Javier keeps the figures for proposals
// outside this repo, which is public.
// tests/audience-pages.test.ts and tests/pricing-audiences.test.ts check it.
//
// After a call, our team can send the program a Stripe Payment Link for its
// proposal (metadata kind=program_pilot, so founder billing skips it:
// supabase/functions/_shared/stripe-subscriptions.ts). The link redirects to
// /enterprise?pilot=paid, which shows what happens next.

/** Query param a pilot Payment Link redirects back with. */
export const PILOT_PAID_PARAM = "pilot";
export const PILOT_PAID_VALUE = "paid";

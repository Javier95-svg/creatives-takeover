/**
 * The public side of a founder's interview times: which are free, and taking
 * one. verify_jwt stays on (supabase-js sends the anon key for visitors); the
 * link's token is the only way in, and nothing about other guests is returned.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { clientIp, rateLimit, serviceClient } from "../_shared/guards.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROBLEM: Record<string, [string, number]> = {
  details: ["Add your name and a valid email address.", 422],
  missing: ["This link does not work any more.", 404],
  taken: ["Someone just took that time. Pick another one.", 409],
  already: ["You already picked a time. To change it, reply to the message you received.", 409],
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const token = text(body.token, 64);
    if (!/^[0-9a-f]{32}$/.test(token)) return json({ success: false, error: PROBLEM.missing[0] }, 404);
    const limited = await rateLimit(req, `pmf-booking:${clientIp(req)}`, 20);
    if (limited) return json({ success: false, error: "Too many tries. Wait a minute and try again." }, 429);
    const db = serviceClient();

    if (body.action === "book") {
      if (text(body.website, 100)) return json({ success: false, error: PROBLEM.details[0] }, 422); // Only robots fill this in.
      const slotId = text(body.slotId, 60);
      const leadId = text(body.leadId, 60);
      if (!UUID.test(slotId)) return json({ success: false, error: PROBLEM.taken[0] }, 409);
      const { data, error } = await db.rpc("book_pmf_slot", {
        p_token: token, p_slot_id: slotId, p_name: text(body.name, 80), p_email: text(body.email, 200), p_lead_id: UUID.test(leadId) ? leadId : null,
      });
      if (error) throw error;
      const problem = PROBLEM[data?.error];
      return problem ? json({ success: false, code: data.error, error: problem[0] }, problem[1]) : json({ success: true, booking: data });
    }

    const { data: page, error } = await db.from("pmf_booking_pages").select("id,user_id,minutes,validation_context_id").eq("token", token).maybeSingle();
    if (error) throw error;
    if (!page) return json({ success: false, error: PROBLEM.missing[0] }, 404);
    const [slots, profile, context] = await Promise.all([
      db.from("pmf_booking_slots").select("id,starts_at").eq("page_id", page.id).is("booked_at", null)
        .gt("starts_at", new Date().toISOString()).order("starts_at").limit(60),
      db.from("profiles").select("full_name,username").eq("id", page.user_id).maybeSingle(),
      db.from("prebuild_validation_contexts").select("pmf_setup").eq("id", page.validation_context_id).maybeSingle(),
    ]);
    if (slots.error) throw slots.error;
    return json({
      success: true, name: text(profile.data?.full_name, 80) || text(profile.data?.username, 80) || null,
      topic: text(context.data?.pmf_setup?.topic, 70) || null, minutes: page.minutes, slots: slots.data ?? [],
    });
  } catch (error) {
    console.error("pmf-booking failed:", error instanceof Error ? error.message : error);
    return json({ success: false, error: "Something went wrong on our side. Try again." }, 500);
  }
});

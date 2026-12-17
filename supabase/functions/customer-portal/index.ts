import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14.21.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// The portal returns people to Settings, where the Plan & billing card lives.
const RETURN_PATH = "/dashboard/settings";
const ALLOWED_ORIGIN = /^(https:\/\/(www\.)?creatives-takeover\.com|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;

class NoStripeCustomerError extends Error {}

/**
 * Sessions use the account's default portal setup. If Stripe has none yet
 * (it must be saved once in the Dashboard), use any active one, or create one
 * that lets people cancel at the end of the period, update their card and
 * download invoices, which is what our Terms (section 7) promise.
 */
async function resolvePortalConfiguration(stripe: Stripe, origin: string): Promise<string> {
  const existing = await stripe.billingPortal.configurations.list({ active: true, limit: 10 });
  const chosen = existing.data.find((config) => config.is_default) ?? existing.data[0];
  if (chosen) return chosen.id;
  const created = await stripe.billingPortal.configurations.create({
    business_profile: {
      headline: "Creatives Takeover: manage your plan",
      privacy_policy_url: "https://creatives-takeover.com/privacy-policy",
      terms_of_service_url: "https://creatives-takeover.com/terms",
    },
    default_return_url: `${origin}${RETURN_PATH}`,
    features: {
      customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: {
        enabled: true,
        mode: "at_period_end",
        cancellation_reason: {
          enabled: true,
          options: ["too_expensive", "missing_features", "switched_service", "unused", "other"],
        },
      },
    },
  });
  logStep("Created a billing portal configuration", { configurationId: created.id });
  return created.id;
}

// Helper logging function for debugging
const logStep = (step: string, details?: any) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CUSTOMER-PORTAL] ${step}${detailsStr}`);
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    logStep("Function started");

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");
    logStep("Stripe key verified");

    // Initialize Supabase client with service role key
    const supabaseService = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } }
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");
    logStep("Authorization header found");

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseService.auth.getUser(token);
    if (userError) throw new Error(`Authentication error: ${userError.message}`);
    const user = userData.user;
    if (!user?.email) throw new Error("User not authenticated or email not available");
    logStep("User authenticated", { userId: user.id, email: user.email });

    const stripe = new Stripe(stripeKey, { apiVersion: "2023-10-16" });
    
    let customerId: string | undefined;

    const { data: subscriber } = await supabaseService
      .from("subscribers")
      .select("stripe_customer_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (typeof subscriber?.stripe_customer_id === "string" && subscriber.stripe_customer_id.length > 0) {
      customerId = subscriber.stripe_customer_id;
      logStep("Found Stripe customer from subscribers", { customerId });
    } else {
      const customers = await stripe.customers.list({ email: user.email, limit: 1 });
      if (customers.data.length === 0) {
        throw new NoStripeCustomerError("No Stripe customer found for this user.");
      }

      customerId = customers.data[0].id;
      logStep("Found Stripe customer by email", { customerId });
    }

    const requestOrigin = req.headers.get("origin") ?? "";
    const origin = ALLOWED_ORIGIN.test(requestOrigin)
      ? requestOrigin
      : Deno.env.get("SITE_URL") || "https://creatives-takeover.com";
    const returnUrl = `${origin}${RETURN_PATH}`;

    // Create customer portal session
    let portalSession: Stripe.BillingPortal.Session;
    try {
      portalSession = await stripe.billingPortal.sessions.create({ customer: customerId, return_url: returnUrl });
    } catch (sessionError) {
      const message = sessionError instanceof Error ? sessionError.message : String(sessionError);
      if (!/configuration/i.test(message)) throw sessionError;
      logStep("No default portal configuration, resolving one", { message });
      const configuration = await resolvePortalConfiguration(stripe, origin);
      portalSession = await stripe.billingPortal.sessions.create({ customer: customerId, return_url: returnUrl, configuration });
    }
    
    logStep("Customer portal session created", { 
      sessionId: portalSession.id, 
      url: portalSession.url 
    });

    return new Response(JSON.stringify({ url: portalSession.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logStep("ERROR in customer-portal", { message: errorMessage });
    if (error instanceof NoStripeCustomerError) {
      return new Response(JSON.stringify({ error: errorMessage, code: "NO_STRIPE_CUSTOMER" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 404,
      });
    }
    return new Response(JSON.stringify({ error: errorMessage }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";
import { resolveMonthlyBillingWindow } from "../_shared/billing-period.ts";
import { emitBusinessEvent } from "../_shared/analytics.ts";
import { normalizePlan as normalizeSubscriptionTier, PLAN_MONTHLY_CREDITS } from "../_shared/plan-enforcement.ts";
import {
  buildProActivationIdempotencyKey,
  shouldEnqueueProActivation,
  type ProActivationSource,
} from "../_shared/pro-activation.ts";
import {
  buildApplyStripeSubscriptionCheckoutRpcPayload,
  buildDowngradeStripeSubscriptionToRookieRpcPayload,
  getStripeInvoiceSubscriptionId,
  getStripeSubscriptionBillingCycle,
  getStripeSubscriptionPeriodEnd,
  getStripeSubscriptionPeriodStart,
  getStripeSubscriptionPriceId,
  isProgramPilotMetadata,
  isProgramPilotSubscription,
} from "../_shared/stripe-subscriptions.ts";

/** Program pilots are set up by our team, not by this webhook (see isProgramPilotSubscription). */
const skipProgramPilot = (where: string, details: Record<string, unknown>) => {
  console.log(`[ProgramPilot] ${where}: program pilot, handled by the team; skipping founder billing`, details);
};
import { TOP_UP_PACKS_CENTS, inferTierFromAmountCents } from "../_shared/pricing.ts";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
  apiVersion: "2023-10-16",
});

const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET") || "";

// Derived from the shared pricing source of truth (single platform wallet).
const CREDIT_PACK_CREDITS: Record<string, number> = Object.fromEntries(
  Object.entries(TOP_UP_PACKS_CENTS).map(([id, pack]) => [id, pack.credits])
);

type BillingCycle = "monthly" | "yearly";

interface ProActivationEventContext {
  source: ProActivationSource;
  stripeEventId: string;
  stripeEventType: string;
  subscriptionId?: string | null;
}

const normalizeBillingCycle = (value: unknown): BillingCycle => {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  return normalized === "yearly" || normalized === "year" ? "yearly" : "monthly";
};

const inferTierFromAmount = (amount: number, interval?: string | null): string =>
  inferTierFromAmountCents(amount, interval);

const getTierCredits = async (supabaseAdmin: any, tier: string): Promise<number> => {
  const normalizedTier = normalizeSubscriptionTier(tier);
  const { data } = await supabaseAdmin
    .from("subscription_tiers")
    .select("monthly_credits")
    .eq("tier_name", normalizedTier)
    .maybeSingle();

  return Number(data?.monthly_credits ?? PLAN_MONTHLY_CREDITS[normalizedTier]);
};

const enqueueProActivationOutbox = async (
  supabaseAdmin: any,
  {
    userId,
    email,
    fullName,
    startupName,
    stripeCustomerId,
    eventContext,
    billingCycle,
  }: {
    userId: string;
    email: string;
    fullName?: string | null;
    startupName?: string | null;
    stripeCustomerId?: string | null;
    eventContext: ProActivationEventContext;
    billingCycle: BillingCycle | null;
  }
) => {
  const idempotencyKey = buildProActivationIdempotencyKey({
    stripeEventId: eventContext.stripeEventId,
    userId,
    subscriptionId: eventContext.subscriptionId,
  });

  const { error } = await supabaseAdmin.rpc("enqueue_pro_activation_outbox", {
    p_user_id: userId,
    p_email: email,
    p_full_name: fullName ?? null,
    p_startup_name: startupName ?? null,
    p_subscription_id: eventContext.subscriptionId ?? null,
    p_stripe_customer_id: stripeCustomerId ?? null,
    p_stripe_event_id: eventContext.stripeEventId,
    p_stripe_event_type: eventContext.stripeEventType,
    p_idempotency_key: idempotencyKey,
    p_payload: {
      tier: "pro",
      billingCycle,
      source: eventContext.source,
      queuedAtIso: new Date().toISOString(),
    },
  });

  if (error) {
    throw error;
  }
};

const toIsoOrNull = (unixSeconds?: number | null) => (
  typeof unixSeconds === "number" && Number.isFinite(unixSeconds)
    ? new Date(unixSeconds * 1000).toISOString()
    : null
);

const daysBetweenUnixSeconds = (
  startSeconds?: number | null,
  endSeconds?: number | null,
): number | undefined => {
  if (typeof startSeconds !== "number" || !Number.isFinite(startSeconds)) return undefined;
  const resolvedEnd = typeof endSeconds === "number" && Number.isFinite(endSeconds)
    ? endSeconds
    : Math.floor(Date.now() / 1000);
  return Math.max(0, Math.floor((resolvedEnd - startSeconds) / 86_400));
};

const getStripeCustomerContext = async (customerId: string | null | undefined) => {
  if (!customerId) {
    return { email: null as string | null, metadataUserId: null as string | null };
  }

  try {
    const customer = await stripe.customers.retrieve(customerId);
    if (customer && !("deleted" in customer && customer.deleted)) {
      return {
        email: typeof customer.email === "string" ? customer.email : null,
        metadataUserId: typeof customer.metadata?.supabase_user_id === "string"
          ? customer.metadata.supabase_user_id
          : null,
      };
    }
  } catch (error) {
    console.error("[Webhook] Unable to load customer context:", error);
  }

  return { email: null, metadataUserId: null };
};

const resolveUserId = async (
  supabaseAdmin: any,
  {
    explicitUserId,
    customerId,
    customerEmail,
    customerMetadataUserId,
  }: {
    explicitUserId?: string | null;
    customerId?: string | null;
    customerEmail?: string | null;
    customerMetadataUserId?: string | null;
  }
) => {
  if (explicitUserId) return explicitUserId;
  if (customerMetadataUserId) return customerMetadataUserId;

  if (customerId) {
    const { data } = await supabaseAdmin
      .from("subscribers")
      .select("user_id")
      .eq("stripe_customer_id", customerId)
      .maybeSingle();

    if (data?.user_id) return data.user_id;
  }

  if (customerEmail) {
    const { data } = await supabaseAdmin
      .from("subscribers")
      .select("user_id")
      .eq("email", customerEmail)
      .maybeSingle();

    if (data?.user_id) return data.user_id;
  }

  return null;
};

const resolveSubscriptionTier = (subscription: any): string => {
  const metadataTier = subscription?.metadata?.tier ?? subscription?.metadata?.subscription_tier;
  if (typeof metadataTier === "string" && metadataTier.trim().length > 0) {
    return normalizeSubscriptionTier(metadataTier);
  }

  const item = subscription?.items?.data?.[0];
  const amount = Number(item?.price?.unit_amount ?? 0);
  const interval = item?.price?.recurring?.interval ?? null;
  return inferTierFromAmount(amount, interval);
};

const resolveSubscriptionBillingCycle = (subscription: any): BillingCycle => {
  const metadataCycle = subscription?.metadata?.billing_cycle;
  if (typeof metadataCycle === "string" && metadataCycle.trim().length > 0) {
    return normalizeBillingCycle(metadataCycle);
  }

  return subscription?.items?.data?.[0]?.price?.recurring?.interval === "year"
    ? "yearly"
    : "monthly";
};

const resolveCanonicalSubscriptionConfig = async (supabaseAdmin: any, subscription: any) => {
  const billingCycle = resolveSubscriptionBillingCycle(subscription);
  const priceId = getStripeSubscriptionPriceId(subscription);
  if (!priceId) throw new Error("UNKNOWN_STRIPE_PRICE: subscription has no price ID");

  const priceColumn = billingCycle === "yearly"
    ? "stripe_price_id_yearly"
    : "stripe_price_id_monthly";
  const { data, error } = await supabaseAdmin
    .from("subscription_tiers")
    .select("tier_name, monthly_credits")
    .eq(priceColumn, priceId)
    .in("tier_name", ["starter", "rising", "pro"])
    .maybeSingle();

  if (error) throw error;
  if (!data?.tier_name) {
    throw new Error(`UNKNOWN_STRIPE_PRICE: ${priceId} (${billingCycle})`);
  }

  const metadataTier = subscription?.metadata?.tier ?? subscription?.metadata?.subscription_tier;
  if (
    typeof metadataTier === "string"
    && normalizeSubscriptionTier(metadataTier) !== data.tier_name
  ) {
    throw new Error(
      `STRIPE_PRICE_TIER_MISMATCH: ${priceId} maps to ${data.tier_name}, metadata says ${metadataTier}`,
    );
  }

  return {
    tier: data.tier_name as string,
    billingCycle,
    priceId,
  };
};

const updateCheckoutSessionTerminalState = async (
  supabaseAdmin: any,
  {
    stripeSessionId,
    status,
    eventId,
    eventType,
    failureCode,
  }: {
    stripeSessionId: string | null;
    status: "completed" | "expired" | "payment_failed";
    eventId: string;
    eventType: string;
    failureCode?: string | null;
  },
) => {
  if (!stripeSessionId) return null;
  const now = new Date().toISOString();
  let query = supabaseAdmin
    .from("stripe_checkout_sessions")
    .update({
      status,
      terminal_event_id: eventId,
      terminal_event_type: eventType,
      failure_code: failureCode ?? null,
      terminal_at: now,
      updated_at: now,
    })
    .eq("stripe_session_id", stripeSessionId);

  if (status === "payment_failed") query = query.eq("status", "created");
  const { data, error } = await query.select("*").maybeSingle();
  if (error) throw error;
  return data;
};

const findCheckoutSessionId = async ({
  paymentIntentId,
  subscriptionId,
}: {
  paymentIntentId?: string | null;
  subscriptionId?: string | null;
}) => {
  if (!paymentIntentId && !subscriptionId) return null;
  const sessions = await stripe.checkout.sessions.list({
    ...(paymentIntentId ? { payment_intent: paymentIntentId } : {}),
    ...(subscriptionId ? { subscription: subscriptionId } : {}),
    limit: 1,
  });
  return sessions.data[0]?.id ?? null;
};

const mergeMetadata = (...sources: Array<Record<string, unknown> | null | undefined>) => {
  return sources.reduce<Record<string, unknown>>((acc, source) => {
    if (!source) return acc;

    for (const [key, value] of Object.entries(source)) {
      if (value !== undefined && value !== null) {
        acc[key] = value;
      }
    }

    return acc;
  }, {});
};

const getMetadataString = (
  metadata: Record<string, unknown> | null | undefined,
  keys: string[]
): string | null => {
  if (!metadata) return null;

  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  return null;
};

const parsePositiveInteger = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.floor(value);
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
  }

  return null;
};

const getPaymentLinkMetadata = async (paymentLinkId: string | null | undefined) => {
  if (!paymentLinkId) return {} as Record<string, unknown>;

  try {
    const paymentLink = await stripe.paymentLinks.retrieve(paymentLinkId);
    return (paymentLink.metadata ?? {}) as Record<string, unknown>;
  } catch (error) {
    console.error("[Webhook] Unable to load payment link metadata:", error);
    return {} as Record<string, unknown>;
  }
};

/**
 * A one-off program pilot bought through the Payment Link (2026-12-11): tagged
 * kind=program_pilot on the Payment Link, the session, the PaymentIntent or the
 * Price. Our team sets these up by hand; founder billing must not touch them.
 */
const checkoutHasProgramPilotPrice = async (sessionId: unknown): Promise<boolean> => {
  if (typeof sessionId !== "string") return false;
  const lineItems = await stripe.checkout.sessions.listLineItems(sessionId, { limit: 10 });
  return (lineItems.data ?? []).some((item: any) => isProgramPilotMetadata(item?.price?.metadata));
};

const isProgramPilotPaymentIntent = async (paymentIntent: any): Promise<boolean> => {
  if (isProgramPilotMetadata(paymentIntent?.metadata)) return true;
  if (typeof paymentIntent?.id !== "string") return false;
  const sessions = await stripe.checkout.sessions.list({ payment_intent: paymentIntent.id, limit: 1 });
  const session = sessions.data?.[0];
  if (!session) return false;
  if (isProgramPilotMetadata(session.metadata)) return true;
  if (isProgramPilotMetadata(await getPaymentLinkMetadata(typeof session.payment_link === "string" ? session.payment_link : null))) return true;
  return checkoutHasProgramPilotPrice(session.id);
};

const getCreditPackByLookup = async (
  supabaseAdmin: any,
  {
    packId,
    credits,
    amountCents,
  }: {
    packId?: string | null;
    credits?: number | null;
    amountCents?: number | null;
  }
) => {
  // Single unified credit wallet — all top-up packs live in `credit_packs`.
  const table = "credit_packs";

  if (packId) {
    const { data } = await supabaseAdmin
      .from(table)
      .select("id, credits, price_cents, label")
      .eq("id", packId)
      .eq("active", true)
      .maybeSingle();

    if (data) return data;
  }

  if (credits) {
    const { data } = await supabaseAdmin
      .from(table)
      .select("id, credits, price_cents, label")
      .eq("credits", credits)
      .eq("active", true)
      .maybeSingle();

    if (data) return data;
  }

  if (amountCents) {
    const { data } = await supabaseAdmin
      .from(table)
      .select("id, credits, price_cents, label")
      .eq("price_cents", amountCents)
      .eq("active", true)
      .maybeSingle();

    if (data) return data;
  }

  return null;
};

const resolveCreditPackPurchase = async (
  supabaseAdmin: any,
  metadata: Record<string, unknown>,
  amountCents: number | null
) => {
  const packId = getMetadataString(metadata, ["pack_id", "packId"]);
  const metadataCredits = parsePositiveInteger(
    getMetadataString(metadata, ["credits", "credit_amount", "creditAmount", "top_up_credits"])
  );

  const pack = await getCreditPackByLookup(supabaseAdmin, {
    packId,
    credits: metadataCredits,
    amountCents,
  });

  if (pack) {
    return {
      id: String(pack.id),
      credits: Number(pack.credits),
      price_cents: Number(pack.price_cents),
      label: typeof pack.label === "string" ? pack.label : null,
    };
  }

  if (packId && CREDIT_PACK_CREDITS[packId]) {
    const fallbackCredits = CREDIT_PACK_CREDITS[packId];
    if (!fallbackCredits) return null;
    return {
      id: packId,
      credits: fallbackCredits,
      price_cents: amountCents ?? 0,
      label: null,
    };
  }

  if (metadataCredits) {
    return {
      id: packId ?? `credits_${metadataCredits}`,
      credits: metadataCredits,
      price_cents: amountCents ?? 0,
      label: null,
    };
  }

  return null;
};

const getExistingCreditPurchase = async (
  supabaseAdmin: any,
  userId: string,
  idempotencyKey: string
) => {
  const { data } = await supabaseAdmin
    .from("credit_transactions")
    .select("id")
    .eq("user_id", userId)
    .eq("tx_type", "purchase")
    .eq("feature", "Credit Pack")
    .contains("metadata", { idempotencyKey })
    .maybeSingle();

  return data;
};

const createCreditPurchaseNotification = async (
  supabaseAdmin: any,
  {
    userId,
    creditsAdded,
    packId,
  }: {
    userId: string;
    creditsAdded: number;
    packId: string;
  }
) => {
  try {
    await supabaseAdmin.from("community_notifications").insert({
      user_id: userId,
      actor_id: userId,
      notification_type: "credit_purchase_completed",
      metadata: {
        creditsAdded,
        packId,
        route: "/pricing#credit-packs",
        message: `${creditsAdded} credits were added to your balance.`,
      },
    });
  } catch (error) {
    console.error("[CreditPack] Unable to create confirmation notification:", error);
  }
};

const createSubscriptionUpgradeNotification = async (
  supabaseAdmin: any,
  {
    userId,
    tier,
    stripeEventId,
  }: {
    userId: string;
    tier: string;
    stripeEventId: string;
  }
) => {
  const normalizedTier = normalizeSubscriptionTier(tier);
  const planName = normalizedTier === "starter"
    ? "Starter"
    : normalizedTier === "rising"
      ? "Rising"
      : normalizedTier === "pro"
        ? "Pro"
        : null;

  if (!planName) {
    console.warn("[Checkout] Skipping plan-upgrade notification for unknown tier", {
      userId,
      tier,
      stripeEventId,
    });
    return;
  }

  const { error } = await supabaseAdmin.from("community_notifications").insert({
    user_id: userId,
    actor_id: userId,
    notification_type: "subscription_upgrade_completed",
    metadata: {
      tier: normalizedTier,
      stripe_event_id: stripeEventId,
      route: "/purchase-history",
      message: `Your plan has been upgraded to ${planName} successfully.`,
    },
  });

  // The partial unique index added with this change makes repeated Stripe
  // deliveries safe while still allowing a retry to create a notification if a
  // prior insert failed for a transient reason.
  if (error && error.code !== "23505") {
    console.error("[Checkout] Unable to create plan-upgrade notification:", error);
  }
};

const resetSubscriptionQuotaForInvoice = async (
  supabaseAdmin: any,
  {
    userId,
    tier,
    billingCycle,
    invoiceId,
    subscriptionId,
    amountPaid,
    appliedAt,
    billingAnchorAt,
  }: {
    userId: string;
    tier: string;
    billingCycle: BillingCycle;
    invoiceId: string;
    subscriptionId: string | null;
    amountPaid: number;
    appliedAt: string;
    billingAnchorAt: string | null;
  }
) => {
  const normalizedTier = normalizeSubscriptionTier(tier);
  if (normalizedTier === "rookie") return;
  if (billingCycle !== "monthly") return;

  const tierCredits = await getTierCredits(supabaseAdmin, normalizedTier);
  const idempotencyKey = `stripe:subscription_quota:${invoiceId}`;
  const { data: idempotencyStatus, error: idempotencyError } = await supabaseAdmin.rpc("idempotency_try_begin", {
    p_id: idempotencyKey,
  });

  if (idempotencyError) throw idempotencyError;

  if (idempotencyStatus !== "started") {
    console.log(`[Invoice] Skipping duplicate subscription credit reset (${idempotencyStatus})`, {
      idempotencyKey,
      userId,
      invoiceId,
    });
    return;
  }

  try {
    const { data: currentCredits } = await supabaseAdmin
      .from("user_credits")
      .select("balance, monthly_quota, subscription_tier")
      .eq("user_id", userId)
      .maybeSingle();

    const previousQuota = Number(currentCredits?.monthly_quota ?? 0);
    const currentBalance = Number(currentCredits?.balance ?? 0);

    if (currentCredits) {
      const billingWindow = resolveMonthlyBillingWindow(billingAnchorAt ?? appliedAt, new Date(appliedAt));
      await supabaseAdmin
        .from("user_credits")
        .update({
          balance: currentBalance,
          monthly_quota: tierCredits,
          subscription_tier: normalizedTier,
          last_reset_at: appliedAt,
          last_credit_grant: appliedAt,
          billing_anchor_at: billingWindow.anchorAt.toISOString(),
          current_period_start: billingWindow.periodStart.toISOString(),
          current_period_end: billingWindow.periodEnd.toISOString(),
        })
        .eq("user_id", userId);
    } else {
      const billingWindow = resolveMonthlyBillingWindow(billingAnchorAt ?? appliedAt, new Date(appliedAt));
      await supabaseAdmin
        .from("user_credits")
        .insert({
          user_id: userId,
          balance: currentBalance,
          monthly_quota: tierCredits,
          subscription_tier: normalizedTier,
          last_reset_at: appliedAt,
          last_credit_grant: appliedAt,
          billing_anchor_at: billingWindow.anchorAt.toISOString(),
          current_period_start: billingWindow.periodStart.toISOString(),
          current_period_end: billingWindow.periodEnd.toISOString(),
        });
    }

    await supabaseAdmin.from("credit_transactions").insert({
      user_id: userId,
      amount: tierCredits - previousQuota,
      tx_type: "reset",
      reason: `Stripe ${normalizedTier} subscription credits refreshed after payment confirmation`,
      feature: `Subscription - ${normalizedTier}`,
      metadata: {
        idempotencyKey,
        grantType: "billing_cycle_reset",
        previousQuota,
        newQuota: tierCredits,
        invoiceId,
        subscriptionId,
        billingCycle,
        amountPaid,
      },
    });

    await supabaseAdmin.rpc("idempotency_mark_completed", {
      p_id: idempotencyKey,
      p_result: {
        status: "quota_reset",
        userId,
        tier: normalizedTier,
        previousQuota,
        newQuota: tierCredits,
        invoiceId,
      },
    });

    console.log(`[Invoice] Refreshed ${normalizedTier} quota for ${userId}: ${previousQuota} -> ${tierCredits}`);
  } catch (error) {
    await supabaseAdmin.rpc("idempotency_clear", {
      p_id: idempotencyKey,
    });
    throw error;
  }
};

const syncSubscriptionState = async (
  supabaseAdmin: any,
  {
    userId,
    email,
    stripeCustomerId,
    tier,
    billingCycle,
    subscribed,
    subscriptionEnd,
    grantQuota,
    billingAnchorAt,
    stripeCurrentPeriodStart,
    stripeCurrentPeriodEnd,
    proActivationEvent,
  }: {
    userId: string;
    email: string;
    stripeCustomerId?: string | null;
    tier: string;
    billingCycle: BillingCycle | null;
    subscribed: boolean;
    subscriptionEnd: string | null;
    grantQuota: boolean;
    billingAnchorAt?: string | null;
    stripeCurrentPeriodStart?: string | null;
    stripeCurrentPeriodEnd?: string | null;
    proActivationEvent?: ProActivationEventContext | null;
  }
): Promise<{ previousTier: string; wasSubscribed: boolean }> => {
  const normalizedTier = subscribed ? normalizeSubscriptionTier(tier) : "rookie";
  const nextBillingCycle = subscribed ? billingCycle : null;
  const tierCredits = await getTierCredits(supabaseAdmin, normalizedTier);
  const nowIso = new Date().toISOString();
  const resolvedAnchor = billingAnchorAt ?? nowIso;
  const monthlyBillingWindow = resolveMonthlyBillingWindow(resolvedAnchor, new Date(nowIso));

  const [{ data: existingSubscriber }, { data: existingProfile }] = await Promise.all([
    supabaseAdmin
      .from("subscribers")
      .select("subscribed, subscription_tier")
      .eq("user_id", userId)
      .maybeSingle(),
    supabaseAdmin
      .from("profiles")
      .select("subscribed, subscription_tier, full_name, startup_name")
      .eq("id", userId)
      .maybeSingle(),
  ]);

  const wasSubscribed = Boolean(existingSubscriber?.subscribed ?? existingProfile?.subscribed ?? false);
  const previousTier = normalizeSubscriptionTier(
    existingSubscriber?.subscription_tier ?? existingProfile?.subscription_tier ?? "rookie"
  );

  await supabaseAdmin.from("subscribers").upsert({
    email,
    user_id: userId,
    stripe_customer_id: stripeCustomerId ?? null,
    subscribed,
    subscription_tier: normalizedTier,
    subscription_end: subscriptionEnd,
    billing_anchor_at: resolvedAnchor,
    current_period_start: subscribed
      ? (stripeCurrentPeriodStart ?? monthlyBillingWindow.periodStart.toISOString())
      : monthlyBillingWindow.periodStart.toISOString(),
    current_period_end: subscribed
      ? (stripeCurrentPeriodEnd ?? subscriptionEnd ?? monthlyBillingWindow.periodEnd.toISOString())
      : monthlyBillingWindow.periodEnd.toISOString(),
    updated_at: nowIso,
  }, { onConflict: "user_id" });

  await supabaseAdmin
    .from("profiles")
    .update({
      stripe_customer_id: stripeCustomerId ?? null,
      subscribed,
      subscription_tier: normalizedTier,
      subscription_end: subscriptionEnd,
      billing_cycle: nextBillingCycle,
      monthly_credits: tierCredits,
      updated_at: nowIso,
    })
    .eq("id", userId);

  const { data: currentCredits } = await supabaseAdmin
    .from("user_credits")
    .select("balance, monthly_quota, subscription_tier, last_reset_at, billing_anchor_at, current_period_start, current_period_end")
    .eq("user_id", userId)
    .maybeSingle();

  const currentBalance = Number(currentCredits?.balance ?? 0);
  const currentQuota = Number(currentCredits?.monthly_quota ?? 0);
  const currentTier = normalizeSubscriptionTier(currentCredits?.subscription_tier ?? "rookie");
  const shouldLiftQuota = subscribed && (grantQuota || currentTier !== normalizedTier || currentQuota <= 0);
  const nextQuota = subscribed
    ? (shouldLiftQuota ? Math.max(currentQuota, tierCredits) : currentQuota)
    : (currentCredits ? Math.min(currentQuota, PLAN_MONTHLY_CREDITS.rookie) : PLAN_MONTHLY_CREDITS.rookie);
  const shouldAdjustRookieQuota = !subscribed && (!currentCredits || nextQuota !== currentQuota || currentTier !== "rookie");

  const nextLastResetAt = subscribed
    ? (shouldLiftQuota ? nowIso : (currentCredits?.last_reset_at ?? nowIso))
    : (shouldAdjustRookieQuota ? nowIso : (currentCredits?.last_reset_at ?? nowIso));
  const nextAnchorAt = subscribed
    ? resolvedAnchor
    : (billingAnchorAt ?? (currentCredits?.billing_anchor_at as string | null | undefined) ?? nowIso);
  const nextMonthlyWindow = resolveMonthlyBillingWindow(nextAnchorAt, new Date(nowIso));

  if (currentCredits) {
    await supabaseAdmin
      .from("user_credits")
      .update({
        balance: currentBalance,
        monthly_quota: nextQuota,
        subscription_tier: normalizedTier,
        last_reset_at: nextLastResetAt,
        billing_anchor_at: nextMonthlyWindow.anchorAt.toISOString(),
        current_period_start: nextMonthlyWindow.periodStart.toISOString(),
        current_period_end: nextMonthlyWindow.periodEnd.toISOString(),
      })
      .eq("user_id", userId);
  } else {
    await supabaseAdmin
      .from("user_credits")
      .insert({
        user_id: userId,
        balance: currentBalance,
        monthly_quota: nextQuota,
        subscription_tier: normalizedTier,
        last_reset_at: nextLastResetAt,
        billing_anchor_at: nextMonthlyWindow.anchorAt.toISOString(),
        current_period_start: nextMonthlyWindow.periodStart.toISOString(),
        current_period_end: nextMonthlyWindow.periodEnd.toISOString(),
      });
  }

  if (subscribed && nextQuota > currentQuota) {
    await supabaseAdmin.from("credit_transactions").insert({
      user_id: userId,
      amount: nextQuota - currentQuota,
      tx_type: "grant",
      reason: `Stripe ${normalizedTier} subscription credit allocation`,
      feature: `Subscription - ${normalizedTier}`,
      metadata: {
        grantType: "monthly_quota",
        previousQuota: currentQuota,
        newQuota: nextQuota,
        billingCycle: nextBillingCycle,
      },
    });
  }

  if (
    proActivationEvent &&
    shouldEnqueueProActivation({
      previousTier,
      nextTier: normalizedTier,
      wasSubscribed,
      isSubscribed: subscribed,
      source: proActivationEvent.source,
    })
  ) {
    await enqueueProActivationOutbox(supabaseAdmin, {
      userId,
      email,
      fullName: existingProfile?.full_name ?? null,
      startupName: existingProfile?.startup_name ?? null,
      stripeCustomerId,
      eventContext: proActivationEvent,
      billingCycle: nextBillingCycle,
    });
  }

  return { previousTier, wasSubscribed };
};

async function handleCheckoutCompleted(
  session: any,
  supabaseAdmin: any,
  eventContext: { stripeEventId: string; stripeEventType: string }
) {
  console.log("[Checkout] Processing checkout.session.completed");

  const customerId = typeof session.customer === "string" ? session.customer : null;
  const paymentLinkId = typeof session.payment_link === "string" ? session.payment_link : null;
  const paymentLinkMetadata = await getPaymentLinkMetadata(paymentLinkId);
  const combinedMetadata = mergeMetadata(
    paymentLinkMetadata,
    session.metadata as Record<string, unknown> | null | undefined
  );

  // Pilots (one-off since 2026-12-11) go before every founder path, including credit packs.
  if (
    isProgramPilotMetadata(combinedMetadata)
    || (session.mode === "payment" && await checkoutHasProgramPilotPrice(session.id))
  ) {
    skipProgramPilot("checkout", { sessionId: session.id, paymentLinkId, customerId });
    return;
  }

  const customerEmailFromSession =
    typeof session.customer_details?.email === "string"
      ? session.customer_details.email
      : getMetadataString(combinedMetadata, ["user_email", "customer_email"]);
  const customerContext = await getStripeCustomerContext(customerId);
  const customerEmail = customerEmailFromSession ?? customerContext.email;
  const explicitUserId =
    getMetadataString(combinedMetadata, ["user_id"]) ??
    (typeof session.client_reference_id === "string" ? session.client_reference_id : null);
  const resolvedUserId = await resolveUserId(supabaseAdmin, {
    explicitUserId,
    customerId,
    customerEmail,
    customerMetadataUserId: customerContext.metadataUserId,
  });

  if (session.mode === "payment") {
    await handleCreditPackPurchase({
      supabaseAdmin,
      resolvedUserId,
      customerEmail,
      customerId,
      metadata: combinedMetadata,
      amountCents: Number(session.amount_total ?? session.amount_subtotal ?? 0) || null,
      checkoutSessionId: typeof session.id === "string" ? session.id : null,
      paymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : null,
      paymentLinkId,
      sourceEventType: "checkout.session.completed",
    });
    return;
  }

  if (session.mode !== "subscription") {
    throw new Error(`UNSUPPORTED_CHECKOUT_MODE: ${String(session.mode)}`);
  }

  if (
    typeof session.subscription === "string"
    && isProgramPilotSubscription(await stripe.subscriptions.retrieve(session.subscription))
  ) {
    skipProgramPilot("checkout", { sessionId: session.id, paymentLinkId, customerId });
    return;
  }

  if (!resolvedUserId || !customerEmail || typeof session.subscription !== "string") {
    console.error("[Checkout] Missing subscription context", {
      resolvedUserId,
      customerEmail,
      subscriptionId: session.subscription,
      metadata: combinedMetadata,
      paymentLinkId,
    });
    throw new Error("UNRESOLVED_CHECKOUT_USER: missing subscription context");
  }

  const subscription = await stripe.subscriptions.retrieve(session.subscription);
  const canonicalConfig = await resolveCanonicalSubscriptionConfig(supabaseAdmin, subscription);
  const subscriptionPriceId = canonicalConfig.priceId;
  const { data: subscriptionResult, error: subscriptionError } = await supabaseAdmin.rpc(
    "apply_stripe_subscription_checkout",
    buildApplyStripeSubscriptionCheckoutRpcPayload({
      userId: resolvedUserId,
      email: customerEmail,
      stripeCustomerId: customerId,
      subscription,
      event: eventContext,
    }),
  );

  if (subscriptionError) {
    console.error("[Checkout] Subscription RPC failed", {
      error: subscriptionError,
      resolvedUserId,
      customerEmail,
      customerId,
      subscriptionId: session.subscription,
      subscriptionPriceId,
    });
    throw subscriptionError;
  }

  const syncedTier = normalizeSubscriptionTier(subscriptionResult?.tier);
  const billingCycle = getStripeSubscriptionBillingCycle(subscription);

  await createSubscriptionUpgradeNotification(supabaseAdmin, {
    userId: resolvedUserId,
    tier: syncedTier,
    stripeEventId: eventContext.stripeEventId,
  });

  if (syncedTier === "pro") {
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("full_name, startup_name")
      .eq("id", resolvedUserId)
      .maybeSingle();

    await enqueueProActivationOutbox(supabaseAdmin, {
      userId: resolvedUserId,
      email: customerEmail,
      fullName: profile?.full_name ?? null,
      startupName: profile?.startup_name ?? null,
      stripeCustomerId: customerId,
      eventContext: {
        source: "checkout",
        stripeEventId: eventContext.stripeEventId,
        stripeEventType: eventContext.stripeEventType,
        subscriptionId: session.subscription,
      },
      billingCycle,
    });
  }

  console.log("[Checkout] Subscription synced through RPC", {
    userId: resolvedUserId,
    tier: syncedTier,
    billingCycle,
    subscriptionId: session.subscription,
    subscriptionPriceId,
    rpcStatus: subscriptionResult?.status,
  });

  const amountCents = Number(
    session.amount_total ?? subscription?.items?.data?.[0]?.price?.unit_amount ?? 0,
  );
  await emitBusinessEvent({
    eventName: "subscription_started",
    userId: resolvedUserId,
    properties: {
      plan: syncedTier,
      billing_interval: billingCycle,
      amount_usd: Number((amountCents / 100).toFixed(2)),
      stripe_customer_id: customerId ?? undefined,
    },
  });
}

async function handleCreditPackPurchase({
  supabaseAdmin,
  resolvedUserId,
  customerEmail,
  customerId,
  metadata,
  amountCents,
  checkoutSessionId,
  paymentIntentId,
  paymentLinkId,
  sourceEventType,
}: {
  supabaseAdmin: any;
  resolvedUserId: string | null;
  customerEmail: string | null;
  customerId: string | null;
  metadata: Record<string, unknown>;
  amountCents: number | null;
  checkoutSessionId: string | null;
  paymentIntentId: string | null;
  paymentLinkId: string | null;
  sourceEventType: string;
}) {
  console.log("[CreditPack] Processing credit pack purchase");

  const purchaseType = getMetadataString(metadata, ["purchase_type"]);
  const explicitPackId = getMetadataString(metadata, ["pack_id", "packId"]);
  const explicitCredits = parsePositiveInteger(
    getMetadataString(metadata, ["credits", "credit_amount", "creditAmount", "top_up_credits"])
  );

  if (purchaseType !== "credit_pack" && !paymentLinkId && !explicitPackId && !explicitCredits) {
    console.log("[CreditPack] Skipping non-credit-pack payment event");
    return;
  }

  const purchase = await resolveCreditPackPurchase(supabaseAdmin, metadata, amountCents);
  if (!purchase) {
    console.error("[CreditPack] Unable to resolve purchased credit pack", {
      metadata,
      amountCents,
      paymentLinkId,
      checkoutSessionId,
      paymentIntentId,
    });
    throw new Error("UNKNOWN_CREDIT_PACK: payment could not be mapped to a configured pack");
  }

  if (!resolvedUserId) {
    console.error("[CreditPack] Could not resolve user for purchase", {
      customerEmail,
      customerId,
      metadata,
      amountCents,
      paymentLinkId,
    });
    throw new Error("UNRESOLVED_CHECKOUT_USER: credit-pack buyer could not be resolved");
  }

  const purchaseReference = paymentIntentId ?? checkoutSessionId ?? `${purchase.id}:${resolvedUserId}`;
  const idempotencyKey = `stripe:platform:credit_purchase:${purchaseReference}`;
  const { data: idempotencyStatus, error: idempotencyError } = await supabaseAdmin.rpc("idempotency_try_begin", {
    p_id: idempotencyKey,
  });

  if (idempotencyError) throw idempotencyError;

  if (idempotencyStatus !== "started") {
    const existingPurchase = await getExistingCreditPurchase(supabaseAdmin, resolvedUserId, idempotencyKey);
    if (existingPurchase && idempotencyStatus !== "completed") {
      await supabaseAdmin.rpc("idempotency_mark_completed", {
        p_id: idempotencyKey,
        p_result: {
          status: "already_recorded",
          transactionId: existingPurchase.id,
        },
      });
    }

    console.log(`[CreditPack] Skipping duplicate purchase event (${idempotencyStatus})`, {
      idempotencyKey,
      resolvedUserId,
    });
    return;
  }

  try {
    const { error: rpcError } = await supabaseAdmin.rpc("increment_credit_balance", {
      p_user_id: resolvedUserId,
      p_amount: purchase.credits,
    });

    if (rpcError) {
      console.warn("[CreditPack] RPC increment failed, using fallback:", rpcError.message);
      const { data: currentCredits } = await supabaseAdmin
        .from("user_credits")
        .select("balance, monthly_quota, subscription_tier, last_reset_at")
        .eq("user_id", resolvedUserId)
        .maybeSingle();

      const nextBalance = Number(currentCredits?.balance ?? 0) + purchase.credits;
      const { error: fallbackError } = await supabaseAdmin
        .from("user_credits")
        .upsert({
          user_id: resolvedUserId,
          balance: nextBalance,
          monthly_quota: Number(currentCredits?.monthly_quota ?? 25),
          subscription_tier: normalizeSubscriptionTier(currentCredits?.subscription_tier ?? "rookie"),
          last_reset_at: currentCredits?.last_reset_at ?? new Date().toISOString(),
        }, { onConflict: "user_id" });

      if (fallbackError) {
        console.error("[CreditPack] Fallback credit update failed:", fallbackError);
        throw fallbackError;
      }
    }

    // Where the checkout was triggered from (threaded through Stripe metadata by
    // create-checkout). Static payment links bypass create-checkout, so they get
    // a fixed "payment_link" label.
    const purchaseSource =
      getMetadataString(metadata, ["purchase_source", "purchaseSource"]) ??
      (paymentLinkId ? "payment_link" : "unknown");
    const purchaseContextId = getMetadataString(metadata, ["purchase_context_id", "purchaseContextId"]);

    await supabaseAdmin.from("credit_transactions").insert({
      user_id: resolvedUserId,
      amount: purchase.credits,
      tx_type: "purchase",
      reason: `Credit pack purchase: ${purchase.id} (${purchase.credits} credits)`,
      feature: "Credit Pack",
      metadata: {
        idempotencyKey,
        packId: purchase.id,
        packLabel: purchase.label,
        creditsAdded: purchase.credits,
        priceCents: purchase.price_cents,
        purchaseSource,
        purchaseContextId,
        stripeSessionId: checkoutSessionId,
        stripePaymentIntentId: paymentIntentId,
        stripePaymentLinkId: paymentLinkId,
        customerEmail,
        customerId,
        sourceEventType,
        wallet: "platform",
      },
    });

    // Canonical purchase event (PostHog + Amplitude) — the buy-side twin of
    // credit_action_completed, so credit demand can be tracked end to end:
    // credit_exhausted -> credit_pack_checkout_started -> credit_pack_purchased.
    await emitBusinessEvent({
      eventName: "credit_pack_purchased",
      userId: resolvedUserId,
      properties: {
        pack_id: purchase.id,
        pack_label: purchase.label,
        credits_added: purchase.credits,
        price_cents: purchase.price_cents,
        purchase_source: purchaseSource,
        purchase_context_id: purchaseContextId,
        source_event_type: sourceEventType,
        operation_id: idempotencyKey,
      },
    });

    if (purchaseSource === "first_customer_sprint" && purchaseContextId) {
      await emitBusinessEvent({
        eventName: "first_customer_sprint_continuation_purchased",
        userId: resolvedUserId,
        properties: {
          sprint_id: purchaseContextId,
          pack_id: purchase.id,
          price_cents: purchase.price_cents,
        },
      });
    }

    await createCreditPurchaseNotification(supabaseAdmin, {
      userId: resolvedUserId,
      creditsAdded: purchase.credits,
      packId: purchase.id,
    });

    await supabaseAdmin.rpc("idempotency_mark_completed", {
      p_id: idempotencyKey,
      p_result: {
        status: "credited",
        userId: resolvedUserId,
        creditsAdded: purchase.credits,
        packId: purchase.id,
        wallet: "platform",
        stripeSessionId: checkoutSessionId,
        stripePaymentIntentId: paymentIntentId,
      },
    });

    console.log(`[CreditPack] Added ${purchase.credits} platform credits to user ${resolvedUserId} (${purchase.id})`);
  } catch (error) {
    await supabaseAdmin.rpc("idempotency_clear", {
      p_id: idempotencyKey,
    });
    throw error;
  }
}

async function handlePaymentIntentSucceeded(paymentIntent: any, supabaseAdmin: any) {
  console.log("[PaymentIntent] Processing payment_intent.succeeded");

  if (paymentIntent.invoice) {
    console.log("[PaymentIntent] Skipping invoice-backed payment intent");
    return;
  }

  const metadata = (paymentIntent.metadata ?? {}) as Record<string, unknown>;
  const purchaseType = getMetadataString(metadata, ["purchase_type"]);
  const explicitPackId = getMetadataString(metadata, ["pack_id", "packId"]);
  const explicitCredits = parsePositiveInteger(
    getMetadataString(metadata, ["credits", "credit_amount", "creditAmount", "top_up_credits"])
  );

  if (purchaseType !== "credit_pack" && !explicitPackId && !explicitCredits) {
    console.log("[PaymentIntent] Skipping non-credit-pack payment intent");
    return;
  }

  const customerId = typeof paymentIntent.customer === "string" ? paymentIntent.customer : null;
  const customerContext = await getStripeCustomerContext(customerId);
  const customerEmail =
    typeof paymentIntent.receipt_email === "string"
      ? paymentIntent.receipt_email
      : customerContext.email;
  const explicitUserId = getMetadataString(metadata, ["user_id"]);
  const resolvedUserId = await resolveUserId(supabaseAdmin, {
    explicitUserId,
    customerId,
    customerEmail,
    customerMetadataUserId: customerContext.metadataUserId,
  });

  const paymentIntentId = typeof paymentIntent.id === "string" ? paymentIntent.id : null;
  const checkoutSessionId = await findCheckoutSessionId({ paymentIntentId });

  await handleCreditPackPurchase({
    supabaseAdmin,
    resolvedUserId,
    customerEmail,
    customerId,
    metadata,
    amountCents: Number(paymentIntent.amount_received ?? paymentIntent.amount ?? 0) || null,
    checkoutSessionId,
    paymentIntentId,
    paymentLinkId: null,
    sourceEventType: "payment_intent.succeeded",
  });
}

async function handleSubscriptionChange(
  subscription: any,
  supabaseAdmin: any,
  eventContext: {
    stripeEventId: string;
    stripeEventType: string;
    previousAttributes?: Record<string, unknown>;
  }
) {
  console.log("[Subscription] Processing subscription change");

  if (isProgramPilotSubscription(subscription)) {
    skipProgramPilot("subscription change", { subscriptionId: subscription.id });
    return;
  }

  const customerId = typeof subscription.customer === "string" ? subscription.customer : null;
  const customerContext = await getStripeCustomerContext(customerId);
  const customerEmail = customerContext.email;
  const explicitUserId = typeof subscription.metadata?.user_id === "string"
    ? subscription.metadata.user_id
    : null;
  const resolvedUserId = await resolveUserId(supabaseAdmin, {
    explicitUserId,
    customerId,
    customerEmail,
    customerMetadataUserId: customerContext.metadataUserId,
  });

  if (!resolvedUserId || !customerEmail) {
    console.error("[Subscription] Missing user context", { customerId, customerEmail });
    throw new Error("UNRESOLVED_SUBSCRIPTION_USER: subscription change could not be attached");
  }

  const status = typeof subscription.status === "string" ? subscription.status : "";
  const isSubscribed = ["active", "trialing", "past_due"].includes(status);
  // Validate the Price even when Stripe is transitioning the subscription out
  // of an active state. An unknown Price must never silently downgrade a user.
  const canonicalConfig = await resolveCanonicalSubscriptionConfig(supabaseAdmin, subscription);
  const tier = isSubscribed ? canonicalConfig.tier : "rookie";
  const billingCycle = canonicalConfig.billingCycle;
  // `subscription` here is event.data.object, delivered in the endpoint's API
  // version — read the period through the version-tolerant helpers.
  const periodStart = getStripeSubscriptionPeriodStart(subscription);
  const subscriptionEnd = toIsoOrNull(getStripeSubscriptionPeriodEnd(subscription));
  const stripeCurrentPeriodStart = toIsoOrNull(periodStart);
  const billingAnchorAt = toIsoOrNull(subscription.billing_cycle_anchor ?? periodStart);

  const previousState = await syncSubscriptionState(supabaseAdmin, {
    userId: resolvedUserId,
    email: customerEmail,
    stripeCustomerId: customerId,
    tier,
    billingCycle,
    subscribed: isSubscribed,
    subscriptionEnd,
    grantQuota: false,
    billingAnchorAt,
    stripeCurrentPeriodStart,
    stripeCurrentPeriodEnd: subscriptionEnd,
    proActivationEvent: {
      source: "subscription",
      stripeEventId: eventContext.stripeEventId,
      stripeEventType: eventContext.stripeEventType,
      subscriptionId: typeof subscription.id === "string" ? subscription.id : null,
    },
  });

  if (eventContext.stripeEventType === "customer.subscription.updated") {
    const previousStatus = typeof eventContext.previousAttributes?.status === "string"
      ? eventContext.previousAttributes.status
      : null;
    const planChanged = previousState.previousTier !== normalizeSubscriptionTier(tier);
    const statusChanged = previousStatus !== null && previousStatus !== status;
    if (planChanged || statusChanged) {
      await emitBusinessEvent({
        eventName: "subscription_plan_changed",
        userId: resolvedUserId,
        properties: {
          previous_plan: previousState.previousTier,
          new_plan: normalizeSubscriptionTier(tier),
          status,
        },
      });
    }
  }

  console.log(`[Subscription] Synced ${resolvedUserId}: ${tier} (${status})`);
}

async function handleSubscriptionDeleted(
  subscription: any,
  supabaseAdmin: any,
  eventContext: { stripeEventId: string; stripeEventType: string }
) {
  console.log("[Subscription] Processing subscription deletion");

  // Never downgrade a founder because a program's pilot ended.
  if (isProgramPilotSubscription(subscription)) {
    skipProgramPilot("subscription deletion", { subscriptionId: subscription.id });
    return;
  }

  const customerId = typeof subscription.customer === "string" ? subscription.customer : null;
  const customerContext = await getStripeCustomerContext(customerId);
  const customerEmail = customerContext.email;
  const explicitUserId = typeof subscription.metadata?.user_id === "string"
    ? subscription.metadata.user_id
    : null;
  const resolvedUserId = await resolveUserId(supabaseAdmin, {
    explicitUserId,
    customerId,
    customerEmail,
    customerMetadataUserId: customerContext.metadataUserId,
  });

  if (!resolvedUserId) {
    console.error("[Subscription] Missing user context for deletion", { customerId, customerEmail });
    throw new Error("UNRESOLVED_SUBSCRIPTION_USER: deletion could not be attached");
  }

  const canonicalConfig = await resolveCanonicalSubscriptionConfig(supabaseAdmin, subscription);

  const { data, error } = await supabaseAdmin.rpc(
    "downgrade_stripe_subscription_to_rookie",
    buildDowngradeStripeSubscriptionToRookieRpcPayload({
      userId: resolvedUserId,
      stripeCustomerId: customerId,
      subscription,
      event: eventContext,
    }),
  );

  if (error) {
    console.error("[Subscription] Rookie downgrade RPC failed", {
      error,
      customerId,
      resolvedUserId,
      subscriptionId: subscription.id,
    });
    throw error;
  }

  await emitBusinessEvent({
    eventName: "subscription_cancelled",
    userId: resolvedUserId,
    properties: {
      plan: canonicalConfig.tier,
      days_since_start: daysBetweenUnixSeconds(
        subscription.start_date ?? subscription.created ?? null,
        subscription.ended_at ?? subscription.canceled_at ?? null,
      ),
    },
  });

  console.log("[Subscription] Downgraded to rookie through RPC", { userId: resolvedUserId, result: data });
}

async function handleInvoicePaid(
  invoice: any,
  supabaseAdmin: any,
  eventContext: { stripeEventId: string; stripeEventType: string }
) {
  console.log("[Invoice] Received invoice.paid", {
    customer: invoice.customer,
    billingReason: invoice.billing_reason,
  });

  const subscriptionId = getStripeInvoiceSubscriptionId(invoice);
  if (!subscriptionId) {
    console.log("[Invoice] Skipping non-subscription invoice");
    return;
  }

  const billingReason = typeof invoice.billing_reason === "string" ? invoice.billing_reason : "";
  const eligibleBillingReasons = new Set(["subscription_create", "subscription_cycle", "subscription_update"]);
  if (!eligibleBillingReasons.has(billingReason)) {
    console.log("[Invoice] Skipping unsupported billing reason", { billingReason, subscriptionId });
    return;
  }

  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  if (isProgramPilotSubscription(subscription)) {
    skipProgramPilot("invoice paid", { subscriptionId, invoiceId: invoice.id });
    return;
  }
  const customerId = typeof subscription.customer === "string"
    ? subscription.customer
    : (typeof invoice.customer === "string" ? invoice.customer : null);
  const customerContext = await getStripeCustomerContext(customerId);
  const customerEmail =
    typeof invoice.customer_email === "string"
      ? invoice.customer_email
      : customerContext.email;
  const explicitUserId = typeof subscription.metadata?.user_id === "string"
    ? subscription.metadata.user_id
    : getMetadataString(invoice.metadata as Record<string, unknown> | null | undefined, ["user_id"]);
  const resolvedUserId = await resolveUserId(supabaseAdmin, {
    explicitUserId,
    customerId,
    customerEmail,
    customerMetadataUserId: customerContext.metadataUserId,
  });

  if (!resolvedUserId || !customerEmail) {
    console.error("[Invoice] Missing user context", {
      subscriptionId,
      customerId,
      customerEmail,
      explicitUserId,
    });
    throw new Error("UNRESOLVED_INVOICE_USER: paid invoice could not be attached");
  }

  const canonicalConfig = await resolveCanonicalSubscriptionConfig(supabaseAdmin, subscription);
  const tier = canonicalConfig.tier;
  const billingCycle = canonicalConfig.billingCycle;
  const subscriptionEnd = subscription.current_period_end
    ? new Date(subscription.current_period_end * 1000).toISOString()
    : null;
  const stripeCurrentPeriodStart = toIsoOrNull(subscription.current_period_start ?? null);
  const billingAnchorAt = toIsoOrNull(subscription.billing_cycle_anchor ?? subscription.current_period_start ?? null);
  const appliedAt = typeof invoice.status_transitions?.paid_at === "number"
    ? new Date(invoice.status_transitions.paid_at * 1000).toISOString()
    : new Date().toISOString();

  await syncSubscriptionState(supabaseAdmin, {
    userId: resolvedUserId,
    email: customerEmail,
    stripeCustomerId: customerId,
    tier,
    billingCycle,
    subscribed: true,
    subscriptionEnd,
    grantQuota: false,
    billingAnchorAt,
    stripeCurrentPeriodStart,
    stripeCurrentPeriodEnd: subscriptionEnd,
    proActivationEvent: {
      source: "invoice",
      stripeEventId: eventContext.stripeEventId,
      stripeEventType: eventContext.stripeEventType,
      subscriptionId,
    },
  });

  await resetSubscriptionQuotaForInvoice(supabaseAdmin, {
    userId: resolvedUserId,
    tier,
    billingCycle,
    invoiceId: typeof invoice.id === "string" ? invoice.id : `${subscriptionId}:${billingReason}`,
    subscriptionId,
    amountPaid: Number(invoice.amount_paid ?? 0),
    appliedAt,
    billingAnchorAt,
  });

  await emitBusinessEvent({
    eventName: "subscription_payment_received",
    userId: resolvedUserId,
    properties: {
      amount_usd: Number((Number(invoice.amount_paid ?? 0) / 100).toFixed(2)),
      plan: normalizeSubscriptionTier(tier),
    },
  });
}

async function handleCheckoutExpired(
  session: any,
  supabaseAdmin: any,
  eventContext: { stripeEventId: string; stripeEventType: string },
) {
  const row = await updateCheckoutSessionTerminalState(supabaseAdmin, {
    stripeSessionId: typeof session.id === "string" ? session.id : null,
    status: "expired",
    eventId: eventContext.stripeEventId,
    eventType: eventContext.stripeEventType,
  });

  const userId = row?.user_id
    ?? getMetadataString(session.metadata as Record<string, unknown> | null | undefined, ["user_id"])
    ?? (typeof session.client_reference_id === "string" ? session.client_reference_id : null);
  if (!userId) {
    // Expired Checkout Sessions can originate from legacy/static Payment Links
    // and other abandoned flows that predate our stripe_checkout_sessions row.
    // No payment completed and there is no revenue state to recover, so treating
    // the missing analytics identity as a delivery failure only makes Stripe
    // retry the same harmless event and eventually disable/alert the endpoint.
    console.warn("[Checkout] Expired session is not linked to a user; skipping analytics", {
      stripeSessionId: typeof session.id === "string" ? session.id : null,
    });
    return;
  }

  await emitBusinessEvent({
    eventName: "checkout_session_expired",
    userId,
    properties: {
      purchase_type: row?.purchase_type ?? session.mode ?? "unknown",
      plan: row?.plan ?? session.metadata?.tier ?? undefined,
      billing_interval: row?.billing_cycle ?? session.metadata?.billing_cycle ?? undefined,
      pack_id: row?.pack_id ?? session.metadata?.pack_id ?? undefined,
      purchase_source: row?.purchase_source ?? session.metadata?.purchase_source ?? "unknown",
      stripe_session_id: session.id,
    },
  });
}

async function handlePaymentFailure(
  object: any,
  supabaseAdmin: any,
  eventContext: { stripeEventId: string; stripeEventType: string },
) {
  const isInvoice = eventContext.stripeEventType === "invoice.payment_failed";
  const subscriptionId = isInvoice ? getStripeInvoiceSubscriptionId(object) : null;
  const paymentIntentId = isInvoice
    ? (typeof object.payment_intent === "string" ? object.payment_intent : null)
    : (typeof object.id === "string" ? object.id : null);
  if (subscriptionId && isProgramPilotSubscription(await stripe.subscriptions.retrieve(subscriptionId))) {
    skipProgramPilot("payment failed", { subscriptionId });
    return;
  }
  // A declined card on the one-off pilot: the buyer usually has no account to attach it to.
  if (!isInvoice && await isProgramPilotPaymentIntent(object)) {
    skipProgramPilot("payment failed", { paymentIntentId });
    return;
  }
  const customerId = typeof object.customer === "string" ? object.customer : null;
  const customerContext = await getStripeCustomerContext(customerId);
  const metadata = (object.metadata ?? {}) as Record<string, unknown>;
  const explicitUserId = getMetadataString(metadata, ["user_id"]);
  const customerEmail = typeof object.customer_email === "string"
    ? object.customer_email
    : (typeof object.receipt_email === "string" ? object.receipt_email : customerContext.email);
  const userId = await resolveUserId(supabaseAdmin, {
    explicitUserId,
    customerId,
    customerEmail,
    customerMetadataUserId: customerContext.metadataUserId,
  });
  if (!userId) throw new Error("UNRESOLVED_PAYMENT_USER: failed payment could not be attached");

  let tier: string | undefined;
  let billingCycle: BillingCycle | undefined;
  if (subscriptionId) {
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    const canonicalConfig = await resolveCanonicalSubscriptionConfig(supabaseAdmin, subscription);
    tier = canonicalConfig.tier;
    billingCycle = canonicalConfig.billingCycle;
  }

  const stripeSessionId = await findCheckoutSessionId({ paymentIntentId, subscriptionId });
  const failureCode = getMetadataString(
    object.last_payment_error as Record<string, unknown> | null | undefined,
    ["code", "decline_code"],
  ) ?? (typeof object.status === "string" ? object.status : "payment_failed");
  await updateCheckoutSessionTerminalState(supabaseAdmin, {
    stripeSessionId,
    status: "payment_failed",
    eventId: eventContext.stripeEventId,
    eventType: eventContext.stripeEventType,
    failureCode,
  });

  await emitBusinessEvent({
    eventName: "payment_failed",
    userId,
    properties: {
      source_event_type: eventContext.stripeEventType,
      plan: tier,
      billing_interval: billingCycle,
      amount_usd: Number((Number(object.amount_due ?? object.amount ?? 0) / 100).toFixed(2)),
      failure_code: failureCode,
      stripe_session_id: stripeSessionId ?? undefined,
    },
  });
}

serve(async (req) => {
  if (!webhookSecret) {
    console.error("[Webhook] STRIPE_WEBHOOK_SECRET is not configured");
    return new Response("Webhook unavailable", { status: 503 });
  }

  const signature = req.headers.get("stripe-signature");

  if (!signature) {
    return new Response("No signature", { status: 400 });
  }

  const supabaseAdmin = createClient(
    Deno.env.get("SUPABASE_URL") || "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || ""
  );

  let eventId: string | null = null;

  try {
    const body = await req.text();
    // Deno's Web Crypto (SubtleCrypto) is async-only, so signature verification
    // MUST use constructEventAsync — the sync constructEvent throws
    // "SubtleCryptoProvider cannot be used in a synchronous context" and rejects
    // every delivery before it can be processed.
    const event = await stripe.webhooks.constructEventAsync(body, signature, webhookSecret);
    eventId = event.id;

    console.log(`[Webhook] Received event: ${event.type}`);

    const object = event.data.object as any;
    const customerId = typeof object.customer === "string" ? object.customer : null;
    const customerEmail =
      typeof object.customer_details?.email === "string"
        ? object.customer_details.email
        : (typeof object.customer_email === "string"
          ? object.customer_email
          : (typeof object.receipt_email === "string" ? object.receipt_email : null));

    const { data: existingEvent, error: existingEventError } = await supabaseAdmin
      .from("stripe_webhook_events")
      .select("processed")
      .eq("event_id", event.id)
      .maybeSingle();
    if (existingEventError) throw existingEventError;

    if (existingEvent?.processed) {
      return new Response(JSON.stringify({ received: true, duplicate: true }), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      });
    }

    if (!existingEvent) {
      const { error: insertEventError } = await supabaseAdmin.from("stripe_webhook_events").insert({
        event_id: event.id,
        event_type: event.type,
        customer_id: customerId,
        customer_email: customerEmail,
        subscription_id: typeof object.subscription === "string" ? object.subscription : null,
        payload: event,
        processed: false,
      });
      if (insertEventError) throw insertEventError;
    }

    switch (event.type) {
      case "checkout.session.completed":
        await handleCheckoutCompleted(object, supabaseAdmin, {
          stripeEventId: event.id,
          stripeEventType: event.type,
        });
        await updateCheckoutSessionTerminalState(supabaseAdmin, {
          stripeSessionId: typeof object.id === "string" ? object.id : null,
          status: "completed",
          eventId: event.id,
          eventType: event.type,
        });
        break;
      case "checkout.session.expired":
        await handleCheckoutExpired(object, supabaseAdmin, {
          stripeEventId: event.id,
          stripeEventType: event.type,
        });
        break;
      case "invoice.payment_failed":
      case "payment_intent.payment_failed":
        await handlePaymentFailure(object, supabaseAdmin, {
          stripeEventId: event.id,
          stripeEventType: event.type,
        });
        break;
      case "payment_intent.succeeded":
        await handlePaymentIntentSucceeded(object, supabaseAdmin);
        break;
      case "customer.subscription.created":
      case "customer.subscription.updated":
        await handleSubscriptionChange(object, supabaseAdmin, {
          stripeEventId: event.id,
          stripeEventType: event.type,
          previousAttributes: event.data.previous_attributes as Record<string, unknown> | undefined,
        });
        break;
      case "customer.subscription.deleted":
        await handleSubscriptionDeleted(object, supabaseAdmin, {
          stripeEventId: event.id,
          stripeEventType: event.type,
        });
        break;
      case "invoice.paid":
        await handleInvoicePaid(object, supabaseAdmin, {
          stripeEventId: event.id,
          stripeEventType: event.type,
        });
        break;
      default:
        console.log(`[Webhook] Unhandled event type: ${event.type}`);
    }

    const { error: markProcessedError } = await supabaseAdmin
      .from("stripe_webhook_events")
      .update({
        processed: true,
        processed_at: new Date().toISOString(),
        error_message: null,
      })
      .eq("event_id", event.id);
    if (markProcessedError) throw markProcessedError;

    return new Response(JSON.stringify({ received: true }), {
      headers: { "Content-Type": "application/json" },
      status: 200,
    });
  } catch (err: any) {
    console.error("[Webhook] Error:", err.message);

    if (eventId) {
      await supabaseAdmin
        .from("stripe_webhook_events")
        .update({
          error_message: err.message,
          processed: false,
        })
        .eq("event_id", eventId);
    }

    return new Response(`Webhook Error: ${err.message}`, { status: 400 });
  }
});

import { withVisitorRegion } from "../_shared/visitor-region.ts";
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { Resend } from "npm:resend@2.0.0";
import {
  generateIcpDraftArtifact,
  type DraftRequestShape,
  type GuidedInput,
} from "../_shared/icp-draft.ts";
import { clientIp, rateLimit } from "../_shared/guards.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type EntryMode = "fast" | "guided";

interface FastInput {
  description: string;
}

interface EmailDraftRequest {
  email: string;
  entryMode?: EntryMode;
  fastInput?: FastInput | null;
  guidedInput?: GuidedInput | null;
  personaEditedSignificantly?: boolean;
  artifact?: Record<string, any> | null;
}

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
/** The verified address the other emails use: an unverified domain is refused by Resend. */
const fromEmail = Deno.env.get("FROM_EMAIL")?.trim() || "noreply@creatives-takeover.com";
const sender = fromEmail.includes("<") ? fromEmail : `Creatives Takeover <${fromEmail}>`;
const emailRegex = /^[^\s@]+@[^\s@]+$/;
const isNonEmpty = (value: unknown, min = 12) => typeof value === "string" && value.trim().length >= min;

function validateGuidedInput(input: GuidedInput | null | undefined) {
  const issues: string[] = [];
  if (!input) {
    issues.push("guidedInput is required");
    return issues;
  }

  if (!isNonEmpty(input.seed, 8)) issues.push("seed must be at least 8 characters");
  if (!isNonEmpty(input.persona?.role, 2)) issues.push("persona.role is required");
  if (!isNonEmpty(input.persona?.industry, 2)) issues.push("persona.industry is required");
  if (!isNonEmpty(input.persona?.experience, 2)) issues.push("persona.experience is required");
  if (!isNonEmpty(input.pain, 12)) issues.push("pain must be at least 12 characters");
  if (!isNonEmpty(input.workaround, 6)) issues.push("workaround must be at least 6 characters");

  return issues;
}

function validatePayload(payload: Partial<EmailDraftRequest>) {
  const issues: string[] = [];

  if (!payload.email || !emailRegex.test(payload.email.trim())) {
    issues.push("A valid email is required");
  }

  if (payload.artifact && typeof payload.artifact === "object") {
    if (!payload.artifact?.draftDocument?.customer?.roleLine) {
      issues.push("artifact.draftDocument.customer.roleLine is required");
    }
    if (!payload.artifact?.draftDocument?.pain?.quote) {
      issues.push("artifact.draftDocument.pain.quote is required");
    }
    return issues;
  }

  if (payload.entryMode === "fast") {
    if (!isNonEmpty(payload.fastInput?.description, 40)) {
      issues.push("fastInput.description must be at least 40 characters");
    }
    return issues;
  }

  if (payload.entryMode === "guided") {
    issues.push(...validateGuidedInput(payload.guidedInput));
    return issues;
  }

  issues.push("entryMode must be fast or guided");
  return issues;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildEmailHtml(args: {
  appUrl: string;
  resumeToken: string;
  artifact: Record<string, any>;
}) {
  const draft = args.artifact.draftDocument;
  const resumeUrl = `${args.appUrl}/icp-builder?resume=${encodeURIComponent(args.resumeToken)}`;
  const personaName = escapeHtml(draft.customer.personaName);
  const roleLine = escapeHtml(draft.customer.roleLine);
  const painLine = escapeHtml(draft.pain.quote);
  const buildLine = escapeHtml(draft.build.valueProposition);

  return `
    <div style="font-family: Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial; line-height: 1.6; color: #0f172a; max-width: 560px;">
      <h1 style="margin: 0 0 16px; font-size: 24px; font-weight: 700;">Your ICP Draft is ready.</h1>
      <p style="margin: 0 0 16px; color: #334155;">
        We finished building your founder-specific ICP Draft. Open it to unlock the full folio and keep building from the same state.
      </p>
      <div style="border: 1px solid #e2e8f0; border-radius: 20px; background: #f8fafc; padding: 20px; margin: 0 0 20px;">
        <p style="margin: 0; font-size: 18px; font-weight: 700;">${personaName}</p>
        <p style="margin: 8px 0 0; color: #475569;">${roleLine}</p>
        <p style="margin: 16px 0 0; color: #0f172a;"><strong>Core pain:</strong> "${painLine}"</p>
        <p style="margin: 10px 0 0; color: #0f172a;"><strong>What to build:</strong> ${buildLine}</p>
      </div>
      <div style="margin: 24px 0;">
        <a href="${escapeHtml(resumeUrl)}" style="background: #32b8c6; color: #fff; padding: 12px 28px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 15px; display: inline-block;">
          Unlock my ICP Draft
        </a>
      </div>
      <p style="margin: 0; color: #64748b; font-size: 13px;">This link restores the exact draft we generated for you.</p>
    </div>
  `;
}

function hasStoredArtifact(payload: EmailDraftRequest): payload is EmailDraftRequest & { artifact: Record<string, any> } {
  return Boolean(payload.artifact && typeof payload.artifact === "object");
}

function buildDraftRequest(payload: EmailDraftRequest): DraftRequestShape {
  if (payload.entryMode === "fast") {
    return {
      entryMode: "fast",
      fastInput: payload.fastInput ?? null,
    };
  }

  return {
    entryMode: "guided",
    guidedInput: payload.guidedInput ?? null,
    personaEditedSignificantly: payload.personaEditedSignificantly,
  };
}

async function processEmailDraftRequest(payload: EmailDraftRequest) {
  // Drafts generate with Gemini first, OpenAI as fallback (_shared/json-generation.ts).
  const openaiApiKey = Deno.env.get("OPENAI_API_KEY") ?? "";
  const hasAiProvider = Boolean(Deno.env.get("GEMINI_API_KEY")?.trim() || openaiApiKey.trim());
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const appUrl = (Deno.env.get("APP_URL") || "https://creatives-takeover.com").replace(/\/$/, "");

  if (!hasAiProvider || !supabaseUrl || !supabaseKey) {
    throw new Error("Missing required environment configuration");
  }

  const serviceClient = createClient(supabaseUrl, supabaseKey);
  const generated = hasStoredArtifact(payload)
    ? {
        status: "draft_ready" as const,
        artifact: payload.artifact,
      }
    : await generateIcpDraftArtifact({
        openaiApiKey,
        request: buildDraftRequest(payload),
        enrichment: {
          marketSignals: [],
          competitorLinks: [],
        },
      });

  const resumeToken = crypto.randomUUID();
  const { error: insertError } = await serviceClient.from("icp_guest_drafts").insert({
    email: payload.email.trim().toLowerCase(),
    resume_token: resumeToken,
    artifact: generated.artifact,
    builder_payload: payload,
  });

  if (insertError) {
    throw new Error(`Failed to store ICP guest draft: ${insertError.message}`);
  }

  await resend.emails.send({
    from: sender,
    to: [payload.email.trim()],
    subject: "Your ICP Draft is ready",
    html: buildEmailHtml({ appUrl, resumeToken, artifact: generated.artifact }),
  });

  const now = new Date();
  const followup1At = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  await serviceClient
    .from("icp_guest_drafts")
    .update({
      delivered_at: now.toISOString(),
      next_followup_at: followup1At,
      followup_count: 0,
    })
    .eq("resume_token", resumeToken);
}

serve(withVisitorRegion(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const limited = await rateLimit(req, `icp-draft-email:${clientIp(req)}`, 3);
    if (limited) return limited;

    const payload = await req.json() as EmailDraftRequest;
    const validationIssues = validatePayload(payload);
    if (validationIssues.length > 0) {
      return new Response(JSON.stringify({ success: false, error: "Validation failed", validationIssues }), {
        status: 422,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const perRecipient = await rateLimit(req, `icp-draft-email-to:${payload.email.trim().toLowerCase()}`, 2);
    if (perRecipient) return perRecipient;

    EdgeRuntime.waitUntil(
      processEmailDraftRequest(payload).catch((error) => {
        console.error("request-icp-draft-email background task failed", error);
      }),
    );

    return new Response(JSON.stringify({ success: true, queued: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("request-icp-draft-email failed", error);
    return new Response(JSON.stringify({
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}));

import { withVisitorRegion } from "../_shared/visitor-region.ts";
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { getUserFromAuth } from "../_shared/credit-deduction.ts";
import { generateJsonText } from "../_shared/json-generation.ts";

// Turns raw interview notes / call transcripts into structured PMF Lab
// interview-log entries. Free (no credit charge): it removes the biggest
// friction point in front of the paid scoring step, so charging here would
// defeat its purpose. Uses gpt-4o-mini to keep cost negligible.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_NOTES_CHARS = 24000;
const MAX_INTERVIEWS = 25;

interface ExtractedInterview {
  intervieweeName: string;
  basicProfile: string;
  segment: string;
  mainFeedback: string;
  objections: string;
  missingFeatures: string;
  interestLevel: number;
  buyingIntent: "low" | "medium" | "high" | "ready_to_pay";
  landingPageShown: boolean;
  solutionPitched: boolean;
  askedAboutPricing: boolean;
  joinedWaitlist: boolean;
  referredSomeone: boolean;
  offeredToPay: boolean;
  /** Only when the notes say what they would use instead. */
  currentAlternative?: string;
  alternativeEase?: "easy" | "some_effort" | "hard" | "none";
}

const BUYING_INTENTS = new Set(["low", "medium", "high", "ready_to_pay"]);
const ALTERNATIVE_EASE = new Set(["easy", "some_effort", "hard", "none"]);

function clampText(value: unknown, max: number, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : fallback;
}

function asBool(value: unknown): boolean {
  return value === true;
}

function normalizeInterview(raw: Record<string, unknown>, index: number): ExtractedInterview | null {
  const mainFeedback = clampText(raw.mainFeedback, 900);
  if (!mainFeedback) return null;

  const interestLevel = Number(raw.interestLevel);
  const buyingIntent = typeof raw.buyingIntent === "string" && BUYING_INTENTS.has(raw.buyingIntent)
    ? (raw.buyingIntent as ExtractedInterview["buyingIntent"])
    : "medium";

  return {
    intervieweeName: clampText(raw.intervieweeName, 80, `Interviewee ${index + 1}`),
    basicProfile: clampText(raw.basicProfile, 200, "Profile not stated in notes"),
    segment: clampText(raw.segment, 80, "Unspecified"),
    mainFeedback,
    objections: clampText(raw.objections, 600, "None captured in notes"),
    missingFeatures: clampText(raw.missingFeatures, 600, "None captured in notes"),
    interestLevel: Number.isFinite(interestLevel) ? Math.min(5, Math.max(1, Math.round(interestLevel))) : 3,
    buyingIntent,
    landingPageShown: asBool(raw.landingPageShown),
    solutionPitched: asBool(raw.solutionPitched),
    askedAboutPricing: asBool(raw.askedAboutPricing),
    joinedWaitlist: asBool(raw.joinedWaitlist),
    referredSomeone: asBool(raw.referredSomeone),
    offeredToPay: asBool(raw.offeredToPay),
    ...(clampText(raw.currentAlternative, 200) ? { currentAlternative: clampText(raw.currentAlternative, 200) } : {}),
    ...(typeof raw.alternativeEase === "string" && ALTERNATIVE_EASE.has(raw.alternativeEase)
      ? { alternativeEase: raw.alternativeEase as ExtractedInterview["alternativeEase"] }
      : {}),
  };
}

const SYSTEM_PROMPT = `You extract structured customer-interview records from a founder's raw notes or call transcripts.

Rules:
- Return valid JSON only: { "interviews": [ ... ] }.
- One entry per distinct real person interviewed. Never invent people, quotes, or signals that are not in the notes.
- If the notes clearly describe one conversation, return one entry. Split into multiple entries only when distinct interviewees are identifiable.
- Booleans (askedAboutPricing, joinedWaitlist, referredSomeone, offeredToPay, landingPageShown, solutionPitched) must be true ONLY when the notes explicitly support them. Default to false.
- interestLevel is 1-5. buyingIntent is one of: low, medium, high, ready_to_pay. Infer conservatively from what was said, not from optimism.
- intervieweeName: use the name in the notes; if none, use a short descriptor like "Ops manager (call 2)".
- mainFeedback should keep the interviewee's strongest verbatim phrases in quotes where available.
- objections and missingFeatures: what THIS person pushed back on or said was missing; write "None captured in notes" if absent.
- currentAlternative and alternativeEase: ONLY when the notes say what this person uses today or would use instead (another product, doing it themselves, or nothing). alternativeEase is how easy that is for them: easy, some_effort, hard, or none (nothing as good exists). Omit both when the notes do not say.

Each entry shape:
{
  "intervieweeName": "string",
  "basicProfile": "string — role/company/context",
  "segment": "string — short segment label",
  "mainFeedback": "string",
  "objections": "string",
  "missingFeatures": "string",
  "interestLevel": 1-5,
  "buyingIntent": "low" | "medium" | "high" | "ready_to_pay",
  "landingPageShown": boolean,
  "solutionPitched": boolean,
  "askedAboutPricing": boolean,
  "joinedWaitlist": boolean,
  "referredSomeone": boolean,
  "offeredToPay": boolean,
  "currentAlternative": "string (omit if not in notes)",
  "alternativeEase": "easy" | "some_effort" | "hard" | "none" (omit if not in notes)
}`;

serve(withVisitorRegion(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const user = await getUserFromAuth(req);
    if (!user) {
      return new Response(JSON.stringify({ success: false, error: "Authentication required" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const notes = typeof body?.notes === "string" ? body.notes.trim() : "";
    if (notes.length < 80) {
      return new Response(JSON.stringify({ success: false, error: "Paste at least a few sentences of interview notes." }), {
        status: 422,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Gemini first, OpenAI as fallback (_shared/json-generation.ts).
    const generation = await generateJsonText({
      label: "pmf-interview-extract",
      system: SYSTEM_PROMPT,
      prompt: `FOUNDER'S RAW INTERVIEW NOTES:\n\n${notes.slice(0, MAX_NOTES_CHARS)}`,
      temperature: 0.2,
      maxTokens: 4000,
      timeoutMs: 60_000,
      openaiModel: "gpt-4o-mini",
    });
    const content = generation.text;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("Extraction returned no content");
    }

    let parsed: { interviews?: unknown };
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error("Failed to parse extraction result as JSON");
    }

    const rawInterviews = Array.isArray(parsed.interviews) ? parsed.interviews : [];
    const interviews = rawInterviews
      .slice(0, MAX_INTERVIEWS)
      .map((item, index) => normalizeInterview((item ?? {}) as Record<string, unknown>, index))
      .filter((item): item is ExtractedInterview => item !== null);

    if (interviews.length === 0) {
      return new Response(JSON.stringify({
        success: false,
        error: "Could not find any interview records in these notes. Add who you spoke to and what they said, then try again.",
      }), {
        status: 422,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true, interviews }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error in pmf-interview-extract:", error);
    return new Response(JSON.stringify({
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}));

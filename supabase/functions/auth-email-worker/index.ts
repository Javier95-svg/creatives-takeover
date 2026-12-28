// Sends Supabase Auth emails from auth_email_outbox through Resend's API
// (2026-11-16). The Send Email hook (public.queue_auth_email) only stores
// each email, so signup never waits on, or fails because of, email. This
// worker is woken by a trigger on insert and by auth-email-sweeper every
// minute, and retries with backoff (complete_auth_email) for about an hour.
//
// Since 2026-11-17 it also sends the admins' new-signup notice (type
// admin_new_signup), queued by a trigger on auth.users for every new account.
// Since 2026-12-28 it sends the welcome email too (type member_welcome).
//
// Logs carry the row id, type and outcome only: never tokens or addresses.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { isWorkerRequest } from "../_shared/guards.ts";
import { authEmailMessages, renderAuthEmail, type AuthEmailEvent } from "../_shared/auth-email-templates.ts";
import { adminRecipients } from "../_shared/admin-recipients.ts";
import {
  ADMIN_SIGNUP_NOTICE_TYPE,
  nameFromMetadata,
  renderAdminSignupNotice,
  type AdminSignupPayload,
} from "../_shared/admin-signup-notice.ts";
import {
  FOLLOW_UP_EMAIL_TYPE,
  FOLLOW_UP_STEPS,
  type FollowUpFacts,
  type FollowUpStep,
  renderFollowUpEmail,
} from "../_shared/member-follow-up.ts";
import {
  nextWelcomeDesign,
  renderWelcomeEmail,
  TEAM,
  WELCOME_DESIGNS,
  WELCOME_EMAIL_TYPE,
  WELCOME_SEQUENCE,
  type WelcomeDesign,
} from "../_shared/welcome-email.ts";

const RUN_BUDGET_MS = 40_000;
const SEND_TIMEOUT_MS = 10_000;

interface OutboxRow {
  id: string;
  email_action_type: string;
  attempt_count: number;
  payload: AuthEmailEvent;
}

class SendError extends Error {
  constructor(message: string, readonly permanent: boolean, readonly sentIds: string[]) {
    super(message);
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

interface Rendered {
  subject: string;
  html: string;
  text: string;
  /** Set only on member emails: the sender name and where replies go. */
  fromName?: string;
  replyTo?: string;
  headers?: Record<string, string>;
}

function resendSetup() {
  const apiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  if (!apiKey) throw new SendError("RESEND_API_KEY is not set", false, []);
  const from = Deno.env.get("AUTH_EMAIL_FROM")?.trim()
    || Deno.env.get("FROM_EMAIL")?.trim()
    || "Creatives Takeover <no-reply@creatives-takeover.com>";
  const sender = from.includes("<") ? from : `Creatives Takeover <${from}>`;
  return { apiKey, sender };
}

/** One Resend send; returns its id (or null) and throws SendError on failure. */
async function postToResend(rowId: string, index: number, to: string[], rendered: Rendered, sentSoFar: string[]): Promise<string | null> {
  const { apiKey, sender } = resendSetup();
  const address = sender.match(/<([^>]+)>/)?.[1] ?? sender;
  const from = rendered.fromName ? `${rendered.fromName} <${address}>` : sender;
  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        // Same key on every retry: Resend sends each email at most once.
        "Idempotency-Key": `auth-email-${rowId}-${index}`,
      },
      body: JSON.stringify({
        from, to, subject: rendered.subject, html: rendered.html, text: rendered.text,
        ...(rendered.replyTo ? { reply_to: rendered.replyTo } : {}),
        ...(rendered.headers ? { headers: rendered.headers } : {}),
      }),
    });
  } catch (error) {
    throw new SendError(`Resend request failed: ${error instanceof Error ? error.message : String(error)}`, false, sentSoFar);
  }
  const body = await response.text();
  if (!response.ok) {
    // 422 means Resend rejected this email itself (bad address, etc.):
    // retrying cannot help. Keys, limits and outages are retried.
    throw new SendError(`Resend ${response.status}: ${body.slice(0, 300)}`, response.status === 422, sentSoFar);
  }
  try {
    const id = JSON.parse(body)?.id;
    return typeof id === "string" ? id : null;
  } catch {
    return null; // Sent; the id is only for the record.
  }
}

async function sendAuthEmail(row: OutboxRow): Promise<string[]> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const event = row.payload;
  const redirectTo = event.email_data.redirect_to || event.email_data.site_url || "https://creatives-takeover.com/";
  const messages = authEmailMessages(event);
  if (!messages.length) throw new SendError("No recipient in the auth event", true, []);

  const sentIds: string[] = [];
  for (const [index, message] of messages.entries()) {
    const rendered = renderAuthEmail({
      message,
      supabaseUrl,
      redirectTo,
      isCurrentAddressOfChange: message.type === "email_change" && messages.length === 2 && index === 0,
    });
    const id = await postToResend(row.id, index, [message.to], rendered, sentIds);
    if (id) sentIds.push(id);
  }
  return sentIds;
}

/** The admins' new-signup notice, rendered with the account as it is now. */
async function sendAdminSignupNotice(row: OutboxRow, db: SupabaseClient): Promise<string[]> {
  const stored = row.payload as unknown as AdminSignupPayload;
  if (!stored?.user_id) throw new SendError("No user id in the signup notice", true, []);
  const { data, error } = await db.auth.admin.getUserById(stored.user_id);
  const missing = Boolean(error) && (error as { status?: number }).status === 404;
  if (error && !missing) throw new SendError(`Could not read the new account: ${error.message}`, false, []);
  const user = missing ? null : data?.user ?? null;

  const rendered = renderAdminSignupNotice({
    email: user?.email ?? stored.email ?? "",
    name: nameFromMetadata(user?.user_metadata) ?? stored.full_name ?? null,
    provider: (user?.app_metadata?.provider as string | undefined) ?? stored.provider ?? null,
    confirmed: Boolean(user?.email_confirmed_at),
    createdAt: user?.created_at ?? stored.created_at ?? null,
    exists: Boolean(user),
  });
  const to = adminRecipients(Deno.env.get("ADMIN_NOTIFICATION_EMAILS"), "auth-email-worker");
  const id = await postToResend(row.id, 0, to, rendered, []);
  return id ? [id] : [];
}

/** Same signature email-sequences checks on its unsubscribe route. */
async function unsubscribeUrls(userId: string) {
  const secret = Deno.env.get("EMAIL_SEQUENCE_UNSUBSCRIBE_SECRET")?.trim() || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!.trim();
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(userId));
  const token = Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const query = `user_id=${encodeURIComponent(userId)}&token=${token}`;
  return {
    page: `https://creatives-takeover.com/unsubscribe?${query}`,
    oneClick: `${Deno.env.get("SUPABASE_URL")}/functions/v1/email-sequences?unsubscribe=1&${query}`,
  };
}

/** The design for this email. Stored before sending, so a retry keeps it. */
async function assignWelcomeDesign(row: OutboxRow, userId: string, email: string, userType: string | null, db: SupabaseClient): Promise<WelcomeDesign> {
  const { data: sent, error } = await db.from("retention_email_log")
    .select("id, template_key").eq("sequence", WELCOME_SEQUENCE).order("sent_at", { ascending: false }).limit(1000);
  if (error) throw new SendError(`Could not read the welcome log: ${error.message}`, false, []);
  const existing = sent?.find((entry) => entry.id === row.id)?.template_key;
  if (WELCOME_DESIGNS.includes(existing)) return existing;
  const design = nextWelcomeDesign((sent ?? []).map((entry) => entry.template_key), userType);
  const { error: insertError } = await db.from("retention_email_log").insert({
    id: row.id, user_id: userId, email, sequence: WELCOME_SEQUENCE, template_key: design, delivery_status: "pending",
  });
  if (insertError) throw new SendError(`Could not store the welcome design: ${insertError.message}`, false, []);
  return design;
}

/** The founder or builder behind a row, or null when there is nobody to write to. */
async function readMember(row: OutboxRow, db: SupabaseClient) {
  const userId = (row.payload as unknown as { user_id?: string })?.user_id;
  if (!userId) throw new SendError("No user id in the member email", true, []);
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error && (error as { status?: number }).status !== 404) {
    throw new SendError(`Could not read the account: ${error.message}`, false, []);
  }
  const user = error ? null : data?.user;
  if (!user?.email) return null; // Deleted in the meantime.
  const bannedUntil = (user as { banned_until?: string }).banned_until;
  if (bannedUntil && Date.parse(bannedUntil) > Date.now()) return null;
  const { data: profile, error: profileError } = await db
    .from("profiles").select("full_name, username, founder_number, user_type").eq("id", userId).maybeSingle();
  if (profileError) throw new SendError(`Could not read the profile: ${profileError.message}`, false, []);
  // Investors, mentors and marketplace accounts have their own setup.
  if (profile?.user_type && !["founder", "builder"].includes(profile.user_type)) return null;
  return { userId, email: user.email as string, name: profile?.full_name || nameFromMetadata(user.user_metadata), profile };
}

/** Sends a member email and records the outcome in retention_email_log (id = row id). */
async function sendMemberNote(row: OutboxRow, db: SupabaseClient, email: string, rendered: Rendered, sender: typeof TEAM, oneClickUnsubscribe: string): Promise<string[]> {
  try {
    const id = await postToResend(row.id, 0, [email], {
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      ...sender,
      headers: {
        "List-Unsubscribe": `<${oneClickUnsubscribe}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    }, []);
    // The email is out: a failed update must not send it again.
    const { error: logError } = await db.from("retention_email_log")
      .update({ delivery_status: "sent", resend_id: id, sent_at: new Date().toISOString() }).eq("id", row.id);
    if (logError) console.error(`auth-email-worker: member email log ${row.id} not updated: ${logError.message}`);
    return id ? [id] : [];
  } catch (error) {
    // A refused address is recorded here, not raised: ai-provider-health
    // reports every failed row of this queue as a broken sign-in email.
    if (!(error instanceof SendError) || !error.permanent) throw error;
    await db.from("retention_email_log").update({ delivery_status: "failed", send_error: error.message.slice(0, 500) }).eq("id", row.id);
    return [];
  }
}

/** One welcome per confirmed founder or builder, written with the profile as it is now. */
async function sendMemberWelcome(row: OutboxRow, db: SupabaseClient): Promise<string[]> {
  const member = await readMember(row, db);
  if (!member) return [];
  const design = await assignWelcomeDesign(row, member.userId, member.email, member.profile?.user_type ?? null, db);
  const unsubscribe = await unsubscribeUrls(member.userId);
  const rendered = renderWelcomeEmail({
    name: member.name,
    username: member.profile?.username ?? null,
    founderNumber: member.profile?.founder_number ?? null,
  }, design, { logId: row.id, unsubscribeUrl: unsubscribe.page });
  return await sendMemberNote(row, db, member.email, rendered, TEAM, unsubscribe.oneClick);
}

/** The most useful unfinished thing in the member's own work. */
async function readFollowUpFacts(userId: string, db: SupabaseClient): Promise<FollowUpFacts> {
  const [demo, icp, tool, project] = await Promise.all([
    db.from("demo_studio_demos").select("id, title, project_id, demo_tests(id)").eq("owner_id", userId).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("icp_analysis_results").select("id").eq("user_id", userId).is("superseded_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("retention_tool_activity").select("tool").eq("user_id", userId).neq("status", "completed").order("occurred_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("projects").select("title").eq("user_id", userId).is("archived_at", null).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const failed = [demo, icp, tool, project].find((result) => result.error);
  // Retried rather than sent wrong: "you have not started" must be true.
  if (failed) throw new SendError(`Could not read the member's work: ${failed.error!.message}`, false, []);
  return {
    demo: demo.data ? {
      projectId: demo.data.project_id, demoId: demo.data.id, title: demo.data.title,
      hasTest: [demo.data.demo_tests].flat().filter(Boolean).length > 0,
    } : null,
    icpId: icp.data?.id ?? null,
    tool: tool.data?.tool ?? null,
    projectTitle: project.data?.title ?? null,
  };
}

/** Day 3, 7 or 21 after the welcome, only if the member is still away. */
async function sendMemberFollowUp(row: OutboxRow, db: SupabaseClient): Promise<string[]> {
  const step = (row.payload as unknown as { step?: FollowUpStep })?.step;
  if (!step || !FOLLOW_UP_STEPS.includes(step)) throw new SendError("Unknown follow-up step", true, []);
  const member = await readMember(row, db);
  if (!member) return [];
  // Asked again here: they may have come back or unsubscribed since it was queued.
  const { data: due, error: dueError } = await db.rpc("member_follow_up_due", { p_user_id: member.userId, p_step: step });
  if (dueError) throw new SendError(`Could not check the follow-up: ${dueError.message}`, false, []);
  if (due !== true) return [];

  const unsubscribe = await unsubscribeUrls(member.userId);
  const facts = step === "follow_up_day3" ? await readFollowUpFacts(member.userId, db) : {};
  const rendered = renderFollowUpEmail({ name: member.name }, step, { ...facts, isBuilder: member.profile?.user_type === "builder" }, { logId: row.id, unsubscribeUrl: unsubscribe.page });
  const { error: logError } = await db.from("retention_email_log").upsert({
    id: row.id, user_id: member.userId, email: member.email, sequence: step, template_key: rendered.key, delivery_status: "pending",
  });
  if (logError) throw new SendError(`Could not log the follow-up: ${logError.message}`, false, []);
  return await sendMemberNote(row, db, member.email, rendered, rendered.sender, unsubscribe.oneClick);
}

function sendOne(row: OutboxRow, db: SupabaseClient): Promise<string[]> {
  if (row.email_action_type === WELCOME_EMAIL_TYPE) return sendMemberWelcome(row, db);
  if (row.email_action_type === FOLLOW_UP_EMAIL_TYPE) return sendMemberFollowUp(row, db);
  return row.email_action_type === ADMIN_SIGNUP_NOTICE_TYPE ? sendAdminSignupNotice(row, db) : sendAuthEmail(row);
}

serve(async (req) => {
  if (!(await isWorkerRequest(req))) return json({ error: "Forbidden" }, 403);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const started = Date.now();
  const tally = { sent: 0, retrying: 0, failed: 0 };

  while (Date.now() - started < RUN_BUDGET_MS) {
    const { data: rows, error } = await db.rpc("claim_auth_emails", { p_limit: 20 });
    if (error) {
      console.error("auth-email-worker: claim failed:", error.message);
      return json({ ok: false, error: error.message, ...tally }, 500);
    }
    if (!rows?.length) break;

    for (const row of rows as OutboxRow[]) {
      try {
        const ids = await sendOne(row, db);
        await db.rpc("complete_auth_email", { p_id: row.id, p_ok: true, p_resend_ids: ids });
        tally.sent++;
        console.log(`auth-email-worker: sent ${row.id} (${row.email_action_type}, attempt ${row.attempt_count})`);
      } catch (error) {
        const failure = error instanceof SendError ? error : new SendError(String(error), false, []);
        await db.rpc("complete_auth_email", {
          p_id: row.id, p_ok: false, p_resend_ids: failure.sentIds.length ? failure.sentIds : null,
          p_error: failure.message, p_permanent: failure.permanent,
        });
        if (failure.permanent) tally.failed++; else tally.retrying++;
        console.error(`auth-email-worker: ${failure.permanent ? "failed" : "will retry"} ${row.id} (${row.email_action_type}, attempt ${row.attempt_count}): ${failure.message.slice(0, 200)}`);
      }
    }
  }

  return json({ ok: true, ...tally });
});

/**
 * The welcome email, sent once by auth-email-worker when an account's email is
 * confirmed (type member_welcome in auth_email_outbox). Four designs take turns
 * since 2026-12-28 so they can be compared (view welcome_email_results).
 * Import-light so Node tests load it directly.
 */
import { cleanCopy, escapeHtml as esc } from "./email-voice.ts";

export const WELCOME_EMAIL_TYPE = "member_welcome";
export const WELCOME_SEQUENCE = "welcome";
export const WELCOME_DESIGNS = ["note", "first_step", "paths", "founder_id"] as const;
export type WelcomeDesign = (typeof WELCOME_DESIGNS)[number];

/**
 * The design sent least so far; ties go in list order. "first_step" opens ICP
 * Builder, which is for people starting from scratch, so only builders get it.
 */
export function nextWelcomeDesign(sent: Array<string | null>, userType: string | null | undefined): WelcomeDesign {
  const count = (design: string) => sent.filter((value) => value === design).length;
  return WELCOME_DESIGNS
    .filter((design) => design !== "first_step" || userType === "builder")
    .sort((a, b) => count(a) - count(b))[0];
}

export interface WelcomeMember {
  name: string | null;
  username: string | null;
  founderNumber: number | null;
}

export interface WelcomeTracking {
  /** retention_email_log id: the site records the return when a link carries it. */
  logId: string;
  unsubscribeUrl: string;
}

export const SITE = "https://creatives-takeover.com";
/** Everything is from the team except the day 21 note, which Javier signs. */
export const TEAM = { fromName: "Creatives Takeover Team", replyTo: "admin@creatives-takeover.com" };
export const JAVIER = { fromName: "Javier from Creatives Takeover", replyTo: "javier@creatives-takeover.com" };
export const TEAM_SIGN_OFF = "The Creatives Takeover Team";
const HEADER = `${SITE}/email-signature/brand-header.jpg`;
const WALLPAPER = `${SITE}/email-signature/brand-wallpaper.jpg`;
const PHOTO = `${SITE}/email-signature/javier.png`;
export const FONT = "font-family:Arial,Helvetica,sans-serif";
const FOOTER = "You are getting this because you created a Creatives Takeover account. If that was not you, reply and tell us.";

/** First name only; null when the stored name is a handle or an address. */
export function firstName(name: string | null | undefined): string | null {
  const first = cleanCopy(name).split(" ")[0] ?? "";
  return /^[\p{L}][\p{L}'’.-]{1,24}$/u.test(first) ? first : null;
}

export function formatFounderNumber(value: number | null): string | null {
  if (!Number.isInteger(value) || value === null || value < 1 || value > 999999) return null;
  const digits = String(value).padStart(6, "0");
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}

const button = (label: string, url: string, bg: string, ink: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${bg}" style="border-radius:8px"><a href="${esc(url)}" style="display:inline-block;padding:14px 24px;${FONT};font-size:16px;font-weight:700;color:${ink};text-decoration:none">${esc(label)}</a></td></tr></table>`;

const footer = (unsubscribeUrl: string, ink: string, text = FOOTER) =>
  `${esc(text)} <a href="${esc(unsubscribeUrl)}" style="color:${ink}">Unsubscribe from tips</a>.`;

/**
 * The brand wallpaper behind a card that opens with the same artwork. The
 * header is a normal image, so apps that ignore backgrounds still show it.
 */
const shell = (preheader: string, card: string, inner: string, footerInk: string, unsubscribeUrl: string, footerText = FOOTER) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:0;background:#17151d">`
  + `<div style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</div>`
  + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#17151d" background="${WALLPAPER}" style="background-color:#17151d;background-image:url('${WALLPAPER}');background-position:center top;background-size:cover;background-repeat:no-repeat"><tr><td align="center" style="padding:36px 12px">`
  + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px"><tr><td bgcolor="${card}" style="border-radius:16px;overflow:hidden">`
  + `<img src="${HEADER}" width="560" alt="Creatives Takeover" style="display:block;width:100%;height:auto;border-radius:16px 16px 0 0">${inner}`
  + `<div style="padding:0 28px 28px;${FONT};font-size:13px;line-height:1.5;color:${footerInk}">${footer(unsubscribeUrl, footerInk, footerText)}</div></td></tr></table></td></tr></table></body></html>`;

/** A short letter: the same frame, plain text inside. */
export const letter = (preheader: string, body: string, unsubscribeUrl: string, footerText = FOOTER) =>
  shell(preheader, "#ffffff", `<div style="padding:30px 28px 26px">${body}</div>`, "#5b6475", unsubscribeUrl, footerText);

export const teamSignature = `<p style="margin:0;${FONT};font-size:16px;line-height:1.6;color:#1b2230"><strong>${TEAM_SIGN_OFF}</strong></p>`;

export const signature = (ink: string, soft: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding-right:12px"><img src="${PHOTO}" width="44" height="44" alt="" style="display:block;border-radius:22px"></td><td style="${FONT};font-size:15px;line-height:1.4;color:${ink}"><strong>Javier Alonso</strong><br><span style="color:${soft}">Founder, Creatives Takeover</span></td></tr></table>`;

export function renderWelcomeEmail(member: WelcomeMember, design: WelcomeDesign, tracking: WelcomeTracking) {
  const link = (path: string, content: string) =>
    `${SITE}${path}?utm_source=welcome_email&utm_medium=email&utm_campaign=welcome&utm_content=${content}&retention_email_id=${tracking.logId}`;
  const footerText = `${FOOTER}\nUnsubscribe from tips: ${tracking.unsubscribeUrl}`;
  const first = firstName(member.name);
  const hello = first ? `Hi ${first},` : "Hi,";
  const p = (text: string, style = "") => `<p style="margin:0 0 16px;${FONT};font-size:16px;line-height:1.6;color:#1b2230;${style}">${text}</p>`;

  if (design === "note") {
    const url = link("/dashboard", "note");
    const body = [
      "Thank you for creating an account on Creatives Takeover.",
      "What are you building, and what is the hardest part right now?",
      "Reply with a line or two. We read every reply, and we will tell you where we would start.",
    ];
    return {
      subject: first ? `${first}, what are you building?` : "What are you building?",
      html: letter("Reply with a line or two. We read every reply.",
        p(esc(hello)) + p(body[0]) + p(`<strong>${body[1]}</strong>`) + p(body[2])
        + p(`If you would rather look around first, <a href="${esc(url)}" style="color:#1d4ed8">your workspace is ready</a>.`, "margin-bottom:24px")
        + teamSignature, tracking.unsubscribeUrl),
      text: [hello, ...body, `Your workspace: ${url}`, TEAM_SIGN_OFF, footerText].join("\n\n"),
    };
  }

  if (design === "first_step") {
    const url = link("/icp-builder", "first_step");
    const title = "Start with who it is for.";
    const intro = "Describe your idea in a few sentences. ICP Builder drafts a picture of your ideal customer, so you know who to talk to first.";
    const after = "It is a draft. You can change every part of it, and it stays in your workspace.";
    return {
      subject: "Your first step: who is it for?",
      html: shell(intro, "#ffffff",
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#1d3fd1" style="padding:30px 30px 34px"><p style="margin:0 0 10px;${FONT};font-size:16px;color:#d7e0ff">${esc(first ? `Welcome, ${first}.` : "Welcome.")}</p><h1 style="margin:0;${FONT};font-size:38px;line-height:1.08;letter-spacing:-1px;color:#ffffff">${title}</h1></td></tr>`
        + `<tr><td style="padding:30px 30px 34px">${p(intro)}${p(after, "margin-bottom:26px")}${button("Describe my idea", url, "#1d3fd1", "#ffffff")}</td></tr></table>`, "#4d5872", tracking.unsubscribeUrl),
      text: [hello, title, intro, after, `Describe my idea: ${url}`, TEAM_SIGN_OFF, footerText].join("\n\n"),
    };
  }

  if (design === "paths") {
    const paths = [
      { when: "I have an idea", what: "Find out who it is for with ICP Builder.", label: "Open ICP Builder", url: link("/icp-builder", "paths_icp"), bg: "#dff3ea", ink: "#0c5a3f" },
      { when: "I want to see if people want it", what: "Make a demo people can try, then share the link.", label: "Open Demo Studio", url: link("/demo-studio", "paths_demo"), bg: "#dfe8fd", ink: "#1c40a8" },
      { when: "I already have a project", what: "Add it to your workspace and see your next task.", label: "Open my workspace", url: link("/dashboard", "paths_workspace"), bg: "#fbe1e3", ink: "#9b1c2c" },
    ];
    const title = first ? `Where are you starting from, ${first}?` : "Where are you starting from?";
    const credits = "Your free plan includes 50 credits every month. No card needed.";
    return {
      subject: "Pick where you want to start",
      html: shell("Pick the line that sounds like you.", "#ffffff",
        `<div style="padding:30px 26px 28px"><h1 style="margin:0 0 10px;${FONT};font-size:30px;line-height:1.15;letter-spacing:-.6px;color:#14181f">${esc(title)}</h1>${p("Pick the line that sounds like you.", "margin-bottom:22px")}`
        + paths.map((item) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:12px"><tr><td bgcolor="${item.bg}" style="border-radius:12px;padding:18px 20px"><p style="margin:0 0 4px;${FONT};font-size:18px;font-weight:700;color:#14181f">${item.when}</p><p style="margin:0 0 10px;${FONT};font-size:15px;line-height:1.5;color:#2c3340">${item.what}</p><a href="${esc(item.url)}" style="${FONT};font-size:15px;font-weight:700;color:${item.ink}">${item.label}</a></td></tr></table>`).join("")
        + `<p style="margin:20px 0 0;${FONT};font-size:14px;line-height:1.5;color:#4a5160">${credits}</p></div>`, "#5a5f69", tracking.unsubscribeUrl),
      text: [title, ...paths.map((item) => `${item.when}\n${item.what}\n${item.label}: ${item.url}`), credits, footerText].join("\n\n"),
    };
  }

  const number = formatFounderNumber(member.founderNumber);
  const handle = member.username ? cleanCopy(member.username) : null;
  const shortLink = handle ? `creatives-takeover.com/@${handle}` : null;
  const url = link(handle ? `/profile/${encodeURIComponent(handle)}` : "/account", "founder_id");
  const title = "Your Founder ID is ready.";
  const intro = "It is your public page here: what you are building, your links and your updates, at one short address.";
  const next = "Add a one-line pitch, a photo and your project link before you share it.";
  const line = (text: string, size: number, color: string, extra = "") => `<div style="${FONT};font-size:${size}px;line-height:1.35;color:${color};${extra}">${esc(text)}</div>`;
  return {
    subject: number ? `You are founder number ${number}` : title,
    html: shell(`${title} ${intro}`, "#151714",
      `<div style="padding:30px 26px 32px"><h1 style="margin:0 0 24px;${FONT};font-size:32px;line-height:1.12;letter-spacing:-.6px;color:#f1ead8">${title}</h1>`
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#20221e" style="border:1px solid #57553f;border-radius:14px;padding:24px 22px">`
      + line("Founder ID", 14, "#d6c99f", "font-weight:700;margin-bottom:22px")
      + (number ? line("Founder number", 13, "#a9aa9a") + line(number, 34, "#d6c99f", "letter-spacing:5px;margin-bottom:18px") : "")
      + line(cleanCopy(member.name) || "Your name", 24, "#f1ead8", "font-weight:700")
      + (shortLink ? line(shortLink, 15, "#cfc5a6", "margin-top:6px;word-break:break-all") : "")
      + `</td></tr></table>`
      + p(esc(intro), "color:#ddd8c8;margin-top:26px") + p(esc(next), "color:#ddd8c8;margin-bottom:26px")
      + button("Complete my Founder ID", url, "#d6c99f", "#151714") + `</div>`, "#a9aa9a", tracking.unsubscribeUrl),
    text: [hello, title, number ? `Founder number ${number}` : "", shortLink ?? "", intro, next, `Complete my Founder ID: ${url}`, TEAM_SIGN_OFF, footerText].filter(Boolean).join("\n\n"),
  };
}

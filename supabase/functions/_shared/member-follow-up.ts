/**
 * The three emails after the welcome, for founders and builders who have not
 * come back (type member_follow_up in auth_email_outbox, queued daily by
 * queue_member_follow_ups). Plain notes from Javier: one point, one link.
 * Import-light so Node tests load it directly.
 */
import { cleanFact, escapeHtml as esc } from "./email-voice.ts";
import { firstName, FONT, footer, signature, SITE, type WelcomeTracking } from "./welcome-email.ts";

export const FOLLOW_UP_EMAIL_TYPE = "member_follow_up";
export const FOLLOW_UP_STEPS = ["follow_up_day3", "follow_up_day7", "follow_up_day21"] as const;
export type FollowUpStep = (typeof FOLLOW_UP_STEPS)[number];

/** What the member left behind. Every field is read from their own saved work. */
export interface FollowUpFacts {
  demo?: { projectId: string; demoId: string; title: string | null; hasTest: boolean } | null;
  icpId?: string | null;
  tool?: string | null;
  projectTitle?: string | null;
}

const TOOLS: Record<string, { name: string; path: string }> = {
  icp_builder: { name: "ICP Builder", path: "/icp-builder" },
  demo_studio: { name: "Demo Studio", path: "/demo-studio" },
  mvp_builder: { name: "MVP Builder", path: "/mvp-builder" },
  pmf_lab: { name: "PMF Lab", path: "/pmf-lab" },
  gtm_strategist: { name: "GTM Strategist", path: "/go-to-market" },
  pitch_deck_analyzer: { name: "Pitch Deck Analyzer", path: "/pitch-deck-analyzer" },
  traction_engine: { name: "Traction Engine", path: "/traction-engine" },
};

interface Note { key: string; subject: string; body: string[]; label: string; path: string }

/** Titles we filled in ourselves are not something the member would recognise. */
const ownTitle = (title: string | null | undefined) => {
  const clean = cleanFact(title, 60);
  return clean && !/^(my project|untitled.*)$/i.test(clean) ? clean : null;
};

function unfinishedNote(facts: FollowUpFacts): Note {
  if (facts.demo) {
    const title = ownTitle(facts.demo.title);
    const demoPath = `/demo-studio/projects/${encodeURIComponent(facts.demo.projectId)}`;
    const named = title ? `Your demo "${title}"` : "Your demo";
    return facts.demo.hasTest ? {
      key: "demo_test",
      subject: "Your demo test needs people",
      body: [
        `${named} has a test set up.`,
        "It can only tell you something once people answer. Send it to three people who have the problem and ask what they would do.",
      ],
      label: "Open my demo test",
      path: `${demoPath}/demos/${encodeURIComponent(facts.demo.demoId)}/test`,
    } : {
      key: "demo",
      subject: "Your demo is saved",
      body: [
        `${named} is saved in your workspace.`,
        "The useful part comes next. Send it to a few people who have the problem, and see whether they would buy it.",
      ],
      label: "Open my demo",
      path: demoPath,
    };
  }
  if (facts.icpId) {
    return {
      key: "icp",
      subject: "Your customer draft is saved",
      body: [
        "The ideal customer you drafted in ICP Builder is saved in your workspace.",
        "The useful part comes next. Find five people who fit the draft and ask how they deal with the problem today.",
      ],
      label: "Open my draft",
      path: `/icp/draft/${encodeURIComponent(facts.icpId)}`,
    };
  }
  const tool = facts.tool ? TOOLS[facts.tool] : undefined;
  if (tool) {
    return {
      key: "tool",
      subject: `Back to ${tool.name}?`,
      body: [
        `${tool.name} was the last tool you opened.`,
        "If it still matters, give it ten minutes today. This link takes you straight back to it.",
      ],
      label: `Open ${tool.name}`,
      path: tool.path,
    };
  }
  const title = ownTitle(facts.projectTitle);
  return {
    key: title ? "project" : "nothing",
    subject: title ? `Who is ${title} for?` : "A small first step",
    body: [
      title ? `You added ${title} to your workspace. The next question is who it is for.` : "You made an account a few days ago. If you are not sure where to begin, begin with your customer.",
      "Describe your idea in a few sentences. ICP Builder drafts a picture of your ideal customer, so you know who to talk to first.",
    ],
    label: "Describe my idea",
    path: "/icp-builder",
  };
}

function noteFor(step: FollowUpStep, facts: FollowUpFacts): Note {
  if (step === "follow_up_day3") return unfinishedNote(facts);
  if (step === "follow_up_day7") {
    return {
      key: "question",
      subject: "What stopped you?",
      body: [
        "I'm Javier, the founder of Creatives Takeover. You signed up a little while ago and have not been back since.",
        "What stopped you?",
        "One line is enough, and blunt is fine. I read the replies myself and use them to decide what to fix.",
      ],
      label: "Open my workspace",
      path: "/dashboard",
    };
  }
  return {
    key: "last_step",
    subject: "One question to ask this week",
    body: [
      "This is the last email I will send you about getting started.",
      "If the idea is still on your mind, ask one person who has the problem: \"When did this last happen, and what did you do about it?\" Do not mention your idea until they have answered.",
      "When you have their answer, ICP Builder can help you turn it into a customer draft.",
    ],
    label: "Open ICP Builder",
    path: "/icp-builder",
  };
}

export function renderFollowUpEmail(member: { name: string | null }, step: FollowUpStep, facts: FollowUpFacts, tracking: WelcomeTracking) {
  const note = noteFor(step, facts);
  const url = `${SITE}${note.path}?utm_source=member_email&utm_medium=email&utm_campaign=${step}&utm_content=${note.key}&retention_email_id=${tracking.logId}`;
  const first = firstName(member.name);
  const hello = first ? `Hi ${first},` : "Hi,";
  const footerText = "You are getting this because you created a Creatives Takeover account.";
  const p = (html: string, margin = 16) => `<p style="margin:0 0 ${margin}px;${FONT};font-size:16px;line-height:1.6;color:#1b2230">${html}</p>`;
  return {
    key: note.key,
    subject: note.subject,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;background:#ffffff"><div style="display:none;max-height:0;overflow:hidden">${esc(note.body[note.body.length - 1])}</div><div style="max-width:560px;padding:24px 20px">`
      + p(esc(hello))
      + note.body.map((line) => p(line === "What stopped you?" ? `<strong>${line}</strong>` : esc(line))).join("")
      + p(`<a href="${esc(url)}" style="color:#1d4ed8">${esc(note.label)}</a>`, 26)
      + signature("#1b2230", "#5b6475")
      + `<p style="margin:28px 0 0;${FONT};font-size:13px;line-height:1.5;color:#5b6475">${footer(tracking.unsubscribeUrl, "#5b6475", footerText)}</p></div></body></html>`,
    text: [hello, ...note.body, `${note.label}: ${url}`, "Javier Alonso\nFounder, Creatives Takeover", `${footerText}\nUnsubscribe from tips: ${tracking.unsubscribeUrl}`].join("\n\n"),
  };
}

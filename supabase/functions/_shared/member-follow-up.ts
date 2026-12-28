/**
 * The three emails after the welcome, for founders and builders who have not
 * come back (type member_follow_up in auth_email_outbox, queued daily by
 * queue_member_follow_ups). Short notes: one point, one link. The two that
 * open ICP Builder (day 3 and day 21) are signed by Javier and go to builders
 * only; the team sends the rest.
 * Import-light so Node tests load it directly.
 */
import { cleanFact, escapeHtml as esc } from "./email-voice.ts";
import { firstName, FONT, JAVIER, letter, signature, SITE, TEAM, TEAM_SIGN_OFF, teamSignature, type WelcomeTracking } from "./welcome-email.ts";

export const FOLLOW_UP_EMAIL_TYPE = "member_follow_up";
export const FOLLOW_UP_STEPS = ["follow_up_day3", "follow_up_day7", "follow_up_day21"] as const;
export type FollowUpStep = (typeof FOLLOW_UP_STEPS)[number];

/** What the member left behind. Every field is read from their own saved work. */
export interface FollowUpFacts {
  demo?: { projectId: string; demoId: string; title: string | null; hasTest: boolean } | null;
  icpId?: string | null;
  tool?: string | null;
  projectTitle?: string | null;
  /** Starting from scratch: ICP Builder is a builder's first step, not a founder's. */
  isBuilder?: boolean;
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
  const key = title ? "project" : "nothing";
  if (!facts.isBuilder) {
    return {
      key,
      subject: title ? `Your next task for ${title}` : "Your project goes here",
      body: title ? [
        `${title} is saved in your workspace.`,
        "Open it to see your next task.",
      ] : [
        "You made an account a few days ago. The best place to begin is the project you already have.",
        "Add it to your workspace and see your next task.",
      ],
      label: "Open my workspace",
      path: "/dashboard",
    };
  }
  return {
    key,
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
        "You signed up for Creatives Takeover a little while ago and have not been back since.",
        "What stopped you?",
        "One line is enough, and blunt is fine. We read every reply and use them to decide what to fix.",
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
  // Both notes that open ICP Builder are his; only builders receive them.
  const byJavier = note.path === "/icp-builder" && note.key !== "tool";
  const url = `${SITE}${note.path}?utm_source=member_email&utm_medium=email&utm_campaign=${step}&utm_content=${note.key}&retention_email_id=${tracking.logId}`;
  const first = firstName(member.name);
  const hello = first ? `Hi ${first},` : "Hi,";
  const footerText = "You are getting this because you created a Creatives Takeover account.";
  const p = (html: string, margin = 16) => `<p style="margin:0 0 ${margin}px;${FONT};font-size:16px;line-height:1.6;color:#1b2230">${html}</p>`;
  return {
    key: note.key,
    sender: byJavier ? JAVIER : TEAM,
    subject: note.subject,
    html: letter(note.body[note.body.length - 1],
      p(esc(hello))
      + note.body.map((line) => p(line === "What stopped you?" ? `<strong>${line}</strong>` : esc(line))).join("")
      + p(`<a href="${esc(url)}" style="color:#1d4ed8">${esc(note.label)}</a>`, 24)
      + (byJavier ? signature("#1b2230", "#5b6475") : teamSignature),
      tracking.unsubscribeUrl, footerText),
    text: [hello, ...note.body, `${note.label}: ${url}`, byJavier ? "Javier Alonso\nFounder, Creatives Takeover" : TEAM_SIGN_OFF, `${footerText}\nUnsubscribe from tips: ${tracking.unsubscribeUrl}`].join("\n\n"),
  };
}

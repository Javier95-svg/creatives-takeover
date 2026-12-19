/**
 * What the Pulse widget offers on each workspace tool page.
 *
 * The widget used to show the same three generic prompts everywhere. On a tool
 * page the founder's first question is usually about that screen, so each tool
 * gets its own quick replies: one about how the page works (answered from the
 * tool's guide, see pulseGuides.ts), one about the founder's own project, and
 * one next step. Keyed by workspace capability id (workspaceCapabilities.ts);
 * the coverage test keeps every sidebar tool in this list.
 */

export const PULSE_PAGE_QUICK_REPLIES: Readonly<Record<string, readonly string[]>> = {
  overview: ['What should I do today?', 'Explain my recommended next step', 'How do I edit my focus?'],
  tasks: ['Which task matters most today?', 'Help me break down a task', 'How do the task views work?'],
  routine: ['Suggest one daily routine for my stage', 'How do routine reminders work?', 'What should I do next?'],
  files: ['What can I upload here?', 'Where is my ICP draft?', 'What should I do next?'],
  referrals: ['How do referral rewards work?', 'Write a short invite message', 'What should I do next?'],
  messages: ['How do message requests work?', 'Help me write an intro message', 'What does messaging a mentor cost?'],
  icp_builder: ['How does ICP Builder work?', 'Who should my first customer be?', 'What do I do after my ICP?'],
  demo_studio: ["What's left before I can publish?", 'Help me write screen captions', 'Where should I share my demo?'],
  pmf_lab: ['What should I validate first?', 'How do interviews work here?', 'Write my interview questions'],
  mvp_builder: ['How does MVP Builder work?', 'What should my first version include?', 'What should I do next?'],
  gtm_strategist: ['Where do I start on this page?', 'Which channel should I test first?', 'How do I find companies to contact?'],
  directories: ['Which directories fit my launch?', 'How do directory visits work?', 'Write my launch blurb'],
  find_a_mentor: ['How do I book a discovery call?', 'Which mentor fits my stage?', 'What should I ask a mentor?'],
  find_a_co_founder: ['How do I post here?', 'What makes a good co-founder post?', 'Technical co-founder or freelancer?'],
  find_your_angel: ['How does Find your Angel work?', 'Which angels fit my project?', 'Am I ready to talk to angels?'],
  marketplace: ['How do I contact a provider?', 'What should I outsource first?', 'Help me write a brief'],
  traction_engine: ['What is a traction sprint?', 'Which experiment should I run this week?', 'How do I log results?'],
  vc_search: ['How do profile views work?', 'Which VC filters fit my stage?', 'Am I ready to pitch VCs?'],
  pitch_deck_analyzer: ['How does the analysis work?', 'What should my deck include?', 'Write my problem slide'],
  insighta_test: ['How does the readiness test work?', 'What do investors check first?', 'What should I do next?'],
  rooms: ['How do I write a post that gets replies?', 'Which rooms should I follow?', 'Draft a post asking for feedback'],
  launchpad: ["How do I enter this week's round?", 'What do I need before launching?', 'Write my launch post'],
  newspaper: ['Recommend an article for my stage', 'How do I find articles on a topic?', 'What should I do next?'],
  podcast: ['Recommend an episode for my stage', 'How do I watch an episode?', 'What should I do next?'],
  accelerator_hunt: ['Which accelerators fit my stage?', 'How do profile views work?', 'Am I ready to apply?'],
  tech_stack: ['How does Tech Stack Builder work?', 'Which tools do I need for an MVP?', 'How do I keep costs low?'],
  startup_pedia: ['Explain a term for me', 'Which terms should I learn first?', 'What should I do next?'],
};

/** The founder's quick replies on this tool page, or null off a tool page. */
export function pulsePageQuickReplies(capabilityId: string | null | undefined): string[] | null {
  const replies = capabilityId ? PULSE_PAGE_QUICK_REPLIES[capabilityId] : undefined;
  return replies ? [...replies] : null;
}

/** The proactive line on a tool page when the tool has not published its state. */
export function pulsePageGreeting(toolName: string): string {
  return `On ${toolName}? Ask me how this screen works, or what to do next for your project.`;
}

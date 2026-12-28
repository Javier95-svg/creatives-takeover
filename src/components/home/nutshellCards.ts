import { BookOpen, GraduationCap, Handshake, LayoutDashboard, Lightbulb, TrendingUp } from 'lucide-react';
import workspace from '@/assets/nutshell/workspace.webp';
import pulse from '@/assets/nutshell/pulse.webp';
import people from '@/assets/nutshell/people.webp';
import founderId from '@/assets/nutshell/founder-id.jpg';
import insighta from '@/assets/nutshell/insighta.webp';
import startupPedia from '@/assets/nutshell/startup-pedia.webp';

/**
 * The six "Creatives Takeover in a Nutshell" cards, in order, most relevant
 * first. This is the only source for them: the images ship with the site, with
 * no database lookup and no stand-in photo, so every visitor sees the same six.
 * To change an image, replace its file in src/assets/nutshell and update the
 * fingerprint in tests/nutshell-cards.test.ts.
 */
export const NUTSHELL_CARDS = [
  {
    icon: LayoutDashboard,
    title: "Pick up where you left off",
    subtitle: "Workspace",
    buttonLabel: "Validate, Build, Launch",
    description: "Every tool works on the same project, so nothing starts from a blank page. The customer profile you build shapes the demo people try, what they tell you feeds your Build, Narrow, Pivot or Stop decision, and that decision carries into your first version, your launch plan and your first sales.\n\nYour dashboard keeps this week's tasks, your progress and the evidence you collect in one place, so you can see what is done and what comes next.",
    link: "/demo",
    linkLabel: "Explore a sample workspace",
    image: workspace,
    imageAlt: "A project dashboard with progress gauges"
  },
  {
    icon: Lightbulb,
    title: "Answers that already know your project",
    subtitle: "Pulse",
    buttonLabel: "Meet Pulse",
    description: "Pulse reads your project before you ask: your customer profile, demo, validation, product, go-to-market plan, traction, tasks and open assumptions. You don't have to explain your idea again every time you have a question.\n\nIt keeps the decisions and facts you choose to save, adds up to three notes a day on risks, opportunities or contradictions in your evidence, and shows the sources behind every answer. Pulse is included on every plan and its replies use no credits.",
    link: "/demo",
    linkLabel: "See Pulse in the sample workspace",
    image: pulse,
    imageAlt: "A thinking head with a lightbulb idea"
  },
  {
    icon: Handshake,
    title: "Help from people, not just tools",
    subtitle: "People",
    buttonLabel: "Find Help",
    description: "You don't have to work everything out alone. Find experts in specific fields for feedback on the decision you're stuck on, and a cofounder whose skills fill the gaps in your team.\n\nWhen you need hands, the service marketplace connects you with providers in sales, marketing, operations and tech support, on the same platform where you build, so you don't have to look for help elsewhere.",
    link: "/mentorship",
    linkLabel: "Find a mentor",
    image: people,
    imageAlt: "People helping each other up"
  },
  {
    icon: GraduationCap,
    title: "Show your progress with one link",
    subtitle: "Founder ID",
    buttonLabel: "Share your Progress",
    description: "Your Founder ID shows who you are, what you're building and how far you've come, at one short link: creatives-takeover.com/@you. Share it with customers, partners and investors instead of explaining your project from scratch.\n\nVisitors can follow your updates and offer the help you ask for, from feedback to introductions. You choose what is public; your workspace stays private.",
    link: "/founder-id",
    linkLabel: "Get your Founder ID",
    image: founderId,
    imageAlt: "A group of founders standing together"
  },
  {
    icon: TrendingUp,
    title: "Investors and programs, when you're ready",
    subtitle: "Insighta",
    buttonLabel: "Prepare to Raise",
    description: "When you have evidence, know who to talk to. VC Search and Accelerator Hunt let you filter investors and programs by industry, stage and check size, so you build a focused list instead of reaching out blind.\n\nInsighta Test checks how ready you are and Pitch Deck Analyzer helps you sharpen your deck. On Pro, Find Your Angel connects you with angel investors backing early-stage founders. We can't promise investment; these tools help you prepare for the conversation.",
    link: "/vc-search",
    linkLabel: "Explore investors",
    image: insighta,
    imageAlt: "A bag of money"
  },
  {
    icon: BookOpen,
    title: "Learn from other founders",
    subtitle: "Startup Pedia and Newspaper",
    buttonLabel: "Learn",
    description: "Startup Pedia gives clear, practical answers to specific questions on customers, validation, MVPs, go-to-market and fundraising, each with a link to the tool that puts it into practice.\n\nThe Newspaper covers how real companies started: the decisions, the lessons and the mistakes, told as business cases rather than recycled advice.",
    link: "/startup-pedia",
    linkLabel: "Browse Startup Pedia",
    image: startupPedia,
    imageAlt: "Founder stories and guides on Creatives Takeover"
  }
] as const;

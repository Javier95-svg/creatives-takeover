/**
 * Step-by-step platform guides for signed-in Pulse.
 *
 * Pulse knew each tool by a one-line purpose, so "how do I use Demo Studio?"
 * got a link card and generic advice. These guides describe the real flow of
 * the product (the actual buttons and pages), are matched lexically like
 * Startup Pedia entries, and ride the answer prompt as verified evidence.
 * Import-light so the chatbot-streaming edge function can use it.
 *
 * Keep each guide in step with the UI it describes; a stale step is worse than
 * no guide. Steps name pages in words, never as paths or URLs.
 */

export interface PulseGuideCard {
  /** A founder tool key (homeToolActions) or a browse id (validateHomeActions). */
  kind: 'tool' | 'browse';
  id: string;
  title: string;
  reason: string;
}

export interface PulseGuide {
  id: string;
  title: string;
  /** Extra words people use for this task, beyond the title. */
  aliases: string[];
  steps: string[];
  card?: PulseGuideCard;
}

export const PULSE_GUIDES: readonly PulseGuide[] = [
  {
    id: 'demo-studio',
    title: 'Create and publish a demo in Demo Studio',
    aliases: ['demo studio', 'product demo', 'interactive demo', 'click-through demo', 'screenshots demo', 'publish demo', 'share demo', 'embed demo', 'demo link'],
    steps: [
      'Open Demo Studio and click "New project", or open an existing project.',
      'Enter the product name and an optional one-line description, then "Create and add screens". The editor opens directly; the story brief is optional.',
      'Add screens with Upload (screenshots), Capture screen, Import webpage (an HTML file saved with SingleFile) or Capture live site (records clicks on a published MVP).',
      'Give each screen a title and caption in the "This screen" tab, or use "Draft captions with AI". Generating costs credits; publishing is free.',
      'In the "Finish" tab set the end button label and destination, whether to ask for an email at the end, the demo colour and the watermark (removable on Rising and Pro).',
      'Clear the "Before you publish" checks: every screen needs a screenshot and a caption, and click targets and the end button must work.',
      'Preview, then Publish. "Share your demo" gives the share link and an embed snippet for other sites.',
      'After sharing, the project page offers the extras: a story brief, a pitch video, and a launch page with a signup form.',
    ],
    card: { kind: 'tool', id: 'demo_studio', title: 'Demo Studio', reason: 'Build and publish the demo step by step.' },
  },
  {
    id: 'launch-page',
    title: 'Publish a launch page for your demo',
    aliases: ['launch page', 'landing page', 'signup page', 'waitlist page', 'launch composer', 'public page', 'launchpad entry'],
    steps: [
      'A launch page needs a published demo and a pitch video first; both are offered on the project page under "After you share".',
      'Open the project\'s Launch page composer.',
      'Set the headline, subheadline, call-to-action label and public slug, choose the look and layout, and write the success message visitors see after signing up.',
      'Publish. The page goes live at its public address with the demo, the pitch video and a signup form; Unpublish takes it down again.',
      '"Share your launch" gives the link, a ready-to-post text and an embed code. You can also turn on email or webhook notifications for new signups.',
      'A published launch page can be entered into the weekly Launchpad round (one entry per round) to collect upvotes from other founders.',
    ],
    card: { kind: 'tool', id: 'demo_studio', title: 'Demo Studio', reason: 'The launch page lives inside your Demo Studio project.' },
  },
  {
    id: 'book-mentor',
    title: 'Book a free discovery call with a mentor',
    aliases: ['book a mentor', 'mentor call', 'discovery call', 'talk to a mentor', 'schedule a mentor', 'mentorship session', 'meet a mentor'],
    steps: [
      'Browse mentors on the Mentorship page. Filter by expertise, stage, language or timezone, and save the ones you like for later.',
      'Open a mentor\'s profile and book a discovery call. Discovery calls are free.',
      'Pick your timezone and propose three times, choose the support type and coaching format, and describe your project so the mentor can prepare.',
      'The mentor confirms one of the times by email; the booking then gets a private Google Meet link.',
      'Follow your requests under My Bookings. Your first direct message to a mentor is free; each later message costs 3 credits.',
    ],
    card: { kind: 'browse', id: 'mentorship', title: 'Browse mentors', reason: 'Find a mentor and book a discovery call.' },
  },
  {
    id: 'marketplace-contact',
    title: 'Get help from a Marketplace service provider',
    // Not a bare "marketplace": "I'm building a marketplace" is a business, not the CT Marketplace.
    aliases: ['the marketplace', 'ct marketplace', 'marketplace provider', 'marketplace providers', 'service provider', 'hire a designer', 'hire a developer', 'hire an agency', 'contact a provider', 'provider email', 'find a freelancer'],
    steps: [
      'Open the Marketplace and browse by category, search, or sort by Featured, Alphabetical or Newest.',
      'Open a provider\'s profile to see their services, portfolio and pricing.',
      'Message the provider from their profile; messaging is free. Revealing a provider\'s direct email address costs credits.',
      'The provider sees your enquiry on their side and replies by message.',
    ],
    card: { kind: 'browse', id: 'marketplace', title: 'Browse the Marketplace', reason: 'Compare providers and start a conversation.' },
  },
  {
    id: 'billing',
    title: 'Upgrade your plan, buy credits and manage billing',
    aliases: ['upgrade', 'upgrade plan', 'change plan', 'downgrade', 'cancel subscription', 'cancel my plan', 'billing', 'invoice', 'receipt', 'buy credits', 'credit pack', 'top up', 'purchase history', 'refund', 'payment'],
    steps: [
      'Compare plans on the Pricing page and choose monthly or yearly. Checkout runs through Stripe and returns you to the app when it completes.',
      'Buy one-time credit packs from the credit badge in the header.',
      'Past payments are listed on the Purchase History page.',
      'There is no in-app page yet to cancel, downgrade or change a subscription: send the request through the Contact page and the team handles it.',
      'Referrals also move your plan up: invite founders from the Referral Program page.',
    ],
    card: { kind: 'browse', id: 'pricing', title: 'See plans and pricing', reason: 'Compare plans and start an upgrade.' },
  },
  {
    id: 'become-mentor-provider',
    title: 'Become a mentor or a service provider',
    aliases: ['become a mentor', 'apply as mentor', 'mentor application', 'list my services', 'become a provider', 'join the marketplace', 'offer services', 'sell services'],
    steps: [
      'Create an account and in onboarding choose "I want to advise people building projects" (mentor) or "I want to deliver services to projects" (provider). No invitation is needed.',
      'Answer the application questions: mentors give a short intro, a link and their monthly time; providers give their business name, link, category, services, ideal customer, portfolio and capacity.',
      'An admin reviews the application; the account opens once it is approved.',
      'Approved mentors handle discovery-call requests under My Bookings; approved providers see who reached out under Enquiries. The public listing is set up together with the team after approval.',
    ],
  },
  {
    id: 'find-customers',
    title: 'Find companies to contact with GTM Strategist',
    aliases: ['find customers', 'find companies', 'find leads', 'prospects', 'prospect list', 'lead list', 'who to contact', 'customer research', 'find clients', 'find buyers', 'outreach list'],
    steps: [
      'In GTM Strategist open "Find customers" (from the plan workspace, or from the intake before you have a plan).',
      'Enter your website and click "Read my business". It is free: the agent reads up to five public pages, combines them with your ICP Builder and PMF Lab work, finds your competitors and proposes two or three groups to target.',
      'Check what it understood and use "Fix this" on anything that is off. Pick one group and adjust its criteria: must-haves are what a company\'s own website has to show.',
      'Click "Start research". A run holds 10 credits and charges by what it delivers: the full 10 from ten matching companies, less below that, nothing if none match. Your first run is free.',
      'Follow the steps as it searches, checks each company\'s website and writes drafts; "Stop and keep results" ends early and charges only for what was found.',
      'Open a company to see why it fits, with quotes from its own site, recent news when there is any, its public contact routes and two versions of a draft email. Pick a version, edit, copy or open it in your email, then "Mark as sent" and later "They replied"; both go into your customer evidence, and the results show which version gets more replies. Use "Looks off" with a reason on poor matches and "Export CSV" to take the list elsewhere.',
      '"Add to First Customer Proof" puts a company straight into your open sprint. With a GTM plan, "Add to pipeline" adds it to the plan\'s pipeline. Nothing is ever sent for you.',
      'When the run ends: "10 more companies" (up to 5 credits, half a credit per match), "More like my shortlist" (same price, based on companies you shortlisted), "Target another group" (another group from the same reading of your business), and "Check weekly for new companies" (up to 5 credits a week, only when new matches are found). If you marked at least half of the matches as off with a reason, one new search with your feedback is free.',
      'Every new search avoids companies you marked as off and learns from your reasons.',
    ],
    card: { kind: 'tool', id: 'gtm_strategist', title: 'GTM Strategist', reason: 'Find customers from your website.' },
  },
  {
    id: 'icp-builder',
    title: 'Define your ideal customer in ICP Builder',
    aliases: ['icp builder', 'icp', 'ideal customer', 'customer profile', 'target customer', 'who to sell to', 'persona', 'define my customer'],
    steps: [
      'Open ICP Builder and pick a mode: "I can describe my startup idea clearly" (fast) or "I\'m still figuring things out" (guided, with more questions).',
      'Answer the questions about the problem, who has it and how they solve it today.',
      'Generate the profile. You get a saved ICP draft with a score and sections on the customer, the pain and the moat.',
      'The first draft on an account is free; each extra draft costs credits. Drafts are saved to the project and can be shared with a public link.',
      'From the draft you can continue into Demo Studio to build a demo for that customer.',
    ],
    card: { kind: 'tool', id: 'icp_builder', title: 'ICP Builder', reason: 'Define the customer step by step.' },
  },
  {
    id: 'pmf-lab',
    title: 'Talk to customers in PMF Lab',
    aliases: ['pmf lab', 'pmf', 'product market fit', 'validate demand', 'customer interviews', 'survey', 'verdict', 'validate my idea'],
    steps: [
      'Open PMF Lab and confirm what you are testing: the customer, the problem and five claims. If you have an ICP, they are drafted for you.',
      'Add people to talk to: start with people you know and ask for introductions, or search the web for people who describe the problem (the search costs credits).',
      'Write an invitation. It needs one personal detail, and you send it yourself.',
      'Use the five questions under "Your next conversation", then paste the transcript or your notes.',
      'Check what PMF Lab heard: keep, correct or remove each finding. Only what you keep counts.',
      '"Where you stand" then says Build, Narrow, Pivot, Stop or "No verdict yet", with the evidence for and against, what is missing and what could change it. Conversations and verdicts are free.',
    ],
    card: { kind: 'tool', id: 'pmf_lab', title: 'PMF Lab', reason: 'Add a conversation and see where you stand.' },
  },
  {
    id: 'gtm-strategist',
    title: 'Plan and run customer acquisition in GTM Strategist',
    aliases: ['gtm', 'gtm strategist', 'go to market', 'go-to-market', 'acquisition', 'first customers', 'sales plan', 'channels', 'pipeline', 'first customer proof', 'plan my launch'],
    steps: [
      'Start with the intake: business type, product and customer (you can import from MVP Builder), then "Check your answers" before the analysis runs. The analysis costs credits.',
      'You get a six-week plan with channels and this week\'s tasks.',
      'Track prospects on the pipeline board (lead, qualified, opportunity, customer, lost) and log each week\'s result with the quick log.',
      'Run the weekly review: wins, misses, objections, customer language and blockers. GTM Strategist proposes changes you can apply or dismiss.',
      'First Customer Proof (10 prospects, 10 messages, a decision) runs fully on Rising and Pro; other plans see a preview.',
    ],
    card: { kind: 'tool', id: 'gtm_strategist', title: 'GTM Strategist', reason: 'Plan the channels and run the weekly loop.' },
  },
  {
    id: 'mvp-builder',
    title: 'Build and publish an MVP in MVP Builder',
    aliases: ['mvp builder', 'app builder', 'build my app', 'build an mvp', 'build my mvp', 'publish my app', 'custom domain', 'deploy my app', 'prototype app'],
    steps: [
      'Describe the app in the chat; MVP Builder generates it and shows a live preview. Each action (generate, refine, debug, add a page or feature, deploy) is billed in credits; the first build is a one-time free gift.',
      'Keep refining in the chat. "Version history" lets you go back to an earlier version.',
      '"Publish" runs a pre-publish check, then puts the app on a public creatives-takeover.com address. Starter and up can connect their own domain.',
      'Forms in the app save signups and requests to the "Leads" tab, with "Download CSV".',
      '"Export" downloads the whole project as a ZIP for free. GitHub and Supabase integrations are available from the builder.',
      'Rookie and Starter use the free models; Rising and Pro default to a stronger model. The Pulse bubble is hidden on this page because MVP Builder has its own chat.',
    ],
    card: { kind: 'tool', id: 'mvp_builder', title: 'MVP Builder', reason: 'Build, publish and export the app.' },
  },
  {
    id: 'traction-engine',
    title: 'Log weekly traction in Traction Engine',
    aliases: ['traction engine', 'traction', 'weekly log', 'retention', 'channel experiments', 'growth signals', 'log my week'],
    steps: [
      'Each week, add the channel experiments you ran and the buyer or retention signal that matters, then "Save this week" (you can update it later).',
      'Set a target for each experiment; the page and Pulse compare the recorded result with the target.',
      'Logging is free. A streak of logged weeks shows on the page, and the log is the evidence later stages and investors ask for.',
    ],
    card: { kind: 'tool', id: 'traction_engine', title: 'Traction Engine', reason: 'Log this week\'s experiments and signals.' },
  },
  {
    id: 'founder-id',
    title: 'Set up and share your Founder ID',
    aliases: ['founder id', 'public profile', 'my profile', 'profile link', 'username', 'share my profile', 'support my work', 'project updates', 'profile page'],
    steps: [
      'Every founder and builder account has a Founder ID: a public page with a short link made from your name and a permanent founder number. "Create your Founder ID" on the Founder ID page starts it; "Edit Founder ID" on your profile changes it.',
      'It has three parts: Profile (project, links, socials, Connect and Message); "Support my work" (links to Patreon, PayPal, Buy Me a Coffee, Ko-fi, Stripe, GitHub Sponsors or Open Collective, with payment on the provider\'s page); and "Project Updates" (posts with photos or YouTube, scheduling, pinning, likes, comments and reposts).',
      'A six-item checklist on the profile tracks completeness. Changing your name changes the short link, so links shared before stop working.',
      'Filled-in Founder IDs can be found by search engines unless you opt out in Edit Founder ID.',
    ],
  },
  {
    id: 'launchpad',
    title: 'Enter a weekly Launchpad round',
    aliases: ['launchpad', 'launch round', 'weekly round', 'upvotes', 'launch my product', 'launch week', 'winners', 'enter my launch'],
    steps: [
      'Launchpad runs weekly rounds that start on Monday at 00:00 UTC. You need a published Demo Studio launch page to enter.',
      'On Launchpad, "Enter your launch" and pick the launch page. One entry per round.',
      'Other founders upvote during the round, and last week\'s winners are shown on the page. "Withdraw" pulls your launch from the round.',
    ],
    card: { kind: 'tool', id: 'launchpad', title: 'Launchpad', reason: 'Enter this week\'s round.' },
  },
  {
    id: 'cohort',
    title: 'Join a program cohort and send weekly check-ins',
    aliases: ['cohort', 'program', 'accelerator program', 'join code', 'check-in', 'check in', 'my program', 'what does my program see', 'leave cohort', 'incubator'],
    steps: [
      'Programs send a join link with a code. Open it, review what is shared and what stays private, then join ("Create your free account to join" if you have no account yet).',
      'What the program sees: your name and email, your stage and completed tasks, counts of assumptions, interviews, evidence, experiments and decisions, and your weekly check-ins. Files, idea details and messages stay private.',
      'Your dashboard shows the cohort view with this week\'s plan and the weekly check-in (four questions); "My workspace" switches back to your tools. You can "Edit check-in" after sending.',
      'If the program includes a pilot plan, your account is raised to it for the cohort dates and never lowered. "Leave cohort" stops the sharing; your account and work stay as they are.',
    ],
  },
  {
    id: 'project-setup',
    title: 'Bring an existing project into the platform',
    aliases: ['project setup', 'import my project', 'add my project', 'upload my deck', 'bring my project', 'add a project', 'second project', 'new project'],
    steps: [
      'Open Project setup ("Bring your project in once"): upload files or add links about the project.',
      'The platform drafts the project details; you review and correct them before saving.',
      'Tick "Also show this on my Founder ID" to publish the project on your public profile at the same time.',
      'How many projects you can run at once depends on the plan; archive one to start another when the limit is reached.',
    ],
  },
  {
    id: 'settings',
    title: 'Change account settings, password, cookies or delete your account',
    aliases: ['settings', 'account settings', 'change password', 'reset password', 'delete my account', 'notifications', 'notification preferences', 'cookie settings', 'email preferences', 'change username'],
    steps: [
      'Settings has four cards: "Profile settings", "Password & security", "Cookie settings" and "Delete account".',
      'Profile settings opens the Account page: profile fields, username, notification preferences (email, push and in-app per channel) and your quiz answers.',
      'Password & security changes the password. Delete account removes the account after confirmation.',
      'Cookie settings reopens the consent choice; it is also in the site footer.',
    ],
  },
  // ---- Dashboard ------------------------------------------------------------
  {
    id: 'dashboard-overview',
    title: 'Use your Dashboard overview',
    aliases: ['dashboard', 'overview', 'dashboard home', 'my workspace', 'startup info', 'edit focus', 'sharpen my recommendations', 'progress tracker', 'founder journey'],
    steps: [
      'The Dashboard overview opens with today: tasks due today, your routine, and one recommended next step worked out from your saved progress.',
      'The founder journey panel shows your current business outcome and a "Recommended next" action; Continue opens the tool that produces the missing evidence.',
      '"Edit focus" (Sharpen your recommendations) updates what you are building and for whom, your 30-day outcome, main blocker, weekly hours and runway. Recommendations, routine and missions follow these answers.',
      '"Your startup info" holds the startup profile (name, sector, stage, country, positioning, links); use Edit profile to change it. Adding a sector and country improves the founder suggestions under "Connect, Share & Grow".',
    ],
    card: { kind: 'tool', id: 'overview', title: 'Overview', reason: 'See today and your recommended next step.' },
  },
  {
    id: 'tasks',
    title: 'Plan and complete your tasks',
    aliases: ['tasks', 'task list', 'todo', 'to do', 'add a task', 'reschedule a task', 'overdue tasks', 'backlog', 'today s plan', 'daily tasks'],
    steps: [
      'Tasks has four views: Today, Upcoming, Backlog and History.',
      '"Today\'s plan" holds up to three recommended actions ordered by impact and urgency. Each shows "Why now" and can be marked complete or opened in its workspace; its menu can Snooze until tomorrow, Replace task or mark it Not relevant.',
      '"Your tasks" are the ones you create: "Add task" asks for a title, optional details, a date, a priority (Low, Medium, High) and minutes. Edit, Reschedule, Move up or down, or Delete from the task\'s menu.',
      'Overdue work waits under "Needs a decision": complete, edit or reschedule it. It never uses up today\'s recommendations.',
      'When today\'s essential work is done you can stop, or choose "Keep going" for one more useful action.',
    ],
    card: { kind: 'tool', id: 'tasks', title: 'Tasks', reason: 'Plan and finish today\'s work.' },
  },
  {
    id: 'routine',
    title: 'Set up a daily or monthly routine',
    aliases: ['routine', 'daily routine', 'habit', 'habits', 'monthly priorities', 'routine reminder', 'recurring task', 'weekly mission'],
    steps: [
      'Open Routine in the Dashboard and choose Daily (repeats every day) or Monthly (priorities for this month).',
      'Type what you want to keep doing in "What do you want to keep doing?" and add it. Start with one small action you can do every day.',
      'Each routine\'s menu lets you Edit its name and frequency, Move it up or down, Pause it or Delete it.',
      'The bell button opens "Routine reminder": turn on "Remind me" and pick a time. It uses your existing notification channels and can be turned off at any time.',
    ],
    card: { kind: 'tool', id: 'routine', title: 'Routine', reason: 'Set the few things you repeat.' },
  },
  {
    id: 'my-files',
    title: 'Upload and preview documents in My Files',
    aliases: ['my files', 'files', 'upload a document', 'upload a file', 'documents', 'file storage', 'storage limit', 'icp draft file'],
    steps: [
      'Open My Files in the Dashboard. Use "Upload files" or drag in PDF, Word, TXT or Markdown documents, up to 10MB each.',
      'Your ICP Draft appears there automatically once ICP Builder creates it.',
      'Click a file to preview it; its menu lets you Rename or Delete it.',
      '"Storage used" shows how much of your plan\'s storage is left; an upload that would go over it is refused.',
    ],
    card: { kind: 'tool', id: 'files', title: 'My Files', reason: 'Keep your founder documents in one place.' },
  },
  {
    id: 'referrals',
    title: 'Invite founders with your referral link',
    aliases: ['referral', 'referrals', 'referral link', 'refer a friend', 'invite friends', 'invite a founder', 'referral rewards', 'referral program'],
    steps: [
      'Open Referrals in the Dashboard. "Your referral link" is generated for you; copy it or use Share.',
      'Every 3 new accounts created through your link unlock a reward: extra credits or a plan upgrade.',
      'Rewards apply automatically, with nothing to claim. "Rewards earned" logs each one and "Attributed accounts" lists the people who signed up through your link.',
    ],
    card: { kind: 'tool', id: 'referrals', title: 'Referrals', reason: 'Share your link and track rewards.' },
  },
  {
    id: 'messages',
    title: 'Send and manage direct messages',
    aliases: ['messages', 'inbox', 'direct message', 'dm', 'message requests', 'send a message', 'block a user', 'report a message'],
    steps: [
      'Messages holds your direct conversations, in Chats and Archived, with search.',
      'A first message to someone new arrives as a request: they Accept to reply or Refuse to hide it. Until they accept you can send one introduction.',
      'Your first message to a mentor is free; each later message to a mentor costs 3 credits.',
      'In a conversation you can pin, mute, archive or hide it, block the user or report a message. Sent messages can be edited for 15 minutes, and you can attach files and voice notes.',
    ],
    card: { kind: 'tool', id: 'messages', title: 'Messages', reason: 'Open your conversations.' },
  },
  // ---- BizMap and Network -----------------------------------------------------
  {
    id: 'directories',
    title: 'Find launch directories to submit your startup to',
    aliases: ['directories', 'directory', 'directory visits', 'launch directories', 'submit my startup', 'list my startup', 'where to launch', 'launch platforms', 'product hunt alternatives', 'startup directories'],
    steps: [
      'Open Directories in BizMap: a curated list of 30+ launch platforms, communities, aggregators and review sites.',
      'Search by platform, category or use case, filter the list, or use "Show recommendations" to see the ones that fit your GTM play.',
      '"Visit" opens a platform. Visits are counted monthly: 3 on the free plan, 10 on Starter, 15 on Rising, unlimited on Pro.',
      'Mark each platform Visited, Submitted, Live or Skipped; the progress is saved to your GTM workspace.',
    ],
    card: { kind: 'tool', id: 'directories', title: 'Directories', reason: 'Pick where to submit your launch.' },
  },
  {
    id: 'find-cofounder',
    title: 'Find a co-founder',
    aliases: ['co founder', 'cofounder', 'find a cofounder', 'find a co founder', 'technical cofounder', 'business partner', 'co founder post', 'find a partner'],
    steps: [
      'Open Find a Co-Founder in Network. Browse founder posts, search by project, role, industry or location, or filter by role (Technical, Business, Marketing, Design, Finance).',
      'Open "Full post" to read about the project and who they need, then Connect (a connection request) or message the founder directly.',
      'To be found yourself, click "Post Here" and fill in Project Name, Project Description, Industry, Location / Remote, Current Stage and the roles you are looking for. Time commitment and equity range are optional.',
      'Publishing a co-founder post is free on every plan. Edit or delete your post from its card.',
    ],
    card: { kind: 'tool', id: 'find_a_co_founder', title: 'Find a Co-Founder', reason: 'Browse posts or publish your own.' },
  },
  {
    id: 'find-your-angel',
    title: 'Browse angel investors in Find your Angel',
    aliases: ['find your angel', 'angel investors', 'angel investor', 'angels', 'business angels', 'find angels'],
    steps: [
      'Find your Angel in Network lists angel investor profiles: the sectors and investment stages they declare, their firm, and contact links (email, LinkedIn, website).',
      'Full access is part of the Pro plan: search by name or keyword, filters by investment stage and sector, sorting, and every profile. On other plans the page shows a locked preview with an upgrade prompt.',
      'Open "Visit profile" to read an angel\'s focus, then reach out through the links on the profile.',
    ],
    card: { kind: 'tool', id: 'find_your_angel', title: 'Find your Angel', reason: 'Browse angel investors by sector and stage.' },
  },
  // ---- Insighta ---------------------------------------------------------------
  {
    id: 'vc-search',
    title: 'Build a VC target list in VC Search',
    aliases: ['vc search', 'vcs', 'vc firms', 'venture capital', 'venture capitalists', 'find vcs', 'vc list', 'vc database'],
    steps: [
      'Open VC Search in Insighta. Browsing the list is free on every plan.',
      'Search by name, firm or thesis, and use "Show Filters" for Investment Stage, Industry, Geographic Focus and Ticket Size.',
      'Each card shows stage, sector, ticket and geography. "View Profile" opens the full profile with contact details and how to apply.',
      'Full profile views are counted monthly: none on the free plan, 5 on Starter, 10 on Rising, unlimited on Pro.',
    ],
    card: { kind: 'tool', id: 'vc_search', title: 'VC Search', reason: 'Filter VCs by stage, sector and ticket.' },
  },
  {
    id: 'pitch-deck-analyzer',
    title: 'Get your pitch deck scored in Pitch Deck Analyzer',
    aliases: ['pitch deck', 'pitch deck analyzer', 'deck review', 'deck feedback', 'score my deck', 'review my deck', 'investor deck'],
    steps: [
      'Open Pitch Deck Analyzer in Insighta and upload the deck as a PDF, up to 20MB. Export it from Keynote, PowerPoint or Google Slides first.',
      'Optionally review "Saved founder evidence": claims from your PMF, MVP, GTM and traction outcomes, used only to flag missing or conflicting claims. Edit or remove any before the analysis.',
      'The analysis scores six dimensions (story, market, traction, model, team, readiness), reads the actual slides including charts and layout, and returns per-slide findings with a prioritised fix list.',
      'Your first analysis is free; later analyses cost 10 credits each. Results are saved to your account.',
    ],
    card: { kind: 'tool', id: 'pitch_deck_analyzer', title: 'Pitch Deck Analyzer', reason: 'Score the deck and get per-slide fixes.' },
  },
  {
    id: 'insighta-test',
    title: 'Check your fundraising readiness with Insighta Test',
    aliases: ['insighta test', 'fundraising readiness', 'investor readiness', 'readiness score', 'readiness assessment', 'ready to raise'],
    steps: [
      'Open Insighta Test in Insighta. Choose your startup stage and founder experience, then Continue.',
      'Add business context (industry, business model, primary market, funding needed and a one-sentence pitch), then "Start assessment".',
      'Answer the questions and click "Get My Readiness Score". It is free.',
      'You get a score calibrated to your stage, your strongest signals, the highest-impact gaps with prioritised actions, and a routed next action such as "Find My Investors".',
    ],
    card: { kind: 'tool', id: 'insighta_test', title: 'Insighta Test', reason: 'See what to fix before you raise.' },
  },
  // ---- Community, Content and Bonus ------------------------------------------
  {
    id: 'rooms',
    title: 'Ask for feedback and share progress in Rooms',
    aliases: ['rooms', 'community rooms', 'community', 'forum', 'ask the community', 'post a question', 'community feedback', 'follow rooms'],
    steps: [
      'Rooms, in Community, are conversations between founders by stage and skill: ask for feedback, share wins and test ideas.',
      '"Browse rooms" and follow the ones that fit your stage and the skill you need. Following shows new posts from rooms you follow, All rooms shows everything, and saved posts stay private to you.',
      '"Start a post": choose what kind of post it is and the room, optionally link a project, then add a title and enough detail that someone outside your head can help. Posts are visible to signed-in members and on your public profile.',
      'Better replies come from one specific question, the link, screenshot or numbers people need, and replying to every answer.',
    ],
    card: { kind: 'tool', id: 'rooms', title: 'Rooms', reason: 'Ask founders who are a step ahead.' },
  },
  {
    id: 'newspaper-podcast',
    title: 'Read the Newspaper and watch the Podcast',
    aliases: ['newspaper', 'articles', 'stories', 'founder stories', 'podcast', 'founders unleashed', 'episodes', 'watch an episode'],
    steps: [
      'The Newspaper has articles and founder stories. Search by keyword, topic or hashtag, or pick a topic such as Startup Lessons, Startup Life or Growth Hacking.',
      'The Podcast, Founders Unleashed, has conversations with founders. Filter episodes by topic or search, and tap an episode to watch it on the page; "Watch on YouTube" opens it there.',
      'Articles and episodes are published by the Creatives Takeover team; founders read and watch them.',
    ],
    card: { kind: 'browse', id: 'newspaper', title: 'Read the Newspaper', reason: 'Founder stories and startup lessons.' },
  },
  {
    id: 'accelerator-hunt',
    title: 'Find accelerators to apply to in Accelerator Hunt',
    aliases: ['accelerator hunt', 'accelerator', 'accelerators', 'incubator', 'incubators', 'accelerator programs', 'apply to an accelerator'],
    steps: [
      'Open Accelerator Hunt. Browsing accelerators is free on every plan.',
      'Search, and filter by Stage, Sector, Geography, Format and Equity.',
      'Open an accelerator\'s profile for its details and how to apply. Full profile views are counted monthly: none on the free plan, 5 on Starter, 10 on Rising, unlimited on Pro.',
    ],
    card: { kind: 'tool', id: 'accelerator_hunt', title: 'Accelerator Hunt', reason: 'Shortlist accelerators that fit your stage.' },
  },
  {
    id: 'tech-stack',
    title: 'Plan your tools and monthly budget in Tech Stack Builder',
    aliases: ['tech stack', 'tech stack builder', 'technology stack', 'software budget', 'tools budget', 'which tools should i use', 'stack cost'],
    steps: [
      'Open Tech Stack Builder. Pick one product per category and set your monthly budget.',
      'Generate the plan. The first build is free; later builds cost 4 credits, and you confirm before any credits are taken.',
      'The report shows estimated monthly and annual fixed costs, variable-price tools to watch, lower-entry options worth comparing, a strategy plan with recommendations, and an integration guide for connecting the tools.',
      '"Save this report" to reopen it later from Saved Reports without rebuilding.',
    ],
    card: { kind: 'tool', id: 'tech_stack', title: 'Tech Stack Builder', reason: 'Choose tools and see what they cost.' },
  },
  {
    id: 'startup-pedia',
    title: 'Look up startup terms in Startup Pedia',
    aliases: ['startup pedia', 'startup glossary', 'startup dictionary', 'founder glossary', 'startup terms'],
    steps: [
      'Startup Pedia is the plain-language reference: the terms and short guides founders need (CAC, MVP, PMF and more).',
      'Search terms and guides, or filter by topic and by who the entry is for.',
      '"Startup Shortcuts" lists 30 terms every founder should know, a good place to start.',
      'You can also ask Pulse what a term means; it answers from the Startup Pedia entry.',
    ],
    card: { kind: 'tool', id: 'startup_pedia', title: 'Startup Pedia', reason: 'Clear answers to startup terms.' },
  },
];

/**
 * Sidebar areas that intentionally have no guide of their own, with the reason.
 * The coverage test fails when a sidebar tool has neither a guide card nor an
 * entry here, so a new tool cannot ship without Pulse knowing how it works.
 */
export const PULSE_GUIDE_EXCLUSIONS: Readonly<Record<string, string>> = {
  find_a_mentor: 'covered by the book-mentor guide (browse card: mentorship)',
  marketplace: 'covered by the marketplace-contact guide (browse card: marketplace)',
  podcast: 'covered by the newspaper-podcast guide',
  my_bookings: 'mentor accounts; covered by the become-mentor-provider guide',
  enquiries: 'provider accounts; covered by the become-mentor-provider guide',
  matches: 'investor accounts; not a founder workspace tool',
  analytics: 'account analytics page; navigation only',
};

const STOP = new Set(['how', 'do', 'does', 'can', 'i', 'to', 'the', 'a', 'an', 'my', 'me', 'our', 'your', 'in', 'on', 'for', 'with', 'what', 'where', 'is', 'are', 'it', 'this', 'that', 'use', 'using', 'get', 'and', 'or', 'of', 'please', 'help', 'want', 'need', 'page', 'here']);
const normalize = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = (value: string) => [...new Set(normalize(value).split(/\s+/).filter(token => token.length > 1 && !STOP.has(token)))];
const includesPhrase = (haystack: string, phrase: string) => haystack === phrase || haystack.includes(` ${phrase} `) || haystack.startsWith(`${phrase} `) || haystack.endsWith(` ${phrase}`);

/**
 * A how-to or "where do I" request, as opposed to a strategy or evidence question.
 * "How should we…" asks for judgement, not steps: it is advice, never a guide
 * (2026-12-20 a persona question was answered as an ICP Builder walkthrough).
 */
export function asksHowTo(message: string): boolean {
  if (/\bhow should (?:i|we)\b/i.test(message) && !/\b(set up|cancel|upgrade|downgrade|walk me through|step[- ]by[- ]step)\b/i.test(message)) return false;
  return /\b(how (?:do|can|to|does) (?:i|we|you|one)?|how (?:do|does) .* work|where (?:do|can|is|are) (?:i|we|the|my)|walk me through|show me how|step[- ]by[- ]step|what are the steps|guide me|get started with|set up|cancel|upgrade|downgrade|become a|apply (?:as|to be))\b/i.test(message);
}

function scoreGuide(guide: PulseGuide, query: string): number {
  const phrase = normalize(query);
  const queryTokens = tokens(query);
  if (!queryTokens.length) return 0;
  const title = normalize(guide.title);
  const aliases = guide.aliases.map(normalize);
  const body = normalize(guide.steps.join(' '));
  let score = includesPhrase(title, phrase) ? 120 : 0;
  for (const alias of aliases) {
    if (alias === phrase) score += 140;
    else if (includesPhrase(phrase, alias)) score += 60;
  }
  for (const token of queryTokens) {
    if (title.split(' ').includes(token)) score += 24;
    if (aliases.some(alias => alias.split(' ').includes(token))) score += 20;
    if (body.includes(token)) score += 2;
  }
  return score;
}

/**
 * The one guide that answers this message, or null. A how-to phrasing lowers
 * the bar; a plain mention of the task needs a strong match so strategy
 * questions that happen to name a tool are not answered with a tutorial.
 */
export function findPulseGuide(message: string): PulseGuide | null {
  if (!asksHowTo(message) && DRAFTING.test(message)) return null;
  const ranked = PULSE_GUIDES.map(guide => ({ guide, score: scoreGuide(guide, message) }))
    .sort((a, b) => b.score - a.score || a.guide.id.localeCompare(b.guide.id));
  const best = ranked[0];
  if (!best || best.score <= 0) return null;
  const threshold = asksHowTo(message) ? 40 : 100;
  return best.score >= threshold ? best.guide : null;
}

/** Work the founder wants done (a slide, an email, a summary), not a how-to. */
const DRAFTING = /^\s*(?:please\s+)?(?:write|draft|rewrite|edit|improve|summari[sz]e|translate|create|generate|give me)\b/i;

// The guide for an open tool whose card id is not the capability id.
const PAGE_GUIDE_IDS: Readonly<Record<string, string>> = { find_a_mentor: 'book-mentor', marketplace: 'marketplace-contact', podcast: 'newspaper-podcast' };

/** The guide for the tool open in the widget (a workspace capability id), or null. */
export function pulseGuideForCapability(capabilityId: string): PulseGuide | null {
  const explicit = PAGE_GUIDE_IDS[capabilityId];
  if (explicit) return PULSE_GUIDES.find(guide => guide.id === explicit) ?? null;
  // A tool with several guides (GTM Strategist, Demo Studio) prefers the one named after it.
  const own = PULSE_GUIDES.find(guide => guide.id === capabilityId.replace(/_/g, '-') && guide.card?.id === capabilityId);
  return own ?? PULSE_GUIDES.find(guide => guide.card?.id === capabilityId) ?? null;
}

/**
 * A question about the open screen rather than a named task: "how does this
 * work?", "what do I do here?", "help", "what's left before I can publish?".
 */
export function refersToOpenPage(message: string): boolean {
  const text = message.trim();
  if (!text) return false;
  if (text.split(/\s+/).length <= 3 && !/\b(?:raise|pivot|price|pricing|hire)\b/i.test(text)) return true;
  return /\b(?:this|here|page|screen)\b|what'?s left|left to do|before i can|where do i (?:start|begin)|what (?:do|should|can) i do\b/i.test(text);
}

/** The guide as evidence for the answer prompt: title and steps, nothing else. */
export function guideEvidence(guide: PulseGuide): { id: string; title: string; steps: string[] } {
  return { id: guide.id, title: guide.title, steps: guide.steps };
}

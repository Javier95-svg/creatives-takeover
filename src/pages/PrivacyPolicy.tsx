import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import HomeWallpaper from "@/components/wallpapers/HomeWallpaper";
import { openCookieSettings } from "@/lib/consent";

// Each row names a company that processes personal data or user content for us.
// Keep it to providers the code actually calls (edge-function secrets and
// src/lib/analytics.ts); verified 2026-12-16.
const SERVICE_PROVIDERS: Array<{ name: string; role: string }> = [
  { name: "Supabase", role: "Database, sign-in and file storage for the platform." },
  { name: "Vercel", role: "Hosts the website; Web Analytics only if you accept analytics." },
  { name: "Stripe", role: "Payments and subscriptions. Card details go to Stripe, not to us." },
  { name: "Resend", role: "Sends our emails: sign-in links, notices, confirmations and reminders." },
  { name: "PostHog", role: "Visit counting (cookieless) and, if you accept, product analytics and session recordings." },
  { name: "Amplitude", role: "Product analytics, only if you accept analytics." },
  { name: "Cloudflare", role: "Routes our analytics traffic and checks waitlist forms for bots." },
  { name: "Google", role: "Gemini AI models for our AI features; Google Calendar and Meet for Discovery Calls." },
  { name: "Lovable AI gateway, Groq, OpenAI and Anthropic", role: "AI models that generate results in our AI features; OpenAI also powers audio features." },
  { name: "Tavily, Exa and Perplexity", role: "Web search for research features. They receive the search queries, not your account details." },
  { name: "Hunter", role: "Finds one named business contact when a founder asks for it in GTM Strategist (off unless enabled)." },
  { name: "Typeform and Cal.com", role: "The short questionnaire and calendar used when a program books a call with us." },
];

// Names and lifetimes checked in src/lib/consent.ts, src/lib/analytics.ts,
// src/lib/publicListPrefetch.ts and the Supabase client on 2026-12-16.
const BROWSER_STORAGE: Array<{ name: string; provider: string; purpose: string; lasts: string }> = [
  { name: "sb-…-auth-token", provider: "Supabase", purpose: "Essential: keeps you signed in", lasts: "Until you sign out" },
  { name: "ct_cookie_consent_v1", provider: "Creatives Takeover", purpose: "Essential: remembers your cookie choice", lasts: "12 months" },
  { name: "theme-preference", provider: "Creatives Takeover", purpose: "Functional: light or dark mode", lasts: "Until you clear it" },
  { name: "ct_account_context_v1:…", provider: "Creatives Takeover", purpose: "Functional: opens your workspace faster", lasts: "Until you sign out" },
  { name: "ct-public-list:…", provider: "Creatives Takeover", purpose: "Functional: shows Newspaper and Podcast lists at once", lasts: "Up to 14 days" },
  { name: "ph_…", provider: "PostHog", purpose: "Analytics, only if you accept", lasts: "Removed when you reject" },
  { name: "AMP_…", provider: "Amplitude", purpose: "Analytics, only if you accept", lasts: "Up to 12 months" },
  { name: "ct_first_touch_v1", provider: "Creatives Takeover", purpose: "Analytics: how you first found us, only if you accept", lasts: "Removed when you reject" },
];

const PrivacyPolicy = () => {
  return (
    <>
      <Helmet>
        <title>Privacy Policy | Creatives Takeover</title>
        <meta
          name="description"
          content="How Creatives Takeover Ltd collects, uses, shares, stores and protects personal data, which providers help us, which cookies we use and how to exercise your rights."
        />
        <link rel="canonical" href="/privacy-policy" />
      </Helmet>
      <HomeWallpaper />
      <div className="relative min-h-screen">
        <Navigation />
        <main className="container mx-auto px-6 py-24">
          <header className="mb-16 text-center">
            <h1 className="text-4xl md:text-6xl font-bold gradient-text creatives-font leading-tight pb-2 overflow-visible mb-6">
              Privacy Policy
            </h1>
            <p className="text-sm text-muted-foreground">Last updated: December 16, 2026</p>
            <p className="mt-4 text-sm text-muted-foreground">
              Looking for the short version and your controls?{" "}
              <Link to="/data-privacy" className="text-primary underline-offset-4 hover:underline">Data privacy at a glance</Link>
            </p>
          </header>

          <div className="max-w-4xl mx-auto space-y-8">
            <section id="information-we-collect" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">1. Information We Collect</h2>
              <div className="space-y-6 text-foreground/90">
                <div>
                  <h3 className="text-lg font-medium text-primary mb-3">1.1 Information you give us</h3>
                  <ul className="list-disc list-inside space-y-2 pl-4">
                    <li><strong>Account details:</strong> name, username, email address, password, profile photo, and any bio or links you add.</li>
                    <li><strong>Founder and startup details:</strong> idea descriptions, startup stage, target customer, validation notes, goals, and other information you enter while building.</li>
                    <li><strong>Workspace content:</strong> prompts, AI chats, saved results, planning notes, uploaded files, waitlist drafts, MVP scope, go-to-market plans, and related materials.</li>
                    <li><strong>Community and messaging data:</strong> posts, comments, reactions, direct messages, mentor conversations, booking requests, and co-founder or investor matching activity.</li>
                    <li><strong>Payment and subscription details:</strong> billing contact details, subscription status, transaction records, and credit usage. Card details are processed by Stripe and are not stored by us.</li>
                    <li><strong>Support communications:</strong> emails, feedback, bug reports, and other messages you send to us.</li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-lg font-medium text-primary mb-3">1.2 Information we collect automatically</h3>
                  <ul className="list-disc list-inside space-y-2 pl-4">
                    <li><strong>Device and connection data:</strong> IP address, browser type, operating system, and approximate location derived from IP.</li>
                    <li><strong>Usage data:</strong> pages viewed, searches, clicks, session activity, referral source, and which features you use. Section 7 explains which of these need your consent.</li>
                    <li><strong>Diagnostic data:</strong> logs, error reports, performance signals, failed requests, and security events.</li>
                    <li><strong>Cookies and similar technologies:</strong> data used to keep you signed in, remember preferences, secure sessions, and understand product usage.</li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-lg font-medium text-primary mb-3">1.3 Information from third parties</h3>
                  <ul className="list-disc list-inside space-y-2 pl-4">
                    <li><strong>Sign-in providers:</strong> basic profile information if you sign in with an external account such as Google.</li>
                    <li><strong>Payment providers:</strong> payment confirmations, subscription status, and fraud-prevention signals from Stripe.</li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-lg font-medium text-primary mb-3">1.4 Google Calendar and Google Meet data</h3>
                  <p>For Discovery Calls, our dedicated platform organizer account uses Google Calendar to create and update company-owned calendar events. After a call, we may use Google Meet conference records to derive attendance information. We retain only the conference start and end time, participant count, maximum concurrent participants, qualifying overlap duration, verification result, and resolution source.</p>
                  <p className="mt-3">We do not retain Google Meet participant names, email addresses, Google user IDs, recordings, transcripts, or raw Meet API responses. Founders and mentors do not connect their personal Google accounts for this feature.</p>
                </div>

                <div>
                  <h3 className="text-lg font-medium text-primary mb-3">1.5 Customer research (GTM Strategist)</h3>
                  <p>When a founder asks GTM Strategist to find potential customers, we search the public web and read a few public pages of the companies found (for example their home, about and contact pages) to check them against the founder's criteria. We keep business information only: company name, website, location and size where published, short quotes from those pages, and contact routes the company publishes for enquiries, such as a contact page or a general address like info@. We may also note recent public news about a company (for example a hiring page or a launch announcement), with its link and date. Only if a founder asks for the right person to contact at one specific company do we look up one named business contact there (name, job title and work email) through a contact-data provider, verify that the address can receive email, and show where it was found; this lookup is off unless we have enabled it. We never email the companies or people found, and the founder decides whether to contact them. Results are visible only to the founder who ran the research; program staff see counts, never the companies or people. A company can ask to be excluded from all future research using the <Link to="/research-opt-out" className="text-primary hover:underline">research opt-out form</Link> or by writing to <a href="mailto:admin@creatives-takeover.com" className="text-primary hover:underline">admin@creatives-takeover.com</a>; we honour this for every founder on the platform and delete named contacts we hold at that company.</p>
                </div>

                <div id="programs" className="scroll-mt-24">
                  <h3 className="text-lg font-medium text-primary mb-3">1.6 Programs and cohorts</h3>
                  <p>Accelerators, incubators and universities can invite their founders to a cohort on Creatives Takeover. Joining is your choice: the invitation page lists exactly what is shared, and you join only after agreeing to it.</p>
                  <ul className="list-disc list-inside space-y-2 pl-4 mt-3">
                    <li><strong>Shared with the program and with our team:</strong> your name and email, your stage and completed tasks, counts of your assumptions, interviews, evidence, experiments and decisions, and your weekly check-ins.</li>
                    <li><strong>Not shared:</strong> your files and saved work, the details of your idea, and your messages.</li>
                  </ul>
                  <p className="mt-3">To stop sharing with a program, write to <a href="mailto:admin@creatives-takeover.com" className="text-primary hover:underline">admin@creatives-takeover.com</a> and we will remove you from its cohort.</p>
                </div>
              </div>
            </section>

            <section id="how-we-use" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">2. How We Use Your Information</h2>
              <div className="space-y-4 text-foreground/90">
                <p>We use personal information to operate, secure, and improve the platform, including to:</p>
                <ul className="list-disc list-inside space-y-2 pl-4">
                  <li>Create and manage accounts, profiles and Founder IDs.</li>
                  <li>Provide Pulse Workspace and its tools, save your progress and results, and show your progress back to you.</li>
                  <li>Enable community participation, direct messaging, mentor bookings, co-founder matching and investor discovery.</li>
                  <li>Share cohort progress with a program you chose to join (section 1.6).</li>
                  <li>Create and update company-owned Google Calendar events for confirmed Discovery Calls and derive attendance verification from Google Meet timing and participant-count metadata.</li>
                  <li>Process subscriptions, payments, credits, invoices, and refunds.</li>
                  <li>Send the emails described below.</li>
                  <li>Monitor abuse, enforce our Terms of Service, prevent fraud, and protect platform integrity.</li>
                  <li>Understand how the platform is used so we can improve reliability, onboarding and features.</li>
                  <li>Comply with legal obligations and respond to lawful requests.</li>
                </ul>
                <div id="emails" className="scroll-mt-24">
                  <h3 className="text-lg font-medium text-primary mb-3 mt-6">Emails we send</h3>
                  <ul className="list-disc list-inside space-y-2 pl-4">
                    <li><strong>Service emails:</strong> sign-in and password links, security alerts, booking confirmations, receipts, account notices and support replies. These are part of the service and are always sent.</li>
                    <li><strong>Tips and reminders:</strong> if you have an account, we may email you about Creatives Takeover itself, such as next steps in your workspace or a reminder after a quiet period. Every one of these emails has an unsubscribe link that stops them, or you can ask us at any time.</li>
                    <li>We do not sell or rent our email list.</li>
                  </ul>
                </div>
              </div>
            </section>

            <section id="legal-bases" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">3. Legal Bases for Processing</h2>
              <div className="space-y-4 text-foreground/90">
                <p>Where UK GDPR or EU GDPR applies, we rely on one or more of the following legal bases:</p>
                <ul className="list-disc list-inside space-y-3 pl-4">
                  <li><strong className="text-primary">Contract:</strong> to provide the services you request, maintain your account, process payments, and deliver platform functionality.</li>
                  <li><strong className="text-primary">Legitimate interests:</strong> to improve the product, secure the platform, prevent misuse, support users, and send account holders tips and reminders about Creatives Takeover (you can unsubscribe at any time).</li>
                  <li><strong className="text-primary">Consent:</strong> for analytics cookies and session recordings (section 7), and for sharing your progress with a program when you join its cohort. You can withdraw consent at any time.</li>
                  <li><strong className="text-primary">Legal obligation:</strong> where we must keep records, respond to valid legal requests, or satisfy regulatory obligations.</li>
                </ul>
              </div>
            </section>

            <section id="ai-and-workspace" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">4. AI, Workspace Content, and Your Startup Information</h2>
              <div className="space-y-4 text-foreground/90">
                <p>
                  Creatives Takeover helps founders and builders start and test projects. That
                  requires us to process the information you enter so the tools can work.
                </p>
                <ul className="list-disc list-inside space-y-2 pl-4">
                  <li>When you use an AI feature, we send the text needed for that request to the AI provider that generates the result (listed in section 6). We do not use your workspace content to train AI models of our own.</li>
                  <li>Your private workspace content is not made public unless you choose to share it through a public or community feature.</li>
                  <li>Community posts, public profile fields, mentor listings, and similar public-facing materials are visible to other users as part of the service.</li>
                  <li><strong>Founder ID:</strong> once you fill it in, your Founder ID is a public page at /@username and can appear in search engines such as Google. You can turn this off with &ldquo;Show my Founder ID in search engines&rdquo; when you edit your profile.</li>
                  <li>We do not sell your private startup materials or business ideas to third parties.</li>
                  <li>No online system can promise absolute security, so use reasonable judgment before sharing highly sensitive information you are not comfortable storing digitally.</li>
                </ul>
              </div>
            </section>

            <section id="sharing" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">5. When We Share Information</h2>
              <div className="space-y-6 text-foreground/90">
                <p className="font-medium">We do not sell personal information. We share data only in limited situations such as the following:</p>

                <div>
                  <h3 className="text-lg font-medium text-primary mb-3">5.1 Service providers</h3>
                  <p>We work with the companies listed in section 6. They process information on our behalf, only to provide their service to us, under contractual or legal safeguards appropriate to their role.</p>
                </div>

                <div>
                  <h3 className="text-lg font-medium text-primary mb-3">5.2 Public and social features</h3>
                  <ul className="list-disc list-inside space-y-2 pl-4">
                    <li>Profile details and your Founder ID can be seen by other users and, for Founder ID, by search engines unless you turn that off.</li>
                    <li>Community posts, comments, co-founder listings, and similar submissions may be visible within the relevant area of the platform.</li>
                    <li>Messages and bookings are shared with the intended recipient or participant as part of the service.</li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-lg font-medium text-primary mb-3">5.3 Programs you join</h3>
                  <p>If you join a program's cohort, the information listed in section 1.6 is shared with that program's staff.</p>
                </div>

                <div>
                  <h3 className="text-lg font-medium text-primary mb-3">5.4 Legal and safety reasons</h3>
                  <ul className="list-disc list-inside space-y-2 pl-4">
                    <li>To comply with law, court orders, or lawful requests from competent authorities.</li>
                    <li>To investigate suspected abuse, fraud, security incidents, or violations of our Terms.</li>
                    <li>To protect the rights, safety, and property of Creatives Takeover, our users, or others.</li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-lg font-medium text-primary mb-3">5.5 Business transfers</h3>
                  <p>If we are involved in a merger, acquisition, financing, reorganization, or sale of assets, relevant information may be transferred as part of that transaction, subject to applicable law.</p>
                </div>
              </div>
            </section>

            <section id="service-providers" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">6. Service Providers</h2>
              <div className="space-y-4 text-foreground/90">
                <p>These companies process personal data or content on our behalf. We update this list when it changes.</p>
                <dl className="divide-y divide-border/60 rounded-lg border border-border/60 md:hidden">
                  {SERVICE_PROVIDERS.map((provider) => (
                    <div key={provider.name} className="space-y-1 px-4 py-3 text-sm">
                      <dt className="font-semibold">{provider.name}</dt>
                      <dd className="text-foreground/85">{provider.role}</dd>
                    </div>
                  ))}
                </dl>
                <div className="hidden overflow-x-auto rounded-lg border border-border/60 md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/40 text-foreground">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-semibold">Provider</th>
                        <th scope="col" className="px-4 py-3 font-semibold">What they do for us</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {SERVICE_PROVIDERS.map((provider) => (
                        <tr key={provider.name}>
                          <td className="w-56 px-4 py-3 align-top font-medium">{provider.name}</td>
                          <td className="px-4 py-3 align-top text-foreground/85">{provider.role}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            <section id="cookies" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">7. Cookies and Similar Technologies</h2>
              <div className="space-y-4 text-foreground/90">
                <p>We use cookies and similar technologies (such as browser storage) to operate and improve the platform. Some always run because the service needs them; analytics that store anything in your browser only run if you allow them.</p>
                <h3 className="text-lg font-medium text-primary">Always on</h3>
                <ul className="list-disc list-inside space-y-2 pl-4">
                  <li><strong>Essential cookies:</strong> required for sign-in, session management, security, and core functionality.</li>
                  <li><strong>Functional cookies:</strong> used to remember preferences and improve usability.</li>
                  <li><strong>Anonymous visit counting:</strong> we count visits with PostHog in cookieless mode. Nothing is stored in your browser; PostHog's servers derive a daily-changing identifier from your IP address and browser details and do not keep your IP address. This tells us how many people visit, which pages, where they came from, the key steps of signing up (such as opening the signup form), and how quickly each page loads and responds (timings only, such as how long the page took to appear), without identifying you or linking your visits across days.</li>
                  <li><strong>Product usage records (signed-in accounts):</strong> when you are signed in, our own database records which sections and tools of the platform you open each day and the actions you take in them, such as saving a result, sending a message, booking a call, or publishing a post. We use this to run the service, show your progress, and understand which parts of the platform are useful, under our legitimate interests. It uses no cookies and is not shared with analytics providers.</li>
                </ul>
                <h3 className="text-lg font-medium text-primary">Only if you choose &ldquo;Accept All&rdquo;</h3>
                <ul className="list-disc list-inside space-y-2 pl-4">
                  <li><strong>Analytics cookies:</strong> PostHog and Amplitude store an identifier in your browser so your visits can be linked over time and, when you are signed in, to your account, and Vercel Web Analytics measures page visits and performance. We use this to understand journeys and fix usability problems, and we may record sessions for that purpose.</li>
                  <li><strong>Time spent in each section:</strong> when you are signed in, we measure how long you actively use each section and tool, so we can tell which parts of the platform are genuinely useful.</li>
                </ul>
                <p>If you choose &ldquo;Reject All&rdquo;, none of the optional items above run; the always-on items continue. You can change your choice at any time from <strong>Cookie settings</strong> in the site footer or in your account settings. We ask again when this policy changes in a way that affects your choice, and at least every 12 months.</p>
                <button
                  type="button"
                  onClick={openCookieSettings}
                  className="rounded-md border border-primary/40 px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/10"
                >
                  Change cookie settings
                </button>
                <h3 className="text-lg font-medium text-primary pt-2">What we store in your browser</h3>
                <dl className="divide-y divide-border/60 rounded-lg border border-border/60 md:hidden">
                  {BROWSER_STORAGE.map((item) => (
                    <div key={item.name} className="space-y-1 px-4 py-3 text-sm">
                      <dt className="break-all font-mono text-xs font-semibold">{item.name}</dt>
                      <dd className="text-foreground/85">{item.purpose}</dd>
                      <dd className="text-xs text-muted-foreground">{item.provider} · {item.lasts}</dd>
                    </div>
                  ))}
                </dl>
                <div className="hidden overflow-x-auto rounded-lg border border-border/60 md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/40 text-foreground">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-semibold">Name</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Set by</th>
                        <th scope="col" className="px-4 py-3 font-semibold">Purpose</th>
                        <th scope="col" className="px-4 py-3 font-semibold">How long</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {BROWSER_STORAGE.map((item) => (
                        <tr key={item.name}>
                          <td className="px-4 py-3 align-top font-mono text-xs whitespace-nowrap">{item.name}</td>
                          <td className="px-4 py-3 align-top whitespace-nowrap">{item.provider}</td>
                          <td className="px-4 py-3 align-top text-foreground/85">{item.purpose}</td>
                          <td className="px-4 py-3 align-top text-foreground/85">{item.lasts}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p>You can also manage cookies through your browser settings, but disabling essential cookies may reduce or break parts of the service.</p>
              </div>
            </section>

            <section id="google-api" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">8. Google API Services Data</h2>
              <div className="space-y-4 text-foreground/90">
                <p>Our use and transfer of information received from Google APIs complies with the <a className="text-primary underline underline-offset-4" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including its Limited Use requirements.</p>
                <ul className="list-disc list-inside space-y-2 pl-4">
                  <li>We use Google Calendar data only to create, update, and manage the company-owned calendar events required for Discovery Calls.</li>
                  <li>We use Google Meet data only to derive Discovery Call attendance verification and to resolve attendance-related support or disputes.</li>
                  <li>We do not use Google API data for advertising, sell it, or allow it to be used for advertising purposes.</li>
                  <li>We do not transfer Google API data to third parties except where necessary to operate the service, comply with law, or protect against security incidents, and then only under appropriate safeguards.</li>
                  <li>Access to Google API data is limited to authorized systems and personnel with a need to operate, secure, or support the Discovery Call workflow.</li>
                </ul>
                <p>The organizer may revoke Creatives Takeover&apos;s Google access through the Google Account security settings. Users may contact <strong className="text-primary">admin@creatives-takeover.com</strong> with questions about this processing.</p>
              </div>
            </section>

            <section id="security" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">9. Data Security</h2>
              <div className="space-y-4 text-foreground/90">
                <p>We use reasonable technical and organizational safeguards designed to protect personal information, including:</p>
                <ul className="list-disc list-inside space-y-2 pl-4">
                  <li>Encryption in transit.</li>
                  <li>Authentication and access controls, including database rules that limit each account to its own data.</li>
                  <li>Logging, monitoring, and abuse detection.</li>
                  <li>Backups, vendor management, and operational security practices.</li>
                  <li>Restricted internal access based on role and need.</li>
                </ul>
                <p>Even with these measures, no platform can guarantee absolute security.</p>
              </div>
            </section>

            <section id="retention" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">10. Data Retention</h2>
              <div className="space-y-4 text-foreground/90">
                <p>We retain information for as long as reasonably necessary to operate the service, comply with law, resolve disputes, and enforce our agreements.</p>
                <ul className="list-disc list-inside space-y-2 pl-4">
                  <li><strong>Deleting your account:</strong> you can delete your account at any time in <Link to="/settings/delete-account" className="text-primary hover:underline">Settings &rsaquo; Delete account</Link>. This cancels any paid subscription, removes your account data and the files you uploaded straight away, and we email you a confirmation. Copies in our database provider's backups expire on its backup cycle.</li>
                  <li><strong>Account and workspace data:</strong> kept while your account is active.</li>
                  <li><strong>Billing and tax records:</strong> kept by us and Stripe for the period required by accounting and tax rules, even after account deletion.</li>
                  <li><strong>Security and diagnostic logs:</strong> retained as needed for platform reliability, abuse prevention, and investigations.</li>
                  <li><strong>Discovery Call attendance evidence:</strong> derived timing and count metadata is retained with the booking record only as long as reasonably necessary for support, disputes, financial administration, and legal obligations.</li>
                  <li><strong>Public content:</strong> may remain visible until removed by you, by us, or as part of ordinary platform moderation.</li>
                  <li><strong>Customer research results:</strong> research runs and the companies found are deleted 12 months after they were last used; cached copies of company web pages after 90 days; all of it when the founder's account is deleted.</li>
                </ul>
              </div>
            </section>

            <section id="international-transfers" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">11. International Transfers</h2>
              <div className="space-y-4 text-foreground/90">
                <p>We are based in the United Kingdom. Our service providers (section 6) process data in the United Kingdom, the European Economic Area and the United States.</p>
                <p>Where data leaves the UK or EEA, we rely on appropriate safeguards, such as adequacy regulations, the UK International Data Transfer Addendum or the EU Standard Contractual Clauses included in our providers' data processing terms.</p>
              </div>
            </section>

            <section id="your-rights" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">12. Your Rights</h2>
              <div className="space-y-4 text-foreground/90">
                <p>Creatives Takeover Ltd is the controller of the personal information described in this policy.</p>
                <p>Depending on where you live, you may have rights such as the right to access, correct, delete, restrict, object to, or export certain personal information.</p>
                <p>You may also withdraw consent where processing depends on consent, at any time and as easily as you gave it; for analytics, use <strong>Cookie settings</strong>. Some rights are subject to legal exceptions.</p>
                <p>To make a request, email <strong className="text-primary">admin@creatives-takeover.com</strong> with the subject &ldquo;Privacy request&rdquo;. We may ask you to confirm your identity before acting on it.</p>
                <p>We respond within one month of receiving your request. If a request is complex, or you send several, we may extend this by up to two further months; if we do, we will tell you within the first month and explain why.</p>
                <p>You have the right to lodge a complaint with a data protection supervisory authority. In the UK this is the Information Commissioner&apos;s Office (<a className="text-primary underline underline-offset-4" href="https://ico.org.uk/make-a-complaint/" target="_blank" rel="noreferrer">ico.org.uk</a>). If you live in the EU or EEA, you can contact the supervisory authority in your country. We would appreciate the chance to address your concern first, so please consider contacting us before you do.</p>
              </div>
            </section>

            <section id="children" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">13. Children&apos;s Privacy</h2>
              <div className="space-y-4 text-foreground/90">
                <p>The platform is intended for adults and is not directed to children under 18.</p>
                <p>If you believe a child has provided personal information to us, contact us and we will review the matter and take appropriate action.</p>
              </div>
            </section>

            <section id="third-party-services" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">14. Third-Party Services</h2>
              <div className="space-y-4 text-foreground/90">
                <p>Our services link to third-party tools and websites, such as external resources, investor or program websites, and booking pages.</p>
                <p>Those third parties operate under their own terms and privacy notices. We are not responsible for their independent practices.</p>
              </div>
            </section>

            <section id="changes" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">15. Changes to This Privacy Policy</h2>
              <div className="space-y-4 text-foreground/90">
                <p>We update this Privacy Policy when the platform, our providers, the law or our practices change. The date at the top shows the current version.</p>
                <p>When changes are material, we will tell you by email or with a notice in the product before they take effect. Earlier versions are available on request.</p>
              </div>
            </section>

            <section id="contact" className="glass-card hover-lift scroll-mt-24">
              <h2 className="text-2xl font-semibold gradient-text mb-6">16. Contact Information</h2>
              <div className="space-y-4 text-foreground/90">
                <p>If you have questions about this Privacy Policy or would like to exercise your privacy rights, contact us:</p>
                <div className="grid md:grid-cols-2 gap-6 mt-4">
                  <div className="space-y-3">
                    <h3 className="text-lg font-medium text-primary">Privacy requests and support</h3>
                    <p><strong>Email:</strong> <a href="mailto:admin@creatives-takeover.com" className="text-primary hover:underline">admin@creatives-takeover.com</a></p>
                    <p><strong>Contact form:</strong> <Link to="/contact" className="text-primary hover:underline">creatives-takeover.com/contact</Link></p>
                  </div>
                  <div className="space-y-3">
                    <h3 className="text-lg font-medium text-primary">Founder &amp; CEO</h3>
                    <p><strong>Email:</strong> <a href="mailto:javier@creatives-takeover.com" className="text-primary hover:underline">javier@creatives-takeover.com</a></p>
                  </div>
                </div>
                <div className="mt-6 space-y-3">
                  <h3 className="text-lg font-medium text-primary">Registered Office</h3>
                  <p>
                    Creatives Takeover Ltd<br />
                    Company No. 16741912<br />
                    71-75 Shelton Street<br />
                    Covent Garden<br />
                    London, WC2H 9JQ<br />
                    United Kingdom
                  </p>
                </div>
              </div>
            </section>

            <div className="glass-card bg-gradient-to-r from-primary/10 to-secondary/10 border-primary/20">
              <p className="text-sm text-foreground/80">
                <strong className="text-primary">Privacy note:</strong> founders trust us with early
                work. We keep private workspace content private by default, use it to deliver the
                service, and tell you plainly when something is shared.
              </p>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    </>
  );
};

export default PrivacyPolicy;

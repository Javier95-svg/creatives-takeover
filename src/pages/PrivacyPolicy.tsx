import { Link } from "react-router-dom";
import LegalLayout, { LegalSection } from "@/components/legal/LegalLayout";
import { BROWSER_STORAGE, SERVICE_PROVIDERS, STORAGE_KIND_LABEL } from "@/data/legal";

const CONTENTS = [
  { id: "information-we-collect", label: "Information we collect" },
  { id: "how-we-use", label: "How we use it" },
  { id: "legal-bases", label: "Legal bases" },
  { id: "ai-and-workspace", label: "AI and your workspace" },
  { id: "sharing", label: "When we share data" },
  { id: "service-providers", label: "Service providers" },
  { id: "cookies", label: "Cookies" },
  { id: "google-api", label: "Google API data" },
  { id: "security", label: "Security" },
  { id: "retention", label: "How long we keep data" },
  { id: "international-transfers", label: "International transfers" },
  { id: "your-rights", label: "Your rights" },
  { id: "children", label: "Children" },
  { id: "third-party-services", label: "Third-party services" },
  { id: "changes", label: "Changes to this policy" },
  { id: "contact", label: "Contact us" },
];

const tableShell = "hidden overflow-x-auto rounded-xl border border-border md:block";
const th = "px-4 py-3 text-left text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground";
const td = "px-4 py-3 align-top";

const PrivacyPolicy = () => {
  return (
    <LegalLayout
      path="/privacy-policy"
      title="Privacy Policy"
      lastUpdated="January 1, 2027"
      metaDescription="How Creatives Takeover Ltd collects, uses, shares, stores and protects personal data, which providers help us, which cookies we use and how to exercise your rights."
      lede={
        <>
          How we collect, use and protect your personal data, who helps us, and the rights you have. The short version
          and your controls are on <Link to="/data-privacy" className="text-primary underline underline-offset-4">Data Privacy</Link>.
        </>
      }
      contents={CONTENTS}
    >
      <LegalSection id="information-we-collect" number={1} title="Information we collect">
        <h3>1.1 What you give us</h3>
        <ul>
          <li><strong>Account details:</strong> name, username, email address, password, profile photo, and any bio or links you add.</li>
          <li><strong>Founder and startup details:</strong> idea descriptions, startup stage, target customer, validation notes, goals, and other information you enter while building.</li>
          <li><strong>Workspace content:</strong> prompts, AI chats, saved results, planning notes, uploaded files, waitlist drafts, MVP scope, go-to-market plans, and related materials.</li>
          <li><strong>Community and messaging data:</strong> posts, comments, reactions, direct messages, mentor conversations, booking requests, and co-founder or investor matching activity.</li>
          <li><strong>Payment and subscription details:</strong> billing contact details, subscription status, transaction records, and credit usage. Card details are processed by Stripe and are not stored by us.</li>
          <li><strong>Support communications:</strong> emails, feedback, bug reports, and other messages you send to us.</li>
        </ul>

        <h3>1.2 What we collect automatically</h3>
        <ul>
          <li><strong>Device and connection data:</strong> IP address, browser type, operating system, and approximate location derived from IP.</li>
          <li><strong>Demos made without an account:</strong> to allow one free demo per visitor, we keep a scrambled code made from your IP address for 30 days, not the address itself.</li>
          <li><strong>Usage data:</strong> pages viewed, searches, clicks, session activity, referral source, and which features you use. Section 7 explains which of these need your consent.</li>
          <li><strong>Diagnostic data:</strong> logs, error reports, performance signals, failed requests, and security events.</li>
          <li><strong>Cookies and similar technologies:</strong> data used to keep you signed in, remember preferences, secure sessions, and understand product usage.</li>
        </ul>

        <h3>1.3 What we get from others</h3>
        <ul>
          <li><strong>Sign-in providers:</strong> basic profile information if you sign in with an external account such as Google.</li>
          <li><strong>Payment providers:</strong> payment confirmations, subscription status, and fraud-prevention signals from Stripe.</li>
          <li><strong>Founders testing demand:</strong> if a founder sends you a personal link to a demo, we store the name they gave you, whether you opened and finished the demo, and any answer or reason you give. Other members cannot see it. The founder can remove your name at any time, and you can ask us to.</li>
        </ul>

        <h3>1.4 Google Calendar and Google Meet data</h3>
        <p>For Discovery Calls, our dedicated platform organizer account uses Google Calendar to create and update company-owned calendar events. After a call, we may use Google Meet conference records to derive attendance information. We retain only the conference start and end time, participant count, maximum concurrent participants, qualifying overlap duration, verification result, and resolution source.</p>
        <p>We do not retain Google Meet participant names, email addresses, Google user IDs, recordings, transcripts, or raw Meet API responses. Founders and mentors do not connect their personal Google accounts for this feature.</p>

        <h3>1.5 Customer research (GTM Strategist)</h3>
        <p>When a founder asks GTM Strategist to find potential customers, we search the public web, and for local businesses an open list (Overture Maps), and read a few public pages of the companies found (for example their home, about, team, legal and contact pages) to check them against the founder&apos;s criteria and to see who they name as the person to contact. For businesses in Norway, Czechia and the United Kingdom we may also read who runs them in the official company register.</p>
        <p>We keep business information: company name, website, location and size where published, short quotes from those pages, the name and job title of up to two people the company itself, or the official company register, names as its owner, director or team, and contact routes the company publishes for enquiries, such as a contact page or a general address like info@. We may also note recent public news about a company (for example a hiring page or a launch announcement), with its link and date.</p>
        <p>Only if a founder asks for the right person to contact at one specific company do we look up one named business contact there (name, job title and work email) through a contact-data provider, verify that the address can receive email, and show where it was found; this lookup is off unless we have enabled it.</p>
        <p>We never email the companies or people found, and the founder decides whether to contact them. Results are visible only to the founder who ran the research; program staff see counts, never the companies or people. A company can ask to be excluded from all future research using the <Link to="/research-opt-out">research opt-out form</Link> or by writing to <a href="mailto:admin@creatives-takeover.com">admin@creatives-takeover.com</a>; we honour this for every founder on the platform and delete named contacts we hold at that company.</p>

        <div id="programs" className="legal-section">
          <h3>1.6 Programs and cohorts</h3>
          <p>Accelerators, incubators and universities can invite their founders to a cohort on Creatives Takeover. Joining is your choice: the invitation page lists exactly what is shared, and you join only after agreeing to it.</p>
          <ul className="mt-3">
            <li><strong>Shared with the program and with our team:</strong> your name and email, your stage and completed tasks, counts of your assumptions, interviews, evidence, experiments and decisions, and your weekly check-ins.</li>
            <li><strong>Not shared:</strong> your files and saved work, the details of your idea, and your messages.</li>
          </ul>
          <p className="mt-3">To stop sharing with a program, write to <a href="mailto:admin@creatives-takeover.com">admin@creatives-takeover.com</a> and we will remove you from its cohort.</p>
        </div>

        <h3>1.7 Finding people to interview (PMF Lab)</h3>
        <p>When a founder asks PMF Lab for people to interview about a problem, we start from an open list of businesses (Overture Maps: business name, website, town and phone number) and read public pages: company websites that name their owner or team, and public comments on Hacker News. For businesses in Norway, Czechia and the United Kingdom we may also read who runs them in the official company register, usually by the company number printed on their website. We do not keep personal identity numbers, home addresses or birth dates. We do not collect from LinkedIn, Facebook, Reddit or other social networks, and we do not look for people by name on sensitive subjects (such as health or money trouble) or who appear to be under 18.</p>
        <p>For each person we keep a name or username, job title, company, place, a link to the public page, short quotes from it, the contact page or general address it publishes, and a score of how well they match. We do not collect personal email addresses or phone numbers. Our legal basis is legitimate interest: helping founders ask a few suitable people for a conversation.</p>
        <p>Only the founder who searched can see the people found. We never write to them; the founder does, from their own account, and the message we prepare says where the person was found and how to opt out. People who never replied are deleted after 90 days. Anyone can be left out of all future searches, and removed from past ones, with the <Link to="/research-opt-out">research opt-out form</Link> or by writing to <a href="mailto:admin@creatives-takeover.com">admin@creatives-takeover.com</a>.</p>
      </LegalSection>

      <LegalSection id="how-we-use" number={2} title="How we use your information">
        <p>We use personal information to run, secure and improve the platform, including to:</p>
        <ul>
          <li>Create and manage accounts, profiles and Founder IDs.</li>
          <li>Provide Pulse Workspace and its tools, save your progress and results, and show your progress back to you.</li>
          <li>Enable community participation, direct messaging, mentor bookings, co-founder matching and investor discovery.</li>
          <li>Share cohort progress with a program you chose to join (section 1.6).</li>
          <li>Create and update company-owned Google Calendar events for confirmed Discovery Calls and derive attendance verification from Google Meet timing and participant-count metadata.</li>
          <li>Process subscriptions, payments, credits, invoices, and refunds.</li>
          <li>Send the emails described below.</li>
          <li>Monitor abuse, enforce our Terms of Service, prevent fraud, and protect the platform.</li>
          <li>Understand how the platform is used so we can improve reliability, onboarding and features.</li>
          <li>Comply with legal obligations and respond to lawful requests.</li>
        </ul>
        <div id="emails" className="legal-section">
          <h3>Emails we send</h3>
          <ul>
            <li><strong>Service emails:</strong> sign-in and password links, security alerts, booking confirmations, receipts, account notices and support replies. These are part of the service and are always sent.</li>
            <li><strong>Tips and reminders:</strong> if you have an account, we may email you about Creatives Takeover itself, such as next steps in your workspace or a reminder after a quiet period. Every one of these emails has an unsubscribe link that stops them, or you can ask us at any time.</li>
            <li>We do not sell or rent our email list.</li>
          </ul>
        </div>
      </LegalSection>

      <LegalSection id="legal-bases" number={3} title="Legal bases for processing">
        <p>Where UK GDPR or EU GDPR applies, we rely on one or more of these legal bases:</p>
        <ul>
          <li><strong>Contract:</strong> to provide the services you request, maintain your account, process payments, and deliver platform functionality.</li>
          <li><strong>Legitimate interests:</strong> to improve the product, secure the platform, prevent misuse, support users, and send account holders tips and reminders about Creatives Takeover (you can unsubscribe at any time).</li>
          <li><strong>Consent:</strong> for analytics cookies and session recordings (section 7), and for sharing your progress with a program when you join its cohort. You can withdraw consent at any time.</li>
          <li><strong>Legal obligation:</strong> where we must keep records, respond to valid legal requests, or meet regulatory obligations.</li>
        </ul>
      </LegalSection>

      <LegalSection id="ai-and-workspace" number={4} title="AI, your workspace and your startup information">
        <p>Creatives Takeover helps founders and builders start and test projects. To do that, we process the information you enter so the tools can work.</p>
        <ul>
          <li>When you use an AI feature, we send the text needed for that request to the AI provider that generates the result (listed in section 6). We do not use your workspace content to train AI models of our own.</li>
          <li><strong>Customer interviews in PMF Lab:</strong> transcripts and notes you paste are read by AI models at Groq to find quotes, and are not sent to Google. Only you can open them, and you can delete a transcript or a whole conversation at any time. Program staff see counts, never what was said. Tell the person you interview that you keep notes and how you use them.</li>
          <li><strong>Interview recordings in PMF Lab:</strong> if you upload a recording, your browser prepares the sound and sends it to Groq, which writes down what was said. We do not store the recording. Groq then suggests who said which line. Only upload a recording when the other person agreed to it.</li>
          <li><strong>Interview times in PMF Lab:</strong> if someone books a time through a founder&rsquo;s link, we store the name and email they enter and show them to that founder. The booking, including the email, is deleted 90 days after the conversation. The name stays on the founder&rsquo;s interview list until the founder deletes it or closes their account.</li>
          <li>Your private workspace content is not made public unless you choose to share it through a public or community feature.</li>
          <li>Community posts, public profile fields, mentor listings, and similar public-facing materials are visible to other users as part of the service.</li>
          <li><strong>Founder ID:</strong> once you fill it in, your Founder ID is a public page at /@username and can appear in search engines such as Google. You can turn this off with &ldquo;Show my Founder ID in search engines&rdquo; when you edit your profile.</li>
          <li>We do not sell your private startup materials or business ideas to third parties.</li>
          <li>No online system can promise absolute security, so use your judgment before sharing highly sensitive information you are not comfortable storing online.</li>
        </ul>
      </LegalSection>

      <LegalSection id="sharing" number={5} title="When we share information">
        <p><strong>We do not sell personal information.</strong> We share data only in limited situations such as these:</p>
        <h3>5.1 Service providers</h3>
        <p>We work with the companies listed in section 6. They process information on our behalf, only to provide their service to us, under contractual or legal safeguards appropriate to their role.</p>
        <h3>5.2 Public and social features</h3>
        <ul>
          <li>Profile details and your Founder ID can be seen by other users and, for Founder ID, by search engines unless you turn that off.</li>
          <li>Community posts, comments, co-founder listings, and similar submissions may be visible within the relevant area of the platform.</li>
          <li>Messages and bookings are shared with the intended recipient or participant as part of the service.</li>
        </ul>
        <h3>5.3 Programs you join</h3>
        <p>If you join a program&apos;s cohort, the information listed in section 1.6 is shared with that program&apos;s staff.</p>
        <h3>5.4 Legal and safety reasons</h3>
        <ul>
          <li>To comply with law, court orders, or lawful requests from competent authorities.</li>
          <li>To investigate suspected abuse, fraud, security incidents, or violations of our Terms.</li>
          <li>To protect the rights, safety, and property of Creatives Takeover, our users, or others.</li>
        </ul>
        <h3>5.5 Business transfers</h3>
        <p>If we are involved in a merger, acquisition, financing, reorganization, or sale of assets, relevant information may be transferred as part of that transaction, subject to applicable law.</p>
      </LegalSection>

      <LegalSection id="service-providers" number={6} title="Service providers">
        <p>These companies process personal data or content on our behalf. We update this list when it changes.</p>
        <dl className="divide-y divide-border rounded-xl border border-border md:hidden">
          {SERVICE_PROVIDERS.map((provider) => (
            <div key={provider.name} className="space-y-1 px-4 py-3 text-sm leading-relaxed">
              <dt className="font-semibold text-foreground">{provider.name}</dt>
              <dd>{provider.role}</dd>
            </div>
          ))}
        </dl>
        <div className={tableShell}>
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th scope="col" className={th}>Provider</th>
                <th scope="col" className={th}>What they do for us</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {SERVICE_PROVIDERS.map((provider) => (
                <tr key={provider.name}>
                  <td className={`${td} w-52 font-semibold text-foreground`}>{provider.name}</td>
                  <td className={td}>{provider.role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </LegalSection>

      <LegalSection id="cookies" number={7} title="Cookies and similar technologies">
        <p>We use cookies and similar technologies (such as browser storage) to run and improve the platform. Some always run because the service needs them; analytics that store anything in your browser only run if you allow them.</p>
        <h3>Always on</h3>
        <ul>
          <li><strong>Essential cookies:</strong> required for sign-in, session management, security, and core functionality.</li>
          <li><strong>Functional cookies:</strong> used to remember preferences and improve usability.</li>
          <li><strong>Anonymous visit counting:</strong> we count visits with PostHog in cookieless mode. Nothing is stored in your browser; PostHog&apos;s servers derive a daily-changing identifier from your IP address and browser details and do not keep your IP address. This tells us how many people visit, which pages, where they came from, the key steps of signing up (such as opening the signup form), and how quickly each page loads and responds (timings only, such as how long the page took to appear), without identifying you or linking your visits across days.</li>
          <li><strong>Product usage records (signed-in accounts):</strong> when you are signed in, our own database records which sections and tools of the platform you open each day and the actions you take in them, such as saving a result, sending a message, booking a call, or publishing a post. We use this to run the service, show your progress, and understand which parts of the platform are useful, under our legitimate interests. It uses no cookies and is not shared with analytics providers.</li>
        </ul>
        <h3>Only if you allow analytics</h3>
        <ul>
          <li><strong>Analytics cookies:</strong> PostHog and Amplitude store an identifier in your browser so your visits can be linked over time and, when you are signed in, to your account, and Vercel Web Analytics measures page visits and performance. We use this to understand journeys and fix usability problems, and we may record sessions for that purpose.</li>
          <li><strong>Time spent in each section:</strong> when you are signed in, we measure how long you actively use each section and tool, so we can tell which parts of the platform are genuinely useful.</li>
        </ul>
        <p>If you choose &ldquo;Reject All&rdquo; in the cookie banner, or &ldquo;Reject analytics&rdquo; on the Cookie settings page, none of the optional items above run; the always-on items continue. You can change your choice at any time on the <Link to="/cookie-settings">Cookie settings</Link> page, linked in the site footer and in your account settings. We ask again when this policy changes in a way that affects your choice, and at least every 12 months.</p>
        <p>
          <Link
            to="/cookie-settings"
            className="!no-underline inline-flex min-h-[44px] items-center rounded-lg border border-border px-4 text-sm font-semibold !text-foreground transition-colors hover:bg-muted"
          >
            Change cookie settings
          </Link>
        </p>
        <h3>What we store in your browser</h3>
        <dl className="divide-y divide-border rounded-xl border border-border md:hidden">
          {BROWSER_STORAGE.map((item) => (
            <div key={item.name} className="space-y-1 px-4 py-3 text-sm leading-relaxed">
              <dt className="break-all font-mono text-xs font-semibold text-foreground">{item.name}</dt>
              <dd>{STORAGE_KIND_LABEL[item.kind]}: {item.purpose}</dd>
              <dd className="text-xs text-muted-foreground">{item.provider} · {item.lasts}</dd>
            </div>
          ))}
        </dl>
        <div className={tableShell}>
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th scope="col" className={th}>Name</th>
                <th scope="col" className={th}>Set by</th>
                <th scope="col" className={th}>Purpose</th>
                <th scope="col" className={th}>How long</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {BROWSER_STORAGE.map((item) => (
                <tr key={item.name}>
                  <td className={`${td} whitespace-nowrap font-mono text-xs font-semibold text-foreground`}>{item.name}</td>
                  <td className={`${td} whitespace-nowrap`}>{item.provider}</td>
                  <td className={td}>{STORAGE_KIND_LABEL[item.kind]}: {item.purpose}</td>
                  <td className={td}>{item.lasts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>You can also manage cookies in your browser settings, but turning off essential cookies may break parts of the service.</p>
      </LegalSection>

      <LegalSection id="google-api" number={8} title="Google API services data">
        <p>Our use and transfer of information received from Google APIs complies with the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including its Limited Use requirements.</p>
        <ul>
          <li>We use Google Calendar data only to create, update, and manage the company-owned calendar events required for Discovery Calls.</li>
          <li>We use Google Meet data only to derive Discovery Call attendance verification and to resolve attendance-related support or disputes.</li>
          <li>We do not use Google API data for advertising, sell it, or allow it to be used for advertising purposes.</li>
          <li>We do not transfer Google API data to third parties except where necessary to operate the service, comply with law, or protect against security incidents, and then only under appropriate safeguards.</li>
          <li>Access to Google API data is limited to authorized systems and personnel with a need to operate, secure, or support the Discovery Call workflow.</li>
        </ul>
        <p>The organizer may revoke Creatives Takeover&apos;s Google access through the Google Account security settings. Questions about this processing: <a href="mailto:admin@creatives-takeover.com">admin@creatives-takeover.com</a>.</p>
      </LegalSection>

      <LegalSection id="security" number={9} title="Data security">
        <p>We use reasonable technical and organizational safeguards to protect personal information, including:</p>
        <ul>
          <li>Encryption in transit.</li>
          <li>Authentication and access controls, including database rules that limit each account to its own data.</li>
          <li>Logging, monitoring, and abuse detection.</li>
          <li>Backups, vendor management, and operational security practices.</li>
          <li>Restricted internal access based on role and need.</li>
        </ul>
        <p>Even with these measures, no platform can guarantee absolute security.</p>
      </LegalSection>

      <LegalSection id="retention" number={10} title="How long we keep data">
        <p>We keep information for as long as reasonably necessary to run the service, comply with law, resolve disputes, and enforce our agreements.</p>
        <ul>
          <li><strong>Deleting your account:</strong> you can delete your account at any time in <Link to="/settings/delete-account">Settings &rsaquo; Delete account</Link>. This cancels any paid subscription, removes your account data and the files you uploaded straight away, and we email you a confirmation. Copies in our database provider&apos;s backups expire on its backup cycle.</li>
          <li><strong>Account and workspace data:</strong> kept while your account is active.</li>
          <li><strong>Billing and tax records:</strong> kept by us and Stripe for the period required by accounting and tax rules, even after account deletion.</li>
          <li><strong>Security and diagnostic logs:</strong> kept as needed for platform reliability, abuse prevention, and investigations.</li>
          <li><strong>Reports and account safety:</strong> a report includes a copy of the reported content and, for a message, up to two messages before and two after it. Closed reports are deleted after 12 months, and counts used for daily limits after 30 days. We keep a record of moderation decisions and their reasons, including after an account is deleted, to handle appeals and repeat abuse.</li>
          <li><strong>Discovery Call attendance evidence:</strong> derived timing and count metadata is kept with the booking record only as long as reasonably necessary for support, disputes, financial administration, and legal obligations.</li>
          <li><strong>Public content:</strong> may remain visible until removed by you, by us, or as part of ordinary platform moderation.</li>
          <li><strong>People on your PMF Lab interview list:</strong> people you never heard back from are deleted 90 days after the last change; transcripts and findings stay until you delete them or your account.</li>
          <li><strong>Customer research results:</strong> research runs and the companies found are deleted 12 months after they were last used; cached copies of company web pages after 90 days; all of it when the founder&apos;s account is deleted.</li>
        </ul>
      </LegalSection>

      <LegalSection id="international-transfers" number={11} title="International transfers">
        <p>We are based in the United Kingdom. Our service providers (section 6) process data in the United Kingdom, the European Economic Area and the United States.</p>
        <p>Where data leaves the UK or EEA, we rely on appropriate safeguards, such as adequacy regulations, the UK International Data Transfer Addendum or the EU Standard Contractual Clauses included in our providers&apos; data processing terms.</p>
      </LegalSection>

      <LegalSection id="your-rights" number={12} title="Your rights">
        <p>Creatives Takeover Ltd is the controller of the personal information described in this policy.</p>
        <p>Depending on where you live, you may have the right to access, correct, delete, restrict, object to, or export certain personal information.</p>
        <p>Where processing depends on consent, you can withdraw it at any time and as easily as you gave it; for analytics, use <Link to="/cookie-settings">Cookie settings</Link>. Some rights are subject to legal exceptions.</p>
        <p>To make a request, email <a href="mailto:admin@creatives-takeover.com?subject=Privacy%20request">admin@creatives-takeover.com</a> with the subject &ldquo;Privacy request&rdquo;. We may ask you to confirm your identity before acting on it.</p>
        <p>We respond within one month of receiving your request. If a request is complex, or you send several, we may extend this by up to two further months; if we do, we will tell you within the first month and explain why.</p>
        <p>You have the right to lodge a complaint with a data protection supervisory authority. In the UK this is the Information Commissioner&apos;s Office (<a href="https://ico.org.uk/make-a-complaint/" target="_blank" rel="noreferrer">ico.org.uk</a>). If you live in the EU or EEA, you can contact the supervisory authority in your country. We would appreciate the chance to address your concern first, so please consider contacting us before you do.</p>
      </LegalSection>

      <LegalSection id="children" number={13} title="Children's privacy">
        <p>The platform is intended for adults and is not directed to children under 18.</p>
        <p>If you believe a child has given us personal information, contact us and we will review the matter and take appropriate action.</p>
      </LegalSection>

      <LegalSection id="third-party-services" number={14} title="Third-party services">
        <p>Our services link to third-party tools and websites, such as external resources, investor or program websites, and booking pages.</p>
        <p>Those third parties operate under their own terms and privacy notices. We are not responsible for their independent practices.</p>
      </LegalSection>

      <LegalSection id="changes" number={15} title="Changes to this policy">
        <p>We update this Privacy Policy when the platform, our providers, the law or our practices change. The date at the top shows the current version.</p>
        <p>When changes are material, we will tell you by email or with a notice in the product before they take effect. Earlier versions are available on request.</p>
      </LegalSection>

      <LegalSection id="contact" number={16} title="Contact us">
        <p>Questions about this Privacy Policy, or a request about your data:</p>
        <dl className="grid gap-6 rounded-xl border border-border p-5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Privacy requests and support</dt>
            <dd className="mt-1"><a href="mailto:admin@creatives-takeover.com">admin@creatives-takeover.com</a></dd>
            <dd className="mt-1"><Link to="/contact">creatives-takeover.com/contact</Link></dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Founder &amp; CEO</dt>
            <dd className="mt-1"><a href="mailto:javier@creatives-takeover.com">javier@creatives-takeover.com</a></dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Registered office</dt>
            <dd className="mt-1 text-foreground">Creatives Takeover Ltd, Company No. 16741912, 71-75 Shelton Street, Covent Garden, London, WC2H 9JQ, United Kingdom</dd>
          </div>
        </dl>
        <p className="text-sm text-muted-foreground">Founders trust us with early work. We keep private workspace content private by default, use it to deliver the service, and tell you plainly when something is shared.</p>
      </LegalSection>
    </LegalLayout>
  );
};

export default PrivacyPolicy;

import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { ArrowRight, Cookie, Eye, Mail, MailX, ShieldOff, Trash2 } from "lucide-react";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import HomeWallpaper from "@/components/wallpapers/HomeWallpaper";
import { openCookieSettings } from "@/lib/consent";

/**
 * Data privacy at a glance. This page makes no claims of its own: every line
 * summarises a section of /privacy-policy and links to it, so the two pages
 * cannot drift apart again (they did until 2026-12-16).
 */

const POLICY = "/privacy-policy";

const SUMMARY: Array<{ title: string; text: string; anchor: string }> = [
  {
    title: "What we collect",
    text: "Your account details, the work you add to your workspace, community activity, payments, and basic usage and device data.",
    anchor: "information-we-collect",
  },
  {
    title: "Why we use it",
    text: "To run the platform and its AI tools, save your progress, connect you with people, take payments, keep the service secure, and send the emails you need.",
    anchor: "how-we-use",
  },
  {
    title: "AI features",
    text: "We send the text needed for each request to the AI provider that generates the result. We do not use your workspace content to train AI models of our own.",
    anchor: "ai-and-workspace",
  },
  {
    title: "Who helps us",
    text: "A named list of providers for hosting, payments, email, analytics, AI and search. We do not sell personal data.",
    anchor: "service-providers",
  },
  {
    title: "Programs you join",
    text: "If you join a program's cohort, it sees your stage, progress counts and weekly check-ins. Never your files, your idea or your messages.",
    anchor: "programs",
  },
  {
    title: "Cookies",
    text: "Sign-in and preferences always. Analytics that store anything in your browser only if you choose Accept All.",
    anchor: "cookies",
  },
  {
    title: "How long we keep it",
    text: "While your account is active. Deleting your account removes your data and files straight away; billing records stay as tax law requires.",
    anchor: "retention",
  },
  {
    title: "Your rights",
    text: "Access, correct, delete, restrict, object to or export your data. We reply within one month, and you can complain to the ICO.",
    anchor: "your-rights",
  },
];

const cardClass =
  "glass-card hover-lift flex h-full flex-col gap-3 text-left transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const ControlBody = ({ icon: Icon, title, text, action }: { icon: typeof Cookie; title: string; text: string; action: string }) => (
  <>
    <Icon className="h-6 w-6 text-primary" aria-hidden="true" />
    <h3 className="text-lg font-semibold text-foreground">{title}</h3>
    <p className="text-sm text-foreground/80">{text}</p>
    <span className="mt-auto inline-flex items-center gap-1 text-sm font-medium text-primary">
      {action}
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </span>
  </>
);

const DataPrivacy = () => {
  return (
    <>
      <Helmet>
        <title>Data Privacy | Creatives Takeover</title>
        <meta
          name="description"
          content="Your data at a glance: what Creatives Takeover collects and why, and the controls you have to change cookies, hide your Founder ID, unsubscribe, delete your account or make a privacy request."
        />
        <link rel="canonical" href="/data-privacy" />
      </Helmet>
      <HomeWallpaper />
      <div className="relative min-h-screen">
        <Navigation />
        <main className="container mx-auto px-6 py-24">
          <header className="mb-16 text-center">
            <h1 className="text-4xl md:text-6xl font-bold gradient-text creatives-font leading-tight pb-2 overflow-visible mb-6">
              Data Privacy
            </h1>
            <p className="mx-auto max-w-3xl text-base md:text-lg text-foreground/80">
              Your data at a glance, and the controls you have over it. The full details are in our{" "}
              <Link to={POLICY} className="text-primary underline-offset-4 hover:underline">Privacy Policy</Link>.
            </p>
            <p className="mt-4 text-sm text-muted-foreground">Last updated: December 16, 2026</p>
          </header>

          <div className="mx-auto max-w-5xl space-y-12">
            <section aria-labelledby="controls-heading">
              <h2 id="controls-heading" className="mb-6 text-2xl font-semibold gradient-text">Your controls</h2>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                <button type="button" onClick={openCookieSettings} className={cardClass}>
                  <ControlBody icon={Cookie} title="Cookie settings" text="Accept or reject analytics at any time. Essential cookies stay on." action="Change cookie settings" />
                </button>
                <Link to="/settings/delete-account" className={cardClass}>
                  <ControlBody icon={Trash2} title="Delete your account" text="Removes your account, workspace and files straight away and cancels any paid plan." action="Go to Delete account" />
                </Link>
                <Link to={`${POLICY}#ai-and-workspace`} className={cardClass}>
                  <ControlBody icon={Eye} title="Founder ID in search engines" text="Your Founder ID can appear in Google. Turn off “Show my Founder ID in search engines” when you edit your profile." action="How Founder ID is shared" />
                </Link>
                <Link to={`${POLICY}#emails`} className={cardClass}>
                  <ControlBody icon={MailX} title="Stop tips and reminders" text="Every tip or reminder email has an unsubscribe link. Account and security emails still arrive." action="About the emails we send" />
                </Link>
                <Link to="/research-opt-out" className={cardClass}>
                  <ControlBody icon={ShieldOff} title="Exclude your company from research" text="For companies: stop GTM Strategist from including you in any founder's customer research." action="Research opt-out form" />
                </Link>
                <a href="mailto:admin@creatives-takeover.com?subject=Privacy%20request" className={cardClass}>
                  <ControlBody icon={Mail} title="Make a privacy request" text="Ask for a copy of your data, a correction, an export or a deletion. Subject: “Privacy request”." action="Email admin@creatives-takeover.com" />
                </a>
              </div>
            </section>

            <section aria-labelledby="summary-heading" className="glass-card">
              <h2 id="summary-heading" className="mb-6 text-2xl font-semibold gradient-text">In short</h2>
              <dl className="divide-y divide-border/60">
                {SUMMARY.map((item) => (
                  <div key={item.anchor} className="grid gap-2 py-4 md:grid-cols-[14rem_1fr] md:gap-6">
                    <dt className="font-semibold text-primary">{item.title}</dt>
                    <dd className="text-foreground/90">
                      {item.text}{" "}
                      <Link to={`${POLICY}#${item.anchor}`} className="whitespace-nowrap text-primary underline-offset-4 hover:underline">
                        Read more
                      </Link>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="glass-card">
              <h2 className="mb-4 text-2xl font-semibold gradient-text">Who is responsible</h2>
              <p className="text-foreground/90">
                Creatives Takeover Ltd (Company No. 16741912), 71-75 Shelton Street, Covent Garden, London WC2H 9JQ,
                United Kingdom, is the controller of your personal data. Questions:{" "}
                <a className="text-primary underline-offset-4 hover:underline" href="mailto:admin@creatives-takeover.com">admin@creatives-takeover.com</a>.
              </p>
            </section>
          </div>
        </main>
        <Footer />
      </div>
    </>
  );
};

export default DataPrivacy;

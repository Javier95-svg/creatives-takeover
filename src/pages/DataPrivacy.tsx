import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Cookie, Eye, Mail, MailX, ShieldOff, Trash2 } from "lucide-react";
import LegalLayout, { LegalSection } from "@/components/legal/LegalLayout";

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
    text: "Sign-in and preferences always. Analytics that store anything in your browser only if you allow them.",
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

const CONTENTS = [
  { id: "controls", label: "Your controls" },
  { id: "in-short", label: "In short" },
  { id: "responsible", label: "Who is responsible" },
];

const cardClass =
  "group flex h-full flex-col gap-2 rounded-xl border border-border bg-card p-5 text-left !no-underline transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const ControlBody = ({ icon: Icon, title, text, action }: { icon: typeof Cookie; title: string; text: ReactNode; action: string }) => (
  <>
    <Icon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
    <span className="mt-1 text-base font-semibold text-foreground">{title}</span>
    <span className="text-sm leading-relaxed text-foreground/80">{text}</span>
    <span className="mt-auto inline-flex items-center gap-1 pt-2 text-sm font-medium text-primary">
      {action}
      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
    </span>
  </>
);

const DataPrivacy = () => {
  return (
    <LegalLayout
      path="/data-privacy"
      title="Data Privacy"
      lastUpdated="December 16, 2026"
      metaDescription="Your data at a glance: what Creatives Takeover collects and why, and the controls you have to change cookies, hide your Founder ID, unsubscribe, delete your account or make a privacy request."
      lede={
        <>
          Your data at a glance, and the controls you have over it. The full details are in our{" "}
          <Link to={POLICY} className="text-primary underline underline-offset-4">Privacy Policy</Link>.
        </>
      }
      contents={CONTENTS}
    >
      <LegalSection id="controls" number={1} title="Your controls">
        <div className="grid gap-4 sm:grid-cols-2">
          <Link to="/cookie-settings" className={cardClass}>
            <ControlBody icon={Cookie} title="Cookie settings" text="Allow or reject analytics at any time. Essential cookies stay on." action="Change cookie settings" />
          </Link>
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
      </LegalSection>

      <LegalSection id="in-short" number={2} title="In short">
        <dl className="divide-y divide-border border-y border-border">
          {SUMMARY.map((item) => (
            <div key={item.anchor} className="grid gap-1.5 py-4 md:grid-cols-[11rem_1fr] md:gap-6">
              <dt className="font-semibold text-foreground">{item.title}</dt>
              <dd>
                {item.text}{" "}
                <Link to={`${POLICY}#${item.anchor}`} className="whitespace-nowrap">
                  Read more
                </Link>
              </dd>
            </div>
          ))}
        </dl>
      </LegalSection>

      <LegalSection id="responsible" number={3} title="Who is responsible">
        <p>
          Creatives Takeover Ltd (Company No. 16741912), 71-75 Shelton Street, Covent Garden, London WC2H 9JQ,
          United Kingdom, is the controller of your personal data. Questions:{" "}
          <a href="mailto:admin@creatives-takeover.com">admin@creatives-takeover.com</a>.
        </p>
      </LegalSection>
    </LegalLayout>
  );
};

export default DataPrivacy;

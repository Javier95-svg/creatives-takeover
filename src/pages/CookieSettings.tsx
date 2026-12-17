import { useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import LegalLayout, { LegalSection } from "@/components/legal/LegalLayout";
import { useAnalyticsConsent } from "@/hooks/useAnalyticsConsent";
import { getConsentDecision, setAnalyticsConsent } from "@/lib/consent";
import { BROWSER_STORAGE, STORAGE_KIND_LABEL } from "@/data/legal";

/**
 * Cookie settings as a page (2026-12-17). The footer link used to open the
 * consent strip at the bottom of the screen, which people missed. The banner
 * still asks first-time visitors; this page is where the choice can be read
 * and changed at any time.
 */

const CONTENTS = [
  { id: "your-choice", label: "Your choice" },
  { id: "always-on", label: "Always on" },
  { id: "only-if-allowed", label: "Only if you allow" },
  { id: "what-we-store", label: "What we store" },
];

const STATUS_TEXT = {
  granted: "Analytics allowed",
  denied: "Analytics rejected",
  unknown: "Not chosen yet",
} as const;

const formatDate = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
};

const CookieSettings = () => {
  const consent = useAnalyticsConsent();
  const [saved, setSaved] = useState(false);
  const decision = consent === "unknown" ? null : getConsentDecision();
  const decidedOn = decision ? formatDate(decision.decidedAt) : null;

  const choose = (status: "granted" | "denied") => {
    setAnalyticsConsent(status);
    setSaved(true);
  };

  return (
    <LegalLayout
      path="/cookie-settings"
      title="Cookie settings"
      lastUpdated="December 17, 2026"
      metaDescription="Choose whether Creatives Takeover can use analytics cookies, see your current choice and change it at any time, and see everything we store in your browser."
      lede="Choose whether we can use analytics. The site works the same either way, and you can change your mind at any time."
      contents={CONTENTS}
    >
      <LegalSection id="your-choice" number={1} title="Your choice">
        <div className="rounded-xl border border-border bg-card p-5 sm:p-6">
          {/* Visitor-specific, so kept out of the text served to crawlers. */}
          <div data-crawler-skip>
            <p className="text-sm text-muted-foreground">Your current choice on this browser</p>
            <p className="mt-1 text-xl font-semibold text-foreground">{STATUS_TEXT[consent]}</p>
            {decidedOn ? (
              <p className="mt-1 text-sm text-muted-foreground">Saved on {decidedOn}. We ask again after 12 months, or sooner if our policy changes.</p>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Until you choose, nothing optional is stored in your browser.</p>
            )}
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <Button
              variant="outline"
              onClick={() => choose("granted")}
              className="h-12 justify-center gap-2 text-base font-semibold"
              aria-pressed={consent === "granted"}
            >
              {consent === "granted" ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
              Allow analytics
            </Button>
            <Button
              variant="outline"
              onClick={() => choose("denied")}
              className="h-12 justify-center gap-2 text-base font-semibold"
              aria-pressed={consent === "denied"}
            >
              {consent === "denied" ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
              Reject analytics
            </Button>
          </div>
          <p className={saved ? "mt-3 text-sm text-muted-foreground" : "sr-only"} role="status" aria-live="polite">
            {saved ? "Saved. Your choice applies straight away." : ""}
          </p>
        </div>
      </LegalSection>

      <LegalSection id="always-on" number={2} title="Always on">
        <p>These run because the site needs them or because they remember a setting you chose:</p>
        <ul>
          <li><strong>Sign-in and security:</strong> keeps you signed in and your session safe.</li>
          <li><strong>Your preferences:</strong> this cookie choice, and light or dark mode.</li>
          <li><strong>Faster loading:</strong> remembers your workspace and recent lists so pages open sooner.</li>
          <li><strong>Anonymous visit counting:</strong> PostHog counts visits in cookieless mode. Nothing is stored in your browser and you are not identified.</li>
        </ul>
      </LegalSection>

      <LegalSection id="only-if-allowed" number={3} title="Only if you allow">
        <p>Analytics helps us see which features people use and where they get stuck:</p>
        <ul>
          <li><strong>PostHog and Amplitude:</strong> store an identifier so your visits can be linked over time and, when you are signed in, to your account. PostHog may record sessions.</li>
          <li><strong>Vercel Web Analytics:</strong> page visits and performance.</li>
          <li><strong>Time in each section:</strong> when you are signed in, how long you actively use each tool.</li>
        </ul>
        <p>If you reject analytics, these stop straight away, and the PostHog identifier and the note of how you first found us are removed from your browser.</p>
      </LegalSection>

      <LegalSection id="what-we-store" number={4} title="What we store in your browser">
        <dl className="divide-y divide-border rounded-xl border border-border md:hidden">
          {BROWSER_STORAGE.map((item) => (
            <div key={item.name} className="space-y-1 px-4 py-3 text-sm leading-relaxed">
              <dt className="break-all font-mono text-xs font-semibold text-foreground">{item.name}</dt>
              <dd>{STORAGE_KIND_LABEL[item.kind]}: {item.purpose}</dd>
              <dd className="text-xs text-muted-foreground">{item.provider} · {item.lasts}</dd>
            </div>
          ))}
        </dl>
        <div className="hidden overflow-x-auto rounded-xl border border-border md:block">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th scope="col" className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">Name</th>
                <th scope="col" className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">Type</th>
                <th scope="col" className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">Purpose</th>
                <th scope="col" className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">How long</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {BROWSER_STORAGE.map((item) => (
                <tr key={item.name}>
                  <td className="whitespace-nowrap px-4 py-3 align-top font-mono text-xs font-semibold text-foreground">{item.name}</td>
                  <td className="whitespace-nowrap px-4 py-3 align-top">{STORAGE_KIND_LABEL[item.kind]}</td>
                  <td className="px-4 py-3 align-top">{item.purpose}</td>
                  <td className="px-4 py-3 align-top">{item.lasts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>More detail, including who each provider is, in section 7 of the <Link to="/privacy-policy#cookies">Privacy Policy</Link>.</p>
      </LegalSection>
    </LegalLayout>
  );
};

export default CookieSettings;

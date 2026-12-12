import type { CSSProperties } from "react";
import { CalendarPlus, type LucideIcon, Megaphone, ShieldCheck, Video } from "lucide-react";

import { cn } from "@/lib/utils";
import { ENTERPRISE_PERKS } from "@/data/enterprisePage";
import perkPostShot from "@/assets/enterprise/partner-post.webp";
import perkPostLightShot from "@/assets/enterprise/partner-post-light.webp";
import perkNotificationShot from "@/assets/enterprise/partner-notification.webp";
import perkNotificationLightShot from "@/assets/enterprise/partner-notification-light.webp";
import "./partner-perks.css";

/**
 * "Your events on our platform." on /enterprise, as the flow (design A, picked
 * 2026-12-03 over a dark stage and a bento grid): an event goes in, visibility
 * comes out, in three numbered steps. Since 2026-12-11 this is the page's only
 * bonus: the Partner profile and Marketplace cards were taken off. Every screen is a real product capture on sample data (a fictional
 * program, Larkspur Lab), light and dark.
 */

type ShotKey = "post" | "notice";
const SHOTS: Record<ShotKey, { dark: string; light: string; w: number; h: number; title: string; alt: string }> = {
  post: { dark: perkPostShot, light: perkPostLightShot, w: 1220, h: 1014, title: "Rooms", alt: "A Rooms post by Creatives Takeover: Applications open: Larkspur Lab spring cohort, with who it is for, what founders get, the deadline and the info webinar." },
  notice: { dark: perkNotificationShot, light: perkNotificationLightShot, w: 640, h: 688, title: "Notifications", alt: "A founder's notifications: Larkspur Lab is taking applications for its spring cohort until 15 March, with an info webinar on 2 March." },
};

/** A real screen in the page's window frame. `bare` drops the title bar; `crop` keeps the top share of a tall screen. */
const Shot = ({ id, bare = false, crop }: { id: ShotKey; bare?: boolean; crop?: number }) => {
  const shot = SHOTS[id];
  const cropStyle = crop ? ({ "--perk-ratio": `${shot.w} / ${Math.round(shot.h * crop)}` } as CSSProperties) : undefined;
  return (
    <figure className={cn("ent-window ent-shot perk-shot", crop && "perk-shot--crop")} style={cropStyle} data-visual-motion>
      {!bare && (
        <div className="ent-window__bar">
          <span className="ent-window__dots" aria-hidden="true"><i /><i /><i /></span>
          <span className="ent-window__title">{shot.title}</span>
          <span className="ent-example is-real">Real product · Sample data</span>
        </div>
      )}
      <div className="perk-shot__media">
        <img className="is-light" src={shot.light} width={shot.w} height={shot.h} alt={shot.alt} loading="lazy" decoding="async" />
        <img className="is-dark" src={shot.dark} width={shot.w} height={shot.h} alt={shot.alt} loading="lazy" decoding="async" />
      </div>
    </figure>
  );
};

const EVENT_ICONS: Record<string, LucideIcon> = { cohort: CalendarPlus, webinar: Video, news: Megaphone };
const STEP_SHOTS: Record<string, ShotKey> = { post: "post", notify: "notice" };

const PartnerPerks = ({ id }: { id: string }) => (
  <section id={id} className="ent-section perks scroll-mt-24">
    <div className="ent-container">
      <header className="perks__head" data-reveal="up">
        <p className="ent-eyebrow">{ENTERPRISE_PERKS.eyebrow}</p>
        <h2 className="ent-h2">{ENTERPRISE_PERKS.title}</h2>
        <p className="perks__copy">{ENTERPRISE_PERKS.copy}</p>
      </header>

      <ol className="perks__flow">
        {ENTERPRISE_PERKS.steps.map((step, index) => (
          <li key={step.key} className={cn("perks__step", `is-${step.key}`)} data-reveal="up" style={{ "--reveal-delay": `${index * 120}ms` } as CSSProperties}>
            <span className="perks__num" aria-hidden="true">{index + 1}</span>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
            {step.key === "share" ? (
              <ul className="perks__events">
                {ENTERPRISE_PERKS.events.map((event) => {
                  const Icon = EVENT_ICONS[event.key] ?? Megaphone;
                  return <li key={event.key}><Icon aria-hidden="true" />{event.label}</li>;
                })}
              </ul>
            ) : (
              <Shot id={STEP_SHOTS[step.key]} />
            )}
          </li>
        ))}
      </ol>

      <p className="perks__guarantee" data-reveal="up">
        <ShieldCheck aria-hidden="true" />
        {ENTERPRISE_PERKS.honesty}
      </p>
    </div>
  </section>
);

export default PartnerPerks;

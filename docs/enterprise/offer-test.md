# Enterprise offer test (started 2026-12-12)

A GTM validation experiment. The question is which problem cohort-based programs (accelerators, incubators, university programs, donor-funded programs) will pay us to solve first.

| Arm | Offer | Page | State |
|---|---|---|---|
| A | Cohort Tracking System | `/enterprise/cohort-tracking` | Live 30-day pilot (unchanged offer) |
| B | Applicant Acquisition Loop (named CRM until 2026-12-13) | `/enterprise/applicant-acquisition` | Early access: our team finds matching applicants and invites them to apply, by hand, for the first programs (repositioned 2026-12-26) |

`/enterprise` is the overview. It shows both offers as equal cards, shuffled on every page view (in memory only), and records the order. The forms and FAQs live on the offer pages, so every lead belongs to one offer. Old links (`/enterprise#talk`, `#report`, `#pilot`, `#how`, `#perks` and the Payment Link return `?pilot=paid`) are forwarded to arm A.

Both arms use the same contact form, the same 30-minute call and the same calendar button, so they compete on the problem each one solves, not on the page around them.

## Where to change things

- Offers, card copy, nav labels and the navbar button: `src/config/enterpriseOffers.ts`. To switch an offer off, set `enabled: false`; the nav and overview follow.
- Page copy: `src/data/enterprisePage.ts` (A), `src/data/enterpriseApplicantAcquisitionPage.ts` (B), `src/data/enterpriseOverviewPage.ts` (overview). SEO mirrors live in `scripts/seo-route-config.mjs`, and `tests/enterprise-offers.test.ts` keeps them equal.
- Events: `src/lib/enterpriseExperiment.ts`.

## B copy rules

B is a service run by our team. Never write it as live software, never promise a number of applicants, never name a customer, and keep the "Concept preview · Fictional data" label on its visuals. The price is public since 2026-12-26: $1,500 per intake plus $100 per qualified application, up to $3,000. Keep it equal to the applicants emails. Recording a source for each application depends on the program's form asking for it.

Repositioned on 2026-12-26: B sold channel tracking before that date and sells qualified applicants after it. Don't compare B's visits, clicks or leads across that date. `tests/enterprise-offers.test.ts` enforces the main rules.

## Events

Every event carries `experiment = enterprise_offer_test_2026_12` and `offer` (`cohort_tracking`, `applicant_acquisition` or `overview`). They are sent to PostHog (cookieless without consent) and to Amplitude after consent.

| Metric | Event | Properties |
|---|---|---|
| Visits | `enterprise_offer_viewed` (offer pages), `enterprise_overview_viewed` | `card_order` (`AB` or `BA`) on the overview |
| Card clicks | `enterprise_offer_card_clicked` | `position` (1 or 2), `card_order`, `target` (title or button) |
| CTA clicks | `enterprise_cta_clicked` | `cta`, `placement` (`hero`, `pilot`, `access`, `contact`, `faq`, `navbar`, `overview`) |
| Leads | `b2b_lead_submitted`, `b2b_booking_link_clicked` | `audience`, `org_type`, `size`, `offer` |
| Engagement | `enterprise_offer_scrolled` | `depth` (50 or 90) |
| Key block seen | `enterprise_pilot_viewed` (A), `enterprise_access_viewed` (B) | once per session |

The lead email to Javier starts with `Offer: <name>`. B's admin email subject reads "Early access: Applicant Acquisition".

## PostHog dashboard "Enterprise offer test" (project 242855)

1. **Visitors per offer:** trend, unique users of `enterprise_offer_viewed`, broken down by `offer`, weekly.
2. **Funnel per offer:** `enterprise_offer_viewed` → `enterprise_cta_clicked` → `b2b_lead_submitted`, broken down by `offer`, 14-day window.
3. **High-intent actions per offer:** trend, total `enterprise_cta_clicked` where `cta` is "Book a pilot call", "Request early access" or "Contact Us" (B's navbar button since 2026-12-13), plus `b2b_lead_submitted`, broken down by `offer`.
4. **Overview card share:** `enterprise_offer_card_clicked` broken down by `offer` and by `position`.
5. **Arms from outreach:** visitors per offer broken down by `utm_content`, filtered to `utm_campaign = offer_test`.

Filter every insight to `experiment = enterprise_offer_test_2026_12`, with internal and test users excluded (the project default).

## Outreach split

Send roughly half of the director emails to each arm, drafted with the ct-b2b-email skill. Each email links only to its arm's page:

- A: `https://creatives-takeover.com/enterprise/cohort-tracking?utm_source=email&utm_campaign=offer_test&utm_content=cohort_tracking`
- B: `https://creatives-takeover.com/enterprise/applicant-acquisition?utm_source=email&utm_campaign=offer_test&utm_content=applicant_acquisition`

Split by alternating through the list, not by region or program type, so the two arms reach similar programs.

## Decision rule (review by 31 Jan 2027)

Baseline on 2026-12-11: 334 /enterprise sessions in 30 days and 0 real leads. At this traffic, statistical significance won't come within the window, so decide on real leads:

1. **Primary:** qualified leads per 100 visitors (form submits plus calendar clicks that become a booked call), per offer.
2. **Secondary:** overview card share and CTA click-through.
3. **Tie-break:** what programs say on the call, such as which problem they bring up first and whether they ask about price.

When one offer has at least twice the qualified leads of the other (minimum 3), lead with it on /enterprise and in outreach. If neither reaches 3 qualified leads, the problem is reach, not the offer, so rethink the outreach before the offer. Record the result and the date here.

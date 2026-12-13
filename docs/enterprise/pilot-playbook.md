# 30-Day Founder Validation Pilot: team playbook

For the Creatives Takeover team running a pilot. It covers what the software doesn't yet do on its own: reminders, the weekly summary and the final report. Written 2026-10-23 alongside the pilot readiness audit.

What the product does for the pilot (from migration `20261023120000_cohort_pilot_readiness`):
- **Program dashboard** (`/admin/cohorts/:id` for us, `/dashboard` for program staff). Interviews, evidence and experiments count only what each founder did **since joining**. "Verified" means the platform observed it, or a customer action or payment backs it. Founder reports and imported rows are never counted as verified.
- **Founders' plan for the pilot.** Set "Founders' plan" on the cohort (Rising by default). Founders get it from the start date to the end date, then return to their own plan automatically. Rising opens First Customer Proof, the demand test. **It does not add credits.**
- **Leaving.** A founder can leave the cohort from their dashboard, which stops sharing at once.

**Price: never published (Javier, 2026-12-11).** /enterprise, /pricing, llms.txt and Pulse say pricing is scoped to each program, and the page sends programs to a call. Accelerators, incubators, universities and public programs need different things, so every pilot is a written proposal. Javier keeps the starting figures for proposals outside this repo, because the repo is public. Never write a program price here or anywhere else in the codebase. Adjust each proposal to the program's size, length and reporting needs. No seat counting, and founders never pay. (The earlier free founding offer was removed from the page on 2026-11-18.)

**The way in:** **Book a pilot call** (straight to Javier's Cal page). On the call, cover their cohort and what their funders ask for, walk through the dashboard, then agree the dates. Within two working days, send the written proposal: scope, dates, report format and price.

**Getting paid:** send a Stripe invoice, or a Payment Link made for that proposal. For each link:
- **Set metadata `kind=program_pilot` on the Payment Link and on its Price.** `stripe-webhook` skips anything tagged this way before the credit-pack path, so a pilot never touches a founder plan or credits. Without the tag, a one-off pilot payment from someone with a founder account would be read as a credit-pack purchase.
- Add custom fields for program name and cohort size.
- Set the redirect to `https://creatives-takeover.com/enterprise/cohort-tracking?pilot=paid`. That page promises an email from Javier **within one working day**. Links made before 2026-12-12 that point to `/enterprise?pilot=paid` still work: the overview forwards them there.

Tag invoices' Prices the same way.

## 0. After a payment (within one working day)

- [ ] Check Stripe: the payment, the program name and cohort size fields, and that the Payment Link carries `kind=program_pilot` (the `stripe-webhook` log shows a `[ProgramPilot] checkout` line).
- [ ] Email the buyer from javier@: thanks, propose kickoff dates, ask for their funder's report template.
- [ ] Create the cohort in `/admin/cohorts` (section 2), then send the founder and staff links.
- [ ] Book the **midpoint check-in** (week 2) and the **exit review** (day 30) with the program contact.

---

## 1. Dry run (one week before kickoff)

Do this with test accounts **in production**, since cohort mode has never run there. Delete the test cohort afterwards.

1. `/admin/cohorts`: create "Dry run", 30 days, founders' plan Rising.
2. Open the founder link in a private window and sign up as test founder A. Confirm the consent text, then join.
3. As founder A: check the cohort view shows "Your program gives you the Rising plan until …". Open First Customer Proof and confirm it isn't locked. Tick a task, log a PMF Lab interview, start one market experiment, send the week check-in.
4. Repeat with founder B, but don't do anything after joining.
5. Open the staff link as a third test account. The program dashboard should show A with 1 interview and 1 experiment, and B with no activity.
6. Export the CSV. Check the "Stage at join", "Experiments run" and "Check-ins" columns.
7. As founder B: "Leave cohort". Reload the staff dashboard; B should be gone.
8. Open **Pilot summary** on the dashboard, add a test commentary and print it to PDF. Fill the final report template (section 4) from it and the CSV to time it.
9. Mark the cohort completed, then click "New links" so the test links stop working.

If any step fails, fix it before kickoff.

## 2. Kickoff (day 1)

- [ ] Create the cohort: program name, cohort name, dates, check-in day, founders' plan.
- [ ] Send the **founder link** to the program contact for their founders. Send the **staff link** only to the program contact.
- [ ] Ask the program for their funder's or university's report template, if they have one.
- [ ] Kickoff call: each founder joins in the call, sets up one project (combined numbers if they use two), and starts the ICP Builder.
- [ ] **Plan summary consent.** The program doesn't see plan contents in the product. Ask each founder in writing whether we may include their validation plan summary (ideal customer, problem, assumptions, demand test) in the program's report. Record yes or no per founder.
- [ ] Note each founder's stage and credit balance at kickoff.

## 3. Every week

**On the check-in day, morning:** remind founders without a check-in. The program dashboard shows a "–" in the Week column.

> Subject: Your week {N} check-in for {Program}
>
> Hi {first name},
>
> It's check-in day. Two minutes on your dashboard: what you finished, what's blocking you, your goals for next week and anything you need help with. {Program} reads these, so the more specific, the more useful.
>
> Open your dashboard: https://creatives-takeover.com/dashboard
>
> If you spoke to customers this week, log each conversation in PMF Lab so it counts.
>
> {Your name}

**Two days later:** message or call anyone still missing. Use the status badges (needs attention, inactive) and the attention flags (quiet for 7 days, missed check-in, blocker, asked for help, no customer profile, no interview by week 2, no experiment by week 3, no new stage for 21 days). Thresholds are in `src/config/cohortStatus.ts`.

**End of the week:** send the program contact the weekly summary.

> Subject: {Program} pilot, week {N}: summary
>
> Hi {contact},
>
> Week {N} of {total}. {checked in}/{founders} startups checked in.
>
> - **Customer profiles ready:** {x}/{founders}
> - **Interviews logged this pilot:** median {x} per startup ({verified} verified)
> - **Experiments run:** {x}
> - **Decisions reached:** {x}
>
> **Needs your attention**
> - {Startup}: {reason, e.g. blocked on access to bank partners. Could you intro someone?}
>
> **Highlights**
> - {Startup}: {one concrete finding from their check-in}
>
> The live dashboard and CSV: {staff link}
>
> {Your name}

Also check credit balances. The pilot plan doesn't add credits, so top up anyone about to run out.

## 4. Final report (day 30)

One document per cohort. Start from **Pilot summary** on the program dashboard (`/cohort-summary/<id>`): it has the cohort numbers, activation and stages at join against now. Write the commentary there and print it to PDF. Per-startup numbers come from the CSV export; findings and next steps come from check-ins and the exit review. Follow the program's template if they gave one.

1. **Cohort summary.** Founders who took part; check-in rate; customer profiles ready; interviews (verified / total); experiments run; decisions reached. Stage at join compared with stage now.
2. **One page per startup.**
   - Stage at join, then stage now
   - Validation plan summary (only with the founder's written yes)
   - Interviews and evidence (verified / total), experiments run, decisions
   - Key finding (one or two sentences, from their check-ins)
   - Decision: Build, Narrow, Pivot or Stop, and the reason
   - Recommended next step
3. **Method.** How numbers were counted (since joining; verified vs founder reported). Include: *"Thirty days won't prove product-market fit, guarantee paying customers or make a startup investment-ready. They give every founder a disciplined process and documented evidence."*
4. **Appendix.** The CSV.

Never present founder-reported numbers as verified. Never imply investment or funding outcomes.

## 5. After the pilot

- [ ] Mark the cohort completed in `/admin/cohorts`, then click **New links**.
- [ ] Founders return to their own plan automatically after the end date. Email them: they keep their account, their work and the free plan.
- [ ] At the exit review, ask whether they continue or stop. If they continue: create the monthly subscription agreed in the proposal in Stripe (Price metadata `kind=program_pilot`, so founder billing skips it), with a coupon that credits the pilot payment if the proposal said so. If they stop later, cancel at the end of the paid month.
- [ ] Record the pilot's numbers against the validation thresholds (paid, 60% of founders active in 2 weeks, weekly dashboard views, summary used with funders, renewal).

## 6. Partner perks (for as long as the program is a client)

Promised on /enterprise since 2026-12-02. Since 2026-12-11 the page sells **only the events** (post and notification) as the bonus; the Partner profile and Marketplace profile are no longer promised. Offer them if a program asks, but don't list them in proposals. They run for as long as the program is a client. Never promise a number of applicants, and never move a partner up a list: the label is a disclosure, not a boost.

**Events: a post and a notification.** Each time the program opens applications for a new cohort, hosts a webinar or has news to promote, do both within two working days:

- [ ] **Rooms post** from the Creatives Takeover account (name "Creatives Takeover", the CT logo as its picture), never from a personal profile:
  > **Applications open: [program] [cohort name]** (or **Webinar: [topic]**, or the news in a few words)
  > [Program], [one line on what it is], [who it's for: stage, sector, region]. Apply by [date]: [link]. [Info webinar: date, time, link.]
- [ ] **Notification** to founders and builders, in the SQL Editor. It shows in the bell and opens the post:

  ```sql
  insert into public.community_notifications (user_id, actor_id, notification_type, read, metadata)
  select p.id,
         (select id from auth.users where lower(email) = 'admin@creatives-takeover.com'),
         'platform_update', false,
         jsonb_build_object(
           'slug', '<program>-<event>-<yyyymmdd>',
           'title', 'Applications open: <program>',
           'message', '<Program> is taking applications for its <cohort> until <date>. <Webinar line, if any.>',
           'route', '/rooms/posts/<post id>',
           'image_url', '<program logo URL>')
  from public.profiles p
  where p.user_type in ('founder', 'builder')
    and not exists (
      select 1 from public.community_notifications n
      where n.user_id = p.id and n.notification_type = 'platform_update'
        and n.metadata->>'slug' = '<program>-<event>-<yyyymmdd>');
  ```

**Set up once, before the first partner event:** the Creatives Takeover account that posts in Rooms. Use a team address (not admin@, which is a personal profile), name it "Creatives Takeover" and use the CT logo as its picture.

**Set up once per program, at kickoff (optional since 2026-12-11, only if the program wants them):**

- [ ] **Partner profile.** Find the program in Accelerator Hunt (`funding_opportunities`, `type = 'accelerator'`). Add it in the admin pages if it isn't listed. Then, in the SQL Editor:
  `update public.funding_opportunities set is_partner = true where slug = '<slug>';`
- [ ] **Keep it current.** Description, focus sectors, stages and region decide when Pulse suggests it, so check them with the program. Put the next call in `application_deadline_info` (for example "Applications open until 15 March 2027. Info webinar on 2 March."); the profile shows it under *Application dates*. Update it at every new call.
- [ ] **Marketplace profile.** At `/marketplace/admin/new`, create a service in the **Programs** category for the program. Set its contact email to the program contact's account email, so founders' messages reach that account. Check that the contact has created an account first.

**When the contract ends,** stop posting and notifying, set `is_partner = false` and deactivate the Programs service. The plain directory listing stays.

# PMF Lab validation release

Based on main at 85ae2763. The existing React, Supabase and deterministic decision architecture remains in place. No new AI provider, subscription, cron job or automatic outreach is required.

## What changed

1. **Decision consistency.** Two source categories must each contribute a confirmed target customer who supports both the problem and its priority without contradictory evidence on either. Firm decisions must survive removal of friends, family and incentivized participants. A materially mixed group can trigger Narrow. Comparisons use participant identities. Demo invitations wait for supported problem and priority. Five people is a planning goal. Scenarios simulate one claim at a time within a named channel and disclose firmness.
2. **Hypotheses and reassessment.** Setup records the riskiest claim, editable disproof, buyer, timing, required action and optional minimum payment. Material changes archive the prior test and separate the evidence by revision. Group focus, scheduling links and priority order do not create new revisions. Recheck old evidence to include it. The latest report can refresh its aggregates while retaining the original decision summary. A replacement decision dismisses unfinished tasks, fails pending handoffs and retires ready outcomes. Completed tasks and consumed handoffs remain historical. Only a firm Build creates the MVP handoff.
3. **Review and next steps.** Check the speaker, polarity and action for every new finding. Set the same theme on related findings to reconcile them. Inspect repeated themes by participant, alternative, impact, frequency and spend. An accepted observation can remain excluded from scoring. A price test requires an actual payment or explicit refusal at or above the amount, in the selected currency. Intent and booked calls are insufficient. The next step prioritizes review, booked calls, follow-ups and missing evidence.
4. **Discovery and learning.** The next interview can favor reachable target customers outside the founder network who did not publicly complain. Location and contact gaps are labeled. The admin report links target conversations to the originating discovery run and idea, using the actual conversation date and an accepted finding. Each identified prospect counts once per idea. A booking alone never counts as an interview. Invitations and completed actions use full 14-day windows. Search attribution uses 21 days from the first eligible search for each idea. Known founder outcomes are reported for decisions aged at least 30 days.

## Release order

1. Verify the target already has the PMF changes through 20261231160000_pmf_critical_privacy.sql. Back up the target and rehearse on staging.
2. Apply only supabase/migrations/20261231180000_pmf_validation.sql for this release. The new review RPC uses the caller's permissions and row policies. The setup RPC is service-role only.
3. Deploy the Edge Function from this checkout with its shared modules.

~~~powershell
supabase functions deploy pmf-lab --project-ref <target-project-ref>
~~~

4. Publish the matching frontend. Reopen current ideas to reconcile earlier rules. Keep the database, function and web rollout close together. Older clients cannot provide the new review fields.
5. If a rollout fails, pause writes and restore a matching application and function pair. Preserve the history and observation columns. An older scoring engine cannot enforce the new price and revision gates.

## Staging checks

- Use two accounts and two ideas. Switch between ideas including a link containing an ICP. Check demo, review, people, reports and pending actions. Confirm the other account cannot retrieve source material, test history or edit findings.
- Set a USD 100 test. Compare a booking, intention, USD 99 payment, PEN 100 payment, USD 100 refusal and a USD 100 payment. Only the last two qualify, on opposite sides. Change the threshold and verify prior observations require reassessment.
- Check the speaker against the transcript. Reject an AI misreading. Merge themes across two distinct participants. Delete the full text and confirm the source viewer closes on reload. As before, deleting just the transcript retains saved excerpts. Delete the conversation to remove its findings.
- Verify an additional corroborating interview updates the current count without another identical history row. Withdraw a Build and check tasks, pending handoffs, MVP evidence and Pulse. Simulate a connection failure and retry refresh.
- Check the admin report with duplicate leads, immature cases, a booking without a conversation and interviews from a different idea. Use synthetic staging data.

## Local checks

~~~powershell
node --test "tests/pmf*.test.mjs" "tests/pmf*.test.ts" "tests/project-memory*.test.ts" "tests/pulse*.test.ts" tests/prebuild-value-chain-hardening.test.ts
~~~

The migration test uses PGlite and a focused schema. Live authentication, provider calls, desktop and mobile walkthroughs and delivery of production notifications require a configured environment.

## What still needs observation

Buyer identity, timing, interpretation and source independence require human review. Channel categories and identity keys are proxies. Prior reports are reassessed on use, without a bulk production rewrite. Historic bookings without structured event details cannot be classified automatically. Theme merging is manual. The workspace refresh spans multiple services, so a failed refresh can require a retry.

Observe five consenting founders spanning idea-only, ICP, demo, imported notes and active customers. Record the prediction, disproof, surprising evidence and chosen action. Have a second reviewer classify evidence before seeing the verdict. Investigate every misleading Build, attribution error and privacy issue. Compare like-for-like recruitment cohorts with and without a channel using distinct reviewed target interviews per founder after 21 days. Report cohort sizes, uncertainty, no-shows and costs. Observed conversion alone cannot establish incremental lift. Keep paid expansion pending until that comparison is available.

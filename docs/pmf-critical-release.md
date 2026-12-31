# PMF Lab critical fixes

Based on f1260a9. Decision rules version 2026-12-30.1.

## Behaviour

- A Build recommendation requires at least 75% weighted support on commitment and on any observed solution-fit evidence. Existing thresholds still apply. Missing solution testing permits an experiment only. Firm Build requires supported fit and commitment, at least medium confidence, and the existing sample, source, stability, quote and selection-bias checks. This decision does not establish retention or product-market fit.
- Only deciding evidence supplies people and source counts for a verdict. Company interviews count as research. Out-of-target group exploration stays provisional. The browser recalculates immediately. Existing historical reports are retained. A new decision save uses the new signature. MVP Builder only treats a current-version firm Build as supporting evidence.
- Model outage, malformed classifications, ambiguity, sensitive signals and unconfirmed adult professional audiences leave places and introductions available. Named searches require explicit approval from the classifier and an independent professional audience check. Existing in-flight plans without this flag skip named steps. Unrecognised job titles can receive fewer matches.
- The model path for interview extraction, speaker classification and discovery text is limited to Groq. Setup suggestions still use the standard founder-input chain. A Groq outage reduces automation. Founders can use manual findings. Never substitute an unreviewed processor.
- Reports contain controlled summaries, counts and claim states. The live private view retains the actual focus and statements. Pulse excludes free-text PMF memory, ICP revision uses direction only, and MVP gets only aggregate PMF fields. GTM can still import the selected founder-defined segment and problem. Automatic notes include a count. Existing reports, historical messages and founder-authored text are not bulk rewritten.
- A suppression is durable before transactional cleanup. Failed cleanup returns 503, alerts the team and permits replay. Domain removal clears matching search leads, cached pages and GTM domain email contacts. A profile request covers that page, including multiple people on a shared URL. Cached pages for the domain are invalidated to avoid retaining a copy. Independent manual contacts remain. Discovery run counts stay as historical billing facts.

## Release sequence

1. Run the tests below. Validate on a staging copy with the complete Supabase schema and two owners. Verify the active Groq configuration without logging secrets. Review the release's data-removal effects with the database owner. Exported or previously sent messages cannot be recalled by a migration.
2. Apply 20261231160000_pmf_critical_privacy.sql after the discovery cleanup migration. The migration replays earlier opt-out form suppressions and restricts authenticated result writes to feedback fields. Review active job volume before applying the migration, which serialises research cleanup against cache, lead and snapshot writes.
3. Deploy gtm-research-optout, pmf-discovery-worker, pmf-transcribe, pmf-lab, icp-analyzer and all Pulse functions importing the changed shared modules. Deploy the browser from the same revision and check the privacy notice. Avoid mixed browser and server rules.
4. Verify a signed-in staging flow with synthetic data, including a case predating the rule change. Check unsupported fit, a positive fit example, model outage, company attribution, event attribution, manual contacts, two simultaneous opt-outs and an interrupted worker. Inspect the final provider payloads with artificial markers. Confirm outcome feedback still saves and unauthorised verdict writes fail.
5. Monitor places-only rates by audience, failed cleanup alerts, new verdict distributions and handoff failures. If a privacy guard fails, pause the affected flow and retain the suppressions and restrictive grants during recovery. Do not restore deleted research rows.

## Local verification

Run from the worktree root with Node 26 and the project dependencies.

```sh
node --test tests/pmf-critical-database.test.mjs "tests/pmf*.test.ts" "tests/project-memory*.test.ts" "tests/pulse*.test.ts" tests/prebuild-value-chain-hardening.test.ts
```

The database fixture uses PGlite with a minimal schema. It exercises grants, rollback, replay, late snapshots, orphan projections and contact preservation. It cannot establish production role inheritance, parallel execution, provider availability or live end-to-end behaviour.

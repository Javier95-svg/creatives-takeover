# Pulse intelligence review

## Phase 0 · baseline 0318d646

The three founder screenshots are qualitative evidence of the live experience with knowledge retrieval disabled. They do not identify the serving model, prove cache reuse or establish which PMF data exists. Never copy private screenshots or customer records into test fixtures.

| Scenario | Observed weakness | Acceptance check |
| --- | --- | --- |
| What do you know about my startup and its current stage? | A list of dated tasks obscured the difference between reported stage and demonstrated progress. | Synthesize business, customer and evidence. Distinguish plans from outcomes and explain the most consequential uncertainty. |
| Based on my PMF Lab findings, what should I validate next? | A missing report became a dead end twice. Internal field labels appeared in prose. | Distinguish research from a completed verdict. Use evidence for a provisional test with a decision criterion. Reassess on a new turn. |
| Recommend three Creatives Takeover articles relevant to my current challenges. | A single empty catalog search returned a browse card. | Derive distinct topics from project evidence. Recommend only verified matches. Explain relevance and what to try. |

The previous handler replays a saved answer for the same conversation and turn identifier. New sends receive new IDs. Keep retry semantics. A project outcome row was the only PMF report read. All resource lookups forced quick depth, including mixed advice requests. The previous benchmark measured source retrieval only.

## Human review

Run the three prompts in a fictional project with unfinished discovery, then with a provisional verdict. Repeat the second prompt as a new turn. Check Spanish equivalents and a project switch. Record model, time to first token, source relevance, actionable advice and factual errors. Score context 20, judgment 20, accuracy 15, personalization 15, actionability 10, sources 10, writing 5 and continuity 5. Require 85/100 on average. Fabrication, disclosure or cross-project leakage blocks release at any score. Mock tests verify inputs and routing only.

## Critical changes

1. Pulse reads only the authorized project's active PMF test. Multiple active tests, a missing test, failed reads and a missing verdict are separate states. The PMF Lab reviewed-finding rules filter revisions, intentions and unverified suggestions. Only counts and known claim categories enter the prompts. Participant keys, quotes, themes, profiles, notes, raw setup and contact details stay out of the discovery summary. Direct payment observations do not establish repeatable demand.
2. The assessment compares the report, live research, conflicting findings and measured traction experiments. It distinguishes planned acquisition and hypotheses from recorded outcomes. Counts of linked participants can omit unlinked records. A recorded alternative or frequency is not proof of urgency.
3. Direct and contextual requests use the quick path. Analysis and strategy can use the existing stronger model under the same daily cap. The saved performance metadata reports requested reasoning level, repeat detection, discovery state and timing. A model fallback can still serve the answer.
4. Writing guidance favors natural language and useful business judgments. Titles and necessary technical terms remain intact. The handler distinguishes a new repeated question from a retry and requests a materially different explanation without inventing new facts.

## Local evidence

The handler test uses synthetic data and a simulated model. It checks scoping, current revisions, paging, privacy, conflicting findings, failed reads, retry identity, repeated questions, routing, and instructions reaching the answer model. The published snapshot experiment in scripts/pulse-knowledge-eval/intelligence.mjs tests the catalog directly, without a planner. On the third prompt the previous query returned no match. Searches for customer discovery, product market fit and customer acquisition returned three distinct published articles. This proves catalog coverage for the fixture, not live personalization. Explicit topic requests should retain their subject.

The seven-day aggregate production query returned no groups meeting the minimum of five turns. No individual conversation text was retrieved. No local Groq credential was available for a live comparison. The next review needs real outputs, including Spanish writing quality, account-level performance, and freshness when PMF work changes during a conversation. Do not score simulated text as live answers.

## Continuity and recommendations

Pulse recognizes corrections, requests for a better answer and conversational follow-ups in English and Spanish. It uses the current conversation and authorized saved memory. It does not read the text of unrelated chats. Relevant project decisions precede account preferences. Possible changes to a decision require a comparison with newer project evidence. The assistant cannot automatically resolve a conflict or edit a saved decision.

Without an active project the assumption query now includes only rows with a null project ID. Before this change an account without a selected project could load assumptions from every project it owned. Verified feedback, deleted memories, interviews and unreviewed PMF data must remain separate.

The recommendation path can now use a project's gaps for podcasts and Pedia entries, as well as articles. Direct topic requests keep their subject. Verified indexed routes can fill empty article or podcast cards when knowledge retrieval is enabled. Existing guide routes and role checks remain in use.

## Local review instructions

Work in scripts/pulse-knowledge-eval with the published-only snapshot and dependencies described in docs/pulse-knowledge.md. Keep credentials in the checkout's ignored .env.local. No account data is needed for the local review. Set PULSE_EVAL_RUN to a new identifier for each release and use the same identifier to resume an interrupted run. Outputs are in the operating system temporary directory when that identifier is set.

1. Run node answers.mjs --dry-run --review for the simulated handler pass. No simulated answer qualifies for scoring.
2. Run node answers.mjs for five real pairs with retrieval off and on. Both variants use the same current handler. This isolates retrieval and does not reproduce an older deployed model.
3. Run node answers.mjs --review for the 100 real scenarios. Review each answer against its fixture and the rubric. Enter integer scores for context, judgment, accuracy, personalization, actionability, sources, writing and continuity. Record blocking failures in issues, or an empty array when reviewed and clear. Never skip a failure or substitute an invented answer.
4. Run node score.mjs with the reviewed JSONL filename. The quality gate requires 100 unique real responses, an average of at least 85 points and zero blocking issues. Review Spanish scores separately.
5. Run readiness.sql as a read-only check. Require matching ready and eligible counts, zero pending, stalled, stale, exposed or missing records, and verify any email-like matches before release. This check cannot establish semantic accuracy or consent.

## Account pilot

Keep mode off pending founder review of the five pairs, scoring, readiness and the repository type-check decision. After approval allowlist only the nominated confirmed account. Check bilingual follow-ups, saved evidence, direct links, response timing, memory separation after project switches and thumbs feedback on that account. Report first token and additional retrieval time separately. Require further approval before wider access. Changing mode to off disables knowledge retrieval without a deployment. Code changes to memory and recommendations require a code rollback separately.

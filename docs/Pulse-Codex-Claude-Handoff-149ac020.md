# Pulse chatbot | Codex handoff for Claude

**Creatives Takeover · 2 January 2027 · Through commit [149ac020](https://github.com/Javier95-svg/creatives-takeover/commit/149ac020)**

**Release status.** Six of nine phases are implemented. Two are partial and one is pending. The updated chatbot is deployed. The knowledge index is populated, but its use in live answers is switched off. No pilot account has been enabled.

## Scope and ownership

This document covers only the seven Codex commits in the [diff from 3afa40d6 to 149ac020](https://github.com/Javier95-svg/creatives-takeover/compare/3afa40d6...149ac020). It supersedes the earlier Codex knowledge handoff for release status. Deployment details record the last verified state on 2 January 2027.

I extended the existing Pulse Home handler, streaming gateway, project context, memory, catalog and source UI. Those foundations predate this work. I did not rebuild PMF Lab or change its data, business rules, pricing, credits or account permissions. Pulse reads authorized PMF evidence. Preserve subsequent Claude changes when integrating this work.

## What changed for founders

| Question or situation | Codex change | Remaining limitation |
| --- | --- | --- |
| “What do you know about my startup and its current stage?” | Pulse compares stated stage, customer hypotheses, planned channels, discovery and measured results. It asks the model to explain the most important uncertainty. | A missing record cannot establish that an interview, launch or sale never happened. The final prompt correction still needs real model testing. |
| “Based on my PMF Lab findings, what should I validate next?” | Pulse can use reviewed findings before a final report exists. It identifies conflicting signals and asks for a specific experiment and decision rule. | Aggregate counts cannot identify an interview or explain why a participant disagreed. |
| “Recommend three articles relevant to my current challenges.” | Pulse derives search topics from project gaps, preserves explicit topics and can present validated resource cards. | Live answers still use the existing catalog path while indexed retrieval is off. Never invent sources to reach a requested count. |
| A founder repeats a question or corrects an answer | New turns are reassessed using current evidence and recent conversation context. Genuine retries retain the existing saved reply behavior. | Rephrasing alone does not prove better reasoning. Check whether the next answer adds evidence, an example or a different test. |
| No project is selected | Project-specific assumptions are excluded. Pulse can use account-level facts and should ask the founder to select a project for project-specific questions. | No selection says nothing about what exists in other workspaces. |

## Engineering changes

### 1. Published knowledge and citations

- Added the server-side index, revision tracking, jobs, scheduling, rollout settings and hybrid search in `supabase/migrations/20270101200000_pulse_knowledge.sql`. The worker is `supabase/functions/pulse-knowledge-indexer/index.ts`.
- Indexed published Newspaper article bodies, podcast descriptions, Startup Pedia entries and platform guides. Private conversations, project records, memories, tool outputs and interviews stay outside this index.
- Added passage splitting, content hashes and 384-dimensional embeddings using Supabase's built-in `gte-small`. The worker checks due jobs every minute, inventories sources every 30 minutes and handles up to ten passages per batch. It stops retrying a revision after five failures.
- A replacement revision becomes active after indexing completes. Search rechecks publication status. Approved cleanup removes stale index copies only. Original articles and episodes remain untouched.
- The planner can produce English topic queries for multilingual requests. Search combines semantic and keyword matches, filters unrelated results, removes near duplicates and has a 1.5 second retrieval deadline. A failed planner does not send the raw private question to the shared index.
- Passage content is treated as untrusted evidence. Pulse validates source identities and routes before presenting links. The model sees the title and text without internal passage IDs, routes or separate section headings. Diagnostics retain identifiers, scores, timing and title matches. A title match does not establish factual support.
- Connected retrieved sources to the existing Pulse message UI. Added safe route resolution and validation for source cards. Restricted or unknown regions skip the Google-backed Lovable gateway on knowledge turns pending verification. The hosted evaluation used Groq.

### 2. Project evidence and PMF reasoning

- Added a scoped discovery reader for the authorized project's active validation test. It distinguishes no test, multiple active tests, failed reads and a missing final verdict. It reuses PMF Lab's review and revision rules.
- The discovery summary includes counts and recognized claim categories. It excludes raw notes, quotes, participant keys, names and contact details. The latest instructions ask for anonymized summaries if the founder wants to explain disagreement.
- Added a project assessment that compares discovery with the saved report and measured traction. An ICP draft is a hypothesis. A GTM channel is a plan until tested. Interest, a booked demo or a completed task does not establish paid demand.
- Added direct, contextual, analytical and strategic response levels. Simple questions use the quick path. Complex decisions can use the stronger existing model within existing limits. Provider fallback can change the model.

### 3. Conversation, writing and recommendations

- Added English and Spanish detection for corrections, dissatisfaction, contextual follow-ups and repeated questions. Relevant project decisions take precedence over account preferences. Recency and topic conflicts guide reassessment without silently rewriting memory. Follow-ups avoid unrelated reminder interruptions.
- Tightened account-only assumption reads to rows with a null project ID. Pulse does not load unrelated conversation text for continuity.
- Added instructions for natural prose, fewer dashes and mechanical headings, correct acronym casing, no internal field labels, and complete sentences before action cards. These are model instructions, so output quality can vary.
- Added guidance for neutral interviews about recent behavior, past spending and current workarounds. Pricing advice should connect the billing unit to buyer value and label illustrative numbers.
- Extended project-aware recommendations to articles, podcasts and Pedia. When enabled, verified index matches can fill empty article and podcast results. Existing guide routes and role checks remain in place.

### 4. Reliability and evaluation

- Hardened planner input, source validation, stream error handling and Edge types. Improved Founder ID profile normalization, synchronous browser and session storage typing, mentor search and workspace type compatibility. The First Customer Proof type reflects an existing entitlement.
- Added regression coverage for scoping, review status, pagination, ambiguity, conflicting findings, repeated turns, project switches, malformed sources, index recovery, retrieval timeouts and quality scoring.
- Added resumable evaluation runs, pacing, bounded retries for incomplete responses, action card capture and comparison warnings for model changes, planner fallback, incomplete output and missing passages.

## Code map

Backend modules below live under `supabase/functions/_shared/`.

| Area | Start here |
| --- | --- |
| Orchestration and provider selection | `pulse-home.ts`, `pulse-llm.ts`, `../chatbot-streaming/index.ts` |
| Project context and judgment | `pulse-context.ts`, `pulse-activity.ts`, `pulse-discovery.ts`, `pulse-judgment.ts` |
| Follow-ups and memory | `pulse-continuity.ts`, `pulse-memory.ts` |
| Public sources and retrieval | `pulse-knowledge-content.ts`, `pulse-embedding.ts`, `pulse-knowledge.ts` |
| Recommendations | `pulse-catalog.ts`, `pulse-reading.ts` |
| Frontend from repository root | `src/components/pulse/PulseMessageBubble.tsx`, `src/lib/pulseHome.ts`, `src/lib/pulseSources.ts`, `src/lib/pulseKnowledgeRoutes.ts` |
| Evaluation from repository root | `scripts/pulse-knowledge-eval/`, `tests/pulse*.test.ts`, `tests/pulse-review.test.mjs` |

## Deployment and evidence

| Last verified item | Result |
| --- | --- |
| Supabase migration | `20270101200000_pulse_knowledge.sql` applied |
| Edge Functions | `chatbot-streaming` v1251 active and `pulse-knowledge-indexer` v2 last verified active |
| Production index | 290 of 290 eligible sources ready, 6,371 active passages, zero pending, stalled, stale or missing records |
| Access | Indexing enabled, answer retrieval mode `off`, zero pilot accounts. The nominated account was confirmed. |
| Automated verification | 440 targeted tests passed. Both Edge entry points passed Deno checks. A prior frontend build passed. Repository-wide TypeScript errors remained outside the focused checks. |
| Operations | No outstanding migration or Edge deployment for these commits. The temporary signed evaluation function was removed and its local signing script deleted. No secret is included here. |

**Three different evaluations were run.** Their results answer different questions.

1. **40-case local search benchmark.** Expected sources appeared in the top five for 30 of 30 positive cases, up from 21. Spanish improved from zero of five to five of five. Five unrelated controls returned no unsupported candidate. Five project-only cases bypassed search with supplied intent. The test used prepared English queries and tuned the threshold on the same controls. It does not establish production answer accuracy.
2. **Five real Groq comparisons.** Supabase handled signed model calls using its existing secret. The Pulse handler, fictional LimaLoop workspace and published snapshot ran locally. These compare retrieval off and on within the same handler revision. They do not reconstruct historical answers or measure full production latency. In the revised run the English interview, Spanish interview and customs control used the same model on both sides. Pricing and PMF switched models under rate limits. Four searches matched material and the customs control skipped retrieval. Some interview questions still assumed costs or past failures.
3. **100-case quality review.** All simulated scenarios ran. Groq completed 29 real turns before its daily quota stopped the run. They covered ten no-project cases, ten saved-work cases and nine discovery cases. The 29 used the handler at `110d28c6`. The last two corrections came afterward. No passing quality score has been established.

## Nine-phase status

| Phase | Area | Status |
| --- | --- | --- |
| 0 | Baseline and comparisons | Partial. Five real pairs exist, with two model changes and limited historical evidence. |
| 1 | Workspace context | Implemented |
| 2 | Reviewed PMF discovery | Implemented |
| 3 | Reasoning depth and evidence interpretation | Implemented |
| 4 | Writing guidance | Implemented |
| 5 | Continuity and scoped memory | Implemented |
| 6 | Personalized recommendations | Implemented. Indexed answers remain gated. |
| 7 | Real quality review | Partial. 29 earlier responses, 71 outstanding, final revision unscored. |
| 8 | Private pilot and rollout | Pending founder review and approval |

## Where Claude should resume

1. Compare current main with `149ac020` before editing. Preserve newer work and keep PMF Lab changes separate. Check the deployed settings with the read-only `scripts/pulse-knowledge-eval/readiness.sql`.
2. Once quota is available, use a fresh named run for the final handler. Recheck the earlier 29 and run the other 71. Keep the fictional project and published-only snapshot. The temporary hosted evaluation endpoint no longer exists. The local runner requires its own credential. Never copy an Edge secret into Git or expose it in logs.
3. Review every real answer and action card. Pay particular attention to invented history, internal labels, leading interviews, private identifiers, cited titles, repeated questions, Spanish and cross-project isolation. Use `review.json` and `score.mjs`. Require 100 unique real responses, an average of at least 85/100 and zero blocking issues. Simulated output cannot qualify.
4. Resolve the repository type-check release decision and review the comparisons with Javier. Keep retrieval off until approved. Then allowlist only the nominated confirmed account, verify hosted timing, links, bilingual continuity, PMF freshness, feedback and project switching. Wider rollout requires separate approval.
5. For rollback, setting knowledge mode to `off` disables indexed answers. It does not revert memory, project-context or writing changes. Indexing can be paused separately. Preserve original content and legacy infrastructure.

## Codex commit ledger


- [f05b8bdb](https://github.com/Javier95-svg/creatives-takeover/commit/f05b8bdb) Public index, gated hybrid search and citations
- [0318d646](https://github.com/Javier95-svg/creatives-takeover/commit/0318d646) Planner and source validation, recovery tests and Edge type fixes
- [58939da8](https://github.com/Javier95-svg/creatives-takeover/commit/58939da8) Reviewed discovery, adaptive advice and personalized reading
- [8eead04c](https://github.com/Javier95-svg/creatives-takeover/commit/8eead04c) Scoped memory, continuity, recommendations and 100-case review
- [110d28c6](https://github.com/Javier95-svg/creatives-takeover/commit/110d28c6) Hosted comparisons, interview guidance and citation fixes
- [faf799f4](https://github.com/Javier95-svg/creatives-takeover/commit/faf799f4) Unselected project handling
- [149ac020](https://github.com/Javier95-svg/creatives-takeover/commit/149ac020) Missing evidence and anonymized follow-ups

## Supporting documents

- [Knowledge deployment and controls](https://github.com/Javier95-svg/creatives-takeover/blob/149ac020/docs/pulse-knowledge.md)
- [Local search benchmark](https://github.com/Javier95-svg/creatives-takeover/blob/149ac020/docs/pulse-knowledge-results.md)
- [Review rubric and fixtures](https://github.com/Javier95-svg/creatives-takeover/blob/149ac020/docs/pulse-intelligence-review.md)
- [Five generated answer pairs and review checkpoint](https://github.com/Javier95-svg/creatives-takeover/blob/149ac020/docs/pulse-hosted-review.md)

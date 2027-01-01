# Pulse Knowledge Engine · Claude Code handoff

Report date 1 January 2027. Baseline f05b8bdb on main. The frontend and backend keep the existing Pulse architecture. PMF Lab, plan entitlements, credits and account permissions are unchanged. The FeatureKey type now reflects an existing First Customer Proof entitlement.

## Production state and boundaries

Supabase project rcjlaybjnozqbsoxzboa has migration 20270101200000, pulse-knowledge-indexer, chatbot-streaming and scheduled refresh. Indexing and automatic cleanup of stale index copies are enabled. Retrieval remains off. Never write to stories_articles or podcast_episodes, even for tests. The two source tables have notification triggers. Do not index private projects, interviews, tool outputs, chats or memories. Do not remove legacy infrastructure without separate approval.

The server indexes published Newspaper bodies and podcast descriptions plus the canonical Pedia and guide modules. It refreshes the inventory every 30 minutes and works on ten passages per minute while work remains. The snapshot had 290 sources and 6,371 passages. The conservative 500-character input ceiling, including title and heading, produces shorter passages than the proposed 300–350-token target. Hosted indexing continues independently. At 110 passages the table and indexes used 942,080 bytes. There were zero failed jobs, email-shaped content matches or active unpublished editorial sources at that checkpoint. Recheck after the full build. This is a partial audit, not a complete privacy or cost assessment.

Run this read-only query to verify progress before pilot consideration.

```sql
select source_type, count(*) filter (where available) as eligible,
 count(*) filter (where available and not pending) as ready,
 count(*) filter (where available and pending and attempts >= 5) as stalled
from public.pulse_knowledge_jobs group by source_type;
select mode, indexing, cleanup, last_scan, last_failure from public.pulse_knowledge_settings;
```

## Changes in this follow-up

- Closed 17 Edge type errors in both entrypoints and their dependencies. Web application diagnostics decreased from 2,739 to 2,731, with no new diagnostic lines in the comparison. Repository remediation or an explicit exception is still required before release.
- Invalid planner output skips shared search instead of embedding the original private message. English guide shortcuts use their canonical title. Multilingual cues redirect shortcuts to the existing planner. Translation quality needs live review.
- Deduplicated similar passages and repeated source links. Added stable chunk IDs to evidence, canonical Pedia validation, timeout tests and revision recovery tests.
- Passed 380 targeted tests and the isolated SQL suite, including repeat inventories, interrupted replacement, publication filtering, access denial and stale-copy cleanup. Both Edge entrypoints passed Deno checks.
- The isolated review runner now covers first-offer pricing, interviews, Spanish validation, saved provisional PMF evidence and a topic outside coverage. It records answer text, source links, provider, model, prompt size, usage where returned and time to first token. The dry run completed ten simulated turns. Simulated responses are excluded from quality findings.

## Local retrieval results

The web production build passed. Across three paired runs the previous search found 21/25 English and 0/5 Spanish expected sources in the first five results. Hybrid search found 25/25 and 5/5 respectively. Top-one hits rose from 16 to 28 of 30. Unsupported questions with candidates fell from five to zero. The five project questions bypassed search by explicit intent.

| Local timing | Previous | Hybrid |
| --- | ---: | ---: |
| First lookup with runtime loaded | 124.36 ms | 59.96 ms |
| Warm median | 62.41 ms | 24.80 ms |
| Warm p95 | 80.80 ms | 41.66 ms |

Warm measurements pool 105 non-project queries per variant. The first lookup is a single observation and excludes model loading. These measurements compare two retrieval paths. Hosted cold starts, added latency to a real answer and provider costs remain unmeasured.

## Release gates

Use the fixed dataset and published-only snapshot as described in docs/pulse-knowledge.md. From scripts/pulse-knowledge-eval run node answers.mjs with PULSE_SNAPSHOT set and an authorized local GROQ_API_KEY. Never commit credentials or generated logs. The key was unavailable during this run. The 30/30 retrieval result relies on prepared English topics, including Spanish translations. The five project-only cases use supplied intents. Neither proves live routing. The threshold was calibrated on the same five negative controls. Validate unseen questions.

Review all five pairs with Javier before enabling his account. Check index completeness, hosted latency, project separation, Spanish answers, saved citations, feedback and failure behavior. Keep Groq for restricted or unknown regions while Lovable gateway eligibility remains unresolved. Check capacity before public release. No new paid service was added. Existing model tokens, storage and worker time consume quotas. Require a separate public-release decision. For rollback use `update public.pulse_knowledge_settings set mode='off' where singleton;` without dropping data.

## Legacy dependency inventory

| Component | Classification | Dependencies and proposed disposition |
| --- | --- | --- |
| rag-chat | Replaceable | Admin /rag-test → RAGTest → useRAGChat and the legacy chatbot-streaming branch. Calls embed-text and match_knowledge_chunks with a mismatched argument. Check visitorCountry and Supabase config when retiring. |
| rag-ingest | Replaceable | Admin /rag-test → RAGTest → useRAGIngest. Calls embed-text and upserts knowledge_chunks. Review the admin route before retirement. |
| embed-text | Active dependency | Also used by document-parser. Keep until the document path has a replacement. OpenAI remains paused. |
| knowledge_chunks | Active dependency | Legacy matching, ingestion, document-parser and BizMapChat → DocumentUpload → useDocumentAnalysis cleanup. Hosted function match_knowledge_chunks and trigger trg_touch_knowledge_chunks calling update_updated_at_column. Do not drop. |
| document_chunks and conversation_context_cache | Uncertain | No runtime references identified in the app, public SQL function bodies, public views or scheduled job commands searched. Verify external callers and retention before any removal. |
| Local debug calls | Obsolete candidates | Eight calls to 127.0.0.1 port 7247 remain in chatbot-streaming. Remove only after approval. |

The hosted catalog scan found no matching cron commands or public views. The frontend generated Supabase types, supabase/config.toml and historical migrations remain intact. Preserve migration versions 20251112070001, 20251112070034, 20251112150000, 20260509143000 and 20260511210000. Regenerate types only after separately authorized schema retirement. External users and dynamic SQL are outside the static dependency scan.

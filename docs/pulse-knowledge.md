# Pulse knowledge deployment · 1 January 2027

The server can search published Newspaper bodies, Startup Pedia, podcast descriptions and platform guides while Pulse loads the founder’s own work separately. Only the four public collections enter the index. The planner can provide English terms. The answer can cite validated links by naming the supplied titles. Metadata records passage IDs, ranks via scores, title matches and duration. A title match is a citation heuristic, not proof that a passage supports a claim. Retrieval has a 1.5 second deadline.

## Deployment and controls

Migration 20270101200000 and Edge Functions pulse-knowledge-indexer and chatbot-streaming deployed to rcjlaybjnozqbsoxzboa. The migration starts disabled. Production indexing and stale index cleanup were switched on separately. Retrieval stays off. Server-only search returned results during a smoke test. No original content, prices, account permissions or PMF changes were written.

The scheduled worker checks for due work every minute, inventories every 30 minutes and processes up to ten passages per run. Allow roughly 11 hours for the first 6,371 passages if batches complete at this rate. Check pending jobs and failures before a pilot. Changed content is swapped in once its new revision is complete. Publication checks also run at search time. The worker stops retrying a revision after five failures. Investigate last_failure and the worker logs before resetting attempts.

To disable answers from the new index immediately, run the first statement. The second pauses background work if needed.

```sql
update public.pulse_knowledge_settings set mode='off' where singleton;
update public.pulse_knowledge_settings set indexing=false where singleton;
```

Use built-in gte-small, existing model providers, database storage, scheduled jobs and Edge capacity. No new paid service. Search adds compute and prompt tokens. Actual cost depends on usage and remaining Supabase and provider quotas. Restricted or unknown regions skip the Google-backed gateway on knowledge turns pending verification.

## Evidence for the release decision

[All 40 cases](pulse-knowledge-results.md) · [Inputs and fictional project](../scripts/pulse-knowledge-eval/questions.json)

The snapshot had 179 published articles, 10 podcasts, 66 Pedia entries and 35 guides. Three local runs returned the same top-five totals. The previous catalog and Pedia lookup found 21/30 expected sources including 0/5 Spanish. Hybrid search found 30/30 including 5/5 Spanish. Unsupported candidates fell from 5/5 questions to 0/5. Five project cases bypassed shared search with a supplied intent. Median lookup times across runs were 69–71 ms before and 25–31 ms after, excluding project questions. These are separate lookups, not end-to-end latency.

The local test uses PGlite, a quantized gte-small model and prepared English topic queries for the new search. The 0.844 cutoff was tuned on these same controls. The prior lookup used raw questions and combined Pedia and catalog results. Validate on unseen queries and hosted embeddings. The test does not measure the production planner or guarantee zero false citations.

In scripts/pulse-knowledge-eval run npm ci with modern Node and set PULSE_SNAPSHOT to an external JSON file containing published articles and podcasts arrays. Use the fields in baseline.mjs. Run node schema.mjs and node compare.mjs. Cached vectors and results go to the OS temporary directory. For five real pairs run node answers.mjs with an authorized local GROQ_API_KEY and only the published snapshot. It uses the real Pulse handler, fictional LimaLoop and in-memory storage. No key was available during deployment. Review those pairs before requesting pilot approval. Only then set mode to allowlist with the confirmed account UUID in account_ids. Measure hosted search and answer latency on that account before approving mode all.

377 targeted tests passed and the web build succeeded. Full type checking is still blocked. Deno reported 17 diagnostics in existing pricing, navigation, Pulse activity and legacy chatbot code and dependencies. Repository-wide application type checks also have outstanding errors.

## Retirement proposals awaiting separate approval

- Retire useRAGChat and the legacy chatbot-streaming rag-chat branch after checking callers. Pulse Home returns earlier. Retire useRAGIngest with rag-ingest. Check visitorCountry routing and Supabase function configuration when removing them.
- rag-chat and rag-ingest use embed-text. document-parser also calls it and writes knowledge_chunks. useDocumentAnalysis references that table for cleanup. Preserve document functionality until those paths have replacements. The old 46 rows are chatbot guidelines. The deployed match_knowledge_chunks signature differs from the legacy caller.
- Check external consumers and retention before retiring knowledge_chunks, document_chunks and conversation_context_cache. No active app reads of the last two were found. Retain migration history from 20251112070001, 20251112070034, 20251112150000, 20260509143000 and 20260511210000. Regenerate Supabase types after any future removal.
- Remove eight localhost debug requests to http://127.0.0.1:7247 in chatbot-streaming/index.ts at lines 2855, 2890, 2894, 2990, 3019, 3060, 3112 and 3181 after approval. No legacy components were deleted.

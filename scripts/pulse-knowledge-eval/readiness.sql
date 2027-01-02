-- Read-only preflight. Run with a reporting role that can inspect the Pulse index.
-- Never expose raw evidence, account identifiers, embeddings or secrets.
with published as (
  select 'article' kind,id::text source_id from public.stories_articles where status='published'
  union all
  select 'podcast',id::text from public.podcast_episodes where is_published
), serving as (
  select distinct c.source_type kind,c.source_id
  from public.pulse_knowledge_chunks c
  join public.pulse_knowledge_jobs j using(source_type,source_id)
  where c.active and j.available and c.revision=j.active_revision
), counts as (
  select
    (select count(*) from public.pulse_knowledge_jobs where available) eligible,
    (select count(*) from serving) ready,
    (select count(*) from public.pulse_knowledge_jobs where available and pending) pending,
    (select count(*) from public.pulse_knowledge_jobs where available and attempts>=5) stalled,
    (select count(*) from public.pulse_knowledge_chunks where active) active_passages,
    (select count(*) from published p where not exists (select from serving s where s.kind=p.kind and s.source_id=p.source_id)) missing_published,
    (select count(*) from serving s where s.kind in ('article','podcast') and not exists (select from published p where p.kind=s.kind and p.source_id=s.source_id)) stale_published,
    (select count(*) from public.pulse_knowledge_chunks where active and content ~ '[[:alnum:]._%+-]+@[[:alnum:].-]+[.][[:alpha:]]{2,}') email_like,
    (select count(*) from public.pulse_knowledge_chunks c join public.pulse_knowledge_jobs j using(source_type,source_id)
      where c.active and (not j.available or c.revision is distinct from j.active_revision)) stale_revision,
    (select count(*) from unnest(array['anon','authenticated']) r
     where has_table_privilege(r,'public.pulse_knowledge_chunks','select')
        or has_table_privilege(r,'public.pulse_knowledge_settings','select')
        or has_table_privilege(r,'public.pulse_knowledge_jobs','select')) exposed_roles
)
select s.mode,cardinality(s.account_ids) pilot_accounts,s.indexing,s.last_scan,s.last_failure,counts.*
from public.pulse_knowledge_settings s cross join counts;

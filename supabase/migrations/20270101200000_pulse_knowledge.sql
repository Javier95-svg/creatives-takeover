-- Independent of the legacy RAG schema. Editorial relations are read only.
begin;
create extension if not exists vector;
set local search_path = public, extensions;
create table public.pulse_knowledge_settings (
 singleton boolean primary key default true check(singleton),
 mode text not null default 'off' check(mode in ('off','allowlist','all')),
 account_ids uuid[] not null default '{}',
 indexing boolean not null default false,
 cleanup boolean not null default false,
 next_scan timestamptz not null default now(),
 lease uuid, lease_until timestamptz, last_scan timestamptz, last_failure timestamptz
);
insert into public.pulse_knowledge_settings(singleton) values(true);

create table public.pulse_knowledge_jobs (
 source_type text not null check(source_type in ('article','podcast','pedia','guide')),
 source_id text not null,
 revision text not null,
 active_revision text,
 pending boolean generated always as (active_revision is distinct from revision) stored,
 available boolean not null default true,
 attempts integer not null default 0,
 due_at timestamptz not null default now(),
 primary key(source_type,source_id)
);
create table public.pulse_knowledge_chunks (
 id bigint generated always as identity primary key,
 source_type text not null, source_id text not null, revision text not null,
 title text not null, section_heading text not null, route text not null check(route like '/%' and route not like '//%'),
 content text not null check(length(content) between 1 and 500),
 content_hash text not null, source_updated_at timestamptz, chunk_index integer not null,
 index_version integer not null default 1, indexed_at timestamptz not null default now(),
 embedding vector(384) not null, active boolean not null default false,
 document tsvector generated always as (
   setweight(to_tsvector('english',title),'A') || setweight(to_tsvector('english',section_heading),'B') ||
   setweight(to_tsvector('english',content),'C')
 ) stored,
 unique(source_type,source_id,revision,chunk_index),
 foreign key(source_type,source_id) references public.pulse_knowledge_jobs on delete cascade
);
create index pulse_knowledge_semantic on public.pulse_knowledge_chunks using hnsw(embedding vector_cosine_ops) where active;
create index pulse_knowledge_words on public.pulse_knowledge_chunks using gin(document) where active;
create index pulse_knowledge_hash on public.pulse_knowledge_chunks(content_hash);

alter table public.pulse_knowledge_settings enable row level security;
alter table public.pulse_knowledge_jobs enable row level security;
alter table public.pulse_knowledge_chunks enable row level security;
revoke all on public.pulse_knowledge_settings,public.pulse_knowledge_jobs,public.pulse_knowledge_chunks from public,anon,authenticated;
grant all on public.pulse_knowledge_settings,public.pulse_knowledge_jobs,public.pulse_knowledge_chunks to service_role;
grant usage,select on sequence public.pulse_knowledge_chunks_id_seq to service_role;

-- A complete inventory is submitted only after all four reads succeed.
create function public.pulse_knowledge_inventory(token uuid, sources jsonb)
returns void language plpgsql set search_path=public,pg_temp as $$
declare purge boolean;
begin
 select cleanup into strict purge from pulse_knowledge_settings where lease=token and lease_until>now() and indexing for update;
 if jsonb_typeof(sources) is distinct from 'array' or jsonb_array_length(sources)=0 then raise exception 'incomplete inventory'; end if;
 insert into pulse_knowledge_jobs as j(source_type,source_id,revision)
 select x.kind,x.id,x.rev from jsonb_to_recordset(sources) x(kind text,id text,rev text)
 on conflict(source_type,source_id) do update set available=true, revision=excluded.revision,attempts=0,due_at=now()
 where j.revision<>excluded.revision or not j.available;
 update pulse_knowledge_jobs j set available=false where available and not exists (
   select from jsonb_to_recordset(sources) x(kind text,id text) where x.kind=j.source_type and x.id=j.source_id
 );
 update pulse_knowledge_chunks c set active=false from pulse_knowledge_jobs j
 where c.source_type=j.source_type and c.source_id=j.source_id and not j.available and c.active;
 update pulse_knowledge_jobs set active_revision=null where not available;
 if purge then
   delete from pulse_knowledge_jobs where not available;
   delete from pulse_knowledge_chunks c using pulse_knowledge_jobs j where c.source_type=j.source_type
    and c.source_id=j.source_id and not c.active and c.revision<>j.revision;
 end if;
 update pulse_knowledge_settings set last_scan=now(),next_scan=now()+interval '30 minutes' where singleton;
end $$;

create function public.pulse_knowledge_activate(token uuid,kind text,source_key text,rev text,expected integer)
returns void language plpgsql set search_path=public,pg_temp as $$
begin
 perform 1 from pulse_knowledge_settings where lease=token and lease_until>now() and indexing for update;
 if not found then raise exception 'lease expired'; end if;
 update pulse_knowledge_jobs set active_revision=rev,attempts=0 where source_type=kind and source_id=source_key and revision=rev and available;
 if not found or expected<>(select count(*) from pulse_knowledge_chunks where source_type=kind and source_id=source_key and revision=rev)
 then raise exception 'incomplete revision'; end if;
 update pulse_knowledge_chunks set active=(revision=rev) where source_type=kind and source_id=source_key and (active or revision=rev);
end $$;

create function public.search_pulse_knowledge(q text, query_embedding vector(384))
returns table(chunk_id text,source_type text,source_id text,title text,section_heading text,route text,content text,
 source_updated_at timestamptz,score double precision,similarity double precision,keyword_score real)
language sql stable security invoker set search_path=public,extensions,pg_temp set statement_timeout='1100ms' as $$
 with terms as (
   select to_tsquery('english',nullif(string_agg(quote_literal(word),' | '),'')) as words
   from unnest(tsvector_to_array(to_tsvector('english',left(q,240)))) word
 ), semantic as (
   select id,row_number() over(order by embedding <=> query_embedding) as pos
   from pulse_knowledge_chunks where active order by embedding <=> query_embedding limit 20
 ), lexical as (
   select id,row_number() over(order by ts_rank_cd(document,words) desc,id) as pos
   from pulse_knowledge_chunks,terms where active and document @@ words order by ts_rank_cd(document,words) desc,id limit 20
 ), candidates as (
   select c.*,coalesce(1.0/(60+s.pos),0)+coalesce(1.0/(60+l.pos),0) as fusion,
      1-(c.embedding <=> query_embedding) as sim,coalesce(ts_rank_cd(c.document,t.words),0) as kw
   from semantic s full join lexical l using(id) join pulse_knowledge_chunks c using(id)
   join pulse_knowledge_jobs j on j.source_type=c.source_type and j.source_id=c.source_id and j.available and j.active_revision=c.revision
   cross join terms t
   where (case c.source_type
     when 'article' then exists(select from stories_articles a where a.id::text=c.source_id and a.status='published' and a.slug=substring(c.route from 12))
     when 'podcast' then exists(select from podcast_episodes p where p.id::text=c.source_id and p.is_published)
     else true end)
 ), ranked as (
   select *,row_number() over(partition by source_type,source_id order by fusion desc,sim desc,id) as within_source
   from candidates where sim>=0.844 and length(trim(q))>0
 )
 select id::text,source_type,source_id,title,section_heading,route,content,source_updated_at,fusion::double precision,sim,kw
 from ranked where within_source<=2 order by fusion desc,sim desc,id limit 6
$$;
revoke all on function public.search_pulse_knowledge(text,vector),public.pulse_knowledge_inventory(uuid,jsonb),public.pulse_knowledge_activate(uuid,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.search_pulse_knowledge(text,vector),public.pulse_knowledge_inventory(uuid,jsonb),public.pulse_knowledge_activate(uuid,text,text,text,integer) to service_role;

-- Hosted scheduler. Only dispatch while work is due, including resumable batches.
create function public.dispatch_pulse_knowledge() returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare base text; secret text;
begin
 if not exists(select from pulse_knowledge_settings where indexing and coalesce(lease_until,'-infinity')<now()
   and (next_scan<=now() or exists(select from pulse_knowledge_jobs where available and active_revision is distinct from revision and due_at<=now() and attempts<5))) then return; end if;
 select value into base from private.service_config where key='supabase_url';
 select value into secret from private.service_config where key='supabase_service_key';
 if base is null or secret is null then raise exception 'missing job configuration';end if;
 perform net.http_post(url:=base||'/functions/v1/pulse-knowledge-indexer',
  headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||secret),
  body:='{}'::jsonb,timeout_milliseconds:=45000);
end $$;
revoke all on function public.dispatch_pulse_knowledge() from public,anon,authenticated;
select cron.schedule('pulse-knowledge-refresh','* * * * *','select public.dispatch_pulse_knowledge()');
commit;

-- PMF Lab: finding the right people to interview, from several sources.
--
-- One search = a run (pmf_customer_discovery) with steps in a queue
-- (pmf_discovery_steps, same lease pattern as gtm_research_steps). Every person
-- it suggests keeps the words that justify them (pmf_lead_evidence). Places
-- where customers meet are shared for 30 days: they never contain people.

BEGIN;

-- 1. The run. Only the server writes it: credits and the free search depend on it.
ALTER TABLE public.pmf_customer_discovery
  ADD COLUMN IF NOT EXISTS engine smallint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'completed',
  ADD COLUMN IF NOT EXISTS customer_kind text,
  ADD COLUMN IF NOT EXISTS plan jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS suggested_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reservation_id uuid,
  ADD COLUMN IF NOT EXISTS credits_charged integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS finished_at timestamptz;
ALTER TABLE public.pmf_customer_discovery DROP CONSTRAINT IF EXISTS pmf_customer_discovery_status_check;
ALTER TABLE public.pmf_customer_discovery ADD CONSTRAINT pmf_customer_discovery_status_check
  CHECK (status IN ('running','completed','failed'));
CREATE UNIQUE INDEX IF NOT EXISTS pmf_customer_discovery_one_running
  ON public.pmf_customer_discovery (validation_context_id) WHERE status = 'running';
ALTER TABLE public.pmf_customer_discovery ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own pmf_customer_discovery" ON public.pmf_customer_discovery;
DROP POLICY IF EXISTS "Founders read their searches" ON public.pmf_customer_discovery;
CREATE POLICY "Founders read their searches" ON public.pmf_customer_discovery FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);
REVOKE ALL ON public.pmf_customer_discovery FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.pmf_customer_discovery TO authenticated;
GRANT ALL ON public.pmf_customer_discovery TO service_role;

-- 2. The queue: one failing source never stops the others.
CREATE TABLE IF NOT EXISTS public.pmf_discovery_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.pmf_customer_discovery(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key text NOT NULL CHECK (key IN ('plan','places','companies','hackernews','finish')),
  batch integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed','skipped')),
  attempt integer NOT NULL DEFAULT 0,
  found integer NOT NULL DEFAULT 0,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  error text,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, key, batch)
);
CREATE INDEX IF NOT EXISTS pmf_discovery_steps_due ON public.pmf_discovery_steps (next_attempt_at) WHERE status IN ('queued','running');
CREATE INDEX IF NOT EXISTS pmf_discovery_steps_user ON public.pmf_discovery_steps (user_id);
CREATE INDEX IF NOT EXISTS pmf_discovery_steps_health ON public.pmf_discovery_steps (key, finished_at DESC);
ALTER TABLE public.pmf_discovery_steps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pmf_discovery_steps FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.pmf_discovery_steps TO service_role;

CREATE OR REPLACE FUNCTION public.claim_pmf_discovery_step_v1(p_lease_seconds integer DEFAULT 120)
RETURNS SETOF public.pmf_discovery_steps LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  UPDATE public.pmf_discovery_steps s
     SET status = 'running', attempt = s.attempt + 1,
         lease_until = now() + make_interval(secs => GREATEST(15, LEAST(p_lease_seconds, 300)))
   WHERE s.id = (
     SELECT d.id FROM public.pmf_discovery_steps d JOIN public.pmf_customer_discovery r ON r.id = d.run_id
      WHERE r.status = 'running'
        AND ((d.status = 'queued' AND d.next_attempt_at <= now()) OR (d.status = 'running' AND d.lease_until < now()))
      ORDER BY d.next_attempt_at, d.created_at FOR UPDATE OF d SKIP LOCKED LIMIT 1)
  RETURNING s.*;
$$;
REVOKE ALL ON FUNCTION public.claim_pmf_discovery_step_v1(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pmf_discovery_step_v1(integer) TO service_role;

-- 3. People: what the search knows about them, and what it does not.
ALTER TABLE public.pmf_discovery_leads
  ADD COLUMN IF NOT EXISTS company text,
  ADD COLUMN IF NOT EXISTS place text,
  ADD COLUMN IF NOT EXISTS customer_kind text,
  ADD COLUMN IF NOT EXISTS score_parts jsonb,
  ADD COLUMN IF NOT EXISTS score_version smallint,
  ADD COLUMN IF NOT EXISTS likelihood text,
  ADD COLUMN IF NOT EXISTS contact_route text,
  ADD COLUMN IF NOT EXISTS picked_for_pain boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS person_key text;
ALTER TABLE public.pmf_discovery_leads DROP CONSTRAINT IF EXISTS pmf_discovery_leads_source_check;
ALTER TABLE public.pmf_discovery_leads ADD CONSTRAINT pmf_discovery_leads_source_check
  CHECK (source IN ('reddit','platform','hackernews','company','x','linkedin','web','network','referral','demo','gtm','event'));
ALTER TABLE public.pmf_discovery_leads DROP CONSTRAINT IF EXISTS pmf_discovery_leads_likelihood_check;
ALTER TABLE public.pmf_discovery_leads ADD CONSTRAINT pmf_discovery_leads_likelihood_check
  CHECK (likelihood IS NULL OR likelihood IN ('warm','possible','cold'));
CREATE INDEX IF NOT EXISTS pmf_discovery_leads_person ON public.pmf_discovery_leads (user_id, validation_context_id, person_key);

CREATE TABLE IF NOT EXISTS public.pmf_lead_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.pmf_discovery_leads(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('role','organisation','place','problem','workaround')),
  quote text NOT NULL CHECK (length(quote) BETWEEN 1 AND 400),
  url text NOT NULL,
  said_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lead_id, kind)
);
CREATE INDEX IF NOT EXISTS pmf_lead_evidence_user ON public.pmf_lead_evidence (user_id);
ALTER TABLE public.pmf_lead_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pmf_lead_evidence FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.pmf_lead_evidence TO authenticated;
GRANT ALL ON public.pmf_lead_evidence TO service_role;
DROP POLICY IF EXISTS "Founders read their evidence" ON public.pmf_lead_evidence;
CREATE POLICY "Founders read their evidence" ON public.pmf_lead_evidence FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 4. One opt-out covers companies and people.
ALTER TABLE public.gtm_suppressions ADD COLUMN IF NOT EXISTS profile_url text;
DROP INDEX IF EXISTS public.gtm_suppressions_domain_email;
CREATE UNIQUE INDEX gtm_suppressions_domain_email
  ON public.gtm_suppressions (domain, COALESCE(email, ''), COALESCE(profile_url, ''));

-- Saves what one step found. Returns how many people are new to this idea.
-- The same person is one row: same profile link, or same full name and company.
CREATE OR REPLACE FUNCTION public.save_pmf_discovery_people_v1(p_run_id uuid, p_people jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_run public.pmf_customer_discovery%ROWTYPE;
  v jsonb; e jsonb;
  v_id uuid;
  v_new integer := 0;
  v_source text; v_profile text; v_key text;
BEGIN
  SELECT * INTO v_run FROM public.pmf_customer_discovery WHERE id = p_run_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown search'; END IF;
  FOR v IN SELECT value FROM jsonb_array_elements(COALESCE(p_people, '[]'::jsonb)) LOOP
    -- Two sources can finish together: ten people is still the most.
    EXIT WHEN v_run.suggested_count + v_new >= 10;
    v_source := v ->> 'source';
    v_profile := NULLIF(v ->> 'profileUrl', '');
    v_key := v ->> 'personKey';
    IF v_source IS NULL OR v_source NOT IN ('hackernews','company') OR NULLIF(v_key, '') IS NULL OR NULLIF(btrim(v ->> 'name'), '') IS NULL THEN CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM public.gtm_suppressions s WHERE s.email IS NULL AND (
        (s.profile_url IS NULL AND s.domain = NULLIF(v ->> 'domain', '')) OR lower(rtrim(s.profile_url, '/')) = lower(rtrim(v_profile, '/')))) THEN CONTINUE; END IF;

    SELECT id INTO v_id FROM public.pmf_discovery_leads l
     WHERE l.user_id = v_run.user_id AND l.validation_context_id = v_run.validation_context_id
       AND (l.person_key = v_key OR (v_source = 'hackernews' AND lower(l.profile_url) = lower(v_profile)))
     LIMIT 1;
    IF v_id IS NULL THEN
      INSERT INTO public.pmf_discovery_leads (
        user_id, validation_context_id, source, normalized_username, username, display_name, first_discovery_id, person_key,
        relationship, picked_for_pain)
      VALUES (v_run.user_id, v_run.validation_context_id, v_source, left(v_key, 200), left(v ->> 'name', 80), left(v ->> 'name', 80), p_run_id, v_key,
        'stranger', COALESCE((v ->> 'pickedForPain')::boolean, false))
      ON CONFLICT (user_id, validation_context_id, source, normalized_username) DO UPDATE SET person_key = EXCLUDED.person_key
      RETURNING id INTO v_id;
      v_new := v_new + 1;
    ELSE
      UPDATE public.pmf_discovery_leads SET occurrence_count = occurrence_count + 1 WHERE id = v_id;
    END IF;
    -- What the founder wrote themselves (role, group, notes, status) is kept.
    UPDATE public.pmf_discovery_leads SET
      role = COALESCE(role, left(v ->> 'role', 200)), company = left(v ->> 'company', 160), place = left(v ->> 'place', 120),
      customer_group = COALESCE(customer_group, left(v ->> 'group', 60)), customer_kind = v_run.customer_kind,
      profile_url = COALESCE(v_profile, profile_url), latest_permalink = NULLIF(v ->> 'permalink', ''),
      latest_pain_quote = COALESCE(left(NULLIF(v ->> 'problemQuote', ''), 400), latest_pain_quote),
      rank_score = LEAST(100, GREATEST(0, COALESCE((v ->> 'score')::integer, 0))),
      score_parts = v -> 'parts', score_version = 1, likelihood = v ->> 'likelihood', contact_route = NULLIF(v ->> 'contactRoute', ''),
      latest_discovery_id = p_run_id, last_seen_at = now()
    WHERE id = v_id;
    FOR e IN SELECT value FROM jsonb_array_elements(COALESCE(v -> 'evidence', '[]'::jsonb)) LOOP
      INSERT INTO public.pmf_lead_evidence (user_id, lead_id, kind, quote, url, said_on)
      VALUES (v_run.user_id, v_id, e ->> 'kind', left(e ->> 'quote', 400), left(e ->> 'url', 500), NULLIF(e ->> 'saidOn', '')::date)
      ON CONFLICT (lead_id, kind) DO UPDATE SET quote = EXCLUDED.quote, url = EXCLUDED.url, said_on = EXCLUDED.said_on;
    END LOOP;
  END LOOP;
  UPDATE public.pmf_customer_discovery SET suggested_count = suggested_count + v_new WHERE id = p_run_id;
  RETURN v_new;
END $$;
REVOKE ALL ON FUNCTION public.save_pmf_discovery_people_v1(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_pmf_discovery_people_v1(uuid, jsonb) TO service_role;

-- 5. Places where customers meet: shared, because they contain no people.
CREATE TABLE IF NOT EXISTS public.pmf_source_places (
  cache_key text PRIMARY KEY,
  places jsonb NOT NULL,
  found_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.pmf_source_places ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pmf_source_places FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.pmf_source_places TO service_role;

-- Asking an organiser for one introduction, and what came of it.
CREATE TABLE IF NOT EXISTS public.pmf_place_asks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  validation_context_id uuid NOT NULL REFERENCES public.prebuild_validation_contexts(id) ON DELETE CASCADE,
  place_name text NOT NULL CHECK (length(btrim(place_name)) BETWEEN 1 AND 120),
  place_url text NOT NULL CHECK (place_url ~* '^https?://' AND length(place_url) <= 500),
  asked_for text NOT NULL CHECK (asked_for IN ('introduction','question')),
  outcome text NOT NULL DEFAULT 'waiting' CHECK (outcome IN ('waiting','introduced','answered','no')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (validation_context_id, place_url)
);
CREATE INDEX IF NOT EXISTS pmf_place_asks_user ON public.pmf_place_asks (user_id);
ALTER TABLE public.pmf_place_asks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pmf_place_asks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pmf_place_asks TO authenticated;
GRANT ALL ON public.pmf_place_asks TO service_role;
DROP POLICY IF EXISTS "Founders manage their asks" ON public.pmf_place_asks;
CREATE POLICY "Founders manage their asks" ON public.pmf_place_asks FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id AND EXISTS (
    SELECT 1 FROM public.prebuild_validation_contexts c WHERE c.id = validation_context_id AND c.user_id = (SELECT auth.uid())));

-- 6. A conversation remembers whether the person was picked for complaining,
-- even after the person is deleted from the list.
ALTER TABLE public.pmf_interviews ADD COLUMN IF NOT EXISTS picked_for_pain boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.set_pmf_interview_picked_for_pain()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.source_lead_id IS NULL THEN NEW.picked_for_pain := OLD.picked_for_pain; RETURN NEW; END IF;
  NEW.picked_for_pain := COALESCE((SELECT l.picked_for_pain FROM public.pmf_discovery_leads l
    WHERE l.id = NEW.source_lead_id AND l.user_id = NEW.user_id), false);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.set_pmf_interview_picked_for_pain() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS pmf_interview_picked_for_pain ON public.pmf_interviews;
CREATE TRIGGER pmf_interview_picked_for_pain BEFORE INSERT OR UPDATE OF source_lead_id, picked_for_pain ON public.pmf_interviews
  FOR EACH ROW EXECUTE FUNCTION public.set_pmf_interview_picked_for_pain();

-- 7. Real reply rates. Accounts of the team are left out.
CREATE OR REPLACE VIEW public.pmf_real_invitations WITH (security_invoker = true) AS
  SELECT l.user_id, l.source, l.customer_kind,
    l.source IN ('network','referral','demo') OR COALESCE(l.relationship IN ('introduced','friend_family'), false) AS warm,
    l.replied_at IS NOT NULL OR l.status IN ('replied','interview_scheduled','interviewed') AS replied,
    l.interview_scheduled_at IS NOT NULL OR l.interviewed_at IS NOT NULL OR l.status IN ('interview_scheduled','interviewed') AS agreed,
    l.interviewed_at IS NOT NULL OR l.status = 'interviewed' AS interviewed
  FROM public.pmf_discovery_leads l JOIN auth.users u ON u.id = l.user_id
  WHERE (l.contacted_at IS NOT NULL OR l.interview_scheduled_at IS NOT NULL)
    AND COALESCE(u.email, '') NOT ILIKE '%@creatives-takeover.com'
    AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = l.user_id AND r.role::text = 'admin');
REVOKE ALL ON public.pmf_real_invitations FROM PUBLIC, anon, authenticated, service_role;

-- For choosing sources: only once a source has 20 invitations for a kind of customer.
CREATE OR REPLACE FUNCTION public.pmf_source_reply_rates_v1()
RETURNS TABLE (customer_kind text, source text, invited bigint, replied bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT i.customer_kind, i.source, count(*), count(*) FILTER (WHERE i.replied)
  FROM public.pmf_real_invitations i WHERE i.customer_kind IS NOT NULL GROUP BY 1, 2 HAVING count(*) >= 20;
$$;
REVOKE ALL ON FUNCTION public.pmf_source_reply_rates_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pmf_source_reply_rates_v1() TO service_role;

-- For founders: how many people say yes, once 100 real invitations exist on a
-- side. Null until then, so no number is ever invented.
CREATE OR REPLACE FUNCTION public.pmf_measured_yes_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'warm', CASE WHEN count(*) FILTER (WHERE warm) >= 100 THEN round(100.0 * count(*) FILTER (WHERE warm AND agreed) / count(*) FILTER (WHERE warm)) END,
    'cold', CASE WHEN count(*) FILTER (WHERE NOT warm) >= 100 THEN round(100.0 * count(*) FILTER (WHERE NOT warm AND agreed) / count(*) FILTER (WHERE NOT warm)) END)
  FROM public.pmf_real_invitations;
$$;
REVOKE ALL ON FUNCTION public.pmf_measured_yes_v1() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pmf_measured_yes_v1() TO authenticated, service_role;

-- 8. The admin report: does finding people work, by source and kind of customer?
CREATE OR REPLACE FUNCTION public.admin_pmf_discovery_v1()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.is_admin_user() THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  WITH accounts AS (
    SELECT u.id FROM auth.users u WHERE COALESCE(u.email, '') NOT ILIKE '%@creatives-takeover.com'
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role::text = 'admin')
  ), runs AS (
    SELECT d.* FROM public.pmf_customer_discovery d JOIN accounts a ON a.id = d.user_id WHERE d.engine = 2 AND d.status <> 'running'
  ), found AS (
    SELECT l.*, l.status <> 'dismissed' OR l.contacted_at IS NOT NULL AS kept, l.contacted_at IS NOT NULL OR l.interview_scheduled_at IS NOT NULL AS wrote,
      l.interview_scheduled_at IS NOT NULL OR l.interviewed_at IS NOT NULL AS agreed, l.interviewed_at IS NOT NULL AS held
    FROM public.pmf_discovery_leads l JOIN accounts a ON a.id = l.user_id WHERE l.score_version IS NOT NULL
  ), searched AS (
    SELECT user_id, min(created_at) AS first_at FROM runs GROUP BY 1
  ), held AS (
    SELECT s.user_id, (SELECT count(*) FROM public.pmf_interviews i WHERE i.user_id = s.user_id
      AND i.created_at BETWEEN s.first_at AND s.first_at + interval '21 days') AS n FROM searched s
  )
  SELECT jsonb_build_object(
    'founders', (SELECT count(*) FROM searched),
    'interviewsPerFounder', (SELECT round(avg(n), 1) FROM held),
    'enough', jsonb_build_object('done', (SELECT count(*) FROM runs WHERE suggested_count >= 5), 'of', (SELECT count(*) FROM runs)),
    'kept', jsonb_build_object('done', (SELECT count(*) FROM found WHERE kept), 'of', (SELECT count(*) FROM found)),
    'contacted', jsonb_build_object('done', (SELECT count(*) FROM found WHERE wrote), 'of', (SELECT count(*) FROM found WHERE kept)),
    'agreed', jsonb_build_object('done', (SELECT count(*) FROM found WHERE agreed), 'of', (SELECT count(*) FROM found WHERE wrote)),
    'held', jsonb_build_object('done', (SELECT count(*) FROM found WHERE held), 'of', (SELECT count(*) FROM found WHERE agreed)),
    'introductions', jsonb_build_object('done', (SELECT count(*) FROM public.pmf_place_asks p JOIN accounts a ON a.id = p.user_id WHERE p.outcome = 'introduced'),
      'of', (SELECT count(*) FROM public.pmf_place_asks p JOIN accounts a ON a.id = p.user_id WHERE p.asked_for = 'introduction')),
    'spentUsd', (SELECT COALESCE(round(sum(est_cost_usd), 2), 0) FROM public.provider_spend_ledger s WHERE s.feature = 'PMF_DISCOVERY'),
    'bySource', COALESCE((SELECT jsonb_agg(t ORDER BY t.suggested DESC) FROM (
      SELECT source, customer_kind AS kind, count(*) AS suggested, count(*) FILTER (WHERE kept) AS kept, count(*) FILTER (WHERE wrote) AS contacted,
        count(*) FILTER (WHERE agreed) AS agreed, count(*) FILTER (WHERE held) AS held FROM found GROUP BY 1, 2) t), '[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.admin_pmf_discovery_v1() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_pmf_discovery_v1() TO authenticated, service_role;

-- 9. Wake the worker every minute when something is waiting; clean up daily.
CREATE OR REPLACE FUNCTION public.dispatch_pmf_discovery_worker()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_url text := (SELECT value FROM private.service_config WHERE key = 'supabase_url');
  v_key text := (SELECT value FROM private.service_config WHERE key = 'supabase_service_key');
BEGIN
  IF v_url IS NULL OR v_key IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.pmf_discovery_steps s JOIN public.pmf_customer_discovery r ON r.id = s.run_id
     WHERE r.status = 'running' AND ((s.status = 'queued' AND s.next_attempt_at <= now()) OR (s.status = 'running' AND s.lease_until < now()))
  ) THEN RETURN; END IF;
  PERFORM net.http_post(url := v_url || '/functions/v1/pmf-discovery-worker',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := '{"source":"sweeper"}'::jsonb, timeout_milliseconds := 5000);
END $$;
REVOKE ALL ON FUNCTION public.dispatch_pmf_discovery_worker() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('pmf-discovery-sweeper', '* * * * *', 'SELECT public.dispatch_pmf_discovery_worker()');
SELECT cron.schedule('pmf-discovery-prune-daily', '50 3 * * *',
  $$DELETE FROM public.pmf_source_places WHERE found_at < now() - interval '30 days'; DELETE FROM public.pmf_discovery_steps WHERE created_at < now() - interval '30 days';$$);

COMMIT;

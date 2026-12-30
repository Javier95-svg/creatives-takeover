-- PMF Lab as a decision system (2026-12-30).
-- Transcripts and findings are private to the founder. The verdict itself is
-- computed by code (supabase/functions/_shared/pmf-verdict.ts).

-- 1. What we are testing: the customer, the problem, and their groups.
ALTER TABLE public.prebuild_validation_contexts
  ADD COLUMN IF NOT EXISTS pmf_setup jsonb;

ALTER TABLE public.journey_assumptions
  ADD COLUMN IF NOT EXISTS validation_context_id uuid REFERENCES public.prebuild_validation_contexts(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS claim_key text,
  ADD COLUMN IF NOT EXISTS disproof text;
ALTER TABLE public.journey_assumptions DROP CONSTRAINT IF EXISTS journey_assumptions_claim_key_check;
ALTER TABLE public.journey_assumptions ADD CONSTRAINT journey_assumptions_claim_key_check
  CHECK (claim_key IS NULL OR claim_key IN ('problem','priority','gap','commitment','fit'));
CREATE UNIQUE INDEX IF NOT EXISTS journey_assumptions_context_claim_key
  ON public.journey_assumptions (validation_context_id, claim_key) WHERE claim_key IS NOT NULL;

-- 2. People: more places to find them, a "replied" step, and why they fit.
ALTER TABLE public.pmf_discovery_leads
  ADD COLUMN IF NOT EXISTS customer_group text,
  ADD COLUMN IF NOT EXISTS role text,
  ADD COLUMN IF NOT EXISTS personal_detail text,
  ADD COLUMN IF NOT EXISTS referred_by text,
  ADD COLUMN IF NOT EXISTS relationship text,
  ADD COLUMN IF NOT EXISTS replied_at timestamptz;
ALTER TABLE public.pmf_discovery_leads DROP CONSTRAINT IF EXISTS pmf_discovery_leads_source_check;
ALTER TABLE public.pmf_discovery_leads ADD CONSTRAINT pmf_discovery_leads_source_check
  CHECK (source IN ('reddit','platform','hackernews','x','linkedin','web','network','referral','demo','gtm','event'));
ALTER TABLE public.pmf_discovery_leads DROP CONSTRAINT IF EXISTS pmf_discovery_leads_status_check;
ALTER TABLE public.pmf_discovery_leads ADD CONSTRAINT pmf_discovery_leads_status_check
  CHECK (status IN ('new','saved','contacted','replied','interview_scheduled','interviewed','dismissed'));
ALTER TABLE public.pmf_discovery_leads DROP CONSTRAINT IF EXISTS pmf_discovery_leads_relationship_check;
ALTER TABLE public.pmf_discovery_leads ADD CONSTRAINT pmf_discovery_leads_relationship_check
  CHECK (relationship IS NULL OR relationship IN ('stranger','introduced','friend_family'));

-- 3. Conversations.
ALTER TABLE public.pmf_interviews
  ADD COLUMN IF NOT EXISTS talked_on date,
  ADD COLUMN IF NOT EXISTS target_match text NOT NULL DEFAULT 'yes',
  ADD COLUMN IF NOT EXISTS relationship text,
  ADD COLUMN IF NOT EXISTS found_through text;
ALTER TABLE public.pmf_interviews DROP CONSTRAINT IF EXISTS pmf_interviews_target_match_check;
ALTER TABLE public.pmf_interviews ADD CONSTRAINT pmf_interviews_target_match_check
  CHECK (target_match IN ('yes','unsure','no'));
ALTER TABLE public.pmf_interviews DROP CONSTRAINT IF EXISTS pmf_interviews_relationship_check;
ALTER TABLE public.pmf_interviews ADD CONSTRAINT pmf_interviews_relationship_check
  CHECK (relationship IS NULL OR relationship IN ('stranger','introduced','friend_family'));

CREATE TABLE IF NOT EXISTS public.pmf_interview_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  validation_context_id uuid NOT NULL REFERENCES public.prebuild_validation_contexts(id) ON DELETE CASCADE,
  interview_id uuid NOT NULL REFERENCES public.pmf_interviews(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('transcript','notes')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 120000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pmf_interview_sources_interview ON public.pmf_interview_sources (interview_id);
CREATE INDEX IF NOT EXISTS pmf_interview_sources_context ON public.pmf_interview_sources (validation_context_id);
CREATE INDEX IF NOT EXISTS pmf_interview_sources_user ON public.pmf_interview_sources (user_id);

CREATE TABLE IF NOT EXISTS public.pmf_evidence_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  validation_context_id uuid NOT NULL REFERENCES public.prebuild_validation_contexts(id) ON DELETE CASCADE,
  interview_id uuid NOT NULL REFERENCES public.pmf_interviews(id) ON DELETE CASCADE,
  source_id uuid REFERENCES public.pmf_interview_sources(id) ON DELETE SET NULL,
  claim text NOT NULL CHECK (claim IN ('problem','priority','gap','commitment','fit','other_problem')),
  supports boolean NOT NULL,
  strength text NOT NULL CHECK (strength IN ('opinion','general','example','active','committed')),
  statement text NOT NULL CHECK (length(btrim(statement)) BETWEEN 3 AND 600),
  quote text CHECK (quote IS NULL OR length(quote) <= 1000),
  origin text NOT NULL DEFAULT 'you_reported' CHECK (origin IN ('they_said','you_reported','ai_reading')),
  theme text CHECK (theme IS NULL OR length(theme) <= 120),
  status text NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','accepted','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- "They said it" is only ever a quote the server found in the transcript.
  CONSTRAINT pmf_evidence_items_quote_origin CHECK (origin <> 'they_said' OR quote IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS pmf_evidence_items_context ON public.pmf_evidence_items (validation_context_id, status);
CREATE INDEX IF NOT EXISTS pmf_evidence_items_interview ON public.pmf_evidence_items (interview_id);
CREATE INDEX IF NOT EXISTS pmf_evidence_items_source ON public.pmf_evidence_items (source_id);
CREATE INDEX IF NOT EXISTS pmf_evidence_items_user ON public.pmf_evidence_items (user_id);

ALTER TABLE public.pmf_interview_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pmf_evidence_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pmf_interview_sources, public.pmf_evidence_items FROM PUBLIC, anon, authenticated;
-- Transcripts are saved by the server; the founder can read and delete them.
GRANT SELECT, DELETE ON public.pmf_interview_sources TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pmf_evidence_items TO authenticated;
GRANT ALL ON public.pmf_interview_sources, public.pmf_evidence_items TO service_role;

DROP POLICY IF EXISTS "Founders read their transcripts" ON public.pmf_interview_sources;
CREATE POLICY "Founders read their transcripts" ON public.pmf_interview_sources
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Founders delete their transcripts" ON public.pmf_interview_sources;
CREATE POLICY "Founders delete their transcripts" ON public.pmf_interview_sources
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Founders manage their findings" ON public.pmf_evidence_items;
CREATE POLICY "Founders manage their findings" ON public.pmf_evidence_items
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id AND EXISTS (
    SELECT 1 FROM public.pmf_interviews i
    WHERE i.id = interview_id AND i.user_id = (SELECT auth.uid()) AND i.validation_context_id = pmf_evidence_items.validation_context_id));

-- A founder can add and correct findings, but never label one "They said it".
CREATE OR REPLACE FUNCTION public.guard_pmf_evidence_item()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.origin := 'you_reported'; NEW.quote := NULL; NEW.source_id := NULL;
    ELSE
      NEW.origin := OLD.origin; NEW.quote := OLD.quote; NEW.user_id := OLD.user_id;
      NEW.interview_id := OLD.interview_id; NEW.validation_context_id := OLD.validation_context_id;
      IF NEW.source_id IS NOT NULL THEN NEW.source_id := OLD.source_id; END IF;
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_pmf_evidence_item ON public.pmf_evidence_items;
CREATE TRIGGER guard_pmf_evidence_item BEFORE INSERT OR UPDATE ON public.pmf_evidence_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_pmf_evidence_item();

-- 4. Verdict history lives in pmf_analysis_results, without a score.
ALTER TABLE public.pmf_analysis_results
  ADD COLUMN IF NOT EXISTS rules_version text,
  ADD COLUMN IF NOT EXISTS is_firm boolean,
  ADD COLUMN IF NOT EXISTS cause_interview_id uuid REFERENCES public.pmf_interviews(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS pmf_analysis_results_cause_interview ON public.pmf_analysis_results (cause_interview_id);

CREATE OR REPLACE FUNCTION public.ledger_from_pmf()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_decision text := COALESCE(NULLIF(NEW.analysis_data ->> 'decision', ''), NULLIF(NEW.verdict, ''), 'result');
BEGIN
  IF NEW.superseded_at IS NULL THEN
    PERFORM public.record_project_memory(NEW.user_id, NEW.project_id, 'pmf_finding', 'fact',
      'PMF Lab verdict: ' || CASE WHEN v_decision = 'none' THEN 'no verdict yet' ELSE initcap(v_decision) END
        || CASE WHEN v_decision <> 'none' AND NEW.is_firm IS NOT NULL
             THEN CASE WHEN NEW.is_firm THEN ' (firm)' ELSE ' (provisional)' END ELSE '' END
        || COALESCE(' (' || round(NEW.pmf_score::numeric)::text || '/100)', '')
        || COALESCE('. ' || NULLIF(btrim(NEW.analysis_data ->> 'summaryInsight'), ''), ''),
      'pmf_lab', NEW.id::text, 'founder_reported');
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE LOG '[ledger_from_pmf] skipped: %', SQLERRM;
  RETURN NEW;
END $$;

-- 5. Privacy: people who never replied are deleted after 90 days. Applies to
-- people saved from today on.
CREATE OR REPLACE FUNCTION public.prune_unanswered_pmf_people()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_count integer;
BEGIN
  DELETE FROM public.founder_customer_contacts c USING public.pmf_discovery_leads l
  WHERE c.pmf_discovery_lead_id = l.id AND c.gtm_pipeline_entry_id IS NULL
    AND c.stage IN ('new','qualified','contacted','lost')
    AND l.status IN ('new','saved','contacted','dismissed') AND l.replied_at IS NULL
    AND l.created_at >= '2026-12-30' AND l.updated_at < now() - interval '90 days';
  DELETE FROM public.pmf_discovery_leads l
  WHERE l.status IN ('new','saved','contacted','dismissed') AND l.replied_at IS NULL
    AND l.created_at >= '2026-12-30' AND l.updated_at < now() - interval '90 days';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  UPDATE public.pmf_customer_discovery SET people = '[]'::jsonb
  WHERE created_at >= '2026-12-30' AND created_at < now() - interval '90 days' AND people IS DISTINCT FROM '[]'::jsonb;
  RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.prune_unanswered_pmf_people() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('prune-unanswered-pmf-people-daily', '40 3 * * *', 'SELECT public.prune_unanswered_pmf_people();');

-- 6. Keep the founder's customer list in step with "replied" and prospects from GTM.
CREATE OR REPLACE FUNCTION public.sync_pmf_lead_to_founder_cycle_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_contact_id uuid;
  v_loop text;
  v_event_type text;
BEGIN
  INSERT INTO public.founder_customer_contacts (
    user_id, display_name, profile_url, source, stage, notes,
    pmf_discovery_lead_id, last_activity_at, created_at
  ) VALUES (
    NEW.user_id,
    COALESCE(NULLIF(trim(NEW.display_name), ''), NEW.username),
    NEW.profile_url,
    CASE WHEN NEW.source IN ('reddit', 'platform', 'hackernews', 'x', 'linkedin', 'web', 'gtm')
      THEN NEW.source ELSE 'imported' END,
    CASE NEW.status
      WHEN 'saved' THEN 'qualified'
      WHEN 'contacted' THEN 'contacted'
      WHEN 'replied' THEN 'replied'
      WHEN 'interview_scheduled' THEN 'interview'
      WHEN 'interviewed' THEN 'interview'
      WHEN 'dismissed' THEN 'lost'
      ELSE 'new'
    END,
    COALESCE(NEW.notes, ''),
    NEW.id,
    COALESCE(NEW.last_seen_at, now()),
    COALESCE(NEW.first_seen_at, now())
  )
  ON CONFLICT (user_id, pmf_discovery_lead_id) WHERE pmf_discovery_lead_id IS NOT NULL
  DO UPDATE SET
    display_name = EXCLUDED.display_name,
    profile_url = EXCLUDED.profile_url,
    stage = EXCLUDED.stage,
    notes = EXCLUDED.notes,
    last_activity_at = EXCLUDED.last_activity_at
  RETURNING id INTO v_contact_id;

  IF TG_OP = 'INSERT' THEN
    v_event_type := 'prospect_added';
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    v_event_type := CASE NEW.status
      WHEN 'saved' THEN 'prospect_qualified'
      WHEN 'contacted' THEN 'outreach_sent'
      WHEN 'interview_scheduled' THEN 'interview_scheduled'
      WHEN 'interviewed' THEN 'interview_completed'
      WHEN 'dismissed' THEN 'customer_lost'
      ELSE NULL
    END;
  END IF;

  IF v_event_type IS NOT NULL THEN
    SELECT COALESCE(selected_loop, recommended_loop, 'PROVE')
    INTO v_loop FROM public.founder_cycle_state WHERE user_id = NEW.user_id;
    INSERT INTO public.customer_evidence_events (
      user_id, contact_id, active_loop, event_type, source_entity_type,
      source_entity_id, verification_mode, metadata, idempotency_key, occurred_at
    ) VALUES (
      NEW.user_id, v_contact_id, COALESCE(v_loop, 'PROVE'), v_event_type,
      'pmf_discovery_lead', NEW.id::text,
      CASE WHEN v_event_type IN ('interview_scheduled', 'interview_completed')
        THEN 'customer_action' ELSE 'imported' END,
      jsonb_build_object('source', NEW.source),
      'pmf-lead:' || NEW.id::text || ':' || v_event_type,
      now()
    )
    ON CONFLICT (user_id, idempotency_key) DO NOTHING;
  END IF;

  RETURN NEW;
END $$;

-- 7. The admin founder path counted a scored result; verdicts have no score now.
DO $$
DECLARE v_def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'admin_founder_path_v1';
  IF v_def IS NOT NULL AND position('x.pmf_score IS NOT NULL)' IN v_def) > 0 THEN
    EXECUTE replace(v_def, 'x.pmf_score IS NOT NULL)', '(x.pmf_score IS NOT NULL OR (x.rules_version IS NOT NULL AND x.verdict <> ''none'')))');
  END IF;
  -- "No verdict yet" is saved too, but it does not finish the validation stage.
  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'get_dashboard_snapshot_v1';
  IF v_def IS NOT NULL AND position('FROM public.pmf_analysis_results WHERE user_id = v_user)' IN v_def) > 0 THEN
    EXECUTE replace(v_def, 'FROM public.pmf_analysis_results WHERE user_id = v_user)', 'FROM public.pmf_analysis_results WHERE user_id = v_user AND verdict IS DISTINCT FROM ''none'')');
  END IF;
END $$;

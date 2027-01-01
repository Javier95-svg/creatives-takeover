-- People finder, second engine: starts from an open list of real businesses,
-- up to twenty people a search, and says how far it has looked.
-- Run before deploying the worker. Safe to run twice.
BEGIN;

ALTER TABLE public.pmf_discovery_steps DROP CONSTRAINT IF EXISTS pmf_discovery_steps_key_check;
ALTER TABLE public.pmf_discovery_steps ADD CONSTRAINT pmf_discovery_steps_key_check
  CHECK (key IN ('plan','places','businesses','companies','hackernews','finish'));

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
    -- Two sources can finish together: twenty people is still the most.
    EXIT WHEN v_run.suggested_count + v_new >= 20;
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

-- Written apart from the rest of the plan, so two steps never undo each other.
CREATE OR REPLACE FUNCTION public.set_pmf_discovery_progress_v1(p_run_id uuid, p_progress jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  UPDATE public.pmf_customer_discovery SET plan = jsonb_set(COALESCE(plan, '{}'::jsonb), '{progress}', p_progress)
  WHERE id = p_run_id AND status = 'running';
$$;
REVOKE ALL ON FUNCTION public.set_pmf_discovery_progress_v1(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_pmf_discovery_progress_v1(uuid, jsonb) TO service_role;

-- Business names, websites, towns and phones from Overture Maps. No people.
-- Private: only the workers read it, and no policy gives anyone else access.
INSERT INTO storage.buckets (id, name, public, allowed_mime_types)
VALUES ('business-lists', 'business-lists', false, ARRAY['application/json'])
ON CONFLICT (id) DO UPDATE SET public = false, allowed_mime_types = EXCLUDED.allowed_mime_types;

COMMIT;

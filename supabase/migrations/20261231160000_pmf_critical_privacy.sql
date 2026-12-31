-- Deploy before the new opt-out handler. A suppression remains durable if
-- cleanup fails. Retrying the same request repeats the entire cleanup.
BEGIN;

-- Existing owner RLS continues to govern reads and feedback. No client may
-- supply a verdict, change decision fields or manufacture a report.
DROP POLICY IF EXISTS "Users can create their own PMF analysis results" ON public.pmf_analysis_results;
REVOKE INSERT, UPDATE, DELETE ON public.pmf_analysis_results FROM PUBLIC, anon, authenticated;
GRANT UPDATE (actual_outcome, outcome_date, outcome_details, user_accuracy_rating,
  user_feedback_text, feedback_submitted_at) ON public.pmf_analysis_results TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pmf_analysis_results TO service_role;

-- A short shared lock on writes lets cleanup drain earlier writers and stops
-- an in-flight worker from restoring a deleted lead, snapshot or cached page.
CREATE OR REPLACE FUNCTION public.guard_pmf_research_copy()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock_shared(176231, 14);
  IF TG_TABLE_NAME = 'gtm_domain_cache' THEN
    IF EXISTS (SELECT FROM public.gtm_suppressions s
        WHERE s.email IS NULL AND s.domain = NEW.domain) THEN
      RETURN NULL;
    END IF;
  ELSIF TG_TABLE_NAME = 'pmf_customer_discovery' THEN
    -- Only include still-existing, same-case search results, even when an
    -- earlier worker read the names before an opt-out committed.
    IF NEW.engine = 2 THEN
      SELECT coalesce(jsonb_agg(p.item ORDER BY p.ord), '[]'::jsonb) INTO NEW.people
      FROM jsonb_array_elements(NEW.people) WITH ORDINALITY AS p(item, ord)
      JOIN public.pmf_discovery_leads l ON l.id::text = p.item->>'leadId'
        AND l.user_id = NEW.user_id AND l.validation_context_id = NEW.validation_context_id
        AND l.score_version IS NOT NULL;
    END IF;
  ELSIF NEW.score_version IS NOT NULL AND EXISTS (
    SELECT FROM public.gtm_suppressions s WHERE s.email IS NULL AND (
      (s.profile_url IS NULL AND NEW.source = 'company'
       AND split_part(NEW.person_key, '|', 2) = s.domain)
      OR lower(rtrim(s.profile_url, '/')) = lower(rtrim(NEW.profile_url, '/'))
    )
  ) THEN
    RAISE EXCEPTION 'Research permission withdrawn' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_pmf_research_copy() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER pmf_cache_optout BEFORE INSERT OR UPDATE ON public.gtm_domain_cache
  FOR EACH ROW EXECUTE FUNCTION public.guard_pmf_research_copy();
CREATE TRIGGER pmf_snapshot_optout BEFORE INSERT OR UPDATE OF people ON public.pmf_customer_discovery
  FOR EACH ROW EXECUTE FUNCTION public.guard_pmf_research_copy();
CREATE TRIGGER pmf_lead_optout BEFORE INSERT OR UPDATE OF profile_url, score_version, person_key
  ON public.pmf_discovery_leads FOR EACH ROW EXECUTE FUNCTION public.guard_pmf_research_copy();

CREATE OR REPLACE FUNCTION public.purge_pmf_research_v1(p_domain text, p_profile text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  ids uuid[];
BEGIN
  PERFORM pg_advisory_xact_lock(176231, 14);
  IF NOT EXISTS (SELECT FROM public.gtm_suppressions s WHERE s.domain = p_domain
      AND s.email IS NULL AND s.profile_url IS NOT DISTINCT FROM p_profile) THEN
    RAISE EXCEPTION 'Matching suppression required';
  END IF;
  SELECT coalesce(array_agg(l.id), '{}'::uuid[]) INTO ids
  FROM public.pmf_discovery_leads l WHERE l.score_version IS NOT NULL AND (
    (p_profile IS NULL AND l.source = 'company'
      AND split_part(coalesce(l.person_key, l.normalized_username), '|', 2) = p_domain)
    OR lower(rtrim(l.profile_url, '/')) = lower(rtrim(p_profile, '/'))
  );

  -- Earlier opt-outs nulled the contact FK. For orphaned contacts require
  -- the original system event as proof of a company/HN search projection.
  DELETE FROM public.founder_customer_contacts c
    WHERE c.pmf_discovery_lead_id IS NULL AND c.gtm_pipeline_entry_id IS NULL
      AND c.source IN ('imported', 'hackernews') AND c.creation_key IS NULL
      AND (lower(rtrim(c.profile_url, '/')) = lower(rtrim(p_profile, '/'))
        OR (p_profile IS NULL AND lower(split_part(c.profile_url, '/', 3)) IN (p_domain, 'www.' || p_domain)))
      AND EXISTS (SELECT FROM public.customer_evidence_events e
        WHERE e.contact_id = c.id AND e.user_id = c.user_id
          AND e.source_entity_type = 'pmf_discovery_lead' AND e.metadata->>'source' IN ('company','hackernews'));

  -- Remove projections before the FK is nulled. Never delete independent
  -- founder entries. Preserve the GTM association of a shared contact.
  DELETE FROM public.founder_customer_contacts
    WHERE pmf_discovery_lead_id = ANY(ids) AND gtm_pipeline_entry_id IS NULL;
  UPDATE public.founder_customer_contacts
    SET display_name = 'Research contact removed', profile_url = NULL, notes = '',
        pmf_discovery_lead_id = NULL
    WHERE pmf_discovery_lead_id = ANY(ids) AND gtm_pipeline_entry_id IS NOT NULL;
  DELETE FROM public.pmf_discovery_leads WHERE id = ANY(ids);
  -- The snapshot trigger rebuilds each affected array using surviving leads.
  -- Include orphaned snapshots from previous partial deletions.
  UPDATE public.pmf_customer_discovery d SET people = d.people
    WHERE d.engine = 2 AND EXISTS (
      SELECT FROM jsonb_array_elements(d.people) p
      WHERE NOT EXISTS (SELECT FROM public.pmf_discovery_leads l WHERE l.id::text = p->>'leadId'
        AND l.user_id = d.user_id AND l.validation_context_id = d.validation_context_id)
    );
  DELETE FROM public.gtm_domain_cache WHERE domain = p_domain;
  IF p_profile IS NULL THEN
    DELETE FROM public.gtm_prospect_contacts WHERE lower(split_part(email, '@', 2)) = lower(p_domain);
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.purge_pmf_research_v1(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_pmf_research_v1(text, text) TO service_role;

-- Reconcile requests received before this release.
DO $$
DECLARE s record;
BEGIN
  FOR s IN SELECT domain, profile_url FROM public.gtm_suppressions
    WHERE email IS NULL AND source = 'optout_form'
  LOOP
    PERFORM public.purge_pmf_research_v1(s.domain, s.profile_url);
  END LOOP;
END $$;
COMMIT;

-- Rooms reports get the same reasons as every other report, one urgent report
-- hides the item, and closed reports are deleted after 12 months.
ALTER TABLE public.community_reports DROP CONSTRAINT IF EXISTS community_reports_category_check;
ALTER TABLE public.community_reports ADD CONSTRAINT community_reports_category_check
  CHECK (category IN ('spam', 'scam', 'harassment', 'impersonation', 'misleading_information', 'inappropriate_content', 'threat_or_safety', 'other'));

-- Message reports send 'inappropriate', the others 'inappropriate_content'.
CREATE OR REPLACE FUNCTION public.report_severity(p_category text)
RETURNS smallint LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT (CASE WHEN p_category IN ('threat_or_safety', 'scam') THEN 3
    WHEN p_category IN ('harassment', 'impersonation', 'inappropriate_content', 'inappropriate') THEN 2 ELSE 1 END)::smallint;
$$;

DO $$
DECLARE v_def text := pg_get_functiondef('public.launchpad_handle_report()'::regprocedure); v_new text;
BEGIN
  IF position('report_severity' IN v_def) = 0 THEN
    v_new := replace(v_def, 'open_reports >= 3 THEN',
      '(open_reports >= 3 OR (public.report_severity(NEW.category) = 3 AND public.account_trust_level(NEW.reporter_id) <> ''new'')) THEN');
    IF v_new = v_def THEN RAISE EXCEPTION 'launchpad_handle_report not patched'; END IF;
    EXECUTE v_new;
  END IF;
  v_def := pg_get_functiondef('public.trust_nightly()'::regprocedure);
  IF position('12 months' IN v_def) = 0 THEN
    v_new := replace(v_def, 'interval ''30 days'';', 'interval ''30 days''; DELETE FROM public.trust_flags WHERE status <> ''open'' AND resolved_at < now() - interval ''12 months'';');
    IF v_new = v_def THEN RAISE EXCEPTION 'trust_nightly not patched'; END IF;
    EXECUTE v_new;
  END IF;
END $$;

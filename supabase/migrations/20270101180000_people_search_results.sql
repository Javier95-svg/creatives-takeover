-- Which sources and countries bring replies: decides which register is added next.
-- Counts only, no names. Safe to run twice.
BEGIN;
CREATE OR REPLACE VIEW public.people_search_results WITH (security_invoker = true) AS
SELECT
  CASE WHEN l.source = 'hackernews' THEN 'Hacker News'
    WHEN l.latest_permalink ~ '^https://(virksomhet\.brreg\.no|ares\.gov\.cz|find-and-update\.company-information\.service\.gov\.uk)/' THEN 'Official register'
    ELSE 'Company website' END AS found_on,
  COALESCE(NULLIF(btrim(regexp_replace(COALESCE(l.place, ''), '^.*,', '')), ''), 'Unknown') AS country,
  COALESCE(l.customer_kind, 'unknown') AS customer_kind,
  count(*) AS people_found,
  count(*) FILTER (WHERE l.contacted_at IS NOT NULL OR l.status IN ('contacted','replied','interview_scheduled','interviewed')) AS contacted,
  count(*) FILTER (WHERE l.replied_at IS NOT NULL OR l.status IN ('replied','interview_scheduled','interviewed')) AS replied,
  count(*) FILTER (WHERE l.interviewed_at IS NOT NULL OR l.status = 'interviewed') AS interviewed
FROM public.pmf_discovery_leads l
WHERE l.first_discovery_id IS NOT NULL AND l.source IN ('company','hackernews')
GROUP BY 1, 2, 3;
REVOKE ALL ON public.people_search_results FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.people_search_results TO service_role;
COMMIT;

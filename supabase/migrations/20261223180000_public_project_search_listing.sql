-- Public search listing for projects whose owners requested and received approval.
-- Keep these eligibility rules aligned with get_published_mvp_file_v2.
CREATE OR REPLACE FUNCTION public.list_search_indexable_mvp_sites()
RETURNS TABLE (subdomain_slug text, updated_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.subdomain_slug, p.updated_at
  FROM public.mvp_projects p
  WHERE p.deployment_status = 'deployed'
    AND p.project_type = 'html_single'
    AND p.search_indexing_requested IS TRUE
    AND p.search_indexing_review_status = 'approved'
    AND p.subdomain_slug ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'
    AND char_length(btrim(COALESCE(p.seo_title, ''))) BETWEEN 10 AND 60
    AND char_length(btrim(COALESCE(p.seo_description, ''))) BETWEEN 50 AND 160
    AND p.metadata #>> '{lastPublishValidation,smokeTest,passed}' = 'true'
  ORDER BY p.subdomain_slug, p.id;
$$;

REVOKE ALL ON FUNCTION public.list_search_indexable_mvp_sites() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_search_indexable_mvp_sites() TO anon, authenticated, service_role;

-- Shared results open by link only (part 1 of 2).
--
-- 1. An account holder's idea score is saved as source_type 'icp_score', which
--    the table never accepted, so every "share my score" by a member failed.
-- 2. Readers get one result by its link through this function. Part 2
--    (20261228110000) then removes the policy that let anyone list every
--    unlisted result. Run part 2 only once the code that calls this function
--    is live.

ALTER TABLE public.bizmap_shared_outputs
  DROP CONSTRAINT IF EXISTS bizmap_shared_outputs_source_type_check;
ALTER TABLE public.bizmap_shared_outputs
  ADD CONSTRAINT bizmap_shared_outputs_source_type_check
  CHECK (source_type IN ('icp', 'icp_score', 'pmf', 'gtm'));

-- Never returns user_id or source_id: a visitor has no use for them.
CREATE OR REPLACE FUNCTION public.get_shared_output_v1(p_slug text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', o.id,
    'source_type', o.source_type,
    'slug', o.slug,
    'title', o.title,
    'summary', o.summary,
    'snapshot', o.snapshot,
    'visibility', o.visibility,
    'published_at', o.published_at
  )
  FROM public.bizmap_shared_outputs o
  WHERE o.slug = p_slug
    AND o.visibility IN ('unlisted', 'public')
$$;

REVOKE ALL ON FUNCTION public.get_shared_output_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_output_v1(text) TO anon, authenticated, service_role;

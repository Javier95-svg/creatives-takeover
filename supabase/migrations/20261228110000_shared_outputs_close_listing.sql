-- Shared results open by link only (part 2 of 2). Run after the code that reads
-- through get_shared_output_v1 is live.
--
-- The old policy let anyone read every 'unlisted' result, not only the one they
-- had a link to. Owners keep full control through their own policy.

DROP POLICY IF EXISTS "Public can read shareable BizMap outputs" ON public.bizmap_shared_outputs;

REVOKE ALL ON TABLE public.bizmap_shared_outputs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bizmap_shared_outputs TO authenticated;

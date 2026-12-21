-- Founder ID updates can say what they are about: the project a first update
-- introduces, and the journey stage a milestone update shares. Both are set
-- only by the composer when a draft came from Pulse Home or the Dashboard;
-- plain updates leave them null. Owner RLS is unchanged.

ALTER TABLE public.profile_posts
  ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS milestone_key text;

-- 'intro' is the first update from the Founder ID card; the rest are BizMap stages.
ALTER TABLE public.profile_posts DROP CONSTRAINT IF EXISTS profile_posts_milestone_key;
ALTER TABLE public.profile_posts ADD CONSTRAINT profile_posts_milestone_key
  CHECK (milestone_key IS NULL OR milestone_key IN ('intro', 'IDENTITY', 'PROTOTYPE', 'VALIDATING', 'BUILDING', 'LAUNCH', 'TRACTION'));

-- A post only ever points at its author's own project; anything else is dropped,
-- not rejected, so a stale project id never blocks the post itself.
CREATE OR REPLACE FUNCTION public.profile_post_own_project()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.project_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.projects WHERE id = NEW.project_id AND user_id = NEW.user_id
  ) THEN
    NEW.project_id := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.profile_post_own_project() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profile_post_own_project ON public.profile_posts;
CREATE TRIGGER profile_post_own_project
  BEFORE INSERT OR UPDATE OF project_id, user_id ON public.profile_posts
  FOR EACH ROW EXECUTE FUNCTION public.profile_post_own_project();

CREATE INDEX IF NOT EXISTS profile_posts_project_idx ON public.profile_posts (project_id) WHERE project_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS profile_posts_milestone_idx ON public.profile_posts (milestone_key) WHERE milestone_key IS NOT NULL;

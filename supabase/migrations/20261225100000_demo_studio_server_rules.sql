-- Demo Studio plan rules decided by the database.
--
-- The watermark (removable on Rising and Pro) and the free limit of 3 published
-- demos were checked only in the browser. The owner's plan was copied into the
-- demo's theme, a field the owner can edit, so either rule could be skipped with
-- one direct API call, and a downgraded account kept its unmarked demos.

CREATE SCHEMA IF NOT EXISTS private;

-- The owner's plan now, including a cohort pilot plan. A copy of the two public
-- functions' logic because those refuse to read another user's plan, and here
-- the caller is an anonymous viewer. Never exposed: private schema, no grants.
CREATE OR REPLACE FUNCTION private.demo_owner_plan_v1(p_owner_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH plans AS (
    SELECT public.normalize_subscription_tier(COALESCE(
      (SELECT s.subscription_tier FROM public.subscribers s WHERE s.user_id = p_owner_id
        ORDER BY s.subscribed DESC, s.updated_at DESC NULLS LAST LIMIT 1),
      (SELECT uc.subscription_tier FROM public.user_credits uc WHERE uc.user_id = p_owner_id LIMIT 1),
      (SELECT p.subscription_tier FROM public.profiles p WHERE p.id = p_owner_id LIMIT 1),
      'rookie')) AS plan
    UNION ALL
    SELECT c.pilot_plan
    FROM public.cohort_members m
    JOIN public.launch_cohorts c ON c.id = m.cohort_id
    WHERE m.user_id = p_owner_id
      AND m.status IN ('active', 'paused')
      AND c.status IN ('upcoming', 'active')
      AND c.pilot_plan IS NOT NULL
      AND current_date BETWEEN c.start_date AND c.end_date
  )
  SELECT plan FROM plans
  ORDER BY CASE plan WHEN 'pro' THEN 3 WHEN 'rising' THEN 2 WHEN 'starter' THEN 1 ELSE 0 END DESC
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION private.demo_owner_plan_v1(uuid) FROM PUBLIC, anon, authenticated;

-- Read by the public demo, embed and launch pages. NULL when there is no such
-- published demo. It reveals only whether the mark shows, never the plan.
CREATE OR REPLACE FUNCTION public.demo_show_watermark_v1(p_public_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT NOT (
    COALESCE(d.theme ->> 'watermark', 'true') = 'false'
    AND private.demo_owner_plan_v1(d.owner_id) IN ('rising', 'pro')
  )
  FROM public.demo_studio_demos d
  WHERE d.public_id = p_public_id AND d.status = 'published'
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.demo_show_watermark_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.demo_show_watermark_v1(text) TO anon, authenticated, service_role;

-- On every write: the saved plan is the real one, whatever the browser sent, and
-- a free account cannot publish a fourth demo. Republishing is never blocked.
CREATE OR REPLACE FUNCTION public.demo_studio_enforce_plan_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_plan text;
BEGIN
  IF NEW.status IS DISTINCT FROM 'published' THEN
    RETURN NEW;
  END IF;

  v_plan := private.demo_owner_plan_v1(NEW.owner_id);
  NEW.theme := COALESCE(NEW.theme, '{}'::jsonb) || jsonb_build_object('ownerPlan', v_plan);

  IF v_plan = 'rookie' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN
    -- One publish at a time per owner, so parallel calls cannot slip past the count.
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('demo_publish:' || NEW.owner_id::text, 0));
    IF (SELECT count(*) FROM public.demo_studio_demos d
        WHERE d.owner_id = NEW.owner_id AND d.status = 'published' AND d.id <> NEW.id) >= 3 THEN
      RAISE EXCEPTION 'demo_publish_limit' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.demo_studio_enforce_plan_v1() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS demo_studio_enforce_plan ON public.demo_studio_demos;
CREATE TRIGGER demo_studio_enforce_plan
  BEFORE INSERT OR UPDATE ON public.demo_studio_demos
  FOR EACH ROW EXECUTE FUNCTION public.demo_studio_enforce_plan_v1();

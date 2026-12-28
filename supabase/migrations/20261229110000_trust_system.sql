-- Trust and moderation core (approved plan, 28 Dec 2026).
-- Levels: new -> member -> trusted, private, recalculated every night.
-- One guard on every member write: restriction, confirmed email, daily limit.
-- One queue (trust_flags) for all reports. Only a person suspends or bans.

-- Tables (service role and admin functions only) ----------------------------
CREATE TABLE IF NOT EXISTS public.account_trust (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  level text NOT NULL DEFAULT 'new' CHECK (level IN ('new', 'member', 'trusted')),
  level_source text NOT NULL DEFAULT 'auto' CHECK (level_source IN ('auto', 'admin')),
  label text CHECK (label IN ('internal', 'abusive')),
  restriction text CHECK (restriction IN ('limited', 'suspended', 'banned')),
  restricted_until timestamptz,
  restriction_reason text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.trust_limits (
  action text NOT NULL,
  level text NOT NULL CHECK (level IN ('new', 'member', 'trusted')),
  per_day integer NOT NULL CHECK (per_day > 0),
  label text NOT NULL,
  PRIMARY KEY (action, level)
);
INSERT INTO public.trust_limits (action, level, per_day, label) VALUES
  ('connect', 'new', 5, 'connection requests'), ('connect', 'member', 20, 'connection requests'), ('connect', 'trusted', 40, 'connection requests'),
  ('conversation', 'new', 5, 'new conversations'), ('conversation', 'member', 10, 'new conversations'), ('conversation', 'trusted', 10, 'new conversations'),
  ('post', 'new', 3, 'posts'), ('post', 'member', 10, 'posts'), ('post', 'trusted', 20, 'posts'),
  ('comment', 'new', 15, 'comments'), ('comment', 'member', 60, 'comments'), ('comment', 'trusted', 120, 'comments'),
  ('follow', 'new', 15, 'follows'), ('follow', 'member', 60, 'follows'), ('follow', 'trusted', 120, 'follows'),
  ('report', 'new', 10, 'reports'), ('report', 'member', 20, 'reports'), ('report', 'trusted', 40, 'reports')
ON CONFLICT (action, level) DO NOTHING;
CREATE TABLE IF NOT EXISTS public.member_action_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS member_action_log_lookup ON public.member_action_log (user_id, action, created_at DESC);
CREATE TABLE IF NOT EXISTS public.trust_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL CHECK (source IN ('community_report', 'message_report', 'cofounder_report', 'support_report', 'content_report', 'signal')),
  source_id uuid,
  reporter_id uuid,
  subject_user_id uuid,
  target_type text NOT NULL,
  target_id text NOT NULL,
  target_path text,
  category text NOT NULL,
  details text,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  severity smallint NOT NULL DEFAULT 1 CHECK (severity BETWEEN 1 AND 3),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid
);
CREATE UNIQUE INDEX IF NOT EXISTS trust_flags_source_once ON public.trust_flags (source, source_id) WHERE source_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS trust_flags_one_open_report ON public.trust_flags (reporter_id, target_type, target_id) WHERE source = 'content_report' AND status = 'open';
CREATE INDEX IF NOT EXISTS trust_flags_queue ON public.trust_flags (status, severity DESC, created_at);
CREATE INDEX IF NOT EXISTS trust_flags_subject ON public.trust_flags (subject_user_id, status);
CREATE TABLE IF NOT EXISTS public.hidden_content (
  target_type text NOT NULL,
  target_id text NOT NULL,
  user_id uuid,
  hidden_at timestamptz NOT NULL DEFAULT now(),
  hidden_by uuid,
  PRIMARY KEY (target_type, target_id)
);
CREATE TABLE IF NOT EXISTS public.moderation_actions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid,
  user_id uuid,
  flag_id uuid,
  action text NOT NULL,
  reason text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS moderation_actions_user ON public.moderation_actions (user_id, created_at DESC);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['account_trust', 'trust_limits', 'member_action_log', 'trust_flags', 'hidden_content', 'moderation_actions'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- Questions the rest of the database can ask -----------------------------------
CREATE OR REPLACE FUNCTION public.account_trust_level(p_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE((SELECT level FROM public.account_trust WHERE user_id = p_user_id), 'new');
$$;
CREATE OR REPLACE FUNCTION public.account_restriction(p_user_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN EXISTS (SELECT 1 FROM public.blocked_accounts WHERE user_id = p_user_id) THEN 'banned'
    ELSE (SELECT restriction FROM public.account_trust WHERE user_id = p_user_id AND (restricted_until IS NULL OR restricted_until > now())) END;
$$;
CREATE OR REPLACE FUNCTION public.is_account_hidden(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.blocked_accounts WHERE user_id = p_user_id)
    OR EXISTS (SELECT 1 FROM public.account_trust WHERE user_id = p_user_id AND (label = 'internal'
      OR (restriction IN ('suspended', 'banned') AND (restricted_until IS NULL OR restricted_until > now()))));
$$;
CREATE OR REPLACE FUNCTION public.is_content_hidden(p_type text, p_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.hidden_content WHERE target_type = p_type AND target_id = p_id);
$$;
CREATE OR REPLACE FUNCTION public.is_search_trusted(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.account_trust WHERE user_id = p_user_id AND level <> 'new') AND NOT public.is_account_hidden(p_user_id);
$$;
-- Computed column: ?search_approved=eq.true on demo_studio_projects.
CREATE OR REPLACE FUNCTION public.search_approved(p public.demo_studio_projects)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$ SELECT public.is_search_trusted(p.owner_id); $$;

CREATE OR REPLACE FUNCTION public.refresh_account_trust(p_user_id uuid DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.account_trust AS t (user_id, level)
  SELECT u.id, CASE
    WHEN public.has_role(u.id, 'admin'::public.app_role) THEN 'trusted'
    WHEN u.email_confirmed_at IS NULL
      OR EXISTS (SELECT 1 FROM public.trust_flags f WHERE f.subject_user_id = u.id AND f.status = 'actioned' AND f.resolved_at > now() - interval '90 days') THEN 'new'
    WHEN p.user_type IN ('mentor', 'marketplace') AND p.approval_status = 'approved' THEN 'member'
    WHEN u.created_at < now() - interval '7 days' AND (
      EXISTS (SELECT 1 FROM public.icp_analysis_results x WHERE x.user_id = u.id)
      OR EXISTS (SELECT 1 FROM public.projects x WHERE x.user_id = u.id)
      OR EXISTS (SELECT 1 FROM public.demo_studio_projects x WHERE x.owner_id = u.id)
      OR EXISTS (SELECT 1 FROM public.waitlist_pages x WHERE x.user_id = u.id)
      OR EXISTS (SELECT 1 FROM public.mvp_projects x WHERE x.user_id = u.id)
      OR EXISTS (SELECT 1 FROM public.gtm_plans x WHERE x.user_id = u.id)
      OR EXISTS (SELECT 1 FROM public.pmf_customer_discovery x WHERE x.user_id = u.id)
      OR EXISTS (SELECT 1 FROM public.pitch_deck_analyses x WHERE x.user_id = u.id)
      OR EXISTS (SELECT 1 FROM public.journey_outcomes x WHERE x.user_id = u.id)) THEN 'member'
    ELSE 'new' END
  FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id
  WHERE p_user_id IS NULL OR u.id = p_user_id
  ON CONFLICT (user_id) DO UPDATE SET level = EXCLUDED.level, updated_at = now()
    WHERE t.level_source = 'auto' AND t.level IS DISTINCT FROM EXCLUDED.level;
$$;

-- The guard ------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assert_member_can(p_user_id uuid, p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_limit public.trust_limits; v_used integer; v_over boolean := false;
BEGIN
  IF public.account_restriction(p_user_id) IS NOT NULL THEN
    RAISE EXCEPTION 'You cannot do this while your account is restricted. Email admin@creatives-takeover.com if you think this is a mistake.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id AND email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'You need to confirm your email address first.' USING ERRCODE = 'P0001';
  END IF;
  -- A fault while counting must not stop a genuine member.
  BEGIN
    SELECT * INTO v_limit FROM public.trust_limits WHERE action = p_action AND level = public.account_trust_level(p_user_id);
    IF FOUND THEN
      PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('trust:' || p_action || p_user_id::text, 0));
      SELECT count(*) INTO v_used FROM public.member_action_log
        WHERE user_id = p_user_id AND action = p_action AND created_at > now() - interval '24 hours';
      v_over := v_used >= v_limit.per_day;
      IF NOT v_over THEN INSERT INTO public.member_action_log (user_id, action) VALUES (p_user_id, p_action); END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'trust limit check failed for %: %', p_action, SQLERRM;
    v_over := false;
  END;
  IF v_over THEN
    RAISE EXCEPTION 'You have reached the limit of % % in 24 hours. Please try again later.', v_limit.per_day, v_limit.label USING ERRCODE = 'P0001';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_member_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR pg_catalog.pg_trigger_depth() > 1
    OR (to_jsonb(NEW) ->> TG_ARGV[1]) IS DISTINCT FROM v_uid::text
    OR public.is_admin_user() THEN RETURN NEW; END IF;
  PERFORM public.assert_member_can(v_uid, TG_ARGV[0]);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_message_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); v_conversation public.conversations; v_other uuid;
BEGIN
  IF v_uid IS NULL OR NEW.sender_id IS DISTINCT FROM v_uid OR public.is_admin_user() THEN RETURN NEW; END IF;
  PERFORM public.assert_member_can(v_uid, 'message');
  SELECT * INTO v_conversation FROM public.conversations WHERE id = NEW.conversation_id;
  IF COALESCE(v_conversation.is_group, false) THEN RETURN NEW; END IF;
  SELECT p INTO v_other FROM unnest(v_conversation.participants) p WHERE p <> v_uid LIMIT 1;
  IF NOT public.are_users_connected(v_uid, v_other)
    AND NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.conversation_id = NEW.conversation_id) THEN
    PERFORM public.assert_member_can(v_uid, 'conversation');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS b_guard_member_write ON public.friend_requests;
CREATE TRIGGER b_guard_member_write BEFORE INSERT ON public.friend_requests FOR EACH ROW EXECUTE FUNCTION public.guard_member_write('connect', 'sender_id');
DROP TRIGGER IF EXISTS b_guard_member_write ON public.user_follows;
CREATE TRIGGER b_guard_member_write BEFORE INSERT ON public.user_follows FOR EACH ROW EXECUTE FUNCTION public.guard_member_write('follow', 'follower_id');
DROP TRIGGER IF EXISTS b_guard_member_write ON public.profile_posts;
CREATE TRIGGER b_guard_member_write BEFORE INSERT ON public.profile_posts FOR EACH ROW EXECUTE FUNCTION public.guard_member_write('post', 'user_id');
-- A profile update shared to Rooms writes both tables; it counts once.
DROP TRIGGER IF EXISTS b_guard_member_write ON public.community_posts;
CREATE TRIGGER b_guard_member_write BEFORE INSERT ON public.community_posts FOR EACH ROW
  WHEN ((NEW.source_data ->> 'origin') IS DISTINCT FROM 'profile-update') EXECUTE FUNCTION public.guard_member_write('post', 'user_id');
DROP TRIGGER IF EXISTS b_guard_member_write ON public.post_comments;
CREATE TRIGGER b_guard_member_write BEFORE INSERT ON public.post_comments FOR EACH ROW EXECUTE FUNCTION public.guard_member_write('comment', 'user_id');
DROP TRIGGER IF EXISTS b_guard_member_write ON public.profile_post_comments;
CREATE TRIGGER b_guard_member_write BEFORE INSERT ON public.profile_post_comments FOR EACH ROW EXECUTE FUNCTION public.guard_member_write('comment', 'user_id');
DROP TRIGGER IF EXISTS b_guard_message_write ON public.messages;
CREATE TRIGGER b_guard_message_write BEFORE INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.guard_message_write();
DROP TRIGGER IF EXISTS b_guard_member_write ON public.community_reports;
CREATE TRIGGER b_guard_member_write BEFORE INSERT ON public.community_reports FOR EACH ROW EXECUTE FUNCTION public.guard_member_write('report', 'reporter_id');
DROP TRIGGER IF EXISTS b_guard_member_write ON public.message_reports;
CREATE TRIGGER b_guard_member_write BEFORE INSERT ON public.message_reports FOR EACH ROW EXECUTE FUNCTION public.guard_member_write('report', 'reporter_id');
DROP TRIGGER IF EXISTS b_guard_member_write ON public.cofounder_reports;
CREATE TRIGGER b_guard_member_write BEFORE INSERT ON public.cofounder_reports FOR EACH ROW EXECUTE FUNCTION public.guard_member_write('report', 'reporter_id');
DROP TRIGGER IF EXISTS b_guard_member_write ON public.profile_support_reports;
CREATE TRIGGER b_guard_member_write BEFORE INSERT ON public.profile_support_reports FOR EACH ROW EXECUTE FUNCTION public.guard_member_write('report', 'reporter_id');
-- Publishing has no limit; a restricted account cannot publish.
DROP TRIGGER IF EXISTS b_guard_publish ON public.demo_studio_projects;
CREATE TRIGGER b_guard_publish BEFORE INSERT OR UPDATE ON public.demo_studio_projects FOR EACH ROW WHEN (NEW.launch_published) EXECUTE FUNCTION public.guard_member_write('publish', 'owner_id');
DROP TRIGGER IF EXISTS b_guard_publish ON public.demo_studio_demos;
CREATE TRIGGER b_guard_publish BEFORE INSERT OR UPDATE ON public.demo_studio_demos FOR EACH ROW WHEN (NEW.status = 'published') EXECUTE FUNCTION public.guard_member_write('publish', 'owner_id');
DROP TRIGGER IF EXISTS b_guard_publish ON public.waitlist_pages;
CREATE TRIGGER b_guard_publish BEFORE INSERT OR UPDATE ON public.waitlist_pages FOR EACH ROW WHEN (NEW.status = 'published') EXECUTE FUNCTION public.guard_member_write('publish', 'user_id');
DROP TRIGGER IF EXISTS b_guard_publish ON public.bizmap_shared_outputs;
CREATE TRIGGER b_guard_publish BEFORE INSERT ON public.bizmap_shared_outputs FOR EACH ROW EXECUTE FUNCTION public.guard_member_write('publish', 'user_id');
DROP TRIGGER IF EXISTS b_guard_publish ON public.cofounder_posts;
CREATE TRIGGER b_guard_publish BEFORE INSERT OR UPDATE ON public.cofounder_posts FOR EACH ROW WHEN (NEW.status = 'active') EXECUTE FUNCTION public.guard_member_write('publish', 'user_id');
DROP TRIGGER IF EXISTS b_guard_publish ON public.profile_support;
CREATE TRIGGER b_guard_publish BEFORE INSERT OR UPDATE ON public.profile_support FOR EACH ROW EXECUTE FUNCTION public.guard_member_write('publish', 'user_id');

-- Reports: four existing tables feed one queue ------------------------------------------
CREATE OR REPLACE FUNCTION public.report_severity(p_category text)
RETURNS smallint LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT (CASE WHEN p_category IN ('threat_or_safety', 'scam') THEN 3
    WHEN p_category IN ('harassment', 'impersonation', 'inappropriate_content') THEN 2 ELSE 1 END)::smallint;
$$;

CREATE OR REPLACE FUNCTION public.trust_flag_from_report()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE j jsonb := to_jsonb(NEW); f public.trust_flags; v_msg public.messages;
BEGIN
  f.source := CASE TG_TABLE_NAME WHEN 'community_reports' THEN 'community_report' WHEN 'message_reports' THEN 'message_report'
    WHEN 'cofounder_reports' THEN 'cofounder_report' ELSE 'support_report' END;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status NOT IN ('open', 'reviewing') THEN
      UPDATE public.trust_flags SET status = CASE WHEN NEW.status = 'dismissed' THEN 'dismissed' ELSE 'actioned' END,
        resolved_at = now(), resolved_by = auth.uid()
      WHERE source = f.source AND source_id = NEW.id AND status = 'open';
    END IF;
    RETURN NEW;
  END IF;
  f.category := COALESCE(j ->> 'category', j ->> 'reason', 'other');
  f.details := COALESCE(j ->> 'explanation', j ->> 'details');
  f.snapshot := '{}'::jsonb;
  IF TG_TABLE_NAME = 'community_reports' AND (j ->> 'post_id') IS NOT NULL THEN
    SELECT user_id, 'post', id::text, '/launchpad/posts/' || id, jsonb_build_object('title', title, 'text', left(content, 2000))
      INTO f.subject_user_id, f.target_type, f.target_id, f.target_path, f.snapshot FROM public.community_posts WHERE id = (j ->> 'post_id')::uuid;
  ELSIF TG_TABLE_NAME = 'community_reports' THEN
    SELECT user_id, 'comment', id::text, '/launchpad/posts/' || post_id, jsonb_build_object('text', left(content, 2000))
      INTO f.subject_user_id, f.target_type, f.target_id, f.target_path, f.snapshot FROM public.post_comments WHERE id = (j ->> 'comment_id')::uuid;
  ELSIF TG_TABLE_NAME = 'message_reports' THEN
    SELECT * INTO v_msg FROM public.messages WHERE id = (j ->> 'message_id')::uuid;
    f.subject_user_id := v_msg.sender_id; f.target_type := 'message'; f.target_id := v_msg.id::text;
    -- The reported message and the two on each side, nothing more.
    f.snapshot := jsonb_build_object('text', left(v_msg.content, 2000), 'sent_at', v_msg.created_at, 'around', (
      SELECT jsonb_agg(jsonb_build_object('from_reported', x.sender_id = v_msg.sender_id, 'text', left(x.content, 500), 'at', x.created_at) ORDER BY x.created_at)
      FROM ((SELECT * FROM public.messages m WHERE m.conversation_id = v_msg.conversation_id AND m.created_at < v_msg.created_at ORDER BY m.created_at DESC LIMIT 2)
        UNION ALL (SELECT * FROM public.messages m WHERE m.conversation_id = v_msg.conversation_id AND m.created_at > v_msg.created_at ORDER BY m.created_at LIMIT 2)) x));
  ELSIF TG_TABLE_NAME = 'cofounder_reports' THEN
    f.subject_user_id := (j ->> 'reported_user_id')::uuid; f.target_type := 'cofounder_listing';
    f.target_id := COALESCE(j ->> 'listing_id', j ->> 'interest_id'); f.target_path := '/co-founder/listing/' || (j ->> 'listing_id');
    SELECT jsonb_build_object('title', headline, 'text', left(summary, 2000)) INTO f.snapshot FROM public.cofounder_posts WHERE id = (j ->> 'listing_id')::uuid;
  ELSE
    f.subject_user_id := (j ->> 'profile_id')::uuid; f.target_type := 'support_link'; f.target_id := j ->> 'profile_id'; f.category := 'scam_or_unsafe_link';
    SELECT '/profile/' || username INTO f.target_path FROM public.profiles WHERE id = f.subject_user_id;
    f.snapshot := jsonb_build_object('text', j ->> 'support_url');
  END IF;
  INSERT INTO public.trust_flags (source, source_id, reporter_id, subject_user_id, target_type, target_id, target_path, category, details, snapshot, severity, status, created_at)
  VALUES (f.source, NEW.id, NEW.reporter_id, f.subject_user_id, COALESCE(f.target_type, 'unknown'), COALESCE(f.target_id, NEW.id::text), f.target_path, f.category, f.details,
    COALESCE(f.snapshot, '{}'::jsonb), public.report_severity(f.category), 'open', NEW.created_at)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'report % not copied to the queue: %', NEW.id, SQLERRM; -- the report itself is kept
  RETURN NEW;
END;
$$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['community_reports', 'message_reports', 'cofounder_reports', 'profile_support_reports'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trust_flag_from_report ON public.%I', t);
    EXECUTE format('CREATE TRIGGER trust_flag_from_report AFTER INSERT OR UPDATE OF status ON public.%I FOR EACH ROW EXECUTE FUNCTION public.trust_flag_from_report()', t);
  END LOOP;
END $$;

-- A bell for the team. Rooms and support-link reports already send one.
CREATE OR REPLACE FUNCTION public.notify_trust_flag()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.source IN ('community_report', 'support_report') THEN RETURN NEW; END IF;
  INSERT INTO public.community_notifications (user_id, actor_id, notification_type, read, metadata)
  SELECT r.user_id, COALESCE(NEW.reporter_id, r.user_id), 'community_report', false,
    jsonb_build_object('message', CASE WHEN NEW.severity = 3 THEN 'Urgent report: ' ELSE 'New report: ' END || replace(NEW.target_type, '_', ' ') || ', ' || replace(NEW.category, '_', ' '), 'route', '/admin/trust')
  FROM public.user_roles r WHERE r.role = 'admin'::public.app_role;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'trust flag bell failed: %', SQLERRM; RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS notify_trust_flag ON public.trust_flags;
CREATE TRIGGER notify_trust_flag AFTER INSERT ON public.trust_flags FOR EACH ROW WHEN (NEW.created_at > now() - interval '1 day') EXECUTE FUNCTION public.notify_trust_flag();

-- Report a public page: profile, profile post, demo, launch page, shared result.
CREATE OR REPLACE FUNCTION public.report_content_v1(p_target_type text, p_target text, p_category text, p_explanation text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); v_owner uuid; v_id text; v_path text; v_snap jsonb; v_sev smallint := public.report_severity(p_category); v_trusted integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'You need to sign in to report this.' USING ERRCODE = '42501'; END IF;
  IF p_category NOT IN ('spam', 'scam', 'harassment', 'impersonation', 'misleading_information', 'inappropriate_content', 'threat_or_safety', 'other') THEN
    RAISE EXCEPTION 'You need to choose a reason.' USING ERRCODE = 'P0001';
  END IF;
  CASE p_target_type
    WHEN 'profile' THEN SELECT id, id::text, '/profile/' || username, jsonb_build_object('title', full_name, 'text', left(concat_ws(E'\n', positioning_line, bio, website_url), 2000))
      INTO v_owner, v_id, v_path, v_snap FROM public.profiles WHERE lower(username) = lower(btrim(p_target)) LIMIT 1;
    WHEN 'profile_post' THEN SELECT pp.user_id, pp.id::text, '/profile/' || p.username || '?post=journey:' || pp.id, jsonb_build_object('text', left(pp.content, 2000))
      INTO v_owner, v_id, v_path, v_snap FROM public.profile_posts pp JOIN public.profiles p ON p.id = pp.user_id WHERE pp.id::text = p_target;
    WHEN 'demo' THEN SELECT owner_id, id::text, '/demo/' || public_id, jsonb_build_object('title', title, 'text', prototype ->> 'tagline')
      INTO v_owner, v_id, v_path, v_snap FROM public.demo_studio_demos WHERE public_id = p_target AND status = 'published';
    WHEN 'launch' THEN SELECT owner_id, id::text, '/p/' || slug, jsonb_build_object('title', name, 'text', tagline)
      INTO v_owner, v_id, v_path, v_snap FROM public.demo_studio_projects WHERE slug = p_target AND launch_published;
    WHEN 'shared' THEN SELECT user_id, id::text, '/share/' || slug, jsonb_build_object('title', title, 'text', left(summary, 2000))
      INTO v_owner, v_id, v_path, v_snap FROM public.bizmap_shared_outputs WHERE slug = p_target;
    ELSE RAISE EXCEPTION 'You cannot report this.' USING ERRCODE = 'P0001';
  END CASE;
  IF v_id IS NULL THEN RAISE EXCEPTION 'That page is no longer available.' USING ERRCODE = 'P0001'; END IF;
  IF v_owner = v_uid THEN RAISE EXCEPTION 'You cannot report your own page.' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM public.trust_flags WHERE source = 'content_report' AND status = 'open' AND reporter_id = v_uid AND target_type = p_target_type AND target_id = v_id) THEN RETURN; END IF;
  IF NOT public.is_admin_user() THEN PERFORM public.assert_member_can(v_uid, 'report'); END IF;
  INSERT INTO public.trust_flags (source, reporter_id, subject_user_id, target_type, target_id, target_path, category, details, snapshot, severity)
  VALUES ('content_report', v_uid, v_owner, p_target_type, v_id, v_path, p_category, left(NULLIF(btrim(p_explanation), ''), 1000), COALESCE(v_snap, '{}'::jsonb), v_sev)
  ON CONFLICT DO NOTHING;
  -- One page can be hidden while a person looks; a whole profile never is.
  IF p_target_type <> 'profile' THEN
    SELECT count(DISTINCT reporter_id) INTO v_trusted FROM public.trust_flags
      WHERE target_type = p_target_type AND target_id = v_id AND status = 'open' AND public.account_trust_level(reporter_id) <> 'new';
    IF v_trusted >= 3 OR (v_sev = 3 AND public.account_trust_level(v_uid) <> 'new') THEN
      INSERT INTO public.hidden_content (target_type, target_id, user_id) VALUES (p_target_type, v_id, v_owner) ON CONFLICT DO NOTHING;
    END IF;
  END IF;
END;
$$;

-- Three brand-new accounts can no longer hide someone's post or link.
DO $$
DECLARE v_def text; v_new text;
BEGIN
  v_def := pg_get_functiondef('public.launchpad_handle_report()'::regprocedure);
  IF position('account_trust_level' IN v_def) = 0 THEN
    v_new := replace(v_def, 'AND status = ''open'';', 'AND status = ''open'' AND public.account_trust_level(reporter_id) <> ''new'';');
    IF v_new = v_def THEN RAISE EXCEPTION 'launchpad_handle_report not patched'; END IF;
    EXECUTE v_new;
  END IF;
  v_def := pg_get_functiondef('public.public_profile_support_v1(text)'::regprocedure);
  IF position('account_trust_level' IN v_def) = 0 THEN
    v_new := replace(replace(v_def, 'AND r.status = ''open'';', 'AND r.status = ''open'' AND public.account_trust_level(r.reporter_id) <> ''new'';'),
      'IF v_profile.id IS NULL OR', 'IF v_profile.id IS NULL OR public.is_account_hidden(v_profile.id) OR');
    IF v_new = v_def OR position('is_account_hidden' IN v_new) = 0 THEN RAISE EXCEPTION 'public_profile_support_v1 not patched'; END IF;
    EXECUTE v_new;
  END IF;
END $$;

-- What visitors can see ----------------------------------------------------------------
DO $$
DECLARE r record; v_def text; v_new text; v_view text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('profile_posts', 'user_id', 'profile_post'), ('community_posts', 'user_id', NULL), ('post_comments', 'user_id', NULL),
    ('profile_post_comments', 'user_id', NULL), ('user_photos', 'user_id', NULL), ('cofounder_posts', 'user_id', NULL),
    ('waitlist_pages', 'user_id', NULL), ('demo_studio_demos', 'owner_id', 'demo'), ('demo_studio_projects', 'owner_id', 'launch')) v(tbl, col, kind)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS hidden_by_moderation ON public.%I', r.tbl);
    -- has_role, not is_admin_user: signed-out visitors may call only the first.
    EXECUTE format('CREATE POLICY hidden_by_moderation ON public.%1$I AS RESTRICTIVE FOR SELECT TO public USING (%2$I = (SELECT auth.uid()) OR (SELECT public.has_role(auth.uid(), ''admin''::public.app_role)) OR (NOT public.is_account_hidden(%2$I)%3$s))',
      r.tbl, r.col, CASE WHEN r.kind IS NULL THEN '' ELSE format(' AND NOT public.is_content_hidden(%L, id::text)', r.kind) END);
  END LOOP;

  v_def := pg_get_functiondef('public.get_shared_output_v1(text)'::regprocedure);
  IF position('is_account_hidden' IN v_def) = 0 THEN
    v_new := replace(v_def, 'AND o.visibility IN (''unlisted'', ''public'')', 'AND o.visibility IN (''unlisted'', ''public'') AND NOT public.is_account_hidden(o.user_id) AND NOT public.is_content_hidden(''shared'', o.id::text)');
    IF v_new = v_def THEN RAISE EXCEPTION 'get_shared_output_v1 not patched'; END IF;
    EXECUTE v_new;
  END IF;
  FOR r IN SELECT p.oid, p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
    AND p.proname IN ('browse_cofounder_listings_v1', 'get_cofounder_matches_v1', 'launchpad_round', 'get_published_mvp_file', 'get_published_mvp_file_v2')
  LOOP
    v_def := pg_get_functiondef(r.oid);
    CONTINUE WHEN position('is_account_hidden' IN v_def) > 0;
    v_new := CASE r.proname
      WHEN 'browse_cofounder_listings_v1' THEN replace(v_def, 'WHERE p.status = ''active'' AND', 'WHERE p.status = ''active'' AND NOT public.is_account_hidden(p.user_id) AND')
      WHEN 'get_cofounder_matches_v1' THEN replace(v_def, 'WHERE p.user_id<>v_user AND p.status=''active''', 'WHERE p.user_id<>v_user AND NOT public.is_account_hidden(p.user_id) AND p.status=''active''')
      WHEN 'get_published_mvp_file_v2' THEN replace(v_def, 'AND deployment_status = ''deployed''', 'AND deployment_status = ''deployed'' AND NOT public.is_account_hidden(user_id)')
      WHEN 'launchpad_round' THEN replace(v_def, 'AND dp.launch_published AND', 'AND dp.launch_published AND NOT public.is_account_hidden(l.owner_id) AND NOT public.is_content_hidden(''launch'', dp.id::text) AND')
      ELSE regexp_replace(v_def, '(\w+)\.subdomain_slug\s*=\s*p_slug', '\1.subdomain_slug = p_slug AND NOT public.is_account_hidden(\1.user_id)', 'g') END;
    IF v_new = v_def THEN RAISE EXCEPTION '% not patched', r.proname; END IF;
    EXECUTE v_new;
  END LOOP;

  -- Google only sees profiles past the first level.
  v_def := pg_get_functiondef('public.profile_is_search_indexable(public.profiles)'::regprocedure);
  IF position('is_search_trusted' IN v_def) = 0 THEN
    v_new := replace(v_def, 'NOT COALESCE(p.search_indexing_opt_out, false)', 'NOT COALESCE(p.search_indexing_opt_out, false) AND public.is_search_trusted(p.id)');
    IF v_new = v_def THEN RAISE EXCEPTION 'profile_is_search_indexable not patched'; END IF;
    EXECUTE v_new;
  END IF;

  -- Suspended accounts, and profiles left behind without a login, leave public lists.
  v_view := rtrim(btrim(pg_get_viewdef('public.public_profiles'::regclass)), ';');
  IF position('is_account_hidden' IN v_view) = 0 THEN
    EXECUTE 'CREATE OR REPLACE VIEW public.public_profiles AS ' || v_view
      || ' AND NOT public.is_account_hidden(visible.id) AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = visible.id)';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.member_email_suppressed(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.retention_email_log
    WHERE user_id = p_user_id AND (bounced_at IS NOT NULL OR complained_at IS NOT NULL)
  ) OR public.is_account_hidden(p_user_id);
$$;

-- Banning: also ends open sessions and writes the log ------------------------------------
CREATE OR REPLACE FUNCTION public.block_account(p_email text, p_reason text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid;
BEGIN
  SELECT id INTO v_id FROM auth.users WHERE lower(email) = lower(btrim(p_email));
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = v_id AND role::text = 'admin') THEN
    RAISE EXCEPTION 'An admin account cannot be blocked';
  END IF;
  INSERT INTO public.blocked_accounts (email_key, user_id, reason)
  VALUES (public.email_block_key(p_email), v_id, p_reason)
  ON CONFLICT (email_key) DO UPDATE SET user_id = COALESCE(EXCLUDED.user_id, public.blocked_accounts.user_id), reason = EXCLUDED.reason;
  IF v_id IS NULL THEN RETURN 'address refused at signup; no account has it'; END IF;
  UPDATE auth.users SET banned_until = '2999-12-31 00:00:00+00' WHERE id = v_id;
  DELETE FROM auth.sessions WHERE user_id = v_id;
  INSERT INTO public.account_trust (user_id, restriction, restriction_reason) VALUES (v_id, 'banned', p_reason)
  ON CONFLICT (user_id) DO UPDATE SET restriction = 'banned', restricted_until = NULL, restriction_reason = EXCLUDED.restriction_reason, updated_at = now();
  INSERT INTO public.moderation_actions (actor_id, user_id, action, reason) VALUES (auth.uid(), v_id, 'ban', p_reason);
  RETURN 'account blocked';
END;
$$;

-- Admin functions ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_trust_queue_v1(p_status text DEFAULT 'open')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_admin_user() THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.severity DESC, q.created_at DESC) FROM (
    SELECT f.id, f.source, f.subject_user_id, f.target_type, f.target_id, f.target_path, f.category, f.details, f.snapshot, f.severity, f.status, f.created_at, f.resolved_at,
      s.full_name AS subject_name, s.username AS subject_username, public.account_restriction(f.subject_user_id) AS subject_restriction,
      r.full_name AS reporter_name, public.account_trust_level(f.reporter_id) AS reporter_level,
      CASE f.target_type WHEN 'post' THEN EXISTS (SELECT 1 FROM public.community_posts x WHERE x.id::text = f.target_id AND x.hidden_at IS NOT NULL)
        WHEN 'comment' THEN EXISTS (SELECT 1 FROM public.post_comments x WHERE x.id::text = f.target_id AND x.hidden_at IS NOT NULL)
        ELSE public.is_content_hidden(f.target_type, f.target_id) END AS hidden,
      (SELECT count(*) FROM public.trust_flags o WHERE o.target_type = f.target_type AND o.target_id = f.target_id AND o.status = 'open') AS open_reports
    FROM public.trust_flags f LEFT JOIN public.profiles s ON s.id = f.subject_user_id LEFT JOIN public.profiles r ON r.id = f.reporter_id
    WHERE f.status = p_status OR (p_status = 'closed' AND f.status <> 'open')
    ORDER BY f.severity DESC, f.created_at DESC LIMIT 200) q), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_trust_find_v1(p_query text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_term text := '%' || replace(replace(btrim(COALESCE(p_query, '')), '%', ''), '_', '\_') || '%';
BEGIN
  IF NOT public.is_admin_user() THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(to_jsonb(q)) FROM (
    SELECT u.id, p.full_name, p.username, u.email::text AS email, u.created_at, public.account_trust_level(u.id) AS level, public.account_restriction(u.id) AS restriction
    FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id
    WHERE char_length(v_term) = 2 AND public.account_restriction(u.id) IS NOT NULL
      OR char_length(v_term) > 3 AND (p.full_name ILIKE v_term OR p.username ILIKE v_term OR u.email ILIKE v_term)
    ORDER BY u.created_at DESC LIMIT 25) q), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_trust_account_v1(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_admin_user() THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT jsonb_build_object(
    'id', u.id, 'full_name', p.full_name, 'username', p.username, 'email', u.email, 'user_type', p.user_type,
    'provider', COALESCE(u.raw_app_meta_data ->> 'provider', 'email'), 'email_confirmed', u.email_confirmed_at IS NOT NULL,
    'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at,
    'came_back', COALESCE(u.last_sign_in_at > u.created_at + interval '1 day', false),
    'level', public.account_trust_level(u.id), 'level_source', COALESCE(t.level_source, 'auto'), 'label', t.label,
    'restriction', public.account_restriction(u.id), 'restricted_until', t.restricted_until, 'restriction_reason', t.restriction_reason,
    'is_admin', public.has_role(u.id, 'admin'::public.app_role),
    'activity', jsonb_build_object(
      'profile_posts', (SELECT count(*) FROM public.profile_posts x WHERE x.user_id = u.id),
      'rooms_posts', (SELECT count(*) FROM public.community_posts x WHERE x.user_id = u.id),
      'comments', (SELECT count(*) FROM public.post_comments x WHERE x.user_id = u.id) + (SELECT count(*) FROM public.profile_post_comments x WHERE x.user_id = u.id),
      'conversations_started', (SELECT count(*) FROM public.conversations x WHERE x.created_by = u.id),
      'messages_sent', (SELECT count(*) FROM public.messages x WHERE x.sender_id = u.id),
      'connections_sent', (SELECT count(*) FROM public.friend_requests x WHERE x.sender_id = u.id),
      'connections_accepted', (SELECT count(*) FROM public.friend_requests x WHERE x.sender_id = u.id AND x.status = 'accepted'),
      'connections_declined', (SELECT count(*) FROM public.friend_requests x WHERE x.sender_id = u.id AND x.status = 'declined'),
      'public_demos', (SELECT count(*) FROM public.demo_studio_demos x WHERE x.owner_id = u.id AND x.status = 'published'),
      'launch_pages', (SELECT count(*) FROM public.demo_studio_projects x WHERE x.owner_id = u.id AND x.launch_published),
      'reports_against', (SELECT count(*) FROM public.trust_flags x WHERE x.subject_user_id = u.id),
      'reports_upheld', (SELECT count(*) FROM public.trust_flags x WHERE x.subject_user_id = u.id AND x.status = 'actioned'),
      'reports_made', (SELECT count(*) FROM public.trust_flags x WHERE x.reporter_id = u.id)),
    'recent_public', COALESCE((SELECT jsonb_agg(z ORDER BY z.at DESC) FROM (
      SELECT * FROM (SELECT 'Profile post' AS kind, left(x.content, 280) AS text, x.created_at AS at FROM public.profile_posts x WHERE x.user_id = u.id
        UNION ALL SELECT 'Rooms post', left(concat_ws(': ', x.title, x.content), 280), x.created_at FROM public.community_posts x WHERE x.user_id = u.id
        UNION ALL SELECT 'Reply', left(x.content, 280), x.created_at FROM public.post_comments x WHERE x.user_id = u.id) y ORDER BY y.at DESC LIMIT 8) z), '[]'::jsonb),
    'history', COALESCE((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.created_at DESC) FROM (
      SELECT a.action, a.reason, a.details, a.created_at, ap.full_name AS actor FROM public.moderation_actions a LEFT JOIN public.profiles ap ON ap.id = a.actor_id
      WHERE a.user_id = u.id ORDER BY a.created_at DESC LIMIT 50) h), '[]'::jsonb))
  FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id LEFT JOIN public.account_trust t ON t.user_id = u.id WHERE u.id = p_user_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_trust_act_v1(
  p_action text, p_reason text, p_user_id uuid DEFAULT NULL, p_flag_id uuid DEFAULT NULL, p_days integer DEFAULT NULL, p_value text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_flag public.trust_flags; v_user uuid := p_user_id; v_until timestamptz; v_email text; v_note text;
BEGIN
  IF NOT public.is_admin_user() THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  IF char_length(btrim(COALESCE(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'Write a short reason first.' USING ERRCODE = 'P0001'; END IF;
  IF p_flag_id IS NOT NULL THEN
    SELECT * INTO v_flag FROM public.trust_flags WHERE id = p_flag_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'That report no longer exists.' USING ERRCODE = 'P0001'; END IF;
    v_user := COALESCE(v_user, v_flag.subject_user_id);
  END IF;
  IF p_action IN ('warn', 'limit', 'suspend', 'ban', 'lift', 'set_level', 'set_label') AND v_user IS NULL THEN
    RAISE EXCEPTION 'Choose an account first.' USING ERRCODE = 'P0001';
  END IF;
  IF p_action IN ('limit', 'suspend', 'ban') AND public.has_role(v_user, 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'An admin account cannot be restricted.' USING ERRCODE = 'P0001';
  END IF;
  IF p_action = 'suspend' AND COALESCE(p_days, 0) NOT BETWEEN 1 AND 365 THEN
    RAISE EXCEPTION 'Choose between 1 and 365 days.' USING ERRCODE = 'P0001';
  END IF;
  IF p_days IS NOT NULL THEN v_until := now() + make_interval(days => p_days); END IF;
  IF v_user IS NOT NULL THEN INSERT INTO public.account_trust (user_id) SELECT id FROM auth.users WHERE id = v_user ON CONFLICT DO NOTHING; END IF;

  CASE p_action
    WHEN 'note' THEN NULL;
    WHEN 'dismiss' THEN NULL;
    WHEN 'uphold' THEN NULL;
    WHEN 'hide' THEN
      IF v_flag.target_type = 'post' THEN UPDATE public.community_posts SET hidden_at = now() WHERE id::text = v_flag.target_id;
      ELSIF v_flag.target_type = 'comment' THEN UPDATE public.post_comments SET hidden_at = now() WHERE id::text = v_flag.target_id;
      ELSIF v_flag.target_type = 'cofounder_listing' THEN UPDATE public.cofounder_posts SET status = 'archived' WHERE id::text = v_flag.target_id;
      ELSIF v_flag.target_type IN ('profile_post', 'demo', 'launch', 'shared') THEN
        INSERT INTO public.hidden_content (target_type, target_id, user_id, hidden_by) VALUES (v_flag.target_type, v_flag.target_id, v_user, auth.uid()) ON CONFLICT DO NOTHING;
      ELSE RAISE EXCEPTION 'This item cannot be hidden on its own. Limit or suspend the account instead.' USING ERRCODE = 'P0001'; END IF;
      v_note := 'We hid something you published. Reason: ' || btrim(p_reason);
    WHEN 'restore' THEN
      IF v_flag.target_type = 'post' THEN UPDATE public.community_posts SET hidden_at = NULL WHERE id::text = v_flag.target_id;
      ELSIF v_flag.target_type = 'comment' THEN UPDATE public.post_comments SET hidden_at = NULL WHERE id::text = v_flag.target_id;
      ELSIF v_flag.target_type = 'cofounder_listing' THEN UPDATE public.cofounder_posts SET status = 'active' WHERE id::text = v_flag.target_id;
      ELSE DELETE FROM public.hidden_content WHERE target_type = v_flag.target_type AND target_id = v_flag.target_id; END IF;
      v_note := 'Your content is visible again.';
    WHEN 'warn' THEN v_note := 'A note from the team: ' || btrim(p_reason);
    WHEN 'limit' THEN
      UPDATE public.account_trust SET restriction = 'limited', restricted_until = v_until, restriction_reason = btrim(p_reason), updated_at = now() WHERE user_id = v_user;
      v_note := 'You can keep building, but posting and messaging are paused. Reason: ' || btrim(p_reason);
    WHEN 'suspend' THEN
      UPDATE public.account_trust SET restriction = 'suspended', restricted_until = v_until, restriction_reason = btrim(p_reason), updated_at = now() WHERE user_id = v_user;
      UPDATE auth.users SET banned_until = v_until WHERE id = v_user;
      DELETE FROM auth.sessions WHERE user_id = v_user;
    WHEN 'ban' THEN
      SELECT email INTO v_email FROM auth.users WHERE id = v_user;
      PERFORM public.block_account(v_email, btrim(p_reason)); -- writes its own log line
    WHEN 'lift' THEN
      DELETE FROM public.blocked_accounts WHERE user_id = v_user;
      UPDATE auth.users SET banned_until = NULL WHERE id = v_user;
      UPDATE public.account_trust SET restriction = NULL, restricted_until = NULL, restriction_reason = NULL, updated_at = now() WHERE user_id = v_user;
      v_note := 'Your account is no longer restricted.';
    WHEN 'set_level' THEN
      IF p_value = 'auto' THEN
        UPDATE public.account_trust SET level_source = 'auto', updated_at = now() WHERE user_id = v_user;
        PERFORM public.refresh_account_trust(v_user);
      ELSE UPDATE public.account_trust SET level = p_value, level_source = 'admin', updated_at = now() WHERE user_id = v_user; END IF;
    WHEN 'set_label' THEN UPDATE public.account_trust SET label = NULLIF(p_value, ''), updated_at = now() WHERE user_id = v_user;
    ELSE RAISE EXCEPTION 'Unknown action' USING ERRCODE = 'P0001';
  END CASE;

  IF p_action <> 'ban' THEN
    INSERT INTO public.moderation_actions (actor_id, user_id, flag_id, action, reason, details)
    VALUES (auth.uid(), v_user, p_flag_id, p_action, btrim(p_reason), jsonb_strip_nulls(jsonb_build_object('days', p_days, 'value', p_value, 'target', v_flag.target_type)));
  END IF;
  IF v_note IS NOT NULL AND v_user IS NOT NULL THEN
    INSERT INTO public.community_notifications (user_id, actor_id, notification_type, read, metadata)
    VALUES (v_user, auth.uid(), 'platform_update', false, jsonb_build_object('title', 'Creatives Takeover team', 'message',
      v_note || CASE WHEN p_action IN ('warn', 'limit', 'hide') THEN ' To appeal, email admin@creatives-takeover.com.' ELSE '' END, 'route', '/terms#community'));
  END IF;
  -- Any decision closes every open report about the same thing. A note or a restore does not.
  IF p_flag_id IS NOT NULL AND p_action IN ('dismiss', 'uphold', 'hide', 'warn', 'limit', 'suspend', 'ban') THEN
    UPDATE public.trust_flags SET status = CASE WHEN p_action = 'dismiss' THEN 'dismissed' ELSE 'actioned' END, resolved_at = now(), resolved_by = auth.uid()
    WHERE status = 'open' AND target_type = v_flag.target_type AND target_id = v_flag.target_id;
    UPDATE public.community_reports SET status = CASE WHEN p_action = 'dismiss' THEN 'dismissed' ELSE 'resolved' END, resolved_by = auth.uid(), resolved_at = now()
      WHERE status = 'open' AND COALESCE(post_id, comment_id)::text = v_flag.target_id;
    UPDATE public.message_reports SET status = CASE WHEN p_action = 'dismiss' THEN 'dismissed' ELSE 'actioned' END WHERE status = 'open' AND message_id::text = v_flag.target_id;
    UPDATE public.cofounder_reports SET status = CASE WHEN p_action = 'dismiss' THEN 'dismissed' ELSE 'resolved' END, resolved_by = auth.uid(), resolved_at = now(), resolution_note = btrim(p_reason)
      WHERE status IN ('open', 'reviewing') AND COALESCE(listing_id, interest_id)::text = v_flag.target_id;
    UPDATE public.profile_support_reports SET status = CASE WHEN p_action = 'dismiss' THEN 'dismissed' ELSE 'resolved' END
      WHERE status = 'open' AND v_flag.target_type = 'support_link' AND profile_id::text = v_flag.target_id;
    IF p_action = 'dismiss' AND v_flag.target_type IN ('profile_post', 'demo', 'launch', 'shared') THEN
      DELETE FROM public.hidden_content WHERE target_type = v_flag.target_type AND target_id = v_flag.target_id;
    ELSIF p_action = 'dismiss' AND v_flag.target_type = 'post' THEN UPDATE public.community_posts SET hidden_at = NULL WHERE id::text = v_flag.target_id;
    ELSIF p_action = 'dismiss' AND v_flag.target_type = 'comment' THEN UPDATE public.post_comments SET hidden_at = NULL WHERE id::text = v_flag.target_id;
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.trust_nightly()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_open integer;
BEGIN
  PERFORM public.refresh_account_trust();
  DELETE FROM public.member_action_log WHERE created_at < now() - interval '30 days';
  SELECT count(*) INTO v_open FROM public.trust_flags WHERE status = 'open';
  IF v_open > 0 AND extract(isodow FROM now()) = 1 THEN
    INSERT INTO public.community_notifications (user_id, actor_id, notification_type, read, metadata)
    SELECT r.user_id, r.user_id, 'platform_update', false, jsonb_build_object('title', 'Weekly trust summary', 'message', v_open || ' open report' || CASE WHEN v_open = 1 THEN '' ELSE 's' END || ' to review.', 'route', '/admin/trust')
    FROM public.user_roles r WHERE r.role = 'admin'::public.app_role;
  END IF;
END;
$$;
SELECT cron.schedule('trust-nightly', '20 3 * * *', 'SELECT public.trust_nightly();');

-- Who may call what ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.account_trust_level(uuid), public.account_restriction(uuid), public.refresh_account_trust(uuid), public.assert_member_can(uuid, text),
  public.guard_member_write(), public.guard_message_write(), public.trust_flag_from_report(), public.notify_trust_flag(), public.trust_nightly(),
  public.report_severity(text), public.block_account(text, text), public.report_content_v1(text, text, text, text),
  public.admin_trust_queue_v1(text), public.admin_trust_find_v1(text), public.admin_trust_account_v1(uuid), public.admin_trust_act_v1(text, text, uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.report_content_v1(text, text, text, text), public.admin_trust_queue_v1(text), public.admin_trust_find_v1(text),
  public.admin_trust_account_v1(uuid), public.admin_trust_act_v1(text, text, uuid, uuid, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_account_hidden(uuid), public.is_content_hidden(text, text), public.is_search_trusted(uuid), public.search_approved(public.demo_studio_projects) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.block_account(text, text), public.account_trust_level(uuid), public.account_restriction(uuid), public.refresh_account_trust(uuid) TO service_role;

-- Starting state ----------------------------------------------------------------------------------
SELECT public.refresh_account_trust();
UPDATE public.account_trust t SET restriction = 'banned', restriction_reason = b.reason FROM public.blocked_accounts b WHERE b.user_id = t.user_id;
INSERT INTO public.moderation_actions (user_id, action, reason, created_at) SELECT user_id, 'ban', reason, created_at FROM public.blocked_accounts WHERE user_id IS NOT NULL;
INSERT INTO public.trust_flags (source, source_id, reporter_id, subject_user_id, target_type, target_id, category, details, snapshot, created_at)
SELECT 'message_report', r.id, r.reporter_id, m.sender_id, 'message', m.id::text, r.reason, r.details, jsonb_build_object('text', left(m.content, 2000), 'sent_at', m.created_at), r.created_at
FROM public.message_reports r JOIN public.messages m ON m.id = r.message_id WHERE r.status = 'open' ON CONFLICT DO NOTHING;

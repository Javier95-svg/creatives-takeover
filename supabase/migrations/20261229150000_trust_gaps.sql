-- Closes the gaps found by the 28 Dec 2026 trust audit. The attacks that found
-- them are in supabase/tests/trust_attacks.sql: run that file after any change here.

-- 1 + 2. Publishing: restricted accounts cannot, everyone has a daily limit ---------------
INSERT INTO public.trust_limits (action, level, per_day, label) VALUES
  ('publish_page', 'new', 5, 'published pages'), ('publish_page', 'member', 20, 'published pages'), ('publish_page', 'trusted', 40, 'published pages'),
  ('photo', 'new', 20, 'photos'), ('photo', 'member', 40, 'photos'), ('photo', 'trusted', 80, 'photos'),
  ('message', 'new', 200, 'messages'), ('message', 'member', 200, 'messages'), ('message', 'trusted', 200, 'messages')
ON CONFLICT (action, level) DO NOTHING;

-- Counts a page once, when it goes public. Editing a public page only checks the account.
CREATE OR REPLACE FUNCTION public.guard_page_publish()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_owner uuid; v_uid uuid := auth.uid();
BEGIN
  IF pg_catalog.pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'demo_studio_projects' THEN v_owner := NEW.owner_id; ELSE v_owner := NEW.user_id; END IF;
  -- The publish function writes with the service key, so the owner is checked, not the caller.
  IF v_owner IS NULL OR (v_uid IS NULL AND TG_ARGV[0] = 'edit') OR (v_uid IS NOT NULL AND v_uid <> v_owner)
    OR public.has_role(v_owner, 'admin'::public.app_role) THEN RETURN NEW; END IF;
  PERFORM public.assert_member_can(v_owner, TG_ARGV[0]);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_page_publish() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS b_guard_publish ON public.demo_studio_projects;
CREATE TRIGGER b_guard_publish BEFORE INSERT ON public.demo_studio_projects FOR EACH ROW
  WHEN (NEW.launch_published) EXECUTE FUNCTION public.guard_page_publish('publish_page');
CREATE TRIGGER b_guard_publish_update BEFORE UPDATE ON public.demo_studio_projects FOR EACH ROW
  WHEN (NEW.launch_published AND NOT COALESCE(OLD.launch_published, false)) EXECUTE FUNCTION public.guard_page_publish('publish_page');
CREATE TRIGGER b_guard_public_edit BEFORE UPDATE ON public.demo_studio_projects FOR EACH ROW
  WHEN (NEW.launch_published AND OLD.launch_published) EXECUTE FUNCTION public.guard_page_publish('edit');

DROP TRIGGER IF EXISTS b_guard_publish ON public.bizmap_shared_outputs;
CREATE TRIGGER b_guard_publish BEFORE INSERT ON public.bizmap_shared_outputs FOR EACH ROW
  WHEN (NEW.visibility <> 'private') EXECUTE FUNCTION public.guard_page_publish('publish_page');
CREATE TRIGGER b_guard_publish_update BEFORE UPDATE ON public.bizmap_shared_outputs FOR EACH ROW
  WHEN (NEW.visibility <> 'private' AND OLD.visibility = 'private') EXECUTE FUNCTION public.guard_page_publish('publish_page');
CREATE TRIGGER b_guard_public_edit BEFORE UPDATE ON public.bizmap_shared_outputs FOR EACH ROW
  WHEN (NEW.visibility <> 'private' AND OLD.visibility <> 'private') EXECUTE FUNCTION public.guard_page_publish('edit');

-- MVP sites get a creatives-takeover.com address, so only the publish function may set it.
CREATE OR REPLACE FUNCTION public.guard_mvp_address()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin_user() THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'You need to publish from the MVP Builder.' USING ERRCODE = 'P0001';
END;
$$;
REVOKE ALL ON FUNCTION public.guard_mvp_address() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER a_guard_mvp_address BEFORE INSERT ON public.mvp_projects FOR EACH ROW
  WHEN (COALESCE(NEW.deployment_status, 'not_deployed') <> 'not_deployed' OR NEW.deployment_url IS NOT NULL OR NEW.subdomain_slug IS NOT NULL OR NEW.deployment_slug IS NOT NULL OR NEW.custom_domain IS NOT NULL)
  EXECUTE FUNCTION public.guard_mvp_address();
CREATE TRIGGER a_guard_mvp_address_update BEFORE UPDATE ON public.mvp_projects FOR EACH ROW
  WHEN (NEW.deployment_status IS DISTINCT FROM OLD.deployment_status OR NEW.deployment_url IS DISTINCT FROM OLD.deployment_url OR NEW.subdomain_slug IS DISTINCT FROM OLD.subdomain_slug OR NEW.deployment_slug IS DISTINCT FROM OLD.deployment_slug OR NEW.custom_domain IS DISTINCT FROM OLD.custom_domain)
  EXECUTE FUNCTION public.guard_mvp_address();
-- A redeploy keeps its deployment_url, so it is not counted as a new page.
CREATE TRIGGER b_guard_publish BEFORE INSERT ON public.mvp_projects FOR EACH ROW
  WHEN (NEW.deployment_status = 'deployed' OR NEW.deployment_url IS NOT NULL) EXECUTE FUNCTION public.guard_page_publish('publish_page');
CREATE TRIGGER b_guard_publish_update BEFORE UPDATE ON public.mvp_projects FOR EACH ROW
  WHEN ((NEW.deployment_status = 'deployed' OR NEW.deployment_url IS NOT NULL) AND OLD.deployment_status IS DISTINCT FROM 'deployed' AND OLD.deployment_url IS NULL)
  EXECUTE FUNCTION public.guard_page_publish('publish_page');
CREATE TRIGGER b_guard_public_edit BEFORE UPDATE ON public.mvp_projects FOR EACH ROW
  WHEN (OLD.deployment_status = 'deployed' OR OLD.deployment_url IS NOT NULL) EXECUTE FUNCTION public.guard_page_publish('edit');

-- Asked by the publish functions before they charge or deploy: the reason to refuse, or null.
CREATE OR REPLACE FUNCTION public.mvp_publish_refusal(p_user_id uuid, p_project_id uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_limit integer;
BEGIN
  IF public.account_restriction(p_user_id) IS NOT NULL THEN
    RETURN 'You cannot publish while your account is restricted. Email admin@creatives-takeover.com if you think this is a mistake.';
  END IF;
  IF public.has_role(p_user_id, 'admin'::public.app_role)
    OR EXISTS (SELECT 1 FROM public.mvp_projects WHERE id = p_project_id AND user_id = p_user_id AND (deployment_status = 'deployed' OR deployment_url IS NOT NULL)) THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id AND email_confirmed_at IS NOT NULL) THEN
    RETURN 'You need to confirm your email address first.';
  END IF;
  SELECT per_day INTO v_limit FROM public.trust_limits WHERE action = 'publish_page' AND level = public.account_trust_level(p_user_id);
  IF v_limit IS NOT NULL AND (SELECT count(*) FROM public.member_action_log WHERE user_id = p_user_id AND action = 'publish_page' AND created_at > now() - interval '24 hours') >= v_limit THEN
    RETURN 'You have reached the limit of ' || v_limit || ' published pages in 24 hours. Please try again later.';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.mvp_publish_refusal(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mvp_publish_refusal(uuid, uuid) TO service_role;

-- 3. The signup address check also covers a later change ----------------------------------
CREATE OR REPLACE FUNCTION public.reject_blocked_email_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_blocked boolean := false;
BEGIN
  BEGIN
    v_blocked := (NEW.email IS DISTINCT FROM OLD.email AND NULLIF(NEW.email, '') IS NOT NULL AND public.is_blocked_signup_email(NEW.email))
      OR (NEW.email_change IS DISTINCT FROM OLD.email_change AND NULLIF(NEW.email_change, '') IS NOT NULL AND public.is_blocked_signup_email(NEW.email_change));
  EXCEPTION WHEN OTHERS THEN v_blocked := false; -- a fault here must not stop a genuine change
  END;
  IF v_blocked THEN RAISE EXCEPTION 'signup_email_domain_blocked' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_blocked_email_change() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS reject_blocked_email_change ON auth.users;
CREATE TRIGGER reject_blocked_email_change BEFORE UPDATE OF email, email_change ON auth.users
  FOR EACH ROW WHEN (NEW.deleted_at IS NULL) EXECUTE FUNCTION public.reject_blocked_email_change();

-- 4. One urgent report hides the item at once, but only twice a day per reporter -------------
CREATE OR REPLACE FUNCTION public.can_auto_hide(p_reporter uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.has_role(p_reporter, 'admin'::public.app_role) OR (public.account_trust_level(p_reporter) <> 'new' AND (
    (SELECT count(*) FROM public.trust_flags WHERE reporter_id = p_reporter AND source = 'content_report' AND severity = 3 AND created_at > now() - interval '24 hours')
    + (SELECT count(*) FROM public.community_reports WHERE reporter_id = p_reporter AND public.report_severity(category) = 3 AND created_at > now() - interval '24 hours')) <= 2);
$$;
REVOKE ALL ON FUNCTION public.can_auto_hide(uuid) FROM PUBLIC, anon, authenticated;

-- 6. Everything public goes when an account is suspended -------------------------------------
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['activity_events', 'commitment_reactions', 'founder_milestones', 'founder_skills', 'founder_testimonials', 'post_feedback_ratings',
    'post_reposts', 'ship_updates', 'startup_updates', 'user_reels', 'user_reputation', 'user_status'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS hidden_by_moderation ON public.%I', t);
    EXECUTE format('CREATE POLICY hidden_by_moderation ON public.%I AS RESTRICTIVE FOR SELECT TO public USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role(auth.uid(), ''admin''::public.app_role)) OR NOT public.is_account_hidden(user_id))', t);
  END LOOP;
END $$;

-- 7. Restricted accounts cannot write the rest of what others see ----------------------------
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('user_photos', 'INSERT', 'photo', 'user_id'), ('user_photos', 'UPDATE', 'edit', 'user_id'),
    ('user_reels', 'INSERT', 'photo', 'user_id'), ('user_reels', 'UPDATE', 'edit', 'user_id'),
    ('startup_updates', 'INSERT', 'post', 'user_id'), ('startup_updates', 'UPDATE', 'edit', 'user_id'),
    ('accountability_partnerships', 'INSERT', 'connect', 'requester_id'),
    ('accountability_nudges', 'INSERT', 'edit', 'nudger_id'),
    ('cofounder_interests', 'INSERT', 'edit', 'sender_id'),
    ('founder_milestones', 'INSERT OR UPDATE', 'edit', 'user_id'),
    ('founder_skills', 'INSERT', 'edit', 'user_id'),
    ('ship_updates', 'INSERT', 'edit', 'user_id'),
    ('post_reposts', 'INSERT', 'edit', 'user_id'),
    ('profile_posts', 'UPDATE', 'edit', 'user_id')) x(tbl, ev, act, owner_col) LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', CASE WHEN r.ev = 'UPDATE' THEN 'b_guard_member_edit' ELSE 'b_guard_member_write' END, r.tbl);
    EXECUTE format('CREATE TRIGGER %I BEFORE %s ON public.%I FOR EACH ROW EXECUTE FUNCTION public.guard_member_write(%L, %L)',
      CASE WHEN r.ev = 'UPDATE' THEN 'b_guard_member_edit' ELSE 'b_guard_member_write' END, r.ev, r.tbl, r.act, r.owner_col);
  END LOOP;
END $$;

-- A partner request starts pending, and only the person asked can accept it.
CREATE OR REPLACE FUNCTION public.guard_partnership()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR public.is_admin_user() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.status := 'pending'; RETURN NEW; END IF;
  IF NEW.requester_id IS DISTINCT FROM OLD.requester_id OR NEW.partner_id IS DISTINCT FROM OLD.partner_id THEN
    RAISE EXCEPTION 'You cannot change who a partner request is between.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status NOT IN ('cancelled', 'completed') AND v_uid <> OLD.partner_id THEN
    RAISE EXCEPTION 'You cannot accept your own partner request.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_partnership() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS a_guard_partnership ON public.accountability_partnerships;
CREATE TRIGGER a_guard_partnership BEFORE INSERT OR UPDATE ON public.accountability_partnerships FOR EACH ROW EXECUTE FUNCTION public.guard_partnership();

-- 8. Nobody can look like the team ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_reserved_profile_slug(v text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'extensions', 'pg_temp' AS $$
  SELECT lower(v) = ANY (ARRAY[
    'admin','support','settings','messages','profile','profiles',
    'auth','login','signup','account','dashboard','community',
    'insighta','faq','about','contact','privacy-policy','terms'
  ]) OR replace(lower(v), '_', '') = ANY (ARRAY['admin','administrator','support','team','staff','moderator','help','helpdesk','official','security','billing','system','root'])
    OR replace(lower(v), '_', '') LIKE 'creativestakeover%';
$$;
CREATE OR REPLACE FUNCTION public.looks_like_team_name(p_name text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT COALESCE(n ~ 'creatives?takeover' OR n IN ('admin', 'administrator', 'support', 'supportteam', 'customersupport', 'officialsupport', 'adminteam', 'team', 'staff', 'moderator', 'helpdesk', 'official'), false)
  FROM (SELECT translate(regexp_replace(lower(normalize(p_name, NFKD)), '[^a-z0-9]', '', 'g'), '01345', 'oieas') AS n) x;
$$;
CREATE OR REPLACE FUNCTION public.guard_profile_public_text()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Signup must never fail over a name, so it is replaced, not refused.
    IF public.looks_like_team_name(NEW.full_name) THEN NEW.full_name := COALESCE(NEW.username, 'Member'); END IF;
    RETURN NEW;
  END IF;
  IF v_uid IS NULL OR v_uid <> NEW.id OR public.is_admin_user() THEN RETURN NEW; END IF;
  IF public.account_restriction(v_uid) IS NOT NULL THEN
    RAISE EXCEPTION 'You cannot change your public profile while your account is restricted. Email admin@creatives-takeover.com if you think this is a mistake.' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.full_name IS DISTINCT FROM OLD.full_name AND public.looks_like_team_name(NEW.full_name) THEN
    RAISE EXCEPTION 'You cannot use a name that looks like our team.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_profile_public_text() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS a_guard_profile_name ON public.profiles;
CREATE TRIGGER a_guard_profile_name BEFORE INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_profile_public_text();
DROP TRIGGER IF EXISTS a_guard_profile_public_text ON public.profiles;
CREATE TRIGGER a_guard_profile_public_text BEFORE UPDATE ON public.profiles FOR EACH ROW
  WHEN ((NEW.full_name, NEW.username, NEW.avatar_url, NEW.banner_url, NEW.bio, NEW.bio_html, NEW.positioning_line, NEW.website_url, NEW.twitter_url, NEW.linkedin_url, NEW.instagram_url,
      NEW.facebook_url, NEW.tiktok_url, NEW.youtube_url, NEW.github_url, NEW.startup_name, NEW.startup_tagline, NEW.startup_description, NEW.startup_logo_url, NEW.startup_links, NEW.current_focus)
    IS DISTINCT FROM (OLD.full_name, OLD.username, OLD.avatar_url, OLD.banner_url, OLD.bio, OLD.bio_html, OLD.positioning_line, OLD.website_url, OLD.twitter_url, OLD.linkedin_url, OLD.instagram_url,
      OLD.facebook_url, OLD.tiktok_url, OLD.youtube_url, OLD.github_url, OLD.startup_name, OLD.startup_tagline, OLD.startup_description, OLD.startup_logo_url, OLD.startup_links, OLD.current_focus))
  EXECUTE FUNCTION public.guard_profile_public_text();

-- Existing functions, changed in place. A text that is not found stops the migration. ---------
DO $$
DECLARE r record; v_def text; v_new text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('report_content_v1', 'v_sev = 3 AND public.account_trust_level(v_uid) <> ''new''', 'v_sev = 3 AND public.can_auto_hide(v_uid)'),
    ('launchpad_handle_report', 'public.report_severity(NEW.category) = 3 AND public.account_trust_level(NEW.reporter_id) <> ''new''', 'public.report_severity(NEW.category) = 3 AND public.can_auto_hide(NEW.reporter_id)'),
    ('public_founder_progress_v1', 'IF v_profile_id IS NULL OR (', 'IF v_profile_id IS NULL OR (public.is_account_hidden(v_profile_id) AND v_profile_id IS DISTINCT FROM auth.uid()) OR ('),
    ('public_profile_connections_v1', 'WHERE lower(username) = lower(trim(p_username))', 'WHERE lower(username) = lower(trim(p_username)) AND (id = auth.uid() OR NOT public.is_account_hidden(id))'),
    ('public_profile_connections_v1', 'ON profile.id = connected.account_id', 'ON profile.id = connected.account_id AND NOT public.is_account_hidden(profile.id)'),
    ('list_search_indexable_mvp_sites', 'WHERE p.deployment_status = ''deployed''', 'WHERE p.deployment_status = ''deployed'' AND NOT public.is_account_hidden(p.user_id)'),
    ('is_username_available', 'IF normalized_candidate = '''' THEN', 'IF normalized_candidate = '''' OR public.is_reserved_profile_slug(normalized_candidate) THEN'),
    ('generate_profile_base_slug', 'if base_slug is null or base_slug = '''' then', 'if base_slug is null or base_slug = '''' or public.is_reserved_profile_slug(base_slug) then'),
    ('handle_new_user', 'IF length(preferred_username) >= 3 AND NOT EXISTS (', 'IF length(preferred_username) >= 3 AND NOT public.is_reserved_profile_slug(preferred_username) AND NOT EXISTS ('),
    ('handle_new_user', 'IF base_slug IS NULL OR base_slug = '''' THEN', 'IF base_slug IS NULL OR base_slug = '''' OR public.is_reserved_profile_slug(base_slug) THEN')
  ) x(fn, old_text, new_text) LOOP
    SELECT pg_get_functiondef(p.oid) INTO STRICT v_def FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = r.fn;
    CONTINUE WHEN position(r.new_text IN v_def) > 0;
    v_new := replace(v_def, r.old_text, r.new_text);
    IF v_new = v_def THEN RAISE EXCEPTION '% was not changed: text not found', r.fn; END IF;
    EXECUTE v_new;
  END LOOP;
END $$;

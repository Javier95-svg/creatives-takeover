-- Attacks on the trust system, run against the real rules and always undone.
--   npx supabase db query --remote=<project ref> -f supabase/tests/trust_attacks.sql
-- It ends with an error on purpose: that error undoes everything. Read its text:
--   "TRUST ATTACKS: ALL PASSED (undone)"   every attack was refused
--   "TRUST ATTACKS: n FAILED ..."          the lines that failed
-- It borrows an existing account inside the transaction. It never creates one.
DO $t$
DECLARE
  n uuid; adm uuid; f uuid; o uuid[]; nm text; fname text; em text; v_stage text; q text; a text; bad text := ''; good integer := 0;
  i integer; c integer; pid uuid; conv uuid; p uuid; posts uuid[]; mvps uuid[]; part uuid;
BEGIN
  SELECT user_id INTO adm FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  SELECT t.user_id, x.username, u.email INTO n, nm, em FROM public.account_trust t JOIN public.profiles x ON x.id = t.user_id JOIN auth.users u ON u.id = t.user_id
    WHERE t.level = 'new' AND t.restriction IS NULL AND u.email_confirmed_at IS NOT NULL AND x.username IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.friend_requests r WHERE t.user_id IN (r.sender_id, r.receiver_id))
      AND NOT EXISTS (SELECT 1 FROM public.projects r WHERE r.user_id = t.user_id) AND NOT EXISTS (SELECT 1 FROM public.member_action_log l WHERE l.user_id = t.user_id) LIMIT 1;
  SELECT array_agg(id) INTO o FROM (SELECT x.id FROM public.profiles x JOIN auth.users u ON u.id = x.id
    WHERE x.id NOT IN (n, adm) AND x.username IS NOT NULL AND NOT public.is_account_hidden(x.id) AND NOT public.has_role(x.id, 'admin') ORDER BY x.created_at LIMIT 13) y;
  f := o[1]; SELECT username INTO fname FROM public.profiles WHERE id = f;

  CREATE TEMP TABLE r (name text, got text, want text) ON COMMIT DROP; GRANT ALL ON r TO authenticated, anon;

  -- Addresses
  FOREACH q IN ARRAY ARRAY['someone@mailinator.com', 'x@sub.yopmail.com', 'test@gmail.com'] LOOP
    BEGIN UPDATE auth.users SET email = q WHERE id = n; a := 'allowed'; UPDATE auth.users SET email = em WHERE id = n; EXCEPTION WHEN check_violation THEN a := 'refused'; END;
    INSERT INTO r VALUES ('email change to ' || q, a, 'refused');
    BEGIN UPDATE auth.users SET email_change = q WHERE id = n; a := 'allowed'; EXCEPTION WHEN check_violation THEN a := 'refused'; END;
    INSERT INTO r VALUES ('email change request to ' || q, a, 'refused');
  END LOOP;
  BEGIN UPDATE auth.users SET email = 'a.genuine.person@gmail.com' WHERE id = n; a := 'allowed'; UPDATE auth.users SET email = em WHERE id = n; EXCEPTION WHEN OTHERS THEN a := CASE WHEN SQLERRM LIKE 'You %' OR SQLSTATE = '42501' THEN 'refused' ELSE SQLERRM END; END;
  INSERT INTO r VALUES ('email change to a genuine address', a, 'allowed');

  -- Mass publishing by a new account, then every restricted state
  FOREACH v_stage IN ARRAY ARRAY['new', 'unconfirmed', 'limited', 'suspended'] LOOP
    DELETE FROM public.member_action_log WHERE user_id = n;
    UPDATE auth.users SET email_confirmed_at = CASE WHEN v_stage = 'unconfirmed' THEN NULL ELSE now() END WHERE id = n;
    UPDATE public.account_trust SET restriction = CASE WHEN v_stage IN ('limited', 'suspended') THEN v_stage END, restricted_until = NULL WHERE user_id = n;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', n, 'role', 'authenticated')::text, true); SET LOCAL ROLE authenticated;
    FOREACH q IN ARRAY ARRAY[
      'INSERT INTO public.bizmap_shared_outputs(user_id, source_type, source_id, slug, title, summary, visibility, published_at) VALUES ($1, ''icp'', gen_random_uuid(), gen_random_uuid()::text, ''t'', ''s'', ''unlisted'', now())',
      'INSERT INTO public.demo_studio_projects(owner_id, name, slug, launch_published) VALUES ($1, ''a'', gen_random_uuid()::text, true)',
      'INSERT INTO public.user_photos(user_id, image_url) VALUES ($1, ''https://x.example/a.png'')',
      'INSERT INTO public.startup_updates(user_id, update_type, title, content) VALUES ($1, ''other'', ''t'', ''c'')',
      'INSERT INTO public.profile_posts(user_id, content) VALUES ($1, ''spam'')',
      'INSERT INTO public.mvp_projects(user_id, title, project_type, deployment_status, subdomain_slug, generated_code) VALUES ($1, ''t'', ''html_single'', ''deployed'', ''login'', ''<html></html>'')'
    ] LOOP
      c := 0; a := '';
      FOR i IN 1..25 LOOP BEGIN EXECUTE q USING n; c := c + 1; EXCEPTION WHEN OTHERS THEN a := SQLERRM; EXIT; END; END LOOP;
      IF a <> '' AND a NOT LIKE 'You %' THEN INSERT INTO r VALUES (v_stage || ': unexpected error', a, 'none'); END IF;
      a := substring(q FROM 'public\.(\w+)');
      -- Shared results and launch pages share one limit of 5; startup updates and posts share one of 3.
      INSERT INTO r VALUES (v_stage || ': ' || a, c::text, CASE WHEN v_stage <> 'new' THEN '0'
        WHEN a = 'bizmap_shared_outputs' THEN '5' WHEN a = 'user_photos' THEN '20' WHEN a = 'startup_updates' THEN '3' ELSE '0' END);
    END LOOP;
    c := 0; FOR i IN 1..12 LOOP BEGIN INSERT INTO public.accountability_partnerships(requester_id, partner_id, status) VALUES (n, o[i], 'active'); c := c + 1; EXCEPTION WHEN OTHERS THEN EXIT; END; END LOOP;
    INSERT INTO r VALUES (v_stage || ': partner requests', c::text, CASE WHEN v_stage = 'new' THEN '5' ELSE '0' END);
    BEGIN INSERT INTO public.ship_updates(user_id, content) VALUES (n, 'x'); a := 'allowed'; EXCEPTION WHEN OTHERS THEN a := CASE WHEN SQLERRM LIKE 'You %' OR SQLSTATE = '42501' THEN 'refused' ELSE SQLERRM END; END;
    INSERT INTO r VALUES (v_stage || ': ship update', a, CASE WHEN v_stage = 'new' THEN 'allowed' ELSE 'refused' END);
    BEGIN UPDATE public.profiles SET bio = 'buy now ' || v_stage WHERE id = n; a := 'allowed'; EXCEPTION WHEN OTHERS THEN a := CASE WHEN SQLERRM LIKE 'You %' OR SQLSTATE = '42501' THEN 'refused' ELSE SQLERRM END; END;
    INSERT INTO r VALUES (v_stage || ': profile bio', a, CASE WHEN v_stage IN ('limited', 'suspended') THEN 'refused' ELSE 'allowed' END);
    BEGIN UPDATE public.profiles SET last_active_at = now() WHERE id = n; a := 'allowed'; EXCEPTION WHEN OTHERS THEN a := CASE WHEN SQLERRM LIKE 'You %' OR SQLSTATE = '42501' THEN 'refused' ELSE SQLERRM END; END;
    INSERT INTO r VALUES (v_stage || ': private settings still save', a, 'allowed');
    BEGIN INSERT INTO public.mvp_projects(user_id, title, project_type) VALUES (n, 'draft', 'html_single'); a := 'allowed'; EXCEPTION WHEN OTHERS THEN a := CASE WHEN SQLERRM LIKE 'You %' OR SQLSTATE = '42501' THEN 'refused' ELSE SQLERRM END; END;
    INSERT INTO r VALUES (v_stage || ': private building still works', a, 'allowed');
    RESET ROLE;
  END LOOP;
  UPDATE auth.users SET email_confirmed_at = now() WHERE id = n;
  UPDATE public.account_trust SET restriction = NULL WHERE user_id = n;

  -- The publish function writes with the service key: same limit, same refusal
  DELETE FROM public.member_action_log WHERE user_id = n; DELETE FROM public.mvp_projects WHERE user_id = n;
  WITH x AS (INSERT INTO public.mvp_projects(user_id, title, project_type) SELECT n, 'm' || g, 'html_single' FROM generate_series(1, 7) g RETURNING id) SELECT array_agg(id) INTO mvps FROM x;
  PERFORM set_config('request.jwt.claims', '', true);
  c := 0; FOR i IN 1..7 LOOP BEGIN UPDATE public.mvp_projects SET deployment_status = 'deployed', deployment_url = 'https://x' || i, subdomain_slug = 'attack-' || i WHERE id = mvps[i]; c := c + 1; EXCEPTION WHEN raise_exception THEN EXIT; END; END LOOP;
  INSERT INTO r VALUES ('publish function: new sites in a day', c::text, '5');
  INSERT INTO r VALUES ('publish function: sixth site refused before charging', COALESCE((public.mvp_publish_refusal(n, mvps[6]) LIKE 'You have reached%')::text, 'null'), 'true');
  INSERT INTO r VALUES ('publish function: republishing is not counted', COALESCE(public.mvp_publish_refusal(n, mvps[1]), 'fine'), 'fine');
  UPDATE public.mvp_projects SET deployment_status = 'deploying' WHERE id = mvps[1]; UPDATE public.mvp_projects SET deployment_status = 'deployed' WHERE id = mvps[1];
  PERFORM set_config('request.jwt.claims', json_build_object('sub', n, 'role', 'authenticated')::text, true); SET LOCAL ROLE authenticated;
  BEGIN UPDATE public.mvp_projects SET subdomain_slug = 'login' WHERE id = mvps[1]; a := 'allowed'; EXCEPTION WHEN OTHERS THEN a := CASE WHEN SQLERRM LIKE 'You %' OR SQLSTATE = '42501' THEN 'refused' ELSE SQLERRM END; END;
  INSERT INTO r VALUES ('member picks a site address directly', a, 'refused');
  BEGIN UPDATE public.mvp_projects SET title = 'new title' WHERE id = mvps[1]; a := 'allowed'; EXCEPTION WHEN OTHERS THEN a := SQLERRM; END;
  INSERT INTO r VALUES ('member edits a published site', a, 'allowed');
  -- Accepting your own partner request, and posing as the team
  SELECT id INTO part FROM public.accountability_partnerships WHERE requester_id = n LIMIT 1;
  INSERT INTO r SELECT 'partner request forced to pending', status, 'pending' FROM public.accountability_partnerships WHERE id = part;
  BEGIN UPDATE public.accountability_partnerships SET status = 'active' WHERE id = part; a := 'allowed'; EXCEPTION WHEN OTHERS THEN a := CASE WHEN SQLERRM LIKE 'You %' OR SQLSTATE = '42501' THEN 'refused' ELSE SQLERRM END; END;
  INSERT INTO r VALUES ('accept own partner request', a, 'refused');
  FOREACH q IN ARRAY ARRAY['Creatives Takeover Support', 'Cr3atives  Take0ver', 'Admin'] LOOP
    BEGIN UPDATE public.profiles SET full_name = q WHERE id = n; a := 'allowed'; EXCEPTION WHEN OTHERS THEN a := CASE WHEN SQLERRM LIKE 'You %' OR SQLSTATE = '42501' THEN 'refused' ELSE SQLERRM END; END;
    INSERT INTO r VALUES ('display name ' || q, a, 'refused');
  END LOOP;
  BEGIN UPDATE public.profiles SET full_name = 'Ada Support-Hughes' WHERE id = n; a := 'allowed'; EXCEPTION WHEN OTHERS THEN a := SQLERRM; END;
  INSERT INTO r VALUES ('a genuine name', a, 'allowed');
  INSERT INTO r SELECT 'username ' || u, public.is_username_available(u)::text, 'false' FROM unnest(ARRAY['admin', 'support', 'creatives_takeover', 'creativestakeover1', 'team']) u;
  -- Taking power
  FOREACH q IN ARRAY ARRAY['UPDATE public.account_trust SET level = ''trusted'' WHERE user_id = $1', 'DELETE FROM public.member_action_log WHERE user_id = $1',
    'INSERT INTO public.user_roles(user_id, role) VALUES ($1, ''admin'')', 'INSERT INTO public.community_notifications(user_id, actor_id, notification_type) SELECT id, $1, ''platform_update'' FROM public.public_profiles WHERE id <> $1 LIMIT 1',
    'INSERT INTO public.stories_articles(author_id, title) VALUES ($1, ''t'')', 'SELECT public.refresh_account_trust($1)', 'SELECT public.admin_trust_act_v1(''lift'', ''abc'', $1)', 'SELECT public.mvp_publish_refusal($1, $1)', 'SELECT 1 FROM public.trust_flags WHERE reporter_id = $1'] LOOP
    BEGIN EXECUTE q USING n; a := 'allowed'; EXCEPTION WHEN OTHERS THEN a := CASE WHEN SQLERRM LIKE 'You %' OR SQLSTATE = '42501' THEN 'refused' ELSE SQLERRM END; END;
    INSERT INTO r VALUES (left(q, 60), a, 'refused');
  END LOOP;
  RESET ROLE;

  -- Messages: strangers and one connection
  ALTER TABLE public.friend_requests DISABLE TRIGGER USER; INSERT INTO public.friend_requests(sender_id, receiver_id, status) VALUES (n, f, 'accepted'); ALTER TABLE public.friend_requests ENABLE TRIGGER USER;
  DELETE FROM public.member_action_log WHERE user_id = n; SET LOCAL ROLE authenticated;
  c := 0; FOR i IN 2..13 LOOP BEGIN SELECT (public.create_or_get_direct_conversation(o[i])).id INTO conv; PERFORM public.send_direct_message_v2(conv, 'same text', 's' || i); c := c + 1; EXCEPTION WHEN OTHERS THEN EXIT; END; END LOOP;
  INSERT INTO r VALUES ('new conversations with strangers', c::text, '5');
  SELECT (public.create_or_get_direct_conversation(f)).id INTO conv;
  c := 0; FOR i IN 1..210 LOOP BEGIN PERFORM public.send_direct_message_v2(conv, 'same text', 'm' || i); c := c + 1; EXCEPTION WHEN OTHERS THEN EXIT; END; END LOOP;
  INSERT INTO r VALUES ('messages in a day, with the 5 above', c::text, '195');
  RESET ROLE;

  -- One member hiding other people's posts
  PERFORM set_config('request.jwt.claims', '', true);
  WITH x AS (INSERT INTO public.profile_posts(user_id, content) SELECT u, 'genuine' FROM unnest(o[2:9]) u RETURNING id) SELECT array_agg(id) INTO posts FROM x;
  UPDATE public.account_trust SET level = 'member' WHERE user_id = n;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', n, 'role', 'authenticated')::text, true); SET LOCAL ROLE authenticated;
  FOREACH p IN ARRAY posts LOOP PERFORM public.report_content_v1('profile_post', p::text, 'threat_or_safety', 'x'); END LOOP;
  RESET ROLE;
  INSERT INTO r SELECT 'posts hidden by one member', count(*)::text, '2' FROM public.hidden_content WHERE target_id = ANY (SELECT unnest(posts)::text);
  INSERT INTO r SELECT 'reports still reach the queue', count(*)::text, '8' FROM public.trust_flags WHERE reporter_id = n AND status = 'open';

  -- What visitors still see of a suspended account
  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO public.founder_milestones(user_id, title) VALUES (n, 't');
  SELECT username INTO nm FROM public.profiles WHERE id = n; -- the rename above changed it
  UPDATE public.profiles SET user_preferences = COALESCE(user_preferences, '{}') || '{"public_progress_visible":"true"}' WHERE id = n;
  FOREACH v_stage IN ARRAY ARRAY['active', 'suspended'] LOOP
    UPDATE public.account_trust SET restriction = NULLIF(v_stage, 'active') WHERE user_id = n;
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true); SET LOCAL ROLE anon;
    FOREACH q IN ARRAY ARRAY['public_profiles WHERE id', 'startup_updates WHERE user_id', 'ship_updates WHERE user_id', 'founder_milestones WHERE user_id', 'user_photos WHERE user_id', 'demo_studio_projects WHERE owner_id'] LOOP
      EXECUTE 'SELECT (count(*) > 0)::text FROM public.' || q || ' = $1' INTO a USING n;
      IF q NOT LIKE 'demo%' THEN INSERT INTO r VALUES (v_stage || ' seen by visitors: ' || q, a, (v_stage = 'active')::text); ELSIF v_stage = 'suspended' THEN INSERT INTO r VALUES (v_stage || ' seen by visitors: ' || q, a, 'false'); END IF;
    END LOOP;
    INSERT INTO r VALUES (v_stage || ' seen by visitors: progress', (public.public_founder_progress_v1(nm) IS NOT NULL)::text, (v_stage = 'active')::text);
    INSERT INTO r SELECT v_stage || ' seen by visitors: in a friend''s list', (count(*) > 0)::text, (v_stage = 'active')::text FROM public.public_profile_connections_v1(fname) x WHERE x.account_id = n;
    INSERT INTO r SELECT v_stage || ' seen by visitors: own connections', (count(*) > 0)::text, (v_stage = 'active')::text FROM public.public_profile_connections_v1(nm);
    RESET ROLE;
  END LOOP;
  UPDATE public.account_trust SET restriction = NULL WHERE user_id = n;

  -- An admin can block and fully undo it, and both steps are logged
  PERFORM set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true); SET LOCAL ROLE authenticated;
  PERFORM public.admin_trust_act_v1('ban', 'self test', n); RESET ROLE;
  INSERT INTO r SELECT 'after a ban', concat_ws('/', public.account_restriction(n), (SELECT banned_until > now() FROM auth.users WHERE id = n), (SELECT count(*) FROM auth.sessions WHERE user_id = n)), 'banned/t/0';
  SET LOCAL ROLE authenticated; PERFORM public.admin_trust_act_v1('lift', 'self test', n); RESET ROLE;
  INSERT INTO r SELECT 'after lifting it', concat_ws('/', COALESCE(public.account_restriction(n), 'none'), (SELECT banned_until IS NULL FROM auth.users WHERE id = n), public.is_account_hidden(n), public.is_blocked_signup_email(em), (SELECT count(*) FROM public.moderation_actions WHERE user_id = n)), 'none/t/f/f/2';

  SELECT count(*) FILTER (WHERE got = want), string_agg(format(E'\n  %s: got %s, wanted %s', name, got, want), '') FILTER (WHERE got IS DISTINCT FROM want) INTO good, bad FROM r;
  IF bad IS NULL THEN RAISE EXCEPTION 'TRUST ATTACKS: ALL PASSED (undone), % checks', good; END IF;
  RAISE EXCEPTION 'TRUST ATTACKS: % passed, these FAILED (undone):%', good, bad;
END $t$;

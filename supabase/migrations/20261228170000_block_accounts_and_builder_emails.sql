-- 1. Accounts blocked for good, and no test accounts.
--    select public.block_account('someone@x.com', 'reason') bans the sign-in,
--    refuses the address (and its Gmail dot/plus variants) at signup, hides the
--    public profile and stops every optional email. Nothing is deleted.
--    Addresses are added by hand and never written in a migration.
-- 2. ICP-first emails go to builders only; the welcome waits 15 minutes, because
--    an account counts as 'founder' until the member has said which one they are.

CREATE TABLE IF NOT EXISTS public.blocked_accounts (
  email_key text PRIMARY KEY,
  user_id uuid UNIQUE,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.blocked_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.blocked_accounts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.blocked_accounts TO service_role;

-- One inbox, one key: a.b+x@gmail.com and ab@gmail.com are the same person.
CREATE OR REPLACE FUNCTION public.email_block_key(p_email text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN domain IN ('gmail.com', 'googlemail.com') THEN replace(name, '.', '') || '@gmail.com' ELSE name || '@' || domain END
  FROM (SELECT split_part(split_part(e, '@', 1), '+', 1) AS name, split_part(e, '@', 2) AS domain
        FROM (SELECT lower(btrim(COALESCE(p_email, ''))) AS e) raw) parts;
$$;

-- Addresses that say they are a test, or sit on a testing service.
CREATE OR REPLACE FUNCTION public.is_test_email(p_email text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT lower(split_part(COALESCE(p_email, ''), '@', 1)) ~ '(^|[^a-z])(test(er|ing|s)?|oauthtest[a-z]*|e2e|pentest|dummy|fake)([^a-z]|$)'
    OR lower(btrim(split_part(COALESCE(p_email, ''), '@', 2))) ~ '(^|\.)(test|example|invalid|localhost|local|example\.(com|org|net)|mailosaur\.(net|com|io)|mailslurp\.(com|dev|biz|net|info|xyz|world)|mailtrap\.io|testmail\.app|ethereal\.email)$';
$$;

CREATE OR REPLACE FUNCTION public.is_blocked_signup_email(p_email text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $function$
  WITH parts AS (
    SELECT string_to_array(
      rtrim(lower(btrim(substring(COALESCE(p_email, '') FROM '@([^@]*)$'))), '.'),
      '.'
    ) AS labels
  )
  SELECT EXISTS (
    SELECT 1
    FROM parts
    CROSS JOIN LATERAL generate_series(1, COALESCE(array_length(parts.labels, 1), 0) - 1) AS i
    JOIN public.signup_blocked_email_domains b
      ON b.domain = array_to_string(parts.labels[i:], '.')
  )
  OR public.is_test_email(p_email)
  OR EXISTS (SELECT 1 FROM public.blocked_accounts WHERE email_key = public.email_block_key(p_email));
$function$;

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
  UPDATE auth.users SET banned_until = '2999-12-31 00:00:00+00' WHERE id = v_id;
  RETURN CASE WHEN v_id IS NULL THEN 'address refused at signup; no account has it' ELSE 'account blocked' END;
END;
$$;
REVOKE ALL ON FUNCTION public.block_account(text, text), public.email_block_key(text), public.is_test_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.block_account(text, text), public.email_block_key(text), public.is_test_email(text) TO service_role;

-- Blocked accounts leave every public surface that reads this view: profiles,
-- people search, co-founder lists and the sitemap.
DO $$
DECLARE v_def text := rtrim(btrim(pg_get_viewdef('public.public_profiles'::regclass)), ';');
BEGIN
  IF position('blocked_accounts' IN v_def) = 0 THEN
    EXECUTE 'CREATE OR REPLACE VIEW public.public_profiles AS SELECT * FROM (' || v_def
      || ') visible WHERE NOT EXISTS (SELECT 1 FROM public.blocked_accounts b WHERE b.user_id = visible.id)';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.member_email_suppressed(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.retention_email_log
    WHERE user_id = p_user_id AND (bounced_at IS NOT NULL OR complained_at IS NOT NULL)
  ) OR EXISTS (SELECT 1 FROM public.blocked_accounts WHERE user_id = p_user_id);
$$;

-- Day 21 is about ICP Builder: builders only. Everything else is unchanged.
DO $$
DECLARE
  v_def text := pg_get_functiondef('public.member_follow_up_due(uuid, text)'::regprocedure);
  v_new text;
BEGIN
  IF position('follow_up_day21'' OR' IN v_def) = 0 THEN
    v_new := replace(v_def, 'p.user_type IN (''founder'', ''builder'')',
      'p.user_type IN (''founder'', ''builder'') AND (p_step <> ''follow_up_day21'' OR p.user_type = ''builder'')');
    IF v_new = v_def THEN RAISE EXCEPTION 'member_follow_up_due not patched'; END IF;
    EXECUTE v_new;
  END IF;
END $$;

DO $$
DECLARE
  v_def text := pg_get_functiondef('public.queue_member_welcome_email()'::regprocedure);
  v_new text := replace(v_def, 'interval ''2 minutes''', 'interval ''15 minutes''');
BEGIN
  IF v_new = v_def AND position('15 minutes' IN v_def) = 0 THEN RAISE EXCEPTION 'welcome delay not patched'; END IF;
  EXECUTE v_new;
END $$;

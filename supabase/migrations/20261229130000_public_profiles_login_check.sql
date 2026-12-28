-- public_profiles skips profiles left behind without a login. Ask through a
-- function, so the view itself never touches auth.users (advisor 0002).
CREATE OR REPLACE FUNCTION public.has_login(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id);
$$;
REVOKE ALL ON FUNCTION public.has_login(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_login(uuid) TO anon, authenticated, service_role;

DO $$
DECLARE v_def text := rtrim(btrim(pg_get_viewdef('public.public_profiles'::regclass)), ';'); v_new text; v_before bigint; v_after bigint;
BEGIN
  IF position('auth.users' IN v_def) = 0 THEN RETURN; END IF;
  SELECT count(*) INTO v_before FROM public.public_profiles;
  v_new := regexp_replace(v_def, '\(EXISTS \( SELECT 1\s+FROM auth\.users u\s+WHERE \(u\.id = visible\.id\)\)\)', 'public.has_login(visible.id)');
  IF v_new = v_def THEN RAISE EXCEPTION 'public_profiles not patched'; END IF;
  EXECUTE 'CREATE OR REPLACE VIEW public.public_profiles AS ' || v_new;
  SELECT count(*) INTO v_after FROM public.public_profiles;
  IF v_after <> v_before THEN RAISE EXCEPTION 'public_profiles went from % to % rows', v_before, v_after; END IF;
END $$;

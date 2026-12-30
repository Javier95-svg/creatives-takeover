-- PMF Lab, phase 4 at no cost: booking times, recordings turned into text, and
-- the report that says whether any of it works (2026-12-30).

-- 1. Times a founder can talk. Guests never touch these tables: they go through
-- the pmf-booking function, which calls book_pmf_slot below.
CREATE TABLE IF NOT EXISTS public.pmf_booking_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  validation_context_id uuid NOT NULL UNIQUE REFERENCES public.prebuild_validation_contexts(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  minutes integer NOT NULL DEFAULT 20 CHECK (minutes IN (15, 20, 30, 45, 60)),
  place text NOT NULL DEFAULT '' CHECK (length(place) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pmf_booking_pages_user ON public.pmf_booking_pages (user_id);

CREATE TABLE IF NOT EXISTS public.pmf_booking_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.pmf_booking_pages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  guest_name text CHECK (guest_name IS NULL OR length(guest_name) <= 80),
  guest_email text CHECK (guest_email IS NULL OR length(guest_email) <= 200),
  lead_id uuid REFERENCES public.pmf_discovery_leads(id) ON DELETE SET NULL,
  booked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (page_id, starts_at)
);
CREATE INDEX IF NOT EXISTS pmf_booking_slots_user ON public.pmf_booking_slots (user_id);
CREATE INDEX IF NOT EXISTS pmf_booking_slots_lead ON public.pmf_booking_slots (lead_id);

ALTER TABLE public.pmf_booking_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pmf_booking_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pmf_booking_pages, public.pmf_booking_slots FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.pmf_booking_pages, public.pmf_booking_slots TO authenticated;
GRANT INSERT (user_id, validation_context_id, minutes, place), UPDATE (minutes, place) ON public.pmf_booking_pages TO authenticated;
GRANT INSERT (page_id, user_id, starts_at) ON public.pmf_booking_slots TO authenticated;
GRANT ALL ON public.pmf_booking_pages, public.pmf_booking_slots TO service_role;

DROP POLICY IF EXISTS "Founders manage their booking page" ON public.pmf_booking_pages;
CREATE POLICY "Founders manage their booking page" ON public.pmf_booking_pages FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id AND EXISTS (
    SELECT 1 FROM public.prebuild_validation_contexts c WHERE c.id = validation_context_id AND c.user_id = (SELECT auth.uid())));
DROP POLICY IF EXISTS "Founders manage their times" ON public.pmf_booking_slots;
CREATE POLICY "Founders manage their times" ON public.pmf_booking_slots FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id AND EXISTS (
    SELECT 1 FROM public.pmf_booking_pages p WHERE p.id = page_id AND p.user_id = (SELECT auth.uid())));

-- One guest takes one time. The row lock means two people can never get the same one.
CREATE OR REPLACE FUNCTION public.book_pmf_slot(p_token text, p_slot_id uuid, p_name text, p_email text, p_lead_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_page public.pmf_booking_pages;
  v_slot public.pmf_booking_slots;
  v_lead uuid;
  v_name text := left(btrim(regexp_replace(COALESCE(p_name, ''), '\s+', ' ', 'g')), 80);
  v_email text := lower(btrim(COALESCE(p_email, '')));
BEGIN
  IF length(v_name) < 2 OR v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' OR length(v_email) > 200 THEN
    RETURN jsonb_build_object('error', 'details');
  END IF;
  SELECT * INTO v_page FROM public.pmf_booking_pages WHERE token = p_token FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'missing'); END IF;
  IF EXISTS (SELECT 1 FROM public.pmf_booking_slots WHERE page_id = v_page.id AND guest_email = v_email AND starts_at > now()) THEN
    RETURN jsonb_build_object('error', 'already');
  END IF;
  SELECT * INTO v_slot FROM public.pmf_booking_slots WHERE id = p_slot_id AND page_id = v_page.id FOR UPDATE;
  IF NOT FOUND OR v_slot.booked_at IS NOT NULL OR v_slot.starts_at <= now() THEN
    RETURN jsonb_build_object('error', 'taken');
  END IF;

  SELECT id INTO v_lead FROM public.pmf_discovery_leads
  WHERE id = p_lead_id AND user_id = v_page.user_id AND validation_context_id = v_page.validation_context_id;
  IF v_lead IS NULL THEN
    -- The email stays with the booking, which is deleted after 90 days.
    INSERT INTO public.pmf_discovery_leads (user_id, validation_context_id, source, normalized_username, username, display_name)
    VALUES (v_page.user_id, v_page.validation_context_id, 'web', lower(v_name), v_name, v_name)
    ON CONFLICT (user_id, validation_context_id, source, normalized_username) DO UPDATE SET last_seen_at = now()
    RETURNING id INTO v_lead;
  END IF;
  UPDATE public.pmf_discovery_leads SET
    status = CASE WHEN status = 'interviewed' THEN status ELSE 'interview_scheduled' END,
    replied_at = COALESCE(replied_at, now()), interview_scheduled_at = COALESCE(interview_scheduled_at, now())
  WHERE id = v_lead;
  UPDATE public.pmf_booking_slots SET guest_name = v_name, guest_email = v_email, lead_id = v_lead, booked_at = now() WHERE id = v_slot.id;

  INSERT INTO public.community_notifications (user_id, actor_id, notification_type, metadata)
  VALUES (v_page.user_id, v_page.user_id, 'platform_update', jsonb_build_object(
    'slug', 'pmf-booking:' || v_slot.id, 'title', v_name || ' picked a time to talk',
    'message', 'Open PMF Lab to see when, and take your questions with you.',
    'route', '/pmf-lab?context=' || v_page.validation_context_id || '&lead=' || v_lead));
  RETURN jsonb_build_object('startsAt', v_slot.starts_at, 'minutes', v_page.minutes, 'place', v_page.place);
END $$;
REVOKE ALL ON FUNCTION public.book_pmf_slot(text, uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_pmf_slot(text, uuid, text, text, uuid) TO service_role;

-- 2. Recordings: only the seconds used are kept, so one founder cannot use up
-- the free daily allowance everybody shares. Audio itself is never stored.
CREATE TABLE IF NOT EXISTS public.pmf_audio_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT current_date,
  seconds integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
ALTER TABLE public.pmf_audio_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pmf_audio_usage FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.pmf_audio_usage TO service_role;

-- A negative number gives seconds back when a part could not be read.
CREATE OR REPLACE FUNCTION public.reserve_pmf_audio(p_user_id uuid, p_seconds integer, p_daily_max integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  INSERT INTO public.pmf_audio_usage (user_id) VALUES (p_user_id) ON CONFLICT DO NOTHING;
  UPDATE public.pmf_audio_usage SET seconds = GREATEST(0, seconds + p_seconds)
  WHERE user_id = p_user_id AND day = current_date AND (p_seconds < 0 OR seconds + p_seconds <= p_daily_max);
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.reserve_pmf_audio(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_pmf_audio(uuid, integer, integer) TO service_role;

-- 3. The daily clean-up also forgets old bookings and usage.
CREATE OR REPLACE FUNCTION public.prune_unanswered_pmf_people()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_count integer;
BEGIN
  DELETE FROM public.founder_customer_contacts c USING public.pmf_discovery_leads l
  WHERE c.pmf_discovery_lead_id = l.id AND c.gtm_pipeline_entry_id IS NULL
    AND c.stage IN ('new','qualified','contacted','lost')
    AND l.status IN ('new','saved','contacted','dismissed') AND l.replied_at IS NULL
    AND l.created_at >= '2026-12-30' AND l.updated_at < now() - interval '90 days';
  DELETE FROM public.pmf_discovery_leads l
  WHERE l.status IN ('new','saved','contacted','dismissed') AND l.replied_at IS NULL
    AND l.created_at >= '2026-12-30' AND l.updated_at < now() - interval '90 days';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  UPDATE public.pmf_customer_discovery SET people = '[]'::jsonb
  WHERE created_at >= '2026-12-30' AND created_at < now() - interval '90 days' AND people IS DISTINCT FROM '[]'::jsonb;
  DELETE FROM public.pmf_booking_slots WHERE starts_at < now() - interval '90 days';
  DELETE FROM public.pmf_audio_usage WHERE day < current_date - 7;
  RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.prune_unanswered_pmf_people() FROM PUBLIC, anon, authenticated;

-- 4. Does PMF Lab work? The plan's seven measures and the main one. Real
-- founders only: admins and @creatives-takeover.com accounts are left out.
CREATE OR REPLACE FUNCTION public.admin_pmf_success_v1()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.is_admin_user() THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501'; END IF;
  WITH accounts AS (
    SELECT u.id FROM auth.users u
    WHERE COALESCE(u.email, '') NOT ILIKE '%@creatives-takeover.com'
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role::text = 'admin')
  ), ideas AS (
    SELECT c.id, c.user_id, (c.pmf_setup ->> 'confirmedAt')::timestamptz AS confirmed_at
    FROM public.prebuild_validation_contexts c JOIN accounts a ON a.id = c.user_id WHERE c.pmf_setup IS NOT NULL
  ), icp AS (
    SELECT DISTINCT x.user_id FROM public.icp_analysis_results x JOIN accounts a ON a.id = x.user_id
  ), people AS (
    SELECT l.source IN ('network','referral','demo') AS warm,
      (l.interview_scheduled_at IS NOT NULL OR l.interviewed_at IS NOT NULL OR l.status IN ('interview_scheduled','interviewed')) AS agreed
    FROM public.pmf_discovery_leads l JOIN accounts a ON a.id = l.user_id
    WHERE l.contacted_at IS NOT NULL OR l.interview_scheduled_at IS NOT NULL OR l.status IN ('contacted','replied','interview_scheduled')
  ), talks AS (
    SELECT i.user_id, i.validation_context_id, i.created_at,
      COALESCE(i.source_lead_id::text, NULLIF(i.participant_key, ''), NULLIF(lower(btrim(i.interviewee_name)), ''), i.id::text) AS person
    FROM public.pmf_interviews i JOIN ideas d ON d.id = i.validation_context_id WHERE i.target_match = 'yes'
  ), per_idea AS (
    SELECT user_id, validation_context_id, count(DISTINCT person) AS n FROM talks GROUP BY 1, 2
  ), verdicts AS (
    SELECT v.id, v.user_id, v.validation_context_id, v.created_at,
      (SELECT count(DISTINCT t.person) FROM talks t WHERE t.validation_context_id = v.validation_context_id AND t.created_at <= v.created_at) AS heard,
      EXISTS (SELECT 1 FROM public.daily_tasks k WHERE k.user_id = v.user_id AND k.recommendation_key = 'pmf:decision:' || v.id
        AND k.is_completed AND k.completed_at <= v.created_at + interval '14 days') AS acted
    FROM public.pmf_analysis_results v JOIN ideas d ON d.id = v.validation_context_id
    WHERE v.rules_version IS NOT NULL AND v.verdict <> 'none'
  ), first_verdict AS (
    SELECT DISTINCT ON (d.id) d.id, extract(epoch FROM v.created_at - d.confirmed_at) / 86400 AS days
    FROM ideas d JOIN verdicts v ON v.validation_context_id = d.id WHERE d.confirmed_at IS NOT NULL ORDER BY d.id, v.created_at
  ), findings AS (
    SELECT e.origin FROM public.pmf_evidence_items e JOIN ideas d ON d.id = e.validation_context_id WHERE e.status = 'accepted'
  )
  SELECT jsonb_build_object(
    'generatedAt', now(),
    'decided', (SELECT count(DISTINCT user_id) FROM verdicts WHERE heard >= 5),
    'confirmed', jsonb_build_object('done', (SELECT count(*) FROM icp WHERE user_id IN (SELECT user_id FROM ideas)), 'of', (SELECT count(*) FROM icp)),
    'agreed', jsonb_build_object('done', (SELECT count(*) FROM people WHERE agreed), 'of', (SELECT count(*) FROM people)),
    'agreedWarm', jsonb_build_object('done', (SELECT count(*) FROM people WHERE agreed AND warm), 'of', (SELECT count(*) FROM people WHERE warm)),
    'agreedCold', jsonb_build_object('done', (SELECT count(*) FROM people WHERE agreed AND NOT warm), 'of', (SELECT count(*) FROM people WHERE NOT warm)),
    'fiveTalks', jsonb_build_object('done', (SELECT count(DISTINCT user_id) FROM per_idea WHERE n >= 5), 'of', (SELECT count(DISTINCT user_id) FROM per_idea)),
    'verdict', jsonb_build_object('done', (SELECT count(DISTINCT validation_context_id) FROM verdicts), 'of', (SELECT count(*) FROM ideas)),
    'medianDays', (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY days))::numeric, 1) FROM first_verdict),
    'quoted', jsonb_build_object('done', (SELECT count(*) FROM findings WHERE origin = 'they_said'), 'of', (SELECT count(*) FROM findings)),
    -- A verdict younger than 14 days that was not acted on yet is not a miss.
    'acted', jsonb_build_object('done', (SELECT count(DISTINCT user_id) FROM verdicts WHERE acted),
      'of', (SELECT count(DISTINCT user_id) FROM verdicts WHERE acted OR created_at < now() - interval '14 days'))
  ) INTO v_result;
  RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.admin_pmf_success_v1() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_pmf_success_v1() TO authenticated, service_role;

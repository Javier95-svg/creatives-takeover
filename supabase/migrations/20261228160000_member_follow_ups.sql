-- Three emails after the welcome, for founders and builders who have not come
-- back: day 3 (what they left unfinished), day 7 (what stopped you?), day 21
-- (one last useful step). Any return ends the series for good.
--
-- Queued daily into auth_email_outbox (type member_follow_up) and sent by
-- auth-email-worker, which asks member_follow_up_due again before sending.
-- Deploy the worker first: an older one cannot render this type.

-- The last time a member really used the app. profiles.last_activity_at is not
-- usable: it stays at the signup time.
CREATE OR REPLACE FUNCTION public.member_last_activity(p_user_id uuid)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT GREATEST(
    (SELECT last_activity_at FROM public.retention_user_activity WHERE user_id = p_user_id),
    (SELECT max(GREATEST(created_at, refreshed_at AT TIME ZONE 'UTC')) FROM auth.sessions WHERE user_id = p_user_id),
    (SELECT last_sign_in_at FROM auth.users WHERE id = p_user_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.member_follow_up_due(p_user_id uuid, p_step text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH rule AS (
    SELECT * FROM (VALUES
      -- step, previous email, wait after it, too late after, time allowed for the first visit
      ('follow_up_day3',  'welcome',        interval '3 days',  interval '10 days', interval '12 hours'),
      ('follow_up_day7',  'follow_up_day3', interval '4 days',  interval '12 days', interval '0'),
      ('follow_up_day21', 'follow_up_day7', interval '14 days', interval '24 days', interval '0')
    ) AS r(step, previous, wait, expires, grace)
    WHERE r.step = p_step
  ), previous AS (
    SELECT max(l.sent_at) AS sent_at FROM public.retention_email_log l, rule
    WHERE l.user_id = p_user_id AND l.sequence = rule.previous AND l.delivery_status = 'sent'
  )
  SELECT COALESCE((
    SELECT previous.sent_at <= now() - rule.wait
      AND previous.sent_at > now() - rule.expires
      AND COALESCE(public.member_last_activity(p_user_id), '-infinity') <= previous.sent_at + rule.grace
      AND NOT public.member_email_suppressed(p_user_id)
      AND NOT EXISTS (SELECT 1 FROM public.retention_email_log l WHERE l.user_id = p_user_id AND l.unsubscribed)
      AND NOT EXISTS (SELECT 1 FROM public.retention_email_log l
        WHERE l.user_id = p_user_id AND l.sequence = p_step AND l.delivery_status IN ('sent', 'failed'))
      AND NOT EXISTS (SELECT 1 FROM public.mentors m WHERE m.user_id = p_user_id)
      AND EXISTS (SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id = p.id
        WHERE p.id = p_user_id AND p.user_type IN ('founder', 'builder') AND u.email_confirmed_at IS NOT NULL)
    FROM previous, rule
  ), false);
$$;

CREATE OR REPLACE FUNCTION public.queue_member_follow_ups()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count integer;
BEGIN
  INSERT INTO public.auth_email_outbox (user_id, email_action_type, payload)
  SELECT w.user_id, 'member_follow_up', jsonb_build_object('user_id', w.user_id, 'step', s.step)
  FROM (SELECT DISTINCT user_id FROM public.retention_email_log
        WHERE sequence = 'welcome' AND delivery_status = 'sent' AND sent_at > now() - interval '60 days') w
  CROSS JOIN (VALUES ('follow_up_day3'), ('follow_up_day7'), ('follow_up_day21')) AS s(step)
  WHERE public.member_follow_up_due(w.user_id, s.step)
    AND NOT EXISTS (SELECT 1 FROM public.auth_email_outbox o
      WHERE o.user_id = w.user_id AND o.email_action_type = 'member_follow_up' AND o.status IN ('pending', 'sending'));
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.member_last_activity(uuid), public.member_follow_up_due(uuid, text), public.queue_member_follow_ups()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_last_activity(uuid), public.member_follow_up_due(uuid, text) TO service_role;

SELECT cron.schedule('member-follow-ups-daily', '0 14 * * *', 'SELECT public.queue_member_follow_ups()');

-- One table for every email in the series. Opens are not used: none were ever
-- recorded. came_back = used the app 12 hours to 7 days after the email.
CREATE OR REPLACE VIEW public.member_email_results WITH (security_invoker = true) AS
WITH visits AS MATERIALIZED (
  SELECT DISTINCT (payload ->> 'actor_id') AS user_id, created_at
  FROM auth.audit_log_entries
  WHERE payload ->> 'action' IN ('login', 'token_refreshed') AND created_at > '2026-12-28'
), scored AS (
  SELECT l.*,
    EXISTS (SELECT 1 FROM visits v WHERE v.user_id = l.user_id::text
      AND v.created_at BETWEEN l.sent_at + interval '12 hours' AND l.sent_at + interval '7 days') AS came_back,
    (EXISTS (SELECT 1 FROM public.projects x WHERE x.user_id = l.user_id AND x.created_at BETWEEN l.sent_at AND l.sent_at + interval '7 days')
      OR EXISTS (SELECT 1 FROM public.icp_analysis_results x WHERE x.user_id = l.user_id AND x.created_at BETWEEN l.sent_at AND l.sent_at + interval '7 days')
      OR EXISTS (SELECT 1 FROM public.demo_studio_projects x WHERE x.owner_id = l.user_id AND x.created_at BETWEEN l.sent_at AND l.sent_at + interval '7 days')
      OR EXISTS (SELECT 1 FROM public.credit_transactions x WHERE x.user_id = l.user_id AND x.amount < 0 AND x.created_at BETWEEN l.sent_at AND l.sent_at + interval '7 days')) AS did_something
  FROM public.retention_email_log l
  WHERE l.sequence IN ('welcome', 'follow_up_day3', 'follow_up_day7', 'follow_up_day21')
)
SELECT sequence AS email, template_key AS design,
  count(*) FILTER (WHERE delivery_status = 'sent') AS sent,
  count(*) FILTER (WHERE delivery_status = 'sent' AND returned_at IS NOT NULL) AS clicked,
  count(*) FILTER (WHERE delivery_status = 'sent' AND came_back) AS came_back,
  count(*) FILTER (WHERE delivery_status = 'sent' AND did_something) AS did_something,
  count(*) FILTER (WHERE unsubscribed) AS unsubscribed,
  count(*) FILTER (WHERE delivery_status = 'failed' OR bounced_at IS NOT NULL) AS not_delivered,
  count(*) FILTER (WHERE delivery_status = 'sent' AND sent_at > now() - interval '7 days') AS still_in_first_week
FROM scored GROUP BY 1, 2;
REVOKE ALL ON public.member_email_results FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.member_email_results TO service_role;

-- Retired: both only called send-retention-email, which refuses these emails.
-- The daily plan and stage guidance jobs stay, for members who switch them on.
DO $$
DECLARE v_job text;
BEGIN
  FOREACH v_job IN ARRAY ARRAY['routine-reminder-emails-hourly', 'send-weekly-scorecards-hourly'] LOOP
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = v_job) THEN PERFORM cron.unschedule(v_job); END IF;
  END LOOP;
END $$;

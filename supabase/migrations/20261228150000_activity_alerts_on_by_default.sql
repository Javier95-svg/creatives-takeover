-- Activity alerts are on unless the member turns them off.
--
-- Since 20261103140000 every email needed an opt-in nobody was asked for, so
-- listing enquiries and investor matches went out without one. An alert that
-- another person is waiting is part of the service; tips and plans stay as they
-- were. A saved "off" is always respected: only members who never saved a
-- choice change here.
ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS demo_test_email_enabled boolean NOT NULL DEFAULT true,
  ALTER COLUMN dm_email_enabled SET DEFAULT true,
  ALTER COLUMN connection_request_email_enabled SET DEFAULT true,
  ALTER COLUMN rooms_reply_email_enabled SET DEFAULT true,
  ALTER COLUMN listing_enquiry_email_enabled SET DEFAULT true,
  ALTER COLUMN investor_match_email_enabled SET DEFAULT true;

-- Addresses that bounced, or marked us as spam, get no optional email again.
CREATE OR REPLACE FUNCTION public.member_email_suppressed(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.retention_email_log
    WHERE user_id = p_user_id AND (bounced_at IS NOT NULL OR complained_at IS NOT NULL)
  );
$$;
REVOKE ALL ON FUNCTION public.member_email_suppressed(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_email_suppressed(uuid) TO service_role;

-- Reads the column by name from the saved row, so a new channel needs no edit.
CREATE OR REPLACE FUNCTION public.notif_pref_enabled(p_user_id uuid, p_channel text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN p_channel LIKE '%email%' AND public.member_email_suppressed(p_user_id) THEN false
    ELSE COALESCE(
      (SELECT (to_jsonb(n) ->> p_channel)::boolean FROM public.notification_preferences n WHERE n.user_id = p_user_id),
      p_channel <> ALL (ARRAY[
        'routine_email_enabled', 'task_email_enabled', 'daily_task_plan_email_enabled',
        'stage_guidance_emails', 'retention_emails', 'product_updates'
      ])
    )
  END;
$$;

-- A new answer to a demand test: one email per test per day, however many answer.
ALTER TABLE public.account_activity_email_notifications
  DROP CONSTRAINT IF EXISTS account_activity_email_notifications_kind_check;
ALTER TABLE public.account_activity_email_notifications
  ADD CONSTRAINT account_activity_email_notifications_kind_check
  CHECK (kind IN ('listing_enquiry', 'investor_match', 'demo_test_answer'));

CREATE OR REPLACE FUNCTION public.queue_demo_test_answer_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_test record;
  v_route text;
BEGIN
  SELECT t.id, t.owner_id, t.demo_id, d.project_id, d.title INTO v_test
  FROM public.demo_tests t JOIN public.demo_studio_demos d ON d.id = t.demo_id
  WHERE t.id = NEW.test_id;
  IF v_test.owner_id IS NULL THEN RETURN NEW; END IF;
  v_route := '/demo-studio/projects/' || v_test.project_id || '/demos/' || v_test.demo_id || '/test';

  -- The person who answered has no account, so the owner is the actor, as in
  -- other system notifications. create_community_notification drops those.
  INSERT INTO public.community_notifications (user_id, actor_id, notification_type, metadata)
  VALUES (v_test.owner_id, v_test.owner_id, 'demo_test_answer',
    jsonb_build_object('route', v_route, 'message', 'Someone answered your demo test.'));
  PERFORM public.queue_account_activity_email(
    'demo_test_answer', v_test.owner_id, NULL,
    v_test.id::text || ':' || (now() AT TIME ZONE 'UTC')::date::text,
    'demo_test_email_enabled',
    jsonb_build_object('testId', v_test.id, 'demoTitle', v_test.title, 'route', v_route)
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Telling the owner must never lose the visitor's answer.
  RAISE LOG '[DEMO_TEST_ANSWER] non-fatal notify failure invite=% error=%', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_demo_test_answer_notification() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS queue_demo_test_answer_notification ON public.demo_test_invites;
CREATE TRIGGER queue_demo_test_answer_notification
  AFTER UPDATE OF answer ON public.demo_test_invites
  FOR EACH ROW WHEN (OLD.answer IS NULL AND NEW.answer IS NOT NULL)
  EXECUTE FUNCTION public.queue_demo_test_answer_notification();

-- Same as 20261018120000, except which switch decides about the email: the old
-- retention_emails one is off for everyone who ever saved a preference.
CREATE OR REPLACE FUNCTION public.claim_due_return_cues_v1(p_limit integer DEFAULT 50)
 RETURNS TABLE(cue_id uuid, user_id uuid, email text, full_name text, reason_key text, source_section text, cta_url text, send_email boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE v_cue public.user_return_cues%ROWTYPE; v_email_allowed boolean; v_reply boolean;
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'Service role required' USING ERRCODE = '42501'; END IF;

  UPDATE public.user_return_cues
  SET status = 'expired', updated_at = now()
  WHERE status = 'scheduled' AND scheduled_for < now() - interval '7 days';

  FOR v_cue IN
    SELECT * FROM public.user_return_cues
    WHERE status = 'scheduled' AND scheduled_for <= now()
      AND (email_delivered_at IS NULL)
      AND (email_claimed_at IS NULL OR email_claimed_at < now() - interval '2 hours')
    ORDER BY scheduled_for
    LIMIT LEAST(GREATEST(p_limit, 1), 100)
    FOR UPDATE SKIP LOCKED
  LOOP
    v_reply := v_cue.reason_key = 'rooms_reply_received';

    IF v_cue.in_app_delivered_at IS NULL THEN
      INSERT INTO public.community_notifications(user_id, actor_id, notification_type, read, metadata)
      SELECT v_cue.user_id, v_cue.user_id, 'return_cue', false,
        jsonb_build_object(
          'cueId', v_cue.id, 'reasonKey', v_cue.reason_key,
          'sourceSection', v_cue.source_section, 'route', v_cue.cta_url,
          'title', CASE v_cue.reason_key
            WHEN 'investor_follow_up_due' THEN 'Investor follow-up due'
            WHEN 'mentor_follow_up_due' THEN 'Mentor follow-up due'
            WHEN 'discovery_follow_up_due' THEN left('Time to follow up with ' || COALESCE(NULLIF(btrim(v_cue.metadata->>'name'), ''), 'your contact'), 120)
            ELSE 'Your planned next action is ready'
          END,
          'message', CASE v_cue.reason_key
            WHEN 'discovery_follow_up_due' THEN 'Your follow-up message is ready in Customer Discovery.'
            ELSE 'Continue the action you planned while the context is still fresh.'
          END
        )
      WHERE NOT EXISTS (
        SELECT 1 FROM public.community_notifications n
        WHERE n.user_id = v_cue.user_id AND n.notification_type = 'return_cue'
          AND n.metadata->>'cueId' = v_cue.id::text
      );
    END IF;

    SELECT
      -- A reply alert has its own switch. The rest are reminders the member set.
      (NOT v_reply OR public.notif_pref_enabled(v_cue.user_id, 'rooms_reply_email_enabled'))
      AND NOT public.member_email_suppressed(v_cue.user_id)
      AND NOT EXISTS (
        SELECT 1 FROM public.retention_email_log u
        WHERE u.user_id = v_cue.user_id AND u.unsubscribed IS TRUE
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.retention_email_log recent
        WHERE recent.user_id = v_cue.user_id
          AND recent.sent_at >= now() - CASE WHEN v_reply THEN interval '12 hours' ELSE interval '48 hours' END
      )
      AND (
        SELECT count(*) FROM public.retention_email_log weekly
        WHERE weekly.user_id = v_cue.user_id AND weekly.sent_at >= now() - interval '7 days'
      ) < CASE WHEN v_reply THEN 5 ELSE 3 END
    INTO v_email_allowed;

    UPDATE public.user_return_cues
    SET in_app_delivered_at = COALESCE(in_app_delivered_at, now()),
        email_claimed_at = CASE WHEN v_email_allowed THEN now() ELSE email_claimed_at END,
        updated_at = now()
    WHERE id = v_cue.id;

    RETURN QUERY SELECT v_cue.id, v_cue.user_id, u.email::text, p.full_name::text,
      v_cue.reason_key, v_cue.source_section, v_cue.cta_url, COALESCE(v_email_allowed, false)
    FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id WHERE u.id = v_cue.user_id;
  END LOOP;
END;
$function$;

-- The welcome email, queued by the server when an account's email is confirmed.
--
-- It used to be sent from the member's browser, which missed most Google and
-- LinkedIn signups, and was paused on 2026-11-03. Google, LinkedIn and email
-- signups all set auth.users.email_confirmed_at once, so that is the signal.
-- auth-email-worker sends it (type member_welcome) about two minutes later.
-- Deploy the worker first: an older one cannot render this type.
--
-- Fail-open: a queuing problem never blocks a signup or a confirmation.
CREATE OR REPLACE FUNCTION public.queue_member_welcome_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(NEW.is_anonymous, false) OR NEW.email IS NULL OR NEW.email_confirmed_at IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.email_confirmed_at IS NOT NULL THEN
    RETURN NEW;
  END IF;
  BEGIN
    INSERT INTO public.auth_email_outbox (user_id, email_action_type, payload, next_attempt_at)
    SELECT NEW.id, 'member_welcome', jsonb_build_object('user_id', NEW.id), now() + interval '2 minutes'
    WHERE NOT EXISTS (
      SELECT 1 FROM public.auth_email_outbox
      WHERE user_id = NEW.id AND email_action_type = 'member_welcome'
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'queue_member_welcome_email skipped: %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_member_welcome_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_confirmed_welcome ON auth.users;
CREATE TRIGGER on_auth_user_confirmed_welcome
  AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.queue_member_welcome_email();

-- How the four designs compare. For us only: no member can read it.
--   came_back: opened the site from a link in the email, signed in.
--   did_something: within 7 days of the email, added a project, saved an ICP
--   or demo, or spent credits on a tool.
CREATE OR REPLACE VIEW public.welcome_email_results WITH (security_invoker = true) AS
SELECT
  l.template_key AS design,
  count(*) FILTER (WHERE l.delivery_status = 'sent') AS sent,
  count(*) FILTER (WHERE l.returned_at IS NOT NULL) AS came_back,
  count(*) FILTER (WHERE l.delivery_status = 'sent' AND (
    EXISTS (SELECT 1 FROM public.projects x WHERE x.user_id = l.user_id AND x.created_at BETWEEN l.sent_at AND l.sent_at + interval '7 days')
    OR EXISTS (SELECT 1 FROM public.icp_analysis_results x WHERE x.user_id = l.user_id AND x.created_at BETWEEN l.sent_at AND l.sent_at + interval '7 days')
    OR EXISTS (SELECT 1 FROM public.demo_studio_projects x WHERE x.owner_id = l.user_id AND x.created_at BETWEEN l.sent_at AND l.sent_at + interval '7 days')
    OR EXISTS (SELECT 1 FROM public.credit_transactions x WHERE x.user_id = l.user_id AND x.amount < 0 AND x.created_at BETWEEN l.sent_at AND l.sent_at + interval '7 days')
  )) AS did_something,
  count(*) FILTER (WHERE l.unsubscribed) AS unsubscribed,
  count(*) FILTER (WHERE l.delivery_status = 'failed' OR l.bounced_at IS NOT NULL) AS not_delivered,
  count(*) FILTER (WHERE l.delivery_status = 'sent' AND l.sent_at > now() - interval '7 days') AS still_in_first_week
FROM public.retention_email_log l
WHERE l.sequence = 'welcome'
GROUP BY l.template_key;
REVOKE ALL ON public.welcome_email_results FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.welcome_email_results TO service_role;

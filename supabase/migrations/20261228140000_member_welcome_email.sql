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

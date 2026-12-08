-- The every-minute cron job "process-pro-activation-outbox-every-minute" called
-- trigger_process_pro_activation_outbox(), which read app.settings.supabase_url and
-- app.settings.supabase_service_key. Those settings were never set in production, so it
-- raised "Missing app.settings.supabase_url or app.settings.supabase_service_key" every
-- minute (Supabase logs, 2026-12-08). The other cron jobs read private.service_config.
--
-- Now: return early when nothing is due (same condition as claim_due_pro_activation_outbox),
-- so the job is silent and doesn't call the edge function 1,440 times a day for nothing;
-- read the URL and key from private.service_config, falling back to app.settings; and log a
-- warning instead of raising if the config is ever missing.

CREATE OR REPLACE FUNCTION public.trigger_process_pro_activation_outbox()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_supabase_url TEXT;
  v_supabase_service_key TEXT;
  v_worker_secret TEXT;
  v_request_id BIGINT;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.pro_activation_outbox q
    WHERE q.attempts < q.max_attempts
      AND (
        (q.status IN ('pending', 'failed') AND q.next_attempt_at <= now())
        OR (q.status = 'sending' AND COALESCE(q.last_attempt_at, q.updated_at, q.created_at) < now() - interval '15 minutes')
      )
  ) THEN
    RETURN;
  END IF;

  SELECT value INTO v_supabase_url FROM private.service_config WHERE key = 'supabase_url';
  SELECT value INTO v_supabase_service_key FROM private.service_config WHERE key = 'supabase_service_key';
  SELECT value INTO v_worker_secret FROM private.service_config WHERE key = 'pro_activation_worker_secret';

  v_supabase_url := COALESCE(nullif(v_supabase_url, ''), nullif(current_setting('app.settings.supabase_url', true), ''));
  v_supabase_service_key := COALESCE(nullif(v_supabase_service_key, ''), nullif(current_setting('app.settings.supabase_service_key', true), ''));
  v_worker_secret := COALESCE(nullif(v_worker_secret, ''), nullif(current_setting('app.settings.pro_activation_worker_secret', true), ''));

  IF v_supabase_url IS NULL OR v_supabase_service_key IS NULL THEN
    RAISE WARNING 'process-pro-activation-outbox skipped: supabase_url or supabase_service_key missing from private.service_config';
    RETURN;
  END IF;

  SELECT net.http_post(
    url := v_supabase_url || '/functions/v1/process-pro-activation-outbox',
    headers := jsonb_strip_nulls(jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_supabase_service_key,
      'apikey', v_supabase_service_key,
      'x-pro-activation-worker-secret', v_worker_secret
    )),
    body := jsonb_build_object(
      'source', 'cron',
      'triggered_at', now(),
      'limit', 25
    )
  )
  INTO v_request_id;

  RAISE LOG 'process-pro-activation-outbox triggered with request ID: %', v_request_id;
END;
$function$;

-- Supabase now rejects SQL deletes on storage.objects ("Direct deletion from storage tables
-- is not allowed. Use the Storage API instead."), even when no row matches, so the hourly
-- job cleanup-orphaned-message-uploads-v1 failed every run (72 of 72 in the 3 days to
-- 2026-12-08). Production had 0 orphaned pending uploads that day.
--
-- The function now counts orphaned pending uploads instead of deleting them: it returns 0
-- silently when there are none, and logs a warning with the count when there are, so they
-- can be removed through the Storage API. Same return type, so the cron command is unchanged.

CREATE OR REPLACE FUNCTION public.cleanup_orphaned_message_uploads_v1()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'storage'
AS $function$
DECLARE v_orphaned integer;
BEGIN
  SELECT count(*)::integer INTO v_orphaned
  FROM storage.objects object
  WHERE object.bucket_id = 'message-attachments'
    AND object.name LIKE '%/pending/%'
    AND object.created_at < now() - interval '24 hours'
    AND NOT EXISTS (
      SELECT 1 FROM public.message_attachments attachment
      WHERE attachment.storage_path = object.name
    );

  IF COALESCE(v_orphaned, 0) > 0 THEN
    RAISE WARNING 'cleanup_orphaned_message_uploads_v1: % orphaned pending uploads in message-attachments; remove them through the Storage API', v_orphaned;
  END IF;

  -- Nothing is deleted here any more.
  RETURN 0;
END; $function$;

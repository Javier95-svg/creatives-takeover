-- Closes the openings found in the 28 Dec 2026 trust audit.
-- 1. A connection or follow is answered by the person who received it, not by
--    the person who asked. Before this, the sender could mark their own request
--    accepted and skip the message-request step.
-- 2. Public buckets members can write to get a size cap and a list of file types.
-- 3. Message attachments check the file's path. The old rule read the
--    conversation's name, so every upload was refused.
-- 4. Members can no longer write to the unused articles table or feature their
--    own testimonial.

-- 1. Connections ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_friend_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF; -- server jobs

  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM public.user_blocks b
               WHERE (b.blocker_id = NEW.receiver_id AND b.blocked_id = NEW.sender_id)
                  OR (b.blocker_id = NEW.sender_id AND b.blocked_id = NEW.receiver_id)) THEN
      RAISE EXCEPTION 'You cannot connect with this member.' USING ERRCODE = 'P0001';
    END IF;
    NEW.status := 'pending';
    NEW.created_at := now();
    NEW.message := left(NEW.message, 500);
    RETURN NEW;
  END IF;

  NEW.sender_id := OLD.sender_id;
  NEW.receiver_id := OLD.receiver_id;
  NEW.message := OLD.message;
  NEW.created_at := OLD.created_at;
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;

  IF v_uid = OLD.receiver_id AND NEW.status IN ('accepted', 'declined') AND OLD.status <> 'cancelled' THEN
    RETURN NEW;
  END IF;
  IF v_uid = OLD.sender_id AND NEW.status = 'cancelled' AND OLD.status IN ('pending', 'accepted') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Only the person who received this request can answer it.' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS a_guard_friend_request ON public.friend_requests;
CREATE TRIGGER a_guard_friend_request BEFORE INSERT OR UPDATE ON public.friend_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_friend_request();

-- Deleting a declined request would let the sender ask again without end.
DROP POLICY IF EXISTS "Users can delete their own friend requests" ON public.friend_requests;
CREATE POLICY "Users can delete their own friend requests" ON public.friend_requests
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = sender_id AND status <> 'declined');

-- Follows ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_user_follow()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM public.user_blocks b
               WHERE b.blocker_id = NEW.following_id AND b.blocked_id = NEW.follower_id) THEN
      RAISE EXCEPTION 'You cannot follow this member.' USING ERRCODE = 'P0001';
    END IF;
    NEW.status := 'pending';
    NEW.created_at := now();
    RETURN NEW;
  END IF;
  NEW.follower_id := OLD.follower_id;
  NEW.following_id := OLD.following_id;
  NEW.created_at := OLD.created_at;
  IF NEW.status IS DISTINCT FROM OLD.status AND v_uid <> OLD.following_id THEN
    RAISE EXCEPTION 'Only the person being followed can answer this request.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS a_guard_user_follow ON public.user_follows;
CREATE TRIGGER a_guard_user_follow BEFORE INSERT OR UPDATE ON public.user_follows
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_follow();

DROP POLICY IF EXISTS "Users can update their own follows" ON public.user_follows;
CREATE POLICY "Followed person answers follows" ON public.user_follows
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = following_id) WITH CHECK ((SELECT auth.uid()) = following_id);
DROP POLICY IF EXISTS "Users can delete their own follows" ON public.user_follows;
CREATE POLICY "Either side can end a follow" ON public.user_follows
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) IN (follower_id, following_id));

REVOKE ALL ON FUNCTION public.guard_friend_request(), public.guard_user_follow() FROM PUBLIC, anon, authenticated;

-- 2. Files ----------------------------------------------------------------------
UPDATE storage.buckets SET file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif']
  WHERE id IN ('avatars', 'vsl-thumbnails', 'comment-images', 'angel-investor-pics');
UPDATE storage.buckets SET file_size_limit = 10485760,
  allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif']
  WHERE id = 'mentor-pictures';
UPDATE storage.buckets SET file_size_limit = 10485760,
  allowed_mime_types = ARRAY['audio/webm','audio/ogg','audio/mp4','audio/mpeg']
  WHERE id = 'comment-audio';
UPDATE storage.buckets SET file_size_limit = 52428800,
  allowed_mime_types = ARRAY['video/mp4','video/webm','video/quicktime']
  WHERE id = 'comment-videos';
-- Demo Studio stores page snapshots as HTML (15 MB in the app), cleaned before upload.
UPDATE storage.buckets SET file_size_limit = 15728640,
  allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif','image/svg+xml','image/avif','text/html']
  WHERE id = 'demo-assets';
UPDATE storage.buckets SET file_size_limit = 52428800,
  allowed_mime_types = ARRAY['application/pdf','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.ms-powerpoint']
  WHERE id = 'pitch-deck-uploads';
-- Voice notes were refused because audio was missing here.
UPDATE storage.buckets SET allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif',
  'application/pdf','text/plain','application/zip','audio/webm','audio/ogg','audio/mp4','audio/mpeg']
  WHERE id = 'message-attachments';

-- 3. Message attachments ----------------------------------------------------------
DROP POLICY IF EXISTS message_attachments_storage_insert_participants ON storage.objects;
CREATE POLICY message_attachments_storage_insert_participants ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'message-attachments' AND EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id::text = (storage.foldername(objects.name))[1] AND (SELECT auth.uid()) = ANY (c.participants)));
DROP POLICY IF EXISTS message_attachments_storage_select_participants ON storage.objects;
CREATE POLICY message_attachments_storage_select_participants ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'message-attachments' AND EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id::text = (storage.foldername(objects.name))[1] AND (SELECT auth.uid()) = ANY (c.participants)));

-- 4. Leftovers ----------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated users can create articles" ON public.articles;
DROP POLICY IF EXISTS "Authors can update their own articles" ON public.articles;
DROP POLICY IF EXISTS "Authors can delete their own articles" ON public.articles;
DROP POLICY IF EXISTS "Authenticated users can view all articles" ON public.articles;
DROP POLICY IF EXISTS "Admins manage articles" ON public.articles;
CREATE POLICY "Admins manage articles" ON public.articles FOR ALL TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'::public.app_role));

REVOKE INSERT, UPDATE ON public.founder_testimonials FROM anon, authenticated;
GRANT INSERT (user_id, author_name, author_role, author_company, testimonial_text) ON public.founder_testimonials TO authenticated;
GRANT UPDATE (author_name, author_role, author_company, testimonial_text) ON public.founder_testimonials TO authenticated;

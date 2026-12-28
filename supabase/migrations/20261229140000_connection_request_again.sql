-- A cancelled connection request blocked every later one to the same person
-- (unique sender and receiver). Clear it, one day after the cancellation, so
-- cancelling and asking again cannot be used to send email after email.
DO $$
DECLARE v_def text := pg_get_functiondef('public.guard_friend_request()'::regprocedure); v_new text;
BEGIN
  IF position('You cancelled a request' IN v_def) > 0 THEN RETURN; END IF;
  v_new := replace(v_def, '    NEW.status := ''pending'';', '    IF v_uid = NEW.sender_id THEN
      IF EXISTS (SELECT 1 FROM public.friend_requests f WHERE f.sender_id = NEW.sender_id AND f.receiver_id = NEW.receiver_id
                 AND f.status = ''cancelled'' AND f.updated_at > now() - interval ''1 day'') THEN
        RAISE EXCEPTION ''You cancelled a request to this member less than a day ago. Please try again tomorrow.'' USING ERRCODE = ''P0001'';
      END IF;
      DELETE FROM public.friend_requests f WHERE f.sender_id = NEW.sender_id AND f.receiver_id = NEW.receiver_id AND f.status = ''cancelled'';
    END IF;
    NEW.status := ''pending'';');
  IF v_new = v_def THEN RAISE EXCEPTION 'guard_friend_request not patched'; END IF;
  EXECUTE v_new;
END $$;

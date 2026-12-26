-- One free demo per guest. Without an account there is nobody to count, so the
-- network address is counted instead: stored only as a keyed hash, for 30 days.
CREATE TABLE IF NOT EXISTS public.demo_guest_uses (
  visitor_hash text PRIMARY KEY CHECK (length(visitor_hash) = 64),
  first_seen timestamptz NOT NULL DEFAULT now(),
  -- An attempt in progress. It holds the place for three minutes, in case it never reports back.
  working_since timestamptz,
  -- Set only when a demo reached the visitor. A failed attempt does not use up the free one.
  made_at timestamptz,
  changes smallint NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS demo_guest_uses_seen_idx ON public.demo_guest_uses(first_seen);
ALTER TABLE public.demo_guest_uses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.demo_guest_uses FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.demo_guest_uses TO service_role;

/** True when this visitor may go ahead. 'demo' holds the free demo; 'change' counts one change in words. */
CREATE OR REPLACE FUNCTION public.claim_guest_demo_v1(p_visitor text, p_kind text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row public.demo_guest_uses%ROWTYPE;
BEGIN
  IF p_kind NOT IN ('demo', 'change') THEN RAISE EXCEPTION 'invalid_guest_demo_request'; END IF;
  DELETE FROM public.demo_guest_uses WHERE first_seen < now() - interval '30 days';
  INSERT INTO public.demo_guest_uses(visitor_hash) VALUES (p_visitor) ON CONFLICT DO NOTHING;
  -- Locked, so two requests at once cannot both take the free demo.
  SELECT * INTO v_row FROM public.demo_guest_uses WHERE visitor_hash = p_visitor FOR UPDATE;
  IF p_kind = 'change' THEN
    IF v_row.changes >= 5 THEN RETURN false; END IF;
    UPDATE public.demo_guest_uses SET changes = changes + 1 WHERE visitor_hash = p_visitor;
    RETURN true;
  END IF;
  IF v_row.made_at IS NOT NULL OR v_row.working_since > now() - interval '3 minutes' THEN RETURN false; END IF;
  UPDATE public.demo_guest_uses SET working_since = now() WHERE visitor_hash = p_visitor;
  RETURN true;
END;
$$;

/** Reports how the attempt ended: it used up the free demo, or it gives the place back. */
CREATE OR REPLACE FUNCTION public.finish_guest_demo_v1(p_visitor text, p_made boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.demo_guest_uses
  SET made_at = CASE WHEN p_made THEN now() ELSE made_at END, working_since = NULL
  WHERE visitor_hash = p_visitor;
$$;
REVOKE ALL ON FUNCTION public.claim_guest_demo_v1(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_guest_demo_v1(text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_guest_demo_v1(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_guest_demo_v1(text, boolean) TO service_role;

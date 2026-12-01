-- GTM Strategist lead accuracy, Phase 4 (2026-11-30 lead list audit: two
-- leads were already in a live campaign). Each founder's own list of domains
-- and addresses already contacted, uploaded from a CSV (an Instantly or CRM
-- export). Research never proposes them again and the contact lookup skips
-- them. Private to the founder; removed with the account.
CREATE TABLE IF NOT EXISTS public.gtm_contacted (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('domain', 'email')),
  value TEXT NOT NULL CHECK (
    (kind = 'domain' AND value ~ '^[a-z0-9.-]+\.[a-z]{2,}$' AND length(value) <= 253)
    OR (kind = 'email' AND value ~ '^[^@\s]+@[a-z0-9.-]+\.[a-z]{2,}$' AND length(value) <= 254)
  ),
  source TEXT NOT NULL DEFAULT 'upload' CHECK (source IN ('upload')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, value)
);

ALTER TABLE public.gtm_contacted ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "gtm_contacted_own_select" ON public.gtm_contacted;
CREATE POLICY "gtm_contacted_own_select" ON public.gtm_contacted FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "gtm_contacted_own_insert" ON public.gtm_contacted;
CREATE POLICY "gtm_contacted_own_insert" ON public.gtm_contacted FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "gtm_contacted_own_delete" ON public.gtm_contacted;
CREATE POLICY "gtm_contacted_own_delete" ON public.gtm_contacted FOR DELETE TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.gtm_contacted FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.gtm_contacted TO authenticated;

-- A list stays a list, not a data store: at most 20,000 entries per founder.
CREATE OR REPLACE FUNCTION public.gtm_contacted_cap() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT count(*) FROM public.gtm_contacted WHERE user_id = NEW.user_id) >= 20000 THEN
    RAISE EXCEPTION 'Your already-contacted list is full (20,000 entries).';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.gtm_contacted_cap() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS gtm_contacted_cap ON public.gtm_contacted;
CREATE TRIGGER gtm_contacted_cap BEFORE INSERT ON public.gtm_contacted FOR EACH ROW EXECUTE FUNCTION public.gtm_contacted_cap();

CREATE INDEX IF NOT EXISTS gtm_contacted_user_kind ON public.gtm_contacted (user_id, kind);

-- GTM Strategist lead accuracy, Phase 2 (2026-11-30 lead list audit):
-- the institution's main domain apart from the program, location in parts,
-- and what kind of organisation each prospect is.
ALTER TABLE public.gtm_prospect_companies
  ADD COLUMN IF NOT EXISTS parent_domain TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS region TEXT,
  ADD COLUMN IF NOT EXISTS country_code TEXT CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
  ADD COLUMN IF NOT EXISTS organisation_kind TEXT;

GRANT SELECT (parent_domain, city, region, country_code, organisation_kind) ON public.gtm_prospect_companies TO authenticated;

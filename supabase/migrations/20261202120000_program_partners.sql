-- Program partners (2026-12-02): the /enterprise partnership adds perks for programs.
-- 1. A visible "Partner" label on an Accelerator Hunt listing. Display only:
--    Pulse and the directory keep ranking on fit.
-- 2. A "Programs" category in the Marketplace for partner programs' own profiles.

ALTER TABLE public.funding_opportunities
  ADD COLUMN IF NOT EXISTS is_partner boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.funding_opportunities.is_partner IS
  'Program partner of Creatives Takeover (set by admins). Shown as a Partner label; never changes ranking.';

ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_category_check;
ALTER TABLE public.services ADD CONSTRAINT services_category_check
  CHECK (category IN ('sales', 'marketing', 'ops', 'tech_support', 'website_design', 'app_design', 'programs'));

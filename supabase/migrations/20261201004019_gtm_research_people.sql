-- GTM Strategist lead accuracy, Phase 1 (2026-11-30 lead list audit).
--
-- 1. The page where each organisation was found (a program inside a
--    university site), kept apart from its domain.
-- 2. The people an organisation names on its own team pages, with the quote
--    that proves each name and title (find_people). Published by the
--    organisation itself, so readable like the rest of the prospect; emails
--    and phones stay in the plan-gated contact_details.
-- 3. Named contacts record where the person came from and their name parts.
-- 4. The find_people step.

ALTER TABLE public.gtm_prospect_companies
  ADD COLUMN IF NOT EXISTS program_url TEXT,
  ADD COLUMN IF NOT EXISTS people JSONB NOT NULL DEFAULT '[]'::jsonb;

GRANT SELECT (program_url, people) ON public.gtm_prospect_companies TO authenticated;

ALTER TABLE public.gtm_prospect_contacts
  ADD COLUMN IF NOT EXISTS first_name TEXT,
  ADD COLUMN IF NOT EXISTS last_name TEXT,
  ADD COLUMN IF NOT EXISTS linkedin_url TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'provider';

ALTER TABLE public.gtm_prospect_contacts DROP CONSTRAINT IF EXISTS gtm_prospect_contacts_source_check;
ALTER TABLE public.gtm_prospect_contacts ADD CONSTRAINT gtm_prospect_contacts_source_check CHECK (source IN ('team_page', 'provider'));

ALTER TABLE public.gtm_research_steps DROP CONSTRAINT IF EXISTS gtm_research_steps_key_check;
ALTER TABLE public.gtm_research_steps ADD CONSTRAINT gtm_research_steps_key_check CHECK (key IN ('read_site', 'understand_business', 'find_competitors', 'propose_segments',
  'discover_companies', 'qualify_companies', 'find_signals', 'find_people', 'draft_outreach', 'finalize'));

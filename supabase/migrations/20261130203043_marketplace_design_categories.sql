-- Marketplace: add Website Design and App Design categories (2026-11-30).
-- "ops" keeps its stored key; only its label changes in the app ("Ops & Automation").
ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_category_check;
ALTER TABLE public.services ADD CONSTRAINT services_category_check
  CHECK (category IN ('sales', 'marketing', 'ops', 'tech_support', 'website_design', 'app_design'));

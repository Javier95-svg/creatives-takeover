-- Run after the new pmf-customer-discovery is live: the old one called this.
-- It called every unknown source Reddit. Nothing uses it any more.
DROP FUNCTION IF EXISTS public.finalize_pmf_discovery_leads(uuid, uuid, jsonb);

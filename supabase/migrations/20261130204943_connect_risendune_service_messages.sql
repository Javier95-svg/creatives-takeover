-- Connect the Risendune service listing to its in-app messaging account.
UPDATE public.services
SET delivered_by_user_id = '3efcaef6-c7de-4aae-b812-85dc37daa951'::uuid,
    updated_at = now()
WHERE slug = 'risendune-websites-ui-motion-brand-identities'
   OR lower(trim(coalesce(delivered_by_email, ''))) = 'hello@risendune.com';

-- Demo Studio Phase 3: a demo can be a clickable product instead of screenshots.
--
-- The product is stored as data (see supabase/functions/_shared/working-demo.ts).
-- Our components draw it as text, so nothing in this column can run in a browser.
-- Additive: existing demos keep prototype = NULL and work as before. Access is
-- unchanged, because the existing row policies already cover the whole row:
-- owners read and write their own, everyone reads published ones.

ALTER TABLE public.demo_studio_demos
  ADD COLUMN IF NOT EXISTS prototype jsonb;

ALTER TABLE public.demo_studio_demos
  DROP CONSTRAINT IF EXISTS demo_studio_demos_asset_mode_check;
ALTER TABLE public.demo_studio_demos
  ADD CONSTRAINT demo_studio_demos_asset_mode_check CHECK (
    asset_mode IS NULL
    OR asset_mode IN ('uploaded_screenshots', 'generated_placeholders', 'working_demo')
  );

ALTER TABLE public.demo_studio_demos
  DROP CONSTRAINT IF EXISTS demo_studio_demos_prototype_check;
-- coalesce: a CHECK that evaluates to NULL passes, and a missing "kind" is NULL.
ALTER TABLE public.demo_studio_demos
  ADD CONSTRAINT demo_studio_demos_prototype_check CHECK (
    (prototype IS NULL AND asset_mode IS DISTINCT FROM 'working_demo')
    OR (
      prototype IS NOT NULL
      AND asset_mode IS NOT DISTINCT FROM 'working_demo'
      AND coalesce(jsonb_typeof(prototype) = 'object', false)
      AND coalesce(prototype->>'kind' = 'working_demo', false)
      AND octet_length(prototype::text) <= 200000
    )
  );

COMMENT ON COLUMN public.demo_studio_demos.prototype IS
  'Working demo as data (WorkingDemoV1). NULL for screenshot demos.';

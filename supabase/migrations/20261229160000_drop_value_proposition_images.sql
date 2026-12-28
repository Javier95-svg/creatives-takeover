-- The six "Creatives Takeover in a Nutshell" images ship with the site
-- (src/components/home/nutshellCards.ts), so nothing reads this table any more.
-- Its trigger and read policy go with it.
DROP TABLE IF EXISTS public.value_proposition_images;
DROP FUNCTION IF EXISTS public.update_value_proposition_images_updated_at();

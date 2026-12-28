-- Usernames may contain single or repeated underscores between letters and digits.
--
-- profiles_username_format_chk existed only in production and refused every
-- underscore, while the signup form, its "Create one for me" suggestions and
-- handle_new_user all allow them. Since 2026-12-06 such signups got an account
-- with no profile (signup_trigger_failures, error 23514).
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_username_format_chk;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_username_format_chk
  CHECK (username ~ '^[A-Za-z0-9]+(_+[A-Za-z0-9]+)*$');

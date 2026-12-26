-- Demand tests ("The bet"): a founder names the people, the price and the pass
-- mark first, then sends each person their own link to a published demo.
--
-- The numbers must be worth trusting, so two things are not up to the founder:
-- the terms are fixed once the first person opens a link, and opened / finished /
-- answered are written only by demo-studio-event (service role).

CREATE TABLE IF NOT EXISTS public.demo_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  demo_id uuid NOT NULL REFERENCES public.demo_studio_demos(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  audience text NOT NULL CHECK (length(btrim(audience)) BETWEEN 2 AND 80),
  price text NOT NULL CHECK (length(btrim(price)) BETWEEN 1 AND 40),
  people smallint NOT NULL DEFAULT 20 CHECK (people BETWEEN 10 AND 50),
  target smallint NOT NULL DEFAULT 4 CHECK (target >= 1),
  ends_at timestamptz NOT NULL,
  locked_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (target <= people)
);
-- One running test per demo; closed ones stay as history.
CREATE UNIQUE INDEX IF NOT EXISTS demo_tests_one_open_idx ON public.demo_tests(demo_id) WHERE closed_at IS NULL;
CREATE INDEX IF NOT EXISTS demo_tests_owner_idx ON public.demo_tests(owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.demo_test_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.demo_tests(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '' CHECK (length(name) <= 80),
  token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  opened_at timestamptz,
  finished_at timestamptz,
  answer text CHECK (answer IN ('reserve', 'book_call', 'not_for_me')),
  reason text CHECK (length(reason) <= 500),
  answered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS demo_test_invites_test_idx ON public.demo_test_invites(test_id, created_at);

ALTER TABLE public.demo_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demo_test_invites ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.demo_tests, public.demo_test_invites FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.demo_tests, public.demo_test_invites TO service_role;
GRANT SELECT, DELETE ON public.demo_tests, public.demo_test_invites TO authenticated;
GRANT INSERT (demo_id, audience, price, people, target, ends_at) ON public.demo_tests TO authenticated;
GRANT UPDATE (audience, price, people, target, ends_at, closed_at) ON public.demo_tests TO authenticated;
GRANT INSERT (test_id, name) ON public.demo_test_invites TO authenticated;
-- A name can be erased at any time; what the person did stays, so results cannot be tidied up.
GRANT UPDATE (name) ON public.demo_test_invites TO authenticated;

DROP POLICY IF EXISTS "Owners read their demo tests" ON public.demo_tests;
CREATE POLICY "Owners read their demo tests" ON public.demo_tests FOR SELECT TO authenticated USING (owner_id = auth.uid());
DROP POLICY IF EXISTS "Owners start tests on their demos" ON public.demo_tests;
CREATE POLICY "Owners start tests on their demos" ON public.demo_tests FOR INSERT TO authenticated WITH CHECK (
  owner_id = auth.uid()
  AND EXISTS (SELECT 1 FROM public.demo_studio_demos d WHERE d.id = demo_id AND d.owner_id = auth.uid())
);
DROP POLICY IF EXISTS "Owners change their demo tests" ON public.demo_tests;
CREATE POLICY "Owners change their demo tests" ON public.demo_tests FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
DROP POLICY IF EXISTS "Owners delete their demo tests" ON public.demo_tests;
CREATE POLICY "Owners delete their demo tests" ON public.demo_tests FOR DELETE TO authenticated USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "Owners read their invites" ON public.demo_test_invites;
CREATE POLICY "Owners read their invites" ON public.demo_test_invites FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.demo_tests t WHERE t.id = test_id AND t.owner_id = auth.uid()));
DROP POLICY IF EXISTS "Owners add invites" ON public.demo_test_invites;
CREATE POLICY "Owners add invites" ON public.demo_test_invites FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.demo_tests t WHERE t.id = test_id AND t.owner_id = auth.uid()));
DROP POLICY IF EXISTS "Owners rename invites" ON public.demo_test_invites;
CREATE POLICY "Owners rename invites" ON public.demo_test_invites FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.demo_tests t WHERE t.id = test_id AND t.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.demo_tests t WHERE t.id = test_id AND t.owner_id = auth.uid()));
DROP POLICY IF EXISTS "Owners remove unopened invites" ON public.demo_test_invites;
CREATE POLICY "Owners remove unopened invites" ON public.demo_test_invites FOR DELETE TO authenticated
  USING (opened_at IS NULL AND EXISTS (SELECT 1 FROM public.demo_tests t WHERE t.id = test_id AND t.owner_id = auth.uid()));

CREATE OR REPLACE FUNCTION public.guard_demo_test_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.locked_at IS NOT NULL OR OLD.closed_at IS NOT NULL THEN
    IF (NEW.audience, NEW.price, NEW.people, NEW.target, NEW.ends_at)
       IS DISTINCT FROM (OLD.audience, OLD.price, OLD.people, OLD.target, OLD.ends_at) THEN
      RAISE EXCEPTION 'The bet is fixed once someone has opened it.';
    END IF;
  END IF;
  -- Closing happens once, and at the real time.
  IF NEW.closed_at IS DISTINCT FROM OLD.closed_at THEN
    NEW.closed_at := COALESCE(OLD.closed_at, now());
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_demo_test ON public.demo_tests;
CREATE TRIGGER guard_demo_test BEFORE UPDATE ON public.demo_tests
  FOR EACH ROW EXECUTE FUNCTION public.guard_demo_test_v1();

CREATE OR REPLACE FUNCTION public.guard_demo_test_invite_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_test public.demo_tests%ROWTYPE;
BEGIN
  -- Locks the test, so two adds at once cannot pass the limit together.
  SELECT * INTO v_test FROM public.demo_tests WHERE id = NEW.test_id FOR UPDATE;
  IF v_test.closed_at IS NOT NULL OR v_test.ends_at <= now() THEN RAISE EXCEPTION 'This test has ended.'; END IF;
  IF (SELECT count(*) FROM public.demo_test_invites WHERE test_id = NEW.test_id) >= 50 THEN
    RAISE EXCEPTION 'A test can hold 50 people.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_demo_test_invite_v1() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_demo_test_invite ON public.demo_test_invites;
CREATE TRIGGER guard_demo_test_invite BEFORE INSERT ON public.demo_test_invites
  FOR EACH ROW EXECUTE FUNCTION public.guard_demo_test_invite_v1();

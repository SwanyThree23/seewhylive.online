-- Database speed-up from the Supabase performance advisor. Changes no access
-- rules: every policy keeps exactly the same meaning.
--
-- 1. auth_rls_initplan (80 policies): a policy that calls auth.uid() /
--    auth.jwt() / auth.role() directly runs that call once per ROW. Wrapping it
--    as (select auth.uid()) makes Postgres run it once per QUERY. Same result,
--    much less work on big tables. Each policy is rewritten in place with
--    ALTER POLICY (never dropped), and ones already wrapped are skipped, so
--    running this twice is harmless. Postgres stores a wrapped call as
--    "( SELECT auth.uid() AS uid)", so only calls NOT right after "select "
--    (any case) are changed.
--
-- 2. unindexed_foreign_keys: adds a plain index on each single-column foreign
--    key in public that no index starts with. Speeds up joins and deletes of
--    the parent row. IF NOT EXISTS, so it is also safe to re-run.

DO $$
DECLARE
  p record;
  q text;
  w text;
  stmt text;
BEGIN
  FOR p IN
    SELECT tablename, policyname, qual, with_check FROM pg_policies
    WHERE schemaname = 'public'
      AND (coalesce(qual, '') || coalesce(with_check, '')) ~* '(?<!select )auth\.(uid|jwt|role)\(\)'
  LOOP
    q := regexp_replace(p.qual, '(?<!select )auth\.(uid|jwt|role)\(\)', '(select auth.\1())', 'gi');
    w := regexp_replace(p.with_check, '(?<!select )auth\.(uid|jwt|role)\(\)', '(select auth.\1())', 'gi');
    stmt := format('ALTER POLICY %I ON public.%I', p.policyname, p.tablename)
      || CASE WHEN q IS NOT NULL THEN ' USING (' || q || ')' ELSE '' END
      || CASE WHEN w IS NOT NULL THEN ' WITH CHECK (' || w || ')' ELSE '' END;
    EXECUTE stmt;
  END LOOP;
END $$;

DO $$
DECLARE
  f record;
BEGIN
  FOR f IN
    SELECT c.conrelid::regclass AS tbl, cl.relname AS tname, a.attname AS col
    FROM pg_constraint c
    JOIN pg_class cl ON cl.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace AND n.nspname = 'public'
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1
      AND NOT EXISTS (
        SELECT 1 FROM pg_index i
        WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1]
      )
  LOOP
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %s (%I)',
      left('idx_' || f.tname || '_' || f.col || '_fk', 63), f.tbl, f.col);
  END LOOP;
END $$;

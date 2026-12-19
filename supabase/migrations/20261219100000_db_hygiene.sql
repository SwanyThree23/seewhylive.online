-- Database hygiene from Supabase's advisors (live project, 2026-12-19).
--
-- 1. Eight pairs of identical indexes: every write paid for both, and no
--    query can use more than one. None backs a constraint. We keep the name
--    the numbered migrations (or Postgres's default naming) create and drop
--    the other. All 16 showed 0 scans at the time.
-- 2. Two helper functions without a fixed search_path.
--
-- Idempotent.

DROP INDEX IF EXISTS public.idx_challenges_tenant;     -- = idx_challenges_tenant_id
DROP INDEX IF EXISTS public.idx_pk_battles_tenant;     -- = idx_pk_battles_tenant_id
DROP INDEX IF EXISTS public.idx_streams_tenant;        -- = idx_streams_tenant_id
DROP INDEX IF EXISTS public.idx_users_tenant;          -- = idx_users_tenant_id
DROP INDEX IF EXISTS public.chat_stream_created_idx;   -- = idx_chat_stream
DROP INDEX IF EXISTS public.follows_follower_idx;      -- = idx_follows_follower
DROP INDEX IF EXISTS public.follows_following_idx;     -- = idx_follows_following
DROP INDEX IF EXISTS public.sk_ws_idx;                 -- = stream_keys_workspace_id_idx

DO $$
DECLARE
  f text;
  r regprocedure;
BEGIN
  FOREACH f IN ARRAY ARRAY['set_updated_at()', 'prune_expired_team_invites()'] LOOP
    r := to_regprocedure('public.' || f);
    IF r IS NOT NULL THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', r);
    END IF;
  END LOOP;
END $$;

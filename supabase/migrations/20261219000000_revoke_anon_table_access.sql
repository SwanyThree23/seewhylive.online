-- Take Supabase's REST API (PostgREST) out of reach of the public key.
--
-- Supabase grants anon and authenticated full privileges on every table in
-- public by default, and leaves RLS policies as the only gate. On the live
-- project, permissive policies (USING true) and views (which run as their
-- owner, so RLS never applies) let anyone holding the anon key read
-- users.email, users.password_hash, users.date_of_birth,
-- users.stream_key_encrypted, Stripe ids in transactions and subscriptions,
-- invite_codes.used_by_email and more, and insert into stream_recordings.
--
-- The app never uses the REST API as anon or authenticated: the browser has
-- no Supabase client, the server reaches Postgres as postgres (the owner)
-- or with the service-role key, and the anon key is used only for Supabase
-- Auth (the auth schema, untouched here). So we revoke anon/authenticated
-- privileges on public tables, views and sequences outright, and stop new
-- objects from getting them by default. service_role keeps full access.
--
-- RLS policies are left as they are; with no table privilege they no
-- longer grant anything. Idempotent.

REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;

GRANT ALL ON ALL TABLES    IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Objects created later by postgres (our migrations) start locked too.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

-- Same for objects supabase_admin creates, where this role is allowed to
-- change that (it is on hosted Supabase; skip quietly elsewhere).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_admin') THEN
    BEGIN
      EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated';
      EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated';
      EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated';
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'skipped supabase_admin default privileges (not permitted for %)', current_user;
    END;
  END IF;
END $$;

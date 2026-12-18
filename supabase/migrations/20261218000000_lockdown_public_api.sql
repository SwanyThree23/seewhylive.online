-- Lock the public schema away from Supabase's REST API.
--
-- The app reaches Postgres only from the server, as the service role (which
-- bypasses RLS). Nothing in the browser talks to PostgREST. Yet 22 public
-- tables had RLS off, so anyone holding the anon key could read and write
-- them (user_profiles, tenants, user_settings, ...), and 26 SECURITY DEFINER
-- functions were callable by anon/authenticated through /rest/v1/rpc.
--
-- This migration:
--   1. turns RLS on for those tables, with no policies, so only the service
--      role (the server) can touch them;
--   2. revokes EXECUTE on the SECURITY DEFINER functions (and the two
--      trigger helpers) from public, anon and authenticated; the server's
--      role keeps it, and triggers do not need EXECUTE;
--   3. pins search_path (public, extensions, pg_temp) on the SECURITY
--      DEFINER functions that lacked one; extensions stays on it because
--      create_stream and the stream-key trigger call gen_random_bytes.
--
-- Every step is guarded, so it is safe on a database where an object is
-- missing, and safe to run twice.

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'aura_sessions','character_bible','chat_commands','clip_reels',
    'creator_sub_tiers','creator_tiers','gift_items','golden_wall_entries',
    'music_video_jobs','pk_battle_log','poll_votes','pricing_tiers','raids',
    'recording_chunks','recording_sessions','stage_participants',
    'stream_access','tenants','user_profiles','user_settings',
    'viewer_questions','viewer_subscriptions'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE
  f text;
  r regprocedure;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'accept_guest_invitation(text)',
    'add_battle_points(uuid,uuid,integer)',
    'award_stream_points(uuid,integer)',
    'block_user(uuid)',
    'check_paywall_access(uuid)',
    'complete_transaction(text,text,integer)',
    'confirm_tip(uuid)',
    'create_stream_with_room(uuid,text,text,text)',
    'create_stream(text,text,text,boolean,integer)',
    'decrement_viewer_count(uuid)',
    'end_pk_battle(uuid)',
    'end_stream(uuid)',
    'fn_auto_stream_key()',
    'generate_stream_key(uuid)',
    'get_elite_leaderboard(text,integer)',
    'get_home_feed(integer)',
    'get_next_founding_code()',
    'get_profile(uuid)',
    'increment_viewer_count(uuid)',
    'is_stream_staff(uuid,uuid)',
    'join_stream(uuid)',
    'prune_expired_team_invites()',
    'redeem_invite_code(text,uuid,text)',
    'request_stage(uuid)',
    'respond_stage_request(uuid,boolean)',
    'send_notification(uuid,text,text,text,jsonb)',
    'set_updated_at()',
    'toggle_follow(uuid)'
  ] LOOP
    r := to_regprocedure('public.' || f);
    IF r IS NULL THEN CONTINUE; END IF;
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', r);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', r);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', r);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r);
    END IF;
    -- A SECURITY DEFINER function without a fixed search_path can be steered
    -- into running an attacker's same-named object.
    IF EXISTS (SELECT 1 FROM pg_proc WHERE oid = r AND prosecdef AND proconfig IS NULL) THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = public, extensions, pg_temp', r);
    END IF;
  END LOOP;
END $$;

-- Local stand-in for the live Supabase schema (columns copied from production).
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(coalesce(current_setting('request.jwt.claim.sub', true), (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')), '')::uuid $$;
GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
-- Supabase grants every new public table to anon/authenticated; RLS is the only gate.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;

CREATE TABLE users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL, username text NOT NULL, password_hash text NOT NULL DEFAULT 'x', display_name text, avatar_url text, bio text, stripe_account_id text, stripe_onboarded boolean NOT NULL DEFAULT false, role text NOT NULL DEFAULT 'viewer', created_at timestamp NOT NULL DEFAULT now(), stream_key_encrypted text, stream_key_plain text, account_type text NOT NULL DEFAULT 'standard', tenant_id uuid, deleted_at timestamptz);
CREATE TABLE tenants (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, subdomain text NOT NULL UNIQUE, plan_tier text NOT NULL DEFAULT 'free', feature_flags jsonb NOT NULL DEFAULT '{}', stripe_customer_id text, stripe_subscription_id text, owner_id uuid REFERENCES users(id), owner_email text, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), theme_config jsonb, custom_domain text);
CREATE TABLE streams (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), creator_id uuid REFERENCES users(id), title text NOT NULL, category text NOT NULL DEFAULT 'x', stream_key text, rtmp_url text NOT NULL DEFAULT 'rtmp://x', status text NOT NULL DEFAULT 'idle', is_public boolean NOT NULL DEFAULT true, created_at timestamp NOT NULL DEFAULT now(), invite_code text UNIQUE, tenant_id uuid);
CREATE TABLE vods (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), stream_id uuid REFERENCES streams(id), creator_id uuid NOT NULL REFERENCES users(id), title text NOT NULL, storage_path text NOT NULL DEFAULT 'p', view_count integer NOT NULL DEFAULT 0, is_public boolean NOT NULL DEFAULT true, created_at timestamp NOT NULL DEFAULT now(), tenant_id uuid);
CREATE TABLE video_posts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), creator_id uuid, title text NOT NULL, video_url text NOT NULL DEFAULT 'u', privacy text, created_at timestamptz DEFAULT now(), tenant_id uuid);
CREATE TABLE stream_clips (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), stream_id uuid NOT NULL REFERENCES streams(id), creator_id uuid NOT NULL REFERENCES users(id), clip_url text NOT NULL DEFAULT 'c', start_seconds integer NOT NULL DEFAULT 0, end_seconds integer NOT NULL DEFAULT 1, is_public boolean, created_at timestamp DEFAULT now());
CREATE TABLE custom_sounds (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, creator_id uuid NOT NULL REFERENCES users(id), label text NOT NULL, storage_path text NOT NULL DEFAULT 's', playback_url text NOT NULL DEFAULT 'p', created_at timestamptz DEFAULT now());
CREATE TABLE content_library (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), creator_id uuid NOT NULL REFERENCES users(id), tenant_id uuid, content_type text NOT NULL DEFAULT 'x', platform text NOT NULL DEFAULT 'x', tone text NOT NULL DEFAULT 'x', input_prompt text NOT NULL DEFAULT 'x', output_content text NOT NULL DEFAULT 'x', scheduled_status text NOT NULL DEFAULT 'x', scheduled_for timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE rtmp_destinations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), creator_id uuid NOT NULL REFERENCES users(id), tenant_id uuid, label text NOT NULL DEFAULT 'l', platform text NOT NULL DEFAULT 'p', rtmp_url text NOT NULL DEFAULT 'r', stream_key text NOT NULL DEFAULT 'k', is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE fanout_destinations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), creator_id uuid NOT NULL REFERENCES users(id), platform text NOT NULL DEFAULT 'p', rtmp_url text NOT NULL DEFAULT 'r', stream_key text NOT NULL DEFAULT 'k', is_active boolean NOT NULL DEFAULT true, display_name text, created_at timestamp NOT NULL DEFAULT now(), stream_key_encrypted text, vaultpro_status text);
CREATE TABLE newsletters (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid, creator_id uuid NOT NULL REFERENCES users(id), community_id uuid, title text NOT NULL, content text NOT NULL DEFAULT '', preview_text text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'draft', source_type text NOT NULL DEFAULT 'x', sent_at timestamptz, recipient_count integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE stream_keys (id serial PRIMARY KEY, user_id integer, key_value text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), rotated_at timestamptz, workspace_id text, label text NOT NULL DEFAULT 'Main', UNIQUE (workspace_id, label));
CREATE TABLE stream_sessions (id serial PRIMARY KEY, user_id integer NOT NULL, stream_key text NOT NULL, started_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz, workspace_id text);
CREATE TABLE stream_goals (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, title text NOT NULL, target_cents integer NOT NULL DEFAULT 0, raised_cents integer NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), workspace_id text);
CREATE TABLE stream_polls (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), stream_key text NOT NULL, user_id uuid, question text NOT NULL, options text[] NOT NULL, closed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), workspace_id text);
CREATE TABLE scheduled_streams (id serial PRIMARY KEY, user_id integer NOT NULL, title text NOT NULL, description text NOT NULL DEFAULT '', start_time timestamptz NOT NULL DEFAULT now(), duration_mins integer NOT NULL DEFAULT 60, platforms text[] NOT NULL DEFAULT '{}', tier text NOT NULL DEFAULT 'free', registered_count integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), workspace_id text);
CREATE TABLE destinations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL, stream_key text NOT NULL, label text NOT NULL, platform text NOT NULL, rtmp_url_enc text NOT NULL, key_enc text NOT NULL, enabled boolean NOT NULL DEFAULT true, reach integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), workspace_id text);
CREATE TABLE ingest_state (stream_key text PRIMARY KEY, live boolean NOT NULL DEFAULT false, started_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(), workspace_id text);
-- The hand-made workspace tables as they are in production.
CREATE TABLE workspaces (id text PRIMARY KEY DEFAULT gen_random_uuid()::text, slug text NOT NULL UNIQUE, name text NOT NULL, plan text NOT NULL DEFAULT 'free', owner_id text NOT NULL, avatar_url text, brand_colors jsonb DEFAULT '{}', stripe_account_id text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE workspace_members (id text PRIMARY KEY DEFAULT gen_random_uuid()::text, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id text NOT NULL, role text NOT NULL DEFAULT 'viewer', invited_by text, invited_at timestamptz NOT NULL DEFAULT now(), accepted_at timestamptz, UNIQUE (workspace_id, user_id));
CREATE TABLE workspace_invites (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, email text NOT NULL, role text NOT NULL DEFAULT 'viewer', token text NOT NULL UNIQUE DEFAULT gen_random_uuid()::text, invited_by text NOT NULL, expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days', accepted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id text NOT NULL, user_id text NOT NULL, action text NOT NULL, resource text, resource_id text, old_value jsonb, new_value jsonb, metadata jsonb DEFAULT '{}', ip_address text, created_at timestamptz NOT NULL DEFAULT now());

-- RLS state and policies as they are in production.
ALTER TABLE users ENABLE ROW LEVEL SECURITY; ALTER TABLE streams ENABLE ROW LEVEL SECURITY; ALTER TABLE vods ENABLE ROW LEVEL SECURITY;
ALTER TABLE video_posts ENABLE ROW LEVEL SECURITY; ALTER TABLE stream_clips ENABLE ROW LEVEL SECURITY; ALTER TABLE content_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE rtmp_destinations ENABLE ROW LEVEL SECURITY; ALTER TABLE fanout_destinations ENABLE ROW LEVEL SECURITY; ALTER TABLE newsletters ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_select_public ON users FOR SELECT USING (true);
CREATE POLICY "Creators can manage own streams" ON streams FOR ALL USING (auth.uid() = creator_id);
CREATE POLICY "Live streams viewable by all" ON streams FOR SELECT USING (true);
CREATE POLICY anon_read_streams ON streams FOR SELECT TO anon USING (true);
CREATE POLICY streams_insert_own ON streams FOR INSERT TO authenticated WITH CHECK (auth.uid() = creator_id);
CREATE POLICY streams_select_public ON streams FOR SELECT USING ((is_public = true) OR (auth.uid() = creator_id));
CREATE POLICY streams_update_own ON streams FOR UPDATE TO authenticated USING (auth.uid() = creator_id);
CREATE POLICY anon_read_vods ON vods FOR SELECT TO anon USING (true);
CREATE POLICY vods_creator_manage ON vods FOR ALL USING (auth.uid() = creator_id) WITH CHECK (auth.uid() = creator_id);
CREATE POLICY vods_read_public ON vods FOR SELECT USING ((is_public = true) OR (auth.uid() = creator_id));
CREATE POLICY video_posts_read_public ON video_posts FOR SELECT USING ((privacy = 'public') OR (auth.uid() = creator_id));
CREATE POLICY video_posts_write_own ON video_posts FOR ALL USING (auth.uid() = creator_id);
CREATE POLICY clips_creator_manage ON stream_clips FOR ALL USING (auth.uid() = creator_id) WITH CHECK (auth.uid() = creator_id);
CREATE POLICY clips_read_all ON stream_clips FOR SELECT USING (true);
CREATE POLICY clips_read_public ON stream_clips FOR SELECT USING ((is_public = true) OR (auth.uid() = creator_id));
CREATE POLICY clips_write_own ON stream_clips FOR ALL USING (auth.uid() = creator_id);
CREATE POLICY creators_manage_own_content ON content_library FOR ALL USING (creator_id = auth.uid()) WITH CHECK (creator_id = auth.uid());
CREATE POLICY fanout_creator_only ON fanout_destinations FOR ALL USING (auth.uid() = creator_id) WITH CHECK (auth.uid() = creator_id);
CREATE POLICY creators_manage_own_newsletters ON newsletters FOR ALL USING (creator_id = auth.uid()) WITH CHECK (creator_id = auth.uid());
CREATE POLICY creators_manage_own_rtmp_destinations ON rtmp_destinations FOR ALL USING (creator_id = auth.uid()) WITH CHECK (creator_id = auth.uid());
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- Production-shaped data: one creator with streams + VODs, ownerless streams,
-- plus test users (a second creator, a username that needs cleaning, people with no content).
INSERT INTO users (id, email, username, display_name, stream_key_plain) VALUES
 ('aaaaaaaa-0000-4000-8000-000000000001', 'a@x.io', 'Hana_Live', 'Hana', 'plainkey'),
 ('bbbbbbbb-0000-4000-8000-000000000002', 'b@x.io', 'hana-live', NULL, NULL),
 ('cccccccc-0000-4000-8000-000000000003', 'c@x.io', 'cam', NULL, NULL),
 ('dddddddd-0000-4000-8000-000000000004', 'd@x.io', 'dee', NULL, NULL),
 ('eeeeeeee-0000-4000-8000-000000000005', 'e@x.io', '!!', NULL, NULL);
INSERT INTO streams (id, creator_id, title, is_public) VALUES
 ('51000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'A public', true),
 ('51000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'A private', false),
 ('52000000-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'B stream', true),
 ('53000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000005', 'E stream', true),
 ('50000000-0000-4000-8000-000000000001', NULL, 'ownerless 1', true),
 ('50000000-0000-4000-8000-000000000002', NULL, 'ownerless 2', true);
INSERT INTO vods (creator_id, stream_id, title) VALUES ('aaaaaaaa-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000001', 'A vod 1'), ('aaaaaaaa-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000001', 'A vod 2');
INSERT INTO rtmp_destinations (creator_id, stream_key) VALUES ('aaaaaaaa-0000-4000-8000-000000000001', 'yt-secret');
INSERT INTO custom_sounds (tenant_id, creator_id, label) VALUES ('00000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'airhorn');

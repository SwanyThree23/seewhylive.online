-- Workspaces: one channel run by a team (docs/WORKSPACES_PLAN.md, approved).
--
-- A tenant stays the white-label / billing / subdomain boundary. A workspace
-- belongs to a tenant and has members with one role each:
--   owner > admin > editor > moderator > viewer
--
-- The API server connects as the postgres role and bypasses RLS, so it also
-- checks membership itself (server/lib/workspaces.js). The policies here are
-- for anything that talks to Supabase directly with the anon or a user key:
-- members can read their workspace's rows; workspace tables are written only
-- by the server.

BEGIN;

-- 0. The workspace tables created earlier by hand are empty and loosely typed
--    (text ids, no foreign keys, raw invite tokens). Stop if anyone has
--    started using them, so nothing is lost.
DO $$
DECLARE n bigint;
BEGIN
  SELECT (SELECT count(*) FROM workspaces) + (SELECT count(*) FROM workspace_members)
       + (SELECT count(*) FROM workspace_invites) + (SELECT count(*) FROM audit_logs)
       + (SELECT count(*) FROM stream_keys WHERE workspace_id IS NOT NULL)
       + (SELECT count(*) FROM stream_sessions WHERE workspace_id IS NOT NULL)
       + (SELECT count(*) FROM stream_goals WHERE workspace_id IS NOT NULL)
       + (SELECT count(*) FROM stream_polls WHERE workspace_id IS NOT NULL)
       + (SELECT count(*) FROM scheduled_streams WHERE workspace_id IS NOT NULL)
       + (SELECT count(*) FROM destinations WHERE workspace_id IS NOT NULL)
       + (SELECT count(*) FROM ingest_state WHERE workspace_id IS NOT NULL)
    INTO n;
  IF n > 0 THEN
    RAISE EXCEPTION 'workspace tables already hold % rows; migrate them by hand first', n;
  END IF;
END $$;

DROP TABLE workspace_invites, workspace_members, audit_logs, workspaces;

-- The main site's tenant (middleware/resolveTenant.js DEFAULT_TENANT_ID).
INSERT INTO tenants (id, name, subdomain, plan_tier, feature_flags, active, created_at, updated_at)
VALUES ('00000000-0000-0000-0000-000000000001', 'SeeWhy LIVE', 'app', 'pro', '{}'::jsonb, true, now(), now())
ON CONFLICT DO NOTHING;

-- 1. Workspaces.
CREATE TABLE workspaces (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  slug              text NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  name              text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  owner_id          uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  plan              text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'creator', 'pro', 'studio')),
  avatar_url        text,
  brand_colors      jsonb NOT NULL DEFAULT '{}'::jsonb,
  stripe_account_id text CHECK (stripe_account_id IS NULL OR stripe_account_id ~ '^acct_[A-Za-z0-9]{8,32}$'),
  is_personal       boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz,
  UNIQUE (tenant_id, slug)
);
CREATE UNIQUE INDEX workspaces_one_personal ON workspaces (owner_id) WHERE is_personal;
CREATE INDEX workspaces_owner ON workspaces (owner_id);

-- 2. Members. One row per person per workspace; exactly one owner.
CREATE TABLE workspace_members (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         text NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'moderator', 'viewer')),
  invited_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  joined_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX workspace_members_user ON workspace_members (user_id);
CREATE UNIQUE INDEX workspace_members_one_owner ON workspace_members (workspace_id) WHERE role = 'owner';

-- 3. Invites. The emailed token is never stored, only its sha256.
CREATE TABLE workspace_invites (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  email        text NOT NULL CHECK (email = lower(email) AND email LIKE '%_@_%'),
  role         text NOT NULL CHECK (role IN ('admin', 'editor', 'moderator', 'viewer')),
  token_hash   text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  invited_by   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at   timestamptz NOT NULL DEFAULT now() + interval '7 days',
  accepted_at  timestamptz,
  accepted_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  revoked_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX workspace_invites_open ON workspace_invites (workspace_id, email)
  WHERE accepted_at IS NULL AND revoked_at IS NULL;

-- 4. Audit log. Append-only: no client may write, change or delete rows.
CREATE TABLE audit_logs (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      uuid REFERENCES users(id) ON DELETE SET NULL,
  action       text NOT NULL CHECK (action ~ '^[a-z_]+\.[a-z_]+$'),
  resource     text,
  resource_id  text,
  old_value    jsonb,
  new_value    jsonb,
  ip_address   inet,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_ws_time ON audit_logs (workspace_id, created_at DESC);

-- 5. Core resources belong to a workspace. Nullable: rows with no creator
--    (and rows written by code that doesn't set it yet) stay platform-owned.
ALTER TABLE streams             ADD COLUMN workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE vods                ADD COLUMN workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE video_posts         ADD COLUMN workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE stream_clips        ADD COLUMN workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE custom_sounds       ADD COLUMN workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE content_library     ADD COLUMN workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE rtmp_destinations   ADD COLUMN workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE fanout_destinations ADD COLUMN workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE newsletters         ADD COLUMN workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;

-- Tables that already had workspace_id as text (all empty): make it a real reference.
ALTER TABLE stream_keys       ALTER COLUMN workspace_id TYPE uuid USING workspace_id::uuid;
ALTER TABLE stream_sessions   ALTER COLUMN workspace_id TYPE uuid USING workspace_id::uuid;
ALTER TABLE stream_goals      ALTER COLUMN workspace_id TYPE uuid USING workspace_id::uuid;
ALTER TABLE stream_polls      ALTER COLUMN workspace_id TYPE uuid USING workspace_id::uuid;
ALTER TABLE scheduled_streams ALTER COLUMN workspace_id TYPE uuid USING workspace_id::uuid;
ALTER TABLE destinations      ALTER COLUMN workspace_id TYPE uuid USING workspace_id::uuid;
ALTER TABLE ingest_state      ALTER COLUMN workspace_id TYPE uuid USING workspace_id::uuid;
ALTER TABLE stream_keys       ADD FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE stream_sessions   ADD FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE stream_goals      ADD FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE stream_polls      ADD FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE scheduled_streams ADD FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE destinations      ADD FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE ingest_state      ADD FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;

CREATE INDEX streams_workspace             ON streams (workspace_id);
CREATE INDEX vods_workspace                ON vods (workspace_id);
CREATE INDEX video_posts_workspace         ON video_posts (workspace_id);
CREATE INDEX stream_clips_workspace        ON stream_clips (workspace_id);
CREATE INDEX custom_sounds_workspace       ON custom_sounds (workspace_id);
CREATE INDEX content_library_workspace     ON content_library (workspace_id);
CREATE INDEX rtmp_destinations_workspace   ON rtmp_destinations (workspace_id);
CREATE INDEX fanout_destinations_workspace ON fanout_destinations (workspace_id);
CREATE INDEX newsletters_workspace         ON newsletters (workspace_id);
CREATE INDEX stream_sessions_workspace     ON stream_sessions (workspace_id);
CREATE INDEX stream_goals_workspace        ON stream_goals (workspace_id);
CREATE INDEX stream_polls_workspace        ON stream_polls (workspace_id);
CREATE INDEX scheduled_streams_workspace   ON scheduled_streams (workspace_id);
CREATE INDEX destinations_workspace        ON destinations (workspace_id);
CREATE INDEX ingest_state_workspace        ON ingest_state (workspace_id);

-- 6. Backfill: everyone who owns content gets a personal workspace and is its
--    owner. Slugs come from the username, made unique within the tenant.
DO $$
DECLARE
  u record;
  base text;
  candidate text;
  n int;
  ws uuid;
BEGIN
  FOR u IN
    SELECT us.id, us.username, us.display_name,
           COALESCE(us.tenant_id, '00000000-0000-0000-0000-000000000001'::uuid) AS tenant_id
    FROM users us
    WHERE us.deleted_at IS NULL
      AND (EXISTS (SELECT 1 FROM streams s WHERE s.creator_id = us.id)
        OR EXISTS (SELECT 1 FROM vods v WHERE v.creator_id = us.id)
        OR EXISTS (SELECT 1 FROM video_posts p WHERE p.creator_id = us.id)
        OR EXISTS (SELECT 1 FROM stream_clips c WHERE c.creator_id = us.id)
        OR EXISTS (SELECT 1 FROM custom_sounds cs WHERE cs.creator_id = us.id)
        OR EXISTS (SELECT 1 FROM content_library cl WHERE cl.creator_id = us.id)
        OR EXISTS (SELECT 1 FROM rtmp_destinations r WHERE r.creator_id = us.id)
        OR EXISTS (SELECT 1 FROM fanout_destinations f WHERE f.creator_id = us.id)
        OR EXISTS (SELECT 1 FROM newsletters nl WHERE nl.creator_id = us.id))
    ORDER BY us.created_at
  LOOP
    base := trim(both '-' from regexp_replace(lower(coalesce(u.username, '')), '[^a-z0-9]+', '-', 'g'));
    base := trim(both '-' from left(base, 34));
    IF char_length(base) < 3 THEN base := 'channel-' || left(replace(u.id::text, '-', ''), 6); END IF;
    candidate := base;
    n := 1;
    WHILE EXISTS (SELECT 1 FROM workspaces w WHERE w.tenant_id = u.tenant_id AND w.slug = candidate) LOOP
      n := n + 1;
      candidate := base || '-' || n;
    END LOOP;
    INSERT INTO workspaces (tenant_id, slug, name, owner_id, is_personal)
    VALUES (u.tenant_id, candidate, left(coalesce(nullif(trim(u.display_name), ''), u.username, candidate), 80), u.id, true)
    RETURNING id INTO ws;
    INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (ws, u.id, 'owner');
  END LOOP;
END $$;

UPDATE streams t             SET workspace_id = w.id FROM workspaces w WHERE w.is_personal AND w.owner_id = t.creator_id;
UPDATE vods t                SET workspace_id = w.id FROM workspaces w WHERE w.is_personal AND w.owner_id = t.creator_id;
UPDATE video_posts t         SET workspace_id = w.id FROM workspaces w WHERE w.is_personal AND w.owner_id = t.creator_id;
UPDATE stream_clips t        SET workspace_id = w.id FROM workspaces w WHERE w.is_personal AND w.owner_id = t.creator_id;
UPDATE custom_sounds t       SET workspace_id = w.id FROM workspaces w WHERE w.is_personal AND w.owner_id = t.creator_id;
UPDATE content_library t     SET workspace_id = w.id FROM workspaces w WHERE w.is_personal AND w.owner_id = t.creator_id;
UPDATE rtmp_destinations t   SET workspace_id = w.id FROM workspaces w WHERE w.is_personal AND w.owner_id = t.creator_id;
UPDATE fanout_destinations t SET workspace_id = w.id FROM workspaces w WHERE w.is_personal AND w.owner_id = t.creator_id;
UPDATE newsletters t         SET workspace_id = w.id FROM workspaces w WHERE w.is_personal AND w.owner_id = t.creator_id;

-- 7. Stream keys are never stored in plain text on the user row (no code uses this column).
ALTER TABLE users DROP COLUMN IF EXISTS stream_key_plain;

-- 8. RLS helpers. SECURITY DEFINER so policies can look up membership
--    without recursing through workspace_members' own policy.
CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC;

CREATE FUNCTION app_private.ws_role(ws uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT m.role
  FROM workspace_members m
  JOIN workspaces w ON w.id = m.workspace_id AND w.deleted_at IS NULL
  WHERE m.workspace_id = ws AND m.user_id = auth.uid()
$$;

CREATE FUNCTION app_private.ws_rank(r text) RETURNS int
LANGUAGE sql IMMUTABLE SET search_path = pg_temp AS $$
  SELECT CASE r WHEN 'owner' THEN 5 WHEN 'admin' THEN 4 WHEN 'editor' THEN 3
                WHEN 'moderator' THEN 2 WHEN 'viewer' THEN 1 ELSE 0 END
$$;

-- At least this role in the workspace (NULL workspace: never).
CREATE FUNCTION app_private.ws_at_least(ws uuid, min_role text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_temp AS $$
  SELECT ws IS NOT NULL AND app_private.ws_rank(app_private.ws_role(ws)) >= app_private.ws_rank(min_role)
$$;

REVOKE ALL ON FUNCTION app_private.ws_role(uuid), app_private.ws_rank(text), app_private.ws_at_least(uuid, text) FROM PUBLIC;
GRANT USAGE ON SCHEMA app_private TO authenticated;
GRANT EXECUTE ON FUNCTION app_private.ws_role(uuid), app_private.ws_rank(text), app_private.ws_at_least(uuid, text) TO authenticated;

-- Once a row belongs to a workspace, only the server may move it (to another
-- workspace or back to none). Without this, a creator could detach a team
-- stream by setting workspace_id to NULL, which the creator-only fallback
-- below would otherwise allow.
CREATE FUNCTION app_private.keep_workspace() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_temp AS $$
BEGIN
  IF OLD.workspace_id IS NOT NULL AND NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
     AND current_user IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'workspace_id can only be changed by the server' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['streams', 'vods', 'video_posts', 'stream_clips', 'custom_sounds', 'content_library',
    'rtmp_destinations', 'fanout_destinations', 'newsletters', 'stream_keys', 'stream_sessions', 'stream_goals',
    'stream_polls', 'scheduled_streams', 'destinations', 'ingest_state']
  LOOP
    EXECUTE format('CREATE TRIGGER keep_workspace BEFORE UPDATE OF workspace_id ON %I FOR EACH ROW EXECUTE FUNCTION app_private.keep_workspace()', t);
  END LOOP;
END $$;

-- 9. Workspace tables: members read; only the server writes.
ALTER TABLE workspaces        ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs        ENABLE ROW LEVEL SECURITY;

CREATE POLICY workspaces_member_read ON workspaces FOR SELECT TO authenticated
  USING (app_private.ws_at_least(id, 'viewer'));
CREATE POLICY workspace_members_member_read ON workspace_members FOR SELECT TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'viewer'));
CREATE POLICY workspace_invites_admin_read ON workspace_invites FOR SELECT TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'admin'));
CREATE POLICY audit_logs_member_read ON audit_logs FOR SELECT TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'viewer'));

-- 10. Core resources: public reads stay as they were. Writes need editor or
--     above in the row's workspace. A row with no workspace yet may still be
--     written by its creator, until every writer sets workspace_id.
DROP POLICY IF EXISTS "Creators can manage own streams" ON streams;
DROP POLICY IF EXISTS streams_insert_own ON streams;
DROP POLICY IF EXISTS streams_update_own ON streams;
DROP POLICY IF EXISTS vods_creator_manage ON vods;
DROP POLICY IF EXISTS video_posts_write_own ON video_posts;
DROP POLICY IF EXISTS clips_creator_manage ON stream_clips;
DROP POLICY IF EXISTS clips_write_own ON stream_clips;
DROP POLICY IF EXISTS creators_manage_own_content ON content_library;
DROP POLICY IF EXISTS fanout_creator_only ON fanout_destinations;
DROP POLICY IF EXISTS creators_manage_own_newsletters ON newsletters;
DROP POLICY IF EXISTS creators_manage_own_rtmp_destinations ON rtmp_destinations;

CREATE POLICY streams_workspace_write ON streams FOR ALL TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()))
  WITH CHECK (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()));
CREATE POLICY vods_workspace_write ON vods FOR ALL TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()))
  WITH CHECK (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()));
CREATE POLICY video_posts_workspace_write ON video_posts FOR ALL TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()))
  WITH CHECK (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()));
CREATE POLICY stream_clips_workspace_write ON stream_clips FOR ALL TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()))
  WITH CHECK (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()));
CREATE POLICY content_library_workspace_write ON content_library FOR ALL TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()))
  WITH CHECK (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()));
CREATE POLICY newsletters_workspace_write ON newsletters FOR ALL TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()))
  WITH CHECK (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()));
-- Restream destinations hold platform stream keys: admin and above, never public.
CREATE POLICY rtmp_destinations_workspace_admin ON rtmp_destinations FOR ALL TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'admin') OR (workspace_id IS NULL AND creator_id = auth.uid()))
  WITH CHECK (app_private.ws_at_least(workspace_id, 'admin') OR (workspace_id IS NULL AND creator_id = auth.uid()));
CREATE POLICY fanout_destinations_workspace_admin ON fanout_destinations FOR ALL TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'admin') OR (workspace_id IS NULL AND creator_id = auth.uid()))
  WITH CHECK (app_private.ws_at_least(workspace_id, 'admin') OR (workspace_id IS NULL AND creator_id = auth.uid()));

-- custom_sounds had RLS off: members read, editors write.
ALTER TABLE custom_sounds ENABLE ROW LEVEL SECURITY;
CREATE POLICY custom_sounds_member_read ON custom_sounds FOR SELECT TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'viewer') OR (workspace_id IS NULL AND creator_id = auth.uid()));
CREATE POLICY custom_sounds_workspace_write ON custom_sounds FOR ALL TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()))
  WITH CHECK (app_private.ws_at_least(workspace_id, 'editor') OR (workspace_id IS NULL AND creator_id = auth.uid()));

-- 11. Tables that had RLS off and hold keys or private state: members only.
ALTER TABLE stream_keys       ENABLE ROW LEVEL SECURITY;
ALTER TABLE destinations      ENABLE ROW LEVEL SECURITY;
ALTER TABLE ingest_state      ENABLE ROW LEVEL SECURITY;
ALTER TABLE stream_sessions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE stream_goals      ENABLE ROW LEVEL SECURITY;
ALTER TABLE stream_polls      ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_streams ENABLE ROW LEVEL SECURITY;

CREATE POLICY stream_keys_admin_read  ON stream_keys       FOR SELECT TO authenticated USING (app_private.ws_at_least(workspace_id, 'admin'));
CREATE POLICY destinations_admin_read ON destinations      FOR SELECT TO authenticated USING (app_private.ws_at_least(workspace_id, 'admin'));
CREATE POLICY ingest_state_member     ON ingest_state      FOR SELECT TO authenticated USING (app_private.ws_at_least(workspace_id, 'viewer'));
CREATE POLICY stream_sessions_member  ON stream_sessions   FOR SELECT TO authenticated USING (app_private.ws_at_least(workspace_id, 'viewer'));
CREATE POLICY stream_goals_member     ON stream_goals      FOR SELECT TO authenticated USING (app_private.ws_at_least(workspace_id, 'viewer'));
CREATE POLICY stream_goals_editor     ON stream_goals      FOR ALL TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'editor')) WITH CHECK (app_private.ws_at_least(workspace_id, 'editor'));
CREATE POLICY stream_polls_member     ON stream_polls      FOR SELECT TO authenticated USING (app_private.ws_at_least(workspace_id, 'viewer'));
CREATE POLICY stream_polls_moderator  ON stream_polls      FOR ALL TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'moderator')) WITH CHECK (app_private.ws_at_least(workspace_id, 'moderator'));
CREATE POLICY scheduled_streams_member ON scheduled_streams FOR SELECT TO authenticated USING (app_private.ws_at_least(workspace_id, 'viewer'));
CREATE POLICY scheduled_streams_editor ON scheduled_streams FOR ALL TO authenticated
  USING (app_private.ws_at_least(workspace_id, 'editor')) WITH CHECK (app_private.ws_at_least(workspace_id, 'editor'));

COMMIT;

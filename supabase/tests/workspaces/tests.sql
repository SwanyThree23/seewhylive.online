\set ON_ERROR_STOP 1
CREATE FUNCTION public.expect(label text, got anyelement, want anyelement) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAIL %: got %, want %', label, got, want; END IF;
RAISE NOTICE 'ok  %', label; END $$;
GRANT EXECUTE ON FUNCTION public.expect(text, anyelement, anyelement) TO anon, authenticated;
-- act as a signed-in user
CREATE FUNCTION public.as_user(u text) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', u, false) $$;
GRANT EXECUTE ON FUNCTION public.as_user(text) TO anon, authenticated;

-- ── backfill ─────────────────────────────────────────────
SELECT expect('workspaces created (A, B, E; not C/D with no content)', (SELECT count(*) FROM workspaces), 3::bigint);
SELECT expect('A slug', (SELECT slug FROM workspaces WHERE owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'hana-live');
SELECT expect('B slug deduped', (SELECT slug FROM workspaces WHERE owner_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 'hana-live-2');
SELECT expect('E unusable username gets a generated slug', (SELECT slug ~ '^channel-[0-9a-f]{6}$' FROM workspaces WHERE owner_id = 'eeeeeeee-0000-4000-8000-000000000005'), true);
SELECT expect('A name from display name', (SELECT name FROM workspaces WHERE owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'Hana');
SELECT expect('default tenant exists', (SELECT subdomain FROM tenants WHERE id = '00000000-0000-0000-0000-000000000001'), 'app');
SELECT expect('every workspace has its owner as member', (SELECT count(*) FROM workspaces w JOIN workspace_members m ON m.workspace_id = w.id AND m.user_id = w.owner_id AND m.role = 'owner'), 3::bigint);
SELECT expect('A streams moved', (SELECT count(*) FROM streams s JOIN workspaces w ON w.id = s.workspace_id WHERE w.owner_id = s.creator_id), 4::bigint);
SELECT expect('ownerless streams stay unassigned', (SELECT count(*) FROM streams WHERE creator_id IS NULL AND workspace_id IS NULL), 2::bigint);
SELECT expect('vods moved', (SELECT count(*) FROM vods WHERE workspace_id IS NOT NULL), 2::bigint);
SELECT expect('custom sound moved', (SELECT count(*) FROM custom_sounds WHERE workspace_id IS NOT NULL), 1::bigint);
SELECT expect('stream_key_plain dropped', (SELECT count(*) FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'stream_key_plain'), 0::bigint);
SELECT expect('stream_keys.workspace_id is uuid', (SELECT data_type FROM information_schema.columns WHERE table_name = 'stream_keys' AND column_name = 'workspace_id'), 'uuid'::information_schema.character_data);

-- ── constraints ──────────────────────────────────────────
DO $$ BEGIN
  INSERT INTO workspace_members (workspace_id, user_id, role)
  SELECT id, 'cccccccc-0000-4000-8000-000000000003', 'owner' FROM workspaces WHERE slug = 'hana-live';
  RAISE EXCEPTION 'FAIL second owner allowed';
EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'ok  only one owner per workspace'; END $$;
DO $$ BEGIN
  INSERT INTO workspace_members (workspace_id, user_id, role) SELECT id, 'cccccccc-0000-4000-8000-000000000003', 'superuser' FROM workspaces WHERE slug = 'hana-live';
  RAISE EXCEPTION 'FAIL bad role allowed';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  unknown role refused'; END $$;
DO $$ BEGIN
  INSERT INTO workspace_invites (workspace_id, email, role, token_hash, invited_by) SELECT id, 'x@y.z', 'owner', repeat('a', 64), owner_id FROM workspaces WHERE slug = 'hana-live';
  RAISE EXCEPTION 'FAIL invite as owner allowed';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  invites cannot grant owner'; END $$;
DO $$ BEGIN
  INSERT INTO workspace_invites (workspace_id, email, role, token_hash, invited_by) SELECT id, 'x@y.z', 'editor', 'raw-token', owner_id FROM workspaces WHERE slug = 'hana-live';
  RAISE EXCEPTION 'FAIL raw token stored';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  invites store only a sha256'; END $$;
DO $$ BEGIN
  INSERT INTO workspaces (tenant_id, slug, name, owner_id) VALUES ('00000000-0000-0000-0000-000000000001', 'Bad Slug!', 'x', 'cccccccc-0000-4000-8000-000000000003');
  RAISE EXCEPTION 'FAIL bad slug allowed';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  slug format enforced'; END $$;

-- Team for A's workspace: D editor, C moderator. Plus data in A's workspace.
INSERT INTO workspace_members (workspace_id, user_id, role)
SELECT id, 'dddddddd-0000-4000-8000-000000000004'::uuid, 'editor' FROM workspaces WHERE slug = 'hana-live'
UNION ALL SELECT id, 'cccccccc-0000-4000-8000-000000000003'::uuid, 'moderator' FROM workspaces WHERE slug = 'hana-live';
INSERT INTO audit_logs (workspace_id, user_id, action) SELECT id, owner_id, 'stream.title_updated' FROM workspaces WHERE slug = 'hana-live';
INSERT INTO audit_logs (workspace_id, user_id, action) SELECT id, owner_id, 'member.role_changed' FROM workspaces WHERE slug = 'hana-live-2';
INSERT INTO workspace_invites (workspace_id, email, role, token_hash, invited_by) SELECT id, 'new@x.io', 'viewer', repeat('b', 64), owner_id FROM workspaces WHERE slug = 'hana-live';
INSERT INTO stream_keys (key_value, workspace_id) SELECT 'live_sk_secret', id FROM workspaces WHERE slug = 'hana-live';

-- ── RLS: anonymous ───────────────────────────────────────
SET ROLE anon; SELECT as_user('');
SELECT expect('anon still reads streams', (SELECT count(*) FROM streams) > 0, true);
SELECT expect('anon reads no workspaces', (SELECT count(*) FROM workspaces), 0::bigint);
SELECT expect('anon reads no members', (SELECT count(*) FROM workspace_members), 0::bigint);
SELECT expect('anon reads no stream keys', (SELECT count(*) FROM stream_keys), 0::bigint);
SELECT expect('anon reads no audit', (SELECT count(*) FROM audit_logs), 0::bigint);
SELECT expect('anon reads no restream keys', (SELECT count(*) FROM rtmp_destinations), 0::bigint);
UPDATE streams SET title = 'hacked'; SELECT expect('anon cannot edit streams', (SELECT count(*) FROM streams WHERE title = 'hacked'), 0::bigint);
RESET ROLE;

-- ── RLS: owner A ─────────────────────────────────────────
SELECT set_config('test.bws', (SELECT id::text FROM workspaces WHERE slug = 'hana-live-2'), false);
SET ROLE authenticated; SELECT as_user('aaaaaaaa-0000-4000-8000-000000000001');
SELECT expect('A sees only own workspace', (SELECT string_agg(slug, ',') FROM workspaces), 'hana-live');
SELECT expect('A sees 3 members', (SELECT count(*) FROM workspace_members), 3::bigint);
SELECT expect('A sees own audit only', (SELECT string_agg(action, ',') FROM audit_logs), 'stream.title_updated');
SELECT expect('A (owner) sees invites', (SELECT count(*) FROM workspace_invites), 1::bigint);
SELECT expect('A sees stream key', (SELECT count(*) FROM stream_keys), 1::bigint);
SELECT expect('A sees own restream key', (SELECT count(*) FROM rtmp_destinations), 1::bigint);
UPDATE streams SET title = 'A edit' WHERE id = '51000000-0000-4000-8000-000000000001';
SELECT expect('A edits own stream', (SELECT title FROM streams WHERE id = '51000000-0000-4000-8000-000000000001'), 'A edit');
UPDATE streams SET title = 'A edits B' WHERE id = '52000000-0000-4000-8000-000000000001';
SELECT expect('A cannot edit B stream', (SELECT count(*) FROM streams WHERE title = 'A edits B'), 0::bigint);
DO $$ BEGIN
  INSERT INTO audit_logs (workspace_id, user_id, action) SELECT id, owner_id, 'stream.forged' FROM workspaces;
  RAISE EXCEPTION 'FAIL client wrote audit';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  audit log is append-only for clients (no insert)'; END $$;
DELETE FROM audit_logs; SELECT expect('A cannot delete audit rows', (SELECT count(*) FROM audit_logs), 1::bigint);
DO $$ BEGIN
  INSERT INTO workspace_members (workspace_id, user_id, role) SELECT id, 'eeeeeeee-0000-4000-8000-000000000005', 'admin' FROM workspaces;
  RAISE EXCEPTION 'FAIL client added member';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  members are added only by the server'; END $$;
UPDATE workspaces SET owner_id = 'cccccccc-0000-4000-8000-000000000003';
SELECT expect('client cannot change owner', (SELECT count(*) FROM workspaces WHERE owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 1::bigint);
-- moving a stream into someone else's workspace, or out of its workspace, is refused
DO $$ BEGIN
  UPDATE streams SET workspace_id = current_setting('test.bws')::uuid WHERE id = '51000000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FAIL moved stream to foreign workspace';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  cannot move a stream into another workspace'; END $$;
DO $$ BEGIN
  UPDATE streams SET workspace_id = NULL WHERE id = '51000000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'FAIL detached stream from workspace';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  cannot detach a stream from its workspace'; END $$;
RESET ROLE;

-- ── RLS: editor D ────────────────────────────────────────
SET ROLE authenticated; SELECT as_user('dddddddd-0000-4000-8000-000000000004');
UPDATE streams SET title = 'D edit' WHERE id = '51000000-0000-4000-8000-000000000002';
SELECT expect('editor edits team stream (even private)', (SELECT title FROM streams WHERE id = '51000000-0000-4000-8000-000000000002'), 'D edit');
SELECT expect('editor sees no invites', (SELECT count(*) FROM workspace_invites), 0::bigint);
SELECT expect('editor sees no stream key', (SELECT count(*) FROM stream_keys), 0::bigint);
SELECT expect('editor sees no restream keys', (SELECT count(*) FROM rtmp_destinations), 0::bigint);
SELECT expect('editor sees team audit', (SELECT count(*) FROM audit_logs), 1::bigint);
RESET ROLE;

-- ── RLS: moderator C ─────────────────────────────────────
SET ROLE authenticated; SELECT as_user('cccccccc-0000-4000-8000-000000000003');
UPDATE streams SET title = 'C edit' WHERE id = '51000000-0000-4000-8000-000000000001';
SELECT expect('moderator cannot edit stream metadata', (SELECT count(*) FROM streams WHERE title = 'C edit'), 0::bigint);
SELECT expect('moderator sees workspace', (SELECT count(*) FROM workspaces), 1::bigint);
SELECT expect('moderator reads team streams (all stream rows are public today)', (SELECT count(*) FROM streams WHERE id = '51000000-0000-4000-8000-000000000002'), 1::bigint);
RESET ROLE;

-- ── RLS: outsider E (owns a different workspace) ─────────
SET ROLE authenticated; SELECT as_user('eeeeeeee-0000-4000-8000-000000000005');
SELECT expect('outsider sees only own workspace', (SELECT count(*) FROM workspaces), 1::bigint);
SELECT expect('outsider sees no A audit', (SELECT count(*) FROM audit_logs), 0::bigint);
UPDATE vods SET title = 'E edit'; SELECT expect('outsider cannot edit A vods', (SELECT count(*) FROM vods WHERE title = 'E edit'), 0::bigint);
RESET ROLE;

-- soft-deleted workspace loses all member access
UPDATE workspaces SET deleted_at = now() WHERE slug = 'hana-live';
SET ROLE authenticated; SELECT as_user('aaaaaaaa-0000-4000-8000-000000000001');
SELECT expect('deleted workspace hidden from its owner', (SELECT count(*) FROM workspaces), 0::bigint);
RESET ROLE;
UPDATE streams SET workspace_id = current_setting('test.bws')::uuid WHERE id = '50000000-0000-4000-8000-000000000001';
UPDATE streams SET workspace_id = NULL WHERE id = '50000000-0000-4000-8000-000000000001';
SELECT expect('server role can still move rows', (SELECT workspace_id FROM streams WHERE id = '50000000-0000-4000-8000-000000000001') IS NULL, true);
SELECT 'ALL TESTS PASSED';

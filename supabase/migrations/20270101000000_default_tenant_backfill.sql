-- Rows made before workspaces existed have no tenant_id, so every query that
-- filters by workspace (tenant_id = $n) skips them: profile edits, account
-- deletion, @handle lookups, stream settings, the admin lists and the creator
-- directory. Put them in the default workspace, and default new rows to it.
-- Safe to run twice.
BEGIN;
UPDATE public.users         SET tenant_id = '00000000-0000-0000-0000-000000000001' WHERE tenant_id IS NULL;
UPDATE public.streams       SET tenant_id = '00000000-0000-0000-0000-000000000001' WHERE tenant_id IS NULL;
UPDATE public.vods          SET tenant_id = '00000000-0000-0000-0000-000000000001' WHERE tenant_id IS NULL;
UPDATE public.reward_tiers  SET tenant_id = '00000000-0000-0000-0000-000000000001' WHERE tenant_id IS NULL;
ALTER TABLE public.users        ALTER COLUMN tenant_id SET DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE public.streams      ALTER COLUMN tenant_id SET DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE public.vods         ALTER COLUMN tenant_id SET DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE public.reward_tiers ALTER COLUMN tenant_id SET DEFAULT '00000000-0000-0000-0000-000000000001';
COMMIT;

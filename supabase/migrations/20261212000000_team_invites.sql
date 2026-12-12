-- Team invites for Agency / White-Label plan
-- Stores token-based invitations sent by tenant owners to onboard new creators.

CREATE TABLE IF NOT EXISTS team_invites (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email        TEXT        NOT NULL,
  role         TEXT        NOT NULL DEFAULT 'host'
                           CHECK (role IN ('host','cohost','viewer')),
  token        TEXT        NOT NULL UNIQUE,
  invited_by   UUID        REFERENCES users(id) ON DELETE SET NULL,
  accepted_by  UUID        REFERENCES users(id) ON DELETE SET NULL,
  accepted_at  TIMESTAMPTZ,
  expires_at   TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (tenant_id, email)
);

CREATE INDEX IF NOT EXISTS idx_team_invites_token     ON team_invites (token);
CREATE INDEX IF NOT EXISTS idx_team_invites_tenant    ON team_invites (tenant_id);
CREATE INDEX IF NOT EXISTS idx_team_invites_expires   ON team_invites (expires_at)
  WHERE accepted_at IS NULL;

-- RLS: tenant owners can read and insert invites for their own tenant.
-- The validate/accept endpoints use service-role or the route's own DB connection,
-- so the token lookup does not go through RLS.
ALTER TABLE team_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owners can manage their invites"
  ON team_invites
  FOR ALL
  USING (
    tenant_id = (
      SELECT tenant_id FROM users WHERE id = auth.uid() LIMIT 1
    )
    AND EXISTS (
      SELECT 1 FROM users
      WHERE id = auth.uid() AND role IN ('owner','admin')
    )
  );

-- Clean up expired, unaccepted invites automatically
CREATE OR REPLACE FUNCTION prune_expired_team_invites()
RETURNS void LANGUAGE sql AS $$
  DELETE FROM team_invites
  WHERE accepted_at IS NULL AND expires_at < NOW();
$$;

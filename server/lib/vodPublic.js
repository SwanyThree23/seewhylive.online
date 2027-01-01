'use strict';
// Public replays of a workspace, read straight from the database (used when
// the Supabase storage API refuses). Only the columns safe to show anyone:
// never storage_path or encryption_key_id. Rows from before workspaces count
// as the default workspace.
var PUBLIC_COLS = 'id, stream_id, creator_id, title, playback_url, thumbnail_url, duration_seconds, view_count, is_public, created_at, tenant_id';
function fromDb(pg, tenantId, limit) {
  return pg.query('SELECT ' + PUBLIC_COLS + " FROM vods WHERE is_public = true AND (tenant_id = $1::uuid OR (tenant_id IS NULL AND $1::uuid = '00000000-0000-0000-0000-000000000001'::uuid)) ORDER BY created_at DESC LIMIT $2", [tenantId, limit])
    .then(function(r) { return (r && r.rows) || []; });
}
module.exports = { PUBLIC_COLS: PUBLIC_COLS, fromDb: fromDb };

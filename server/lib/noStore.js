'use strict';

// API paths whose responses carry a stream or ingest key (or its metadata):
// served with Cache-Control: no-store (see index.js).
//   /api/ingest-credentials[/rotate]  — the creator's RTMP/WHIP key
//   /api/keys/...                     — Vault Pro key save/delete/meta
//   /api/rtmp/...                     — multistream destinations
//   /api/streams/:id/ingest|rotate-key — a stream's ingest URL + key
//   /api/workspaces, /api/w/...       — team data and one-time invite links
var NO_STORE_RE = /^\/api\/(ingest-credentials(\/|$)|keys\/|rtmp\/|streams\/[^/]+\/(ingest|rotate-key)$|workspaces(\/|$)|w\/)/;

module.exports = { NO_STORE_RE: NO_STORE_RE };

# RTMP ingest status

The stage header pill shows whether a room is actually being published to over
RTMP. It is driven by MediaMTX, not by the app guessing.

## Flow

```
OBS ──rtmp──▶ MediaMTX ──runOnReady────▶ POST /api/rtmp/auth    → pill: RTMP live
                     ──runOnNotReady──▶ POST /api/rtmp/done    → pill: not connected
                     ──authMethod:http─▶ POST /api/rtmp/authorize → allow / deny
app ──poll 10s──▶ GET /api/ingest-status?roomId=<id>
```

All three hooks run on loopback (`127.0.0.1:3001`) and are configured in
`deploy/mediamtx.yml`. Nothing about the pill depends on the browser knowing
the stream key.

## Routes

| Route | Caller | Auth |
| --- | --- | --- |
| `POST /api/rtmp/authorize` | MediaMTX `authHTTPAddress` | loopback + stream key (`server/lib/ingestAuth.js`) |
| `POST /api/rtmp/auth` | MediaMTX `runOnReady` | `X-Rtmp-Secret` header |
| `POST /api/rtmp/done` | MediaMTX `runOnNotReady` | `X-Rtmp-Secret` header |
| `GET /api/ingest-status?roomId=` | the app | Bearer session token |

`GET /api/ingest-status` answers:

```json
{ "roomId": "…", "connected": true, "known": true, "source": "encoder", "since": 1765…, "stale": false }
```

- `source` is `encoder` for OBS/Streamlabs and `sfu` for the in-app bridge.
- `known: false` means MediaMTX has not reported this room since the server
  started — the pill reads "not connected", which is the honest answer.
- `stale: true` means a publish was seen but no `done` hook arrived within 45 s
  (MediaMTX restarted, hook dropped). The pill reads "RTMP stale" rather than
  staying green.

## Required configuration

On the VPS, the same value must be set in two places:

```
# server environment
RTMP_CALLBACK_SECRET=<long random string>

# MediaMTX environment (same file that starts mediamtx)
RTMP_CALLBACK_SECRET=<same value>
```

Without `RTMP_CALLBACK_SECRET` the hooks are refused in production (in
development they are allowed so a local MediaMTX works out of the box).

## What this does not cover

The hooks only report that a publisher connected. They do not verify the media
itself, and they are not a substitute for the WHIP path — a WHIP publisher is
reported through `/api/whip/info/:roomId` instead.

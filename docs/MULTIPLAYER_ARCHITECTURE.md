# SeeWhyLIVE multiplayer architecture: current state and plan

Scope: the production app, `frontend/` + `server/` (seewhylive.online). The Base44 app in `src/` (app.seewhylive.online) is a separate tree and is covered at the end.

## 1. Current stack

| Layer | What it is |
|---|---|
| Real-time transport | Socket.IO 4, one process (PM2), ~150 event types, inline in `server/index.js` plus `server/socket/*.js` |
| Media | mediasoup SFU (`server/mediasoup.js`); browsers produce and consume over WebRTC |
| Room state | In-memory `rooms` Map in `index.js`: `guests` (socketId → {guestId, username, role}), `viewers`, `userSockets` (userId → Set of socketIds), `presence` (socketId → lastSeen), `hostSocketIds`, `isLive`, … |
| Side maps | `roomRaisedHands`, `pendingJoinRequests`, `stageJoinTimes`, poll, chyron and ticker state, each in its own Map |
| Persistence | SQLite (`db.prepare`, sync) for rooms, schedules, keys and analytics; Postgres/Supabase for streams, VODs, battles, guests |
| Multi-device (same user) | Each socket also joins `user:<userId>`; `user:request-state` / `user:respond-state` / `user:kick-device`; `role-changed` is mirrored to all of a user's devices |
| Client state | `App.jsx` (socket singleton, tab routing) → `LiveRoomPage.jsx` (8.5k lines, ~200 `useState`s, one big socket `useEffect`) → `PanelGrid` / `OctCell` |
| RTMP out | `go-live` → `mediasoup-rtmp-bridge.js` pipes the **host's** audio+video producers into `rtmp://localhost:1935/live/<roomId>` → `rtmp.js` FFmpeg fanout (one per room, host only) |
| RTMP in | `deploy/mediamtx.yml` (MediaMTX on :1935, HLS to `/var/www/html/hls`); hooks call `/api/rtmp/auth` and `/api/rtmp/done` |

**What that means:** the "real-time sync engine" already exists. It's Socket.IO rooms, and every action is a server-validated event broadcast with `io.to(roomId)`. We don't need Convex or a rewrite. The gaps are about *consistency* (state is scattered across ad-hoc events with no snapshot or versioning), *roles per device*, and the *media* side of co-streaming.

## 2. Gaps found

1. **Two stage queues.** `hand-raise` (roomRaisedHands) and `stage-join-request` (pendingJoinRequests) are separate. The hand queue's INVITE sends `stage-invite`, so a viewer who already raised a hand has to accept a second prompt. `stage-join-approve` ignores raised hands. Result: there's no one-tap "bring on stage".
2. **No latency or join time per participant.** RTT is measured locally (`webrtc.js` `getStats`) but never shared; join time exists only for on-stage guests, client-side.
3. **No state snapshot or versions.** A late joiner, or a second device, rebuilds state from a mix of join-ack fields and future events. Simultaneous host edits (two co-hosts, or phone + laptop) are last-write-wins, with no conflict signal and no rollback.
4. **Presence is a heartbeat only.** `room.presence` stores lastSeen, but there's no roster with device, view or current activity, so no "Host is editing the chyron…" cues.
5. **One view per device.** No dedicated big-screen "stage board" (no controls) and no phone "control panel" (controls without decoding video) for the same session.
6. **RTMP output is the host's camera only.** The bridge pipes the host's own producers, not the panel. Fanout is host-only and limited to one per room, so **Guest Destinations is not possible yet**.
7. **Ingest isn't authenticated.** MediaMTX only calls `/api/rtmp/auth` *after* publish (`runOnReady`), which can't reject a stream. `/api/rtmp/authorize` (the real key check) is never called. The hook `curl`s send no `X-Rtmp-Secret`, so in production (secret required) the live/ended updates return 401. A fixed stream key is committed as "always allowed".

## 3. Plan (each phase is its own PR)

### Phase 1: stage controls (this PR)
**Backend (no SQL change):**
- `room.guests` entries gain `joinedAt` and `rttMs`; `buildGuestList` returns them (taking the lowest RTT across a user's devices).
- New `net-ping` (ack-based RTT probe) and `net-report` (client reports its measured RTT, throttled to once per 5 s, clamped 0–10000).
- `stage-join-approve` also accepts a user whose hand is raised, so one tap promotes them directly through the existing `stageQueue.promote` (capacity and in-room checks unchanged). Hand and request are both cleared, and `hand-lower` is broadcast.
- New `stage-bring-on` alias for the same path (host, cohost or owner only).

**Frontend:** the hand queue gets **BRING ON** (one tap, direct promote) next to INVITE; queue rows and the participant list show ping and "joined 3m ago"; the room header gets a **Share link** button (native share sheet, or copy to clipboard).

### Phase 2: versioned room state, presence, multi-device views
**Backend (in-memory, no SQL):**
- `room.state = { v, chyron, ticker, goal, poll, stageOrder, layout, pinned }`.
- `state:get` → full snapshot. `state:patch { key, value, baseV }` → ack `{ ok, v }`, or `{ ok:false, v, state }` on a conflict or a refused patch (the client rolls back).
- `state:changed { key, value, v, by }` is broadcast. Existing events stay as-is and write through to `room.state`, so nothing breaks.
- Presence roster: `room.presence` becomes socketId → `{ userId, name, device: 'phone'|'tablet'|'desktop'|'tv', view: 'participant'|'stage'|'control', activity, lastSeen }`. `presence:update` (throttled) and `presence:roster` drive "X is editing…" badges.
**SQLite table** (only new persistent table in this phase), for TVs that can't sign in:
```sql
CREATE TABLE IF NOT EXISTS display_pairings (
  code        TEXT PRIMARY KEY,      -- 6 digits, single use
  room_id     TEXT NOT NULL,
  user_id     TEXT NOT NULL,         -- host who created it
  view        TEXT NOT NULL DEFAULT 'stage',
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,      -- created_at + 600
  claimed_at  INTEGER
);
```
**Frontend:**
- `?view=stage`: full-bleed responsive CSS Grid board, no controls, auto-hides the cursor. For TVs and desktops.
- `?view=control`: phone remote with stage queue, mute, chyron, polls and layout, and no video decode.
- Default `participant` view as today.
- A `useRoomState` hook applies patches optimistically and rolls back on a refused ack.
- Remote cursors only where there's a shared surface (the stage board's layout editor and the watch-party board). Cursors over live video would just be noise.

**Shipped (Phase 2):**
- `server/lib/roomState.js`: per-key versions. Two devices editing different keys never conflict; a stale edit of the same key gets `conflict` plus the current value. Keys: chyron, ticker, brb, goal, layout, pinned, stageLocked. Legacy events write through (`stateTouch`), and successful patches re-emit the legacy event.
- `server/lib/presenceRoster.js`: one row per user with their devices, plus `activity` / `activityDevice`, so the studio can say "Your phone is editing the lower third…". Plain audience members are left out of the broadcast roster.
- `server/lib/displayPairing.js`: the `display_pairings` table above. 6-digit single-use codes, 10-minute expiry, at most 3 active codes per host. Claims are limited to 10 per IP per 10 minutes, with X-Real-IP trusted only from nginx on loopback.
- `stage:queue-get`: hands and requests snapshot for a host device that connects late.
- Frontend:
  - `roomSync.js`: `useRoomState` (optimistic, rolls back on refusal) and `usePresence`.
  - `ControlPanel.jsx` (`?view=control`).
  - `PairScreen.jsx` (`?pair`).
  - `?view=stage`: LiveRoomPage's stage section full-screen; cursor auto-hide; wake lock; age gate kept.
  - `PresenceBar.jsx`, and the 📺 SCREENS sheet.
  - Theater mode now shows the real stage instead of a placeholder.
- Remote cursors: deferred. There's no shared editing surface yet (no layout editor or whiteboard) for them to be useful on.

### Phase 3: Guest Destinations (co-streaming)
- **Program feed:** the host's browser already renders every panelist. It composites the stage grid to a canvas (`captureStream(30)`) and mixes all audio with WebAudio into one "program" producer flagged `appData.program`. The bridge uses that producer instead of the host's camera. That avoids a server-side composite, which a 2-vCPU VPS can't afford per room.
- **Per-guest fanouts:** `rtmp.startFanout` is keyed by `roomId:guestId`, all reading the same `live/<roomId>` ingest. Guests pick destinations saved in Vault Pro (`vault.getDecryptedKey`); keys never reach the client.
- **SQLite:**
```sql
CREATE TABLE IF NOT EXISTS fanout_sessions (
  id          TEXT PRIMARY KEY,
  room_id     TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  dest_label  TEXT NOT NULL,         -- platform name only, never the key
  status      TEXT NOT NULL,         -- starting|live|restarting|ended|failed
  restarts    INTEGER NOT NULL DEFAULT 0,
  last_error  TEXT,
  started_at  INTEGER NOT NULL,
  ended_at    INTEGER
);
CREATE INDEX IF NOT EXISTS idx_fanout_sessions_room ON fanout_sessions(room_id, started_at);
```
- **Caps:** 3 destinations per guest and 12 per room (each is an FFmpeg `-c copy` process, roughly 1–2% CPU). Fanouts stop when the guest leaves the stage or the room ends.

### Phase 4: ingest hardening
- MediaMTX `authMethod: http` → `/api/rtmp/authorize`, accepting MediaMTX's `{ action, path, query, ip }` body. Publish needs a valid key; read is allowed. The local bridge (127.0.0.1) is allowed.
- Hooks send the callback secret. Remove the committed "always allowed" key.
- Check that the HLS directory layout matches what `/api/stream-status` and clip rendering read.

## 4. Base44 app (`src/`)
The iOS/Android WebView notes (delete account, pull-to-refresh, native selects, optimistic tips/follows, 44px tap targets, contrast floor) target `src/` components (TierEditor, LivePoll, Layout.jsx). That's a separate track; it doesn't affect this plan.

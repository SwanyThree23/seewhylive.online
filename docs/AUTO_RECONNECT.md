# Auto-reconnect

When someone on stage loses their connection for a moment (Wi-Fi blip, phone switching networks, laptop lid), the room keeps their place instead of treating it as leaving.

## What happens

1. The server sees an **abrupt** disconnect (`transport close`, `transport error`, `ping timeout`, `parse error`) of the person's **last** device in the room.
2. Their seat is **held** for `RECONNECT_GRACE_MS` (default 30 s). Everyone else sees their tile with **⟳ RECONNECTING…** and the roster lists them as `reconnecting: true` with `reconnectUntil`.
3. The room is not torn down while a seat is held, even if nobody else is connected (for example, a solo host whose network drops).
4. Socket.IO reconnects by itself. The client re-joins with its **current** role (a promoted guest comes back as a guest, not as a viewer), republishes its camera and mic, and the hold is released: no re-approval, no "left / joined" noise.
5. If they are not back in time, the seat is released and the room is cleaned up as usual if it is now empty. If they come back later they rejoin like anyone else.

Leaving on purpose (Leave room, closing the tab cleanly, being kicked or removed from stage) is never held. Kick and stage-remove also drop an existing hold, and ending the broadcast clears all holds.

## Client fixes that make it work

- `publishStream` produces with `stopTracks: false`. Closing a producer (reconnect, republish, cleanup) used to stop the camera/mic tracks the component still owned, so the republished video was "track ended". Components that own a stream stop it themselves.
- `join-room` on reconnect uses the current role and username, not the values captured at mount.

## Config

| Variable | Default | Meaning |
| --- | --- | --- |
| `RECONNECT_GRACE_MS` | `30000` | How long a seat is held after an abrupt drop |

## Server restarts and deploys

A restart (deploy, `pm2 reload`, crash-free shutdown) used to forget every live room: the host had to go live again, guests lost their seat on a locked stage, co-hosts lost their powers and a private room forgot who was admitted. Now (`server/lib/roomSnapshot.js`):

1. On `SIGTERM`, before anything is torn down, the server writes `server/data/rooms-snapshot.json` (mode 600) for every room that is live or has someone on stage: host, live since, title, stage lock, panel mode, co-hosts, stage approvals, who was on stage, and room settings (private + invite link + admitted people, paywall, subscriber-only, followers-only, audio-only, slow mode, pinned message, goal, chyron, overlay, ticker, guardian rules, session totals).
2. On start, before accepting connections, it reads the file once and deletes it. A snapshot older than 3 minutes is ignored, so a server that was down for a while starts clean.
3. Each room is rebuilt and everyone who was on stage gets a held seat for 90 s (longer than the usual 30 s). Browsers reconnect by themselves, rejoin with their role and republish their camera: no re-approval.
4. The host's browser gets `live-restored` and sends GO LIVE again with its current destinations, which restarts the program feed and restreams. The server treats it as already live: no second "live now" post, webhook or hype.
5. OBS streams MediaMTX is still receiving are no longer marked ended at start-up.

Not carried over: polls, votes, timers, chat reactions (they restart), and anything already in the database (payments, chat history). Stream keys, destination URLs and tokens are never written.

| Variable | Default | Meaning |
| --- | --- | --- |
| `ROOM_RESTORE_MAX_AGE_MS` | `180000` | Ignore a snapshot older than this |
| `ROOM_RESTORE_GRACE_MS` | `90000` | Seat hold for people who were on stage |
| `ROOM_SNAPSHOT_FILE` | `server/data/rooms-snapshot.json` | Where it is written |

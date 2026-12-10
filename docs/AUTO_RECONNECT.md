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

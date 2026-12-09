# WHIP ingest and WHEP playback

SeeWhy LIVE accepts WebRTC video from OBS (WHIP, RFC 9725) and lets any
WebRTC player watch a room (WHEP). Both terminate on the room's mediasoup
router, so there is no transcoding and latency stays under a second.

Code: `server/lib/whip.js` (sessions, routes), `server/lib/whipSdp.js`
(SDP offer/answer), wiring in `server/index.js`, UI in
`frontend/src/components/ObsWhipCard.jsx` (Co-stream sheet, host only).

## Publishing from OBS (WHIP)

1. Open your room in SeeWhy as host (it must exist: the room is created when
   the host first joins it).
2. Open **Co-stream → OBS & outside players** and press **Copy server**.
3. In OBS 30+: **Settings → Stream → Service: WHIP**. Paste the server URL.
4. Press **Copy token** in SeeWhy and paste it into **Bearer Token**. This is
   your ingest key: anyone with it can publish into your rooms. Rotate it on the
   Ingest page if it leaks.
5. **Settings → Output**: H.264 (x264 or NVENC, profile baseline, main or high)
   or VP8, keyframe interval 1–2 s, no B-frames; audio Opus (OBS picks it for
   WHIP automatically).
6. Start streaming. The OBS feed appears on the stage as its own tile,
   labelled "<host> · OBS". The host can remove it with the normal kick button.

If no host camera is on stage when you go live, the OBS feed is what goes out
to RTMP destinations and HLS.

| Response | Meaning |
|---|---|
| 201 + `Location` | Connected. OBS DELETEs the Location when you stop. |
| 400 | Offer we can't use (no audio/video, unsupported codec, no fingerprint). |
| 401 | Missing or unknown ingest key. |
| 403 | The key belongs to someone who isn't this room's host. |
| 404 | No such room. Open it in SeeWhy first. |
| 405 | PATCH (trickle ICE / ICE restart): not supported, OBS falls back. |
| 415 | Content-Type isn't `application/sdp`. |
| 503 | `WHIP_MAX_PER_ROOM` (or, for WHEP, `WHEP_MAX_PER_ROOM` / `WHEP_MAX_TOTAL`) reached. |

## Watching with WHEP

`POST /api/whep/<roomId>` with an SDP offer (recvonly audio and video).
It works for public rooms with no token. Private, subscriber-only or paid
rooms need the host's ingest key as the Bearer token. The player receives
the same feed as the bridge (the host camera, or program output if the host
is mixing, or the OBS feed).

CORS is open (`*`) on `/api/whip/*` and `/api/whep/*` only, and exposes
`Location`, `ETag` and `Link`, so browser players on other sites work.

## Limits

- **No simulcast or SVC on WHIP.** Send a single bitrate.
- **No trickle ICE / ICE restart.** The server is ICE-lite with all candidates
  in the answer, so PATCH answers 405.
- **WHEP doesn't follow source changes.** If the host switches from camera to
  OBS, the session ends with reason `source-ended`; players reconnect.
- **No RTX on WHEP.** Each player gets its payload types mapped from its own
  offer. Retransmission isn't negotiated, so loss shows as brief artifacts;
  PLI/keyframe requests still work.
- Each WHEP viewer is a server WebRTC connection. Use HLS (`/hls/...`) for
  large audiences; `WHEP_MAX_PER_ROOM` and `WHEP_MAX_TOTAL` cap the cost.
- A transport that doesn't finish ICE/DTLS within 30 s is closed; one that
  disconnects is closed after a 20 s grace.

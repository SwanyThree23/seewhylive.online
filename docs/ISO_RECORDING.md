# Per-guest (ISO) recording

The host can record everyone on air as **separate files**, one per person,
for editing afterwards. Open **Co-stream → Record each guest** and press
**⏺ RECORD**.

## How it works

- For each on-air participant (people on stage and OBS/WHIP feeds) the
  server consumes their camera and mic from mediasoup over a PlainTransport.
  It runs one FFmpeg process per person that **copies** the media (no
  re-encode, original quality) into Matroska chunks of
  `ISO_SEGMENT_SECONDS` (default 300 s = 5 minutes).
- Each chunk is uploaded as soon as it closes, so a server crash loses at
  most the chunk in progress. Chunks a crash or restart left on disk are
  uploaded about 10 s after the next start.
- A guest who re-publishes (switches camera, rejoins) starts a new
  **take**: `take2-0000.mkv`, … Moving a guest backstage stops their
  recording; putting them on air starts a new take. Backstage guests are not
  recorded. Screen shares are not recorded (camera and mic only).
- Everyone in the room sees **⏺ REC** while recording runs, including people
  who join later.

Layout (disk and storage):

```
<roomId>/<sessionId>/<guestId>/take<N>-<NNNN>.mkv
```

Chunks of one take play back to back. To join them:
`ffmpeg -f concat -safe 0 -i list.txt -c copy out.mkv`.

## Storage

| Setting | Effect |
|---|---|
| `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` set | Chunks go to the private Supabase Storage bucket `ISO_RECORDINGS_BUCKET` (default `recordings`, created on first use). The local copy is deleted after upload unless `ISO_KEEP_LOCAL=1`. Downloads are 10-minute signed URLs. |
| `ISO_STORAGE=local`, or Supabase not configured | Chunks stay in `ISO_RECORDINGS_DIR` (default `iso-recordings/` next to the SQLite DB) and are served by the app. |

Uploads retry three times (2 s, 8 s, 30 s). A chunk that still fails stays
on disk, shows as failed in the host card, and can be downloaded from there.

## Access

- Only the room's host can list recordings (`GET /api/recordings/iso/:roomId`).
- Host and co-hosts can start/stop (`iso-record-start` / `iso-record-stop`).
- Download links carry an HMAC (signed with `JWT_SECRET`) that expires after one hour.

## Limits

- Video resolution follows the guest's best simulcast layer. While a
  guest's connection is still ramping up (the first seconds after they
  join), a take can start at a lower layer and switch up mid-file. Players
  like VLC and mpv handle this; some editors prefer you re-encode.
- Disk: about 1 GB per guest-hour at 2 Mbps. Chunks are deleted locally once uploaded.
- Each recorded person costs one FFmpeg process (copy only: little CPU) and
  two UDP port pairs in 50000–59999.

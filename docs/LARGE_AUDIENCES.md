# Large audiences

Every viewer used to get a direct WebRTC connection to the media server. A room's media runs on one CPU core, so a big crowd could overload it and make the show stutter for everyone, including the people on camera.

Past **`AUDIENCE_RTC_MAX`** direct viewers in a room (default **250**), new viewers watch the room's **HLS feed** instead: the same program feed the restreams use, a few seconds behind the stage. Chat, gifts, polls and raising a hand work as usual. Someone brought on camera switches to WebRTC like anyone else. (`server/lib/audienceMode.js`, `frontend/src/components/HlsStage.jsx`.)

## Safety rails

- **Only when the feed is really there.** A viewer is sent to HLS only if the room's playlist was written in the last 15 s. Otherwise they connect directly, as before.
- **Falls back by itself.** If HLS doesn't start playing within 15 s (or errors out), the browser tells the server (`audience-fallback`) and connects directly.
- **Gated rooms stay gated.** Private, paid, subscriber-only and followers-only rooms never use the CDN. They use the server's own `/hls/`, which checks the viewer's sign-in (nginx `auth_request` → `/api/hls/authorize`). The player always sends the sign-in to `/hls/`, so it keeps playing if a room turns private mid-show, and it never sends it to a CDN.
- **Enforced on the server.** An HLS viewer can't open a media-server connection (`create-transport` → `watching_hls`).

## Settings (server `.env`)

| Variable | Default | Meaning |
| --- | --- | --- |
| `AUDIENCE_RTC_MAX` | `250` | Direct viewers per room before new viewers go to HLS. `0` turns it off. Tune it with the load test. |
| `HLS_CDN_BASE` | (none) | `https://…` base URL of a pull CDN in front of the site. Public rooms' HLS is then loaded from `HLS_CDN_BASE + /hls/live/<room>/index.m3u8`. |

## Turning on a CDN

1. Create a pull zone at any CDN that can pull from an origin (for example Bunny, Cloudflare, Fastly or CloudFront). Set the origin to `https://seewhylive.online`, tell it to respect the origin's cache headers, and allow CORS (`Access-Control-Allow-Origin: *` is already sent).
2. **Apply the nginx change** in `nginx/nginx.conf` (the `$hls_cache_control` map and `auth_request_set $hls_public …` in `location /hls/`). Deploys don't update nginx. On the server: copy the file to `/etc/nginx/nginx.conf`, then `nginx -t && systemctl reload nginx`. Public rooms then send `Cache-Control: public, max-age=1` for playlists and `max-age=60` for segments. Gated rooms send `private, no-store`, and the CDN can't fetch them anyway (403 without a sign-in).
3. Set `HLS_CDN_BASE=https://<your-pull-zone-host>` in the server `.env` and reload the app (`pm2 reload seewhy-server --update-env`).

Without step 2 the CDN still works, but it can't cache anything, so every request still reaches the server.

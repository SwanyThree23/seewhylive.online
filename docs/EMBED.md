# Embeddable player

Anyone can watch a SeeWhy room on another site, or straight from a link, without the app:

```html
<iframe src="https://seewhylive.online/embed/<roomId>?t=<token>"
        width="640" height="360" frameborder="0"
        allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>
```

The host gets this snippet in the **Embed** tab. Public rooms need no `t=`.
**Private, paid and subscribers-only rooms play only with a signed watch link.**

## Watch links (audience tokens)

A host makes a link in **Embed → Signed watch link**, or through the API:

```
POST /api/embed/token     Authorization: Bearer <host JWT>
{ "roomId": "<roomId>", "hours": 24, "origin": "https://mysite.com" }
→ { token, expiresAt, origin, embedPath, embedUrl }

POST /api/embed/revoke    Authorization: Bearer <host JWT>
{ "roomId": "<roomId>" }   → every link made for the room so far stops working
```

- `hours`: 1 to 720 (30 days); the default is 24.
- `origin` (optional): only pages on that site may frame the player. The
  server sends `Content-Security-Policy: frame-ancestors <origin>`, and the
  player only takes commands from, and posts events to, that origin.
  Without `origin`, any site may frame it.
- A token is `base64url(JSON{r, iat, exp, o?}).base64url(HMAC-SHA256)`, keyed
  from `EMBED_TOKEN_SECRET` (falling back to `JWT_SECRET`). It names one room.
  Revocation is a per-room "not before" stored in SQLite (`embed_revocations`).
- Anyone holding the link can watch until it expires. Treat it like an unlisted
  video link, and revoke it if it spreads further than intended.

One token works everywhere the room plays:

| Path | How the token travels |
|---|---|
| `/embed/<roomId>` page | `?t=` |
| `GET /api/embed/info/<roomId>` | `X-Embed-Token` header (or `?t=`) |
| WHEP `POST /api/whep/<roomId>` | `Authorization: Bearer <token>` |
| HLS `/hls/live/<roomId>/…` | `X-Embed-Token` header (hls.js), or `?t=` on the playlist |
| RTMP read `rtmp://host/live/<roomId>?t=<token>` | query string |

## Player options

| Query | Effect |
|---|---|
| `t=<token>` | watch link (see above) |
| `latency=low` | WebRTC (WHEP, ~0.5 s); falls back to HLS if WebRTC can't connect within 8 s |
| `autoplay=0` | show a Watch button instead of starting on load |
| `muted=0` | try to start with sound (browsers usually refuse; the player then starts muted with "Tap to unmute") |
| `controls=0` | hide the video controls |

HLS (the default) has 6-10 s of delay and scales best. While offline the
player polls every 15 s and starts by itself when the host goes live. After a
drop it reconnects with backoff (1.5 s, 3 s, … up to 15 s).

## postMessage API

The player posts events to the parent page:

```js
window.addEventListener('message', function (e) {
  if (e.origin !== 'https://seewhylive.online' || !e.data || e.data.source !== 'seewhy-embed') return;
  // e.data = { source: 'seewhy-embed', event, roomId, data }
});
```

| event | data |
|---|---|
| `ready` | state snapshot (sent once, after the first room check) |
| `live` | `{ mode: 'whep' \| 'hls' }`: playback started |
| `offline` | the host is not live |
| `play` / `pause` | |
| `volume` | `{ volume, muted }` |
| `error` | `{ message, reason? }`; `reason: 'gated'` (needs a link) or `'token'` (expired/revoked) |
| `state` | reply to `getState`: `{ state, mode, paused, muted, volume, title, id }` |

Commands go the other way:

```js
iframe.contentWindow.postMessage({ target: 'seewhy-embed', command: 'unmute' }, 'https://seewhylive.online');
```

`play`, `pause`, `mute`, `unmute`, `setVolume` (`value` 0 to 1), and
`getState` (optional `id`, echoed back). With an origin-bound token, the player
ignores commands from any other origin.

## How gating works

- **WHEP**: `authorizeWatch` in `server/index.js` lets gated rooms through only
  with a valid token (or the host's own ingest key).
- **HLS**: nginx `auth_request` sends every `/hls/` request to
  `GET /api/hls/authorize`. Public rooms pass. Gated rooms pass with a valid
  token, or the JWT of a signed-in user who is in the room or hosts it (the
  in-app players send it). nginx caches decisions for 5 s, keyed on room plus
  token. Requests that carry `Authorization` are never cached, so no JWTs end
  up in the cache.
- **MediaMTX**: its own HLS server now listens on `127.0.0.1:8888` only, and
  `read`/`playback` go through `/api/rtmp/authorize`. Loopback readers are
  always allowed. Remote RTMP players of a gated room need `?t=<token>`.
- **`/embed/<roomId>`** is served by the backend: no `X-Frame-Options`, and its
  own CSP (`script-src 'self'`, `frame-ancestors` as above). The nginx
  `location /embed/` declares its own `add_header` lines so that the
  server-wide `X-Frame-Options SAMEORIGIN` is not inherited.

### Deploying

1. `nginx/nginx.conf` adds a `proxy_cache_path` under `/var/cache/nginx/hls_auth`.
   `deploy.sh` creates it; by hand, run `mkdir -p /var/cache/nginx/hls_auth` first
   (`nginx -t` fails if its parent is missing). Then run
   `nginx -t && systemctl reload nginx`.
2. Reload MediaMTX with the new `deploy/mediamtx.yml`. Port 8888 was never in
   ufw, but it is now bound to loopback as well.
3. Optionally set `EMBED_TOKEN_SECRET`.

The player is a separate Vite entry (`frontend/embed.html`,
`frontend/src/embed/`) of about 6 KB. hls.js loads only when HLS is used.

# Replays and recordings in cloud storage

Replays and room recordings (⏺ REC) used to stay on the server's disk forever, and every download streamed through the server. With a bucket set up, they go to S3-compatible storage instead (`server/lib/objectStore.js`, `server/lib/replayShop.js`):

- **Finished recordings are uploaded.** When a recording is ready, the MP4 and its 60-second preview are uploaded, and the server's copy is removed.
- **Downloads come straight from the bucket.** The site still checks who may download (the host's signed link, or a paid Stripe session with its 5-download limit). Then it redirects to a bucket link signed for 10 minutes, so the file itself never passes through the server.
- **Nothing is lost if the bucket is down.** The file stays on disk and is still served from there. A background sweep every 10 minutes (and 30 s after start-up) retries, and also moves recordings made before the bucket was set up.
- **Deleting removes it from the bucket too.**
- **Off by default.** Without the settings below, everything stays on disk as before.

## Settings (server `.env`)

| Variable | Example | Notes |
| --- | --- | --- |
| `S3_BUCKET` | `seewhy-replays` | Required. Keep the bucket **private** (no public access); links are signed. |
| `S3_ACCESS_KEY_ID` | | Required. A key that can only read/write/delete in this bucket. |
| `S3_SECRET_ACCESS_KEY` | | Required. Never logged or returned. |
| `S3_ENDPOINT` | `https://<account>.r2.cloudflarestorage.com` | For non-AWS providers. Leave out for AWS S3. |
| `S3_REGION` | `auto` (R2), `us-east-1`, … | Default `us-east-1`. |
| `S3_PREFIX` | `seewhy/` | Default `seewhy/`. |

Works with AWS S3, Cloudflare R2 (no download fees), Backblaze B2, Wasabi, DigitalOcean Spaces and MinIO. After setting them: `pm2 reload seewhy-server --update-env`. Older recordings move over within a few minutes.

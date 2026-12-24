# Broadcast preflight

One command checks everything that in-app Go Live, OBS ingest, platform fanout and guest co-streaming depend on, on the machine where it runs.

```bash
cd /opt/seewhy/server
npm run preflight                      # full check, including a live media round trip
npm run preflight -- --no-publish      # skip the media test
npm run preflight -- --json            # machine-readable output; exit code 0 = ready
```

It ends with **READY** or **NOT READY**, and every warning or failure comes with a one-line fix.

| Area | What it checks |
|---|---|
| Environment | `NODE_ENV`, `JWT_SECRET`, `RTMP_CALLBACK_SECRET`, `VAULT_SECRET` (64 hex), a public `MEDIASOUP_ANNOUNCED_IP`, `SUPABASE_DB_URL`, `RTMP_PUBLIC_HOST`, and that `COSTREAM_ALLOW_HOSTS` is absent in production. Values are never printed. |
| FFmpeg | It is installed, with `libx264`, `aac`, `rtmp` and `rtmps`/TLS (Facebook and Kick need rtmps). `ffprobe` is present. |
| MediaMTX | Version ≥ 1.8 (needed for `authMethod: http`), and RTMP is listening on 1935. |
| Ingest auth | The backend answers; a keyless remote publish is **refused** (fails closed); the in-app bridge's loopback publish is **allowed**; a callback without the secret is refused (production). |
| Database | Postgres answers `SELECT 1`. |
| Bridge | Free UDP ports in 50000–59998 and a writable log directory. It reminds you to open inbound **UDP 40000–49999** for mediasoup in the firewall or security group. |
| Media round trip | Publishes a 720p test pattern through MediaMTX **with the real auth config**, reads it back (expects H.264 + AAC), and fetches the HLS playlist. |

### Testing a real platform once
Put the destination in the environment, not on the command line, so it stays out of shell history and `ps`:

```bash
read -rs PREFLIGHT_PUSH_URL && export PREFLIGHT_PUSH_URL   # paste rtmp(s)://…/<key>, Enter
npm run preflight -- --no-publish
unset PREFLIGHT_PUSH_URL
```

This sends a 10-second test pattern to the destination; check that the platform's dashboard shows it. The key is printed as `<key>`.

### Set up automatically on deploy
`scripts/ingest-setup.sh` runs on every deploy: it keeps or creates `RTMP_CALLBACK_SECRET` in `server/.env` and, when MediaMTX runs as the systemd unit `mediamtx`, writes a drop-in with `MTX_AUTHHTTPADDRESS` and `RTMP_CALLBACK_SECRET`, restarting MediaMTX only when that drop-in changes. `/api/health` shows the result as `ingestSetup` (`ok`, `unmanaged`, `not-installed`, `not-root`, `restart-failed`, ...). With `unmanaged`, set the two variables in MediaMTX's environment yourself.

### Common failures
- **Loopback publish → read fails, with "authentication failed" in the MediaMTX log.** MediaMTX's environment is missing `MTX_AUTHHTTPADDRESS=http://127.0.0.1:3001/api/rtmp/authorize?secret=<RTMP_CALLBACK_SECRET>`, or the secret doesn't match `server/.env`.
- **"In-app bridge publish allowed" fails.** The running server loaded a different secret. Restart it after editing `.env` (`pm2 restart seewhy-server --update-env`).
- **libx264 missing.** Install the distribution's full `ffmpeg` package.

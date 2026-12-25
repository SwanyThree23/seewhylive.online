# Error tracking and the status page

Both run on our own server: no third-party account and no extra cost.

## Error tracking (`server/lib/errorTracker.js`)

**What is caught:**
- **Server:** crashes, unhandled promise rejections, and every request that fails with a 5xx error.
- **Browsers:** script errors, unhandled promise rejections, and React screen crashes (`frontend/src/errorReporter.js`, `ErrorBoundary`). These are sent to `POST /api/errors`.

**How errors are grouped:** the same message and the same top of the stack count as one error. Ids and numbers inside the message don't split a group. Each error keeps a count, first and last seen, the release (commit), the page path, and a sample stack.

**Privacy:** text is scrubbed **before** it is saved.
- Removed: API keys, tokens, JWTs, passwords, emails, long numbers, and query strings.
- Streaming addresses (`rtmp://…`) keep the host only, because the stream key lives in the path.
- No user id and no IP address is stored, only "signed in: yes or no".
- A browser error page path is stored without its query string or hash.

**Limits:**
- **Browsers:** at most 8 reports per page load, and at most 10 per minute per IP. Noise such as browser extensions and cancelled loads is skipped.
- **Server:** at most 20 writes per error per minute, and 2,000 errors kept.

**Admin view:** **Admin → Errors**. Tap an error to see its details, then mark it fixed. If a fixed error happens again, it reopens.

**Alerts (optional):** set `ERROR_ALERT_WEBHOOK` to a Discord or Slack incoming-webhook URL in the server `.env`. It posts one short, scrubbed line when an error is new or comes back, at most once a minute.

**Also changed:** a 5xx response no longer sends the internal error message to the browser. It now says "Something went wrong on our side. Try again."

## Status page: `/status` (`server/lib/statusMonitor.js`)

- **Public page** at `https://<your site>/status` (on the main domain it opens `/status.html`, because nginx sends unknown paths to the app). The data comes from `GET /api/status`, which is cacheable and cross-origin readable.
- **What is checked, every minute:**

  | Part | Working means |
  |---|---|
  | Website & live rooms | the server is answering |
  | Accounts & data | the database answers; also Postgres, if configured |
  | Video & audio | the media workers are running |
  | OBS / encoder streaming | MediaMTX answers; shown only where OBS ingest is set up |

- **Uptime:** 24 hours and 90 days, plus a bar per day.
  - A minute with no check at all counts as down, so time when the server was off shows up.
  - Days before monitoring began show as "No data".
- **Incidents:** post them from **Admin → Status page**. Each has a title, "Some trouble" or "Down", the parts affected, and updates ("Cause found", "Fix out, watching", "Resolved"). They show on the page until resolved, and for 14 days after.
- **Nothing private:** no people counts, hostnames or error text.

**One limit:** `/status` is served by the same server. If the whole server is off, the page can't load either. Pair it with an outside uptime monitor that checks `https://api.<your site>/api/health`. That monitor is still on the to-do list.

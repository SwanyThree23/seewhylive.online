# Load test

`loadtest/sockets.js` simulates rooms, each with a host who goes live and signed-in viewers who join and chat. It reports what users feel:
- connect and join times
- chat delivery time, and whether every viewer got every message
- `/api/health` response time under load
- drops
- on the same machine, the server's CPU and memory

It refuses to run against the production site.

```
cd loadtest && npm install
LT_URL=https://staging.example LT_JWT_SECRET=<staging JWT_SECRET> node sockets.js --rooms 10 --viewers 100 --chat 2 --secs 60
#   --rooms N  --viewers per room  --chat msgs/s per room  --secs steady time  --ramp new connections/s
#   LT_SERVER_PID=<pid>  (same machine only) adds server CPU and memory
```

## Results (25 Dec 2026)

**Setup:** one 4-core machine running both the server and the load generator. The generator itself used up to 70% of one core, so a dedicated server does better than this.

Latencies are 50th / 95th / 99th percentile, in ms. "Health" is `/api/health` response time.

| Run | Connections | Join | Chat delivery | Delivered | Health | Drops | Server CPU avg / max | Memory |
|---|---|---|---|---|---|---|---|---|
| 10 rooms × 100, 2 msg/s each | 1,010 | 3 / 5 / 7 | 12 / 24 / 28 | 100% | 3 / 26 / 39 | 0 | 17% / 58% | 207 MB |
| 20 rooms × 150, 2 msg/s each | 3,020 | 3 / 18 / 35 | 18 / 46 / 60 | 100% | 3 / 26 / 104 | 0 | 37% / 99% | 1.16 GB |
| 1 room × 2,000, 5 msg/s, **before the fix** | 2,001 | 458 / **5,208** / 6,857 | 21 / 41 / 46 | 100% | 3 / 6 / 30 | 0 | 69% / 131% | 1.31 GB |
| 1 room × 2,000, 5 msg/s, **after the fix** | 2,001 | 2 / **3** / 6 | 21 / 40 / 45 | 100% | 3 / 5 / 60 | 0 | 27% / 58% | 259 MB |
| 1 room × 5,000, 3 msg/s, after the fix | 5,001 | 2 / 4 / 8 | 41 / 80 / 97 | 100% | 69 / 103 / 116 | 0 | 41% / 68% | 997 MB |

### What the fix changed

Each join sent three things to everyone in the room, so a big room's cost grew with the square of its size:
- **The full presence list** (every person in the room), up to 4 times a second. Only the host's presence bar shows it. It now goes to the host, co-hosts and admins; viewers can still ask for it.
- **The cast list.** A viewer joining or leaving doesn't change it. Now the newcomer alone gets it, and on leave it's re-sent only if it changed.
- **The viewer count, and a "joined" line for the bot log.** The count is now combined into one update per room per second. The bot-log line goes to the crew only.

## Not covered here

- **Video (WebRTC).** Each direct viewer costs the media server about one forwarded stream. That's why viewers past `AUDIENCE_RTC_MAX` (default 250) move to HLS and the CDN (docs/LARGE_AUDIENCES.md). Measure media capacity on the staging server itself with real cameras: this machine can't run hundreds of browsers.
- **Postgres-backed paths** (sign-in, follows, payments) under load. They need a staging database.

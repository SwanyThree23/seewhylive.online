# Channel lending (show channels)

The host, co-hosts and room/panel admins of a co-stream room or panel can each **lend their own channels** (YouTube, Twitch, TikTok, Facebook, Kick, Rumble, custom RTMP) to the show. While the show is live, it goes out on all of them at once, even if the person who lent a channel leaves the room. Viewers and stage guests can't lend. (Guests on stage can still co-stream to their own channels from 📡 as before.)

**Nobody sees anybody else's keys, servers or accounts.**

- **The key stays in its owner's encrypted vault.** It's pasted once, or the owner's saved key is used. A loan records only who lent which platform to which room: no key, no server address (`server/lib/channelLend.js`).
- **The server reads the key itself** from the lender's vault, only when it starts sending, and pushes the room's program feed there (`lib/guestFanout.js`). FFmpeg errors are scrubbed of the key, as before.
- **What the rest of the crew sees:** "Cora's YouTube 🔒 · ON AIR", and a **Remove** button that takes it off this show. Never the key, never the ingest server, never the lender's user id.
- **What the lender sees:** only their own loans, with **Take back**, in the room (📡 → Show channels) or from anywhere (`GET /api/channel-loans/mine`, `DELETE /api/channel-loans/:id`).
- **Taking back or removing stops it at once.** Deleting the saved key ends every loan of that key, in every room.

## Limits

- A loan lasts **one show**: it ends when the broadcast ends, or after 12 hours at the latest.
- Each lender can lend up to 3 channels to a show; a show can have up to 8 lent channels, within the existing 12 co-streams per room.
- If the host turns co-streaming off, nothing new is lent or sent.
- If a channel refuses the stream (wrong key, live not enabled), the loan shows **NOT SENDING** and stops retrying.
- Account deletion removes the person's loans.

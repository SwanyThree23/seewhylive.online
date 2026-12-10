# Unified chat & OBS overlays

The room's chat can also show messages from the other places a host streams to,
each tagged with where it came from, and the room's chat, pinned message and
alerts can be shown in OBS as browser sources.

Host setup: **Embed** tab → **Unified chat & OBS overlays**.

## Sources

| Source | How | Needs |
|---|---|---|
| Twitch | Anonymous read-only IRC over WebSocket (`irc-ws.chat.twitch.tv`) | Nothing. Type `twitch.tv/name`. |
| YouTube | Polls `liveChat/messages` for the live video's chat | `YOUTUBE_API_KEY` on the server |
| Anything else (Kick, TikTok, Facebook, …) | A relay POSTs messages to the room | A relay token |

Bridges start when the host saves them and again whenever the host joins the
room; they stop when the broadcast ends or the room empties. Messages from
outside:

* go through the host's banned-word filter,
* are translated like room chat,
* are saved in chat history with `source` set,
* show a coloured source chip in the room and in overlays,
* are de-duplicated and capped at 40 per room per 5 s (the rest are dropped
  and counted on the host card).

Tips, subs and raids from Twitch (bits, sub notices, raids) and YouTube (Super
Chat/Sticker, new members) show as highlighted cards and as overlay alerts.
**They are display-only: no money moves through SeeWhy LIVE for them.**

## Relay ingest

```
POST /api/chat-bridge/<roomId>/ingest
Authorization: Bearer <relay token>
Content-Type: application/json

{ "source": "kick", "username": "name", "message": "hi", "id": "optional-unique-id" }
```

* An array of up to 20 events per request is accepted.
* Optional fields: `event` (`chat` `tip` `sub` `raid` `follow`), `amount`, `currency`, `color`.
* Social Stream Ninja's webhook shape (`type`, `chatname`, `chatmessage`, `hasDonation`) works as is; HTML is stripped.
* 409 if the room is not live, 401 for a bad or revoked token. Rate limit 600/min per IP.

Relay tokens last up to 30 days. **Stop all relay tokens** revokes every token
minted for the room so far.

## OBS overlays

```
/overlay/<roomId>?t=<overlay token>&mode=chat|featured|alerts
```

Add as a Browser Source (transparent background is automatic). Options:

| Param | Default | Meaning |
|---|---|---|
| `mode` | `chat` | `chat`: rolling messages · `featured`: the message pinned with 📌 · `alerts`: tips/subs/raids one at a time |
| `max` | 10 | Chat lines on screen (3–30) |
| `fade` | 60 | Seconds a chat line stays; `0` keeps it |
| `fs` | 18 | Font size in px |
| `sources` | all | e.g. `twitch,youtube` to show only those |
| `sound` | on | `sound=0` mutes the alert chime |
| `kinds` | all | Alerts only: e.g. `tip,gift,sub` |
| `min` | 0 | Alerts only: skip tips/gifts under this many dollars (bits count 1¢ each) |
| `dur` | auto | Alerts only: seconds each alert stays (2–30) |
| `confetti` | on | `confetti=0` turns off the burst on $5+ tips/gifts/subs and raids |
| `tts` | off | `tts=1` reads Voice Super Chats aloud; `tts=all` reads every tip message |

The overlay reads `GET /api/overlay/<roomId>/events?t=…`, a Server-Sent Events
stream (`hello` with the last 30 messages and the pinned one, then `chat`,
`delete`, `pin`, `unpin`, `alert`, `clear`). Up to 20 overlays per room.
**Stop all overlay links** revokes the tokens and disconnects open overlays.

Overlay and relay tokens are signed with the embed secret but a different
derived key per purpose, so an embed token never works as an overlay or relay
token, and vice versa.

## Alerts from SeeWhy LIVE itself

The alerts overlay also shows what happens in the room:

| Event | Alert |
|---|---|
| Paid gift | 🎁 name, gift, amount (free gifts are skipped) |
| Super Chat / Voice Super Chat | 💸 amount and message (Voice ones can be read aloud with `tts=1`) |
| Panel tip | 💸 amount and message |
| Subscription | ⭐ tier and price |
| Follow | ➕ name |

Amounts are what the viewer paid. The creator gets 90% (10% platform fee).

**Send test alert** on the host card (`POST /api/overlay/<room>/test-alert`,
host only, one every 2 s) fires a sample tip, gift, sub, follow or raid marked
TEST, so the host can line up the OBS source before going live.

## Files

* `server/lib/chatBridge.js`: Twitch/YouTube connectors, relay parser, dedupe and flood limit
* `server/lib/overlayFeed.js`: per-room SSE fan-out with backlog
* `server/index.js`: routes, chat relay, hooks into pin/delete/end-broadcast
* `frontend/src/components/UnifiedChatCard.jsx`: host card
* `frontend/overlay.html`, `frontend/src/overlay/overlay.js`: the OBS page
* `server/test/chatBridge.test.js`

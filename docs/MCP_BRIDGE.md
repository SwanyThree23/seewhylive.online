# MCP bridge

SeeWhy LIVE serves a [Model Context Protocol](https://modelcontextprotocol.io) server at **`POST /api/mcp`**. An AI producer, such as evmux, Claude or any MCP client, can use it to read live rooms and chat and to drive on-air graphics.

- **Transport:** Streamable HTTP, stateless, with JSON responses (no SSE stream). `GET` and `DELETE` return 405.
- **Protocol versions:** 2025-06-18, 2025-03-26 and 2024-11-05, negotiated in `initialize`.
- **Code:** `server/lib/mcpBridge.js` (protocol and tools) and the wiring in `server/index.js`.

## Turn it on

```bash
# on the VPS, in /opt/seewhy/server/.env
MCP_BRIDGE_TOKEN=$(openssl rand -hex 32)
pm2 restart seewhy --update-env
```

Without a token the endpoint answers 503. Register it in your MCP client:

| Field | Value |
| --- | --- |
| URL | `https://seewhylive.online/api/mcp` |
| Header | `Authorization: Bearer <MCP_BRIDGE_TOKEN>` |

Quick check:

```bash
curl -s https://seewhylive.online/api/mcp \
  -H "Authorization: Bearer $MCP_BRIDGE_TOKEN" -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

The **MCP tab** in the app shows whether the bridge is on. It also lists the live tool catalog with per-tool call and error counts, from `GET /api/mcp/bridge-status`, which requires a signed-in user and never returns the token.

## Tools

| Tool | Kind | What it does |
| --- | --- | --- |
| `list_live_rooms` | read | Public rooms with people in them: host, title, viewers, stage, live state |
| `get_room_stats` | read | Viewers, peak, stage, chat volume, and creator earnings in cents (gifts, super chats, succeeded pay-per-view) for any room id. Also returns the current overlay and pinned message |
| `get_live_chat` | read | Recent SeeWhy chat, oldest first. `sinceTs` (ms) returns only newer messages |
| `get_unified_chat` | read | SeeWhy chat merged with Chatter-relayed outside-platform events (chat, paid tips, questions), each tagged with its `source`. If Postgres is down you still get SeeWhy chat, plus a `warning` |
| `set_show_overlay` | write | Banner, score bug and countdown. Partial updates merge into what the host set; viewers see it at once, and late joiners get it too |
| `pin_chat_message` | write | Pin a message by id, from either chat tool (`chatter:<uuid>` ids included) |
| `unpin_chat_message` | write | Clear the pinned message |

Bad input, such as an unknown room, a malformed id or a bad colour, comes back as a tool result with `isError: true`. An unknown tool is JSON-RPC error `-32602`. Internal errors are logged on the server, and the client gets no details.

## Security

- **What the token can do:** it is an operator credential. It can read any room by id, private rooms included, and change what viewers see on air. Treat it like a stream key, and set `MCP_BRIDGE_READONLY=1` if the client only needs to read.
- **Checks on each request:** the token is compared in constant time, a browser `Origin` must be in `MCP_ALLOWED_ORIGINS`, and the endpoint is rate-limited to `MCP_RATE_LIMIT_PER_MIN` (default 120).
- **Logging:** write tools are logged (`[mcp] <tool> {roomId}`). Read tools are counted but not logged.
- `list_live_rooms` never lists private rooms.

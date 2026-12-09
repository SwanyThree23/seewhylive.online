'use strict';
// MCP bridge — a stateless Model Context Protocol server over Streamable HTTP
// (JSON responses only, no SSE). One endpoint: POST /api/mcp.
//
// Lets an external producer agent (evmux, Claude, any MCP client) read live
// rooms, stats and chat, and drive on-air graphics (banner, score bug,
// countdown, pinned chat) without a browser session.
//
// Auth: `Authorization: Bearer <MCP_BRIDGE_TOKEN>`. With no token configured
// the endpoint answers 503 — the bridge is off by default. The token is an
// operator credential: it can act on any public or private room. Set
// MCP_BRIDGE_READONLY=1 to expose only the read tools.
//
// The module is pure: index.js injects room/DB/socket access through `deps`,
// so the protocol and tool logic are unit-tested without a server.

var crypto = require('crypto');

var SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
var LATEST_VERSION = SUPPORTED_VERSIONS[0];
var SERVER_INFO = { name: 'seewhy-live', title: 'SeeWhy LIVE', version: '1.0.0' };
var INSTRUCTIONS =
  'SeeWhy LIVE production bridge. Start with list_live_rooms to get room ids, ' +
  'then get_room_stats / get_live_chat to read a room. Write tools ' +
  '(set_show_overlay, pin_chat_message, unpin_chat_message) change what ' +
  'viewers see on air immediately — confirm intent before calling them.';

var ROOM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
var COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

// ── JSON-RPC helpers ────────────────────────────────────────────────────────
var ERR = { PARSE: -32700, INVALID_REQUEST: -32600, METHOD_NOT_FOUND: -32601, INVALID_PARAMS: -32602, INTERNAL: -32603 };

function rpcError(id, code, message, data) {
  var e = { code: code, message: message };
  if (data !== undefined) e.data = data;
  return { jsonrpc: '2.0', id: id === undefined ? null : id, error: e };
}
function rpcResult(id, result) { return { jsonrpc: '2.0', id: id, result: result }; }

function ToolInputError(message) { this.message = message; }

function str(v, max) { return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max); }

function requireRoomId(args) {
  var id = str(args && args.roomId, 64);
  if (!ROOM_ID_RE.test(id)) throw new ToolInputError('roomId is required (letters, digits, - or _)');
  return id;
}

function intIn(v, lo, hi, dflt) {
  if (v === undefined || v === null || v === '') return dflt;
  var n = Number(v);
  if (!isFinite(n)) throw new ToolInputError('expected a number, got ' + JSON.stringify(v));
  return Math.max(lo, Math.min(hi, Math.floor(n)));
}

function textResult(obj) {
  return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }], structuredContent: obj, isError: false };
}

// ── Tool catalog ────────────────────────────────────────────────────────────
var ROOM_ID_SCHEMA = { type: 'string', description: 'Room id from list_live_rooms', pattern: '^[A-Za-z0-9_-]{1,64}$' };

var TOOLS = [
  {
    name: 'list_live_rooms',
    title: 'List live rooms',
    description: 'Public rooms with people in them right now: host, title, viewers, stage size, live state.',
    readOnly: true,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: function(args, deps) {
      var list = deps.listRooms();
      return { count: list.length, rooms: list };
    }
  },
  {
    name: 'get_room_stats',
    title: 'Room stats',
    description: 'Live numbers for one room: viewers, stage, chat volume, and creator earnings (gifts, super chats, pay-per-view) in cents.',
    readOnly: true,
    inputSchema: { type: 'object', properties: { roomId: ROOM_ID_SCHEMA }, required: ['roomId'], additionalProperties: false },
    run: function(args, deps) {
      var roomId = requireRoomId(args);
      var stats = deps.roomStats(roomId);
      if (!stats) throw new ToolInputError('no such room: ' + roomId);
      return stats;
    }
  },
  {
    name: 'get_live_chat',
    title: 'Read live chat',
    description: 'Recent chat messages in a room, oldest first. Pass sinceTs (ms) to fetch only newer messages.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: {
        roomId: ROOM_ID_SCHEMA,
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
        sinceTs: { type: 'integer', minimum: 0, description: 'Only messages with ts greater than this (ms since epoch)' }
      },
      required: ['roomId'],
      additionalProperties: false
    },
    run: function(args, deps) {
      var roomId = requireRoomId(args);
      var limit = intIn(args.limit, 1, 100, 30);
      var since = intIn(args.sinceTs, 0, 8640000000000000, 0);
      var msgs = deps.recentChat(roomId, limit, since);
      return { roomId: roomId, count: msgs.length, messages: msgs };
    }
  },
  {
    name: 'get_unified_chat',
    title: 'Read unified chat',
    description: 'SeeWhy chat merged with outside-platform events relayed by Chatter (chat, paid tips, questions), oldest first, each tagged with its source. Ids work with pin_chat_message.',
    readOnly: true,
    inputSchema: {
      type: 'object',
      properties: { roomId: ROOM_ID_SCHEMA, limit: { type: 'integer', minimum: 1, maximum: 100, default: 40 } },
      required: ['roomId'],
      additionalProperties: false
    },
    run: function(args, deps) {
      var roomId = requireRoomId(args);
      var limit = intIn(args.limit, 1, 100, 40);
      var native = deps.recentChat(roomId, limit, 0).map(function(m) { return Object.assign({ source: 'seewhy' }, m); });
      return Promise.resolve()
        .then(function() { return deps.externalEvents ? deps.externalEvents(roomId, limit) : []; })
        .then(function(ext) { return { ext: ext, err: null }; }, function() { return { ext: [], err: 'outside-platform events unavailable' }; })
        .then(function(r) {
          var all = native.concat(r.ext).sort(function(a, b) { return a.ts - b.ts; }).slice(-limit);
          var out = { roomId: roomId, count: all.length, messages: all };
          if (r.err) out.warning = r.err;
          return out;
        });
    }
  },
  {
    name: 'set_show_overlay',
    title: 'Set on-air overlay',
    description: 'Show or hide on-air graphics in a room: a text banner, a score bug, or a countdown. Only the parts you pass change.',
    readOnly: false,
    inputSchema: {
      type: 'object',
      properties: {
        roomId: ROOM_ID_SCHEMA,
        banner: {
          type: 'object',
          properties: {
            text: { type: 'string', maxLength: 140 },
            position: { type: 'string', enum: ['top', 'bottom'] },
            color: { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$' },
            visible: { type: 'boolean' }
          },
          additionalProperties: false
        },
        scoreBug: {
          type: 'object',
          properties: {
            label: { type: 'string', maxLength: 40 },
            team1: { type: 'object', properties: { name: { type: 'string', maxLength: 24 }, score: { type: 'integer' } }, additionalProperties: false },
            team2: { type: 'object', properties: { name: { type: 'string', maxLength: 24 }, score: { type: 'integer' } }, additionalProperties: false },
            visible: { type: 'boolean' }
          },
          additionalProperties: false
        },
        countdown: {
          type: 'object',
          properties: {
            label: { type: 'string', maxLength: 40 },
            seconds: { type: 'integer', minimum: 1, maximum: 86400, description: 'Counts down from now' },
            visible: { type: 'boolean' }
          },
          additionalProperties: false
        }
      },
      required: ['roomId'],
      additionalProperties: false
    },
    run: function(args, deps) {
      var roomId = requireRoomId(args);
      if (!deps.roomExists(roomId)) throw new ToolInputError('no such room: ' + roomId);
      var patch = buildOverlayPatch(args, deps.now());
      if (!Object.keys(patch).length) throw new ToolInputError('pass at least one of banner, scoreBug, countdown');
      var overlay = deps.applyOverlay(roomId, patch);
      return { roomId: roomId, applied: Object.keys(patch), overlay: overlay };
    }
  },
  {
    name: 'pin_chat_message',
    title: 'Pin a chat message on air',
    description: 'Promote a chat message (by id from get_live_chat or get_unified_chat) to the pinned spot everyone in the room sees.',
    readOnly: false,
    inputSchema: {
      type: 'object',
      properties: { roomId: ROOM_ID_SCHEMA, messageId: { type: 'string', maxLength: 64 } },
      required: ['roomId', 'messageId'],
      additionalProperties: false
    },
    run: function(args, deps) {
      var roomId = requireRoomId(args);
      if (!deps.roomExists(roomId)) throw new ToolInputError('no live room: ' + roomId);
      var messageId = str(args.messageId, 64);
      if (!messageId) throw new ToolInputError('messageId is required');
      return Promise.resolve(deps.pinMessage(roomId, messageId)).then(function(pinned) {
        if (!pinned) throw new ToolInputError('message ' + messageId + ' not found in room ' + roomId);
        return { roomId: roomId, pinned: pinned };
      });
    }
  },
  {
    name: 'unpin_chat_message',
    title: 'Clear the pinned message',
    description: 'Remove the pinned chat message from a room.',
    readOnly: false,
    inputSchema: { type: 'object', properties: { roomId: ROOM_ID_SCHEMA }, required: ['roomId'], additionalProperties: false },
    run: function(args, deps) {
      var roomId = requireRoomId(args);
      if (!deps.roomExists(roomId)) throw new ToolInputError('no live room: ' + roomId);
      deps.unpinMessage(roomId);
      return { roomId: roomId, pinned: null };
    }
  }
];

function buildOverlayPatch(args, nowMs) {
  var patch = {};
  if (args.banner && typeof args.banner === 'object') {
    var b = {};
    if (args.banner.text !== undefined) b.text = str(args.banner.text, 140);
    if (args.banner.position !== undefined) {
      if (args.banner.position !== 'top' && args.banner.position !== 'bottom') throw new ToolInputError('banner.position must be top or bottom');
      b.position = args.banner.position;
    }
    if (args.banner.color !== undefined) {
      if (!COLOR_RE.test(String(args.banner.color))) throw new ToolInputError('banner.color must be #RRGGBB');
      b.color = String(args.banner.color);
    }
    if (args.banner.visible !== undefined) b.visible = !!args.banner.visible;
    patch.banner = b;
  }
  if (args.scoreBug && typeof args.scoreBug === 'object') {
    var s = {};
    if (args.scoreBug.label !== undefined) s.label = str(args.scoreBug.label, 40);
    ['team1', 'team2'].forEach(function(k) {
      var t = args.scoreBug[k];
      if (t && typeof t === 'object') {
        var o = {};
        if (t.name !== undefined) o.name = str(t.name, 24);
        if (t.score !== undefined) o.score = intIn(t.score, -9999, 9999, 0);
        s[k] = o;
      }
    });
    if (args.scoreBug.visible !== undefined) s.visible = !!args.scoreBug.visible;
    patch.scoreBug = s;
  }
  if (args.countdown && typeof args.countdown === 'object') {
    var c = {};
    if (args.countdown.label !== undefined) c.label = str(args.countdown.label, 40);
    if (args.countdown.seconds !== undefined) {
      var secs = intIn(args.countdown.seconds, 1, 86400, 300);
      c.durationSec = secs;
      c.targetTs = nowMs + secs * 1000;
    }
    if (args.countdown.visible !== undefined) c.visible = !!args.countdown.visible;
    patch.countdown = c;
  }
  return patch;
}

// Deep-merge one overlay section (banner / scoreBug / countdown) so a partial
// patch never wipes fields the host set from the Overlay tab.
function mergeOverlay(current, patch) {
  var next = Object.assign({}, current || {});
  Object.keys(patch).forEach(function(section) {
    var cur = Object.assign({}, next[section] || {});
    var p = patch[section];
    Object.keys(p).forEach(function(k) {
      if (p[k] && typeof p[k] === 'object' && !Array.isArray(p[k])) cur[k] = Object.assign({}, cur[k] || {}, p[k]);
      else cur[k] = p[k];
    });
    next[section] = cur;
  });
  return next;
}

// ── Bridge ──────────────────────────────────────────────────────────────────
function tokenMatches(expected, header) {
  var m = /^Bearer\s+(\S+)\s*$/i.exec(String(header || ''));
  if (!m) return false;
  var a = crypto.createHash('sha256').update(expected).digest();
  var b = crypto.createHash('sha256').update(m[1]).digest();
  return crypto.timingSafeEqual(a, b);
}

function createMcpBridge(opts) {
  opts = opts || {};
  var deps = opts.deps;
  var token = String(opts.token || '');
  var readOnly = !!opts.readOnly;
  var allowedOrigins = opts.allowedOrigins || [];
  var rateLimit = opts.rateLimitPerMin || 120;
  var log = opts.logger || { info: function() {}, warn: function() {} };

  var tools = TOOLS.filter(function(t) { return !readOnly || t.readOnly; });
  var byName = {};
  tools.forEach(function(t) { byName[t.name] = t; });
  var stats = {};
  tools.forEach(function(t) { stats[t.name] = { calls: 0, errors: 0, totalMs: 0, lastAt: null }; });
  var bucket = { windowStart: 0, count: 0 };

  function listTools() {
    return tools.map(function(t) {
      return {
        name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema,
        annotations: { title: t.title, readOnlyHint: t.readOnly, destructiveHint: false, idempotentHint: t.readOnly, openWorldHint: false }
      };
    });
  }

  function callTool(id, params) {
    var name = params && params.name;
    var t = byName[name];
    if (!t) return Promise.resolve(rpcError(id, ERR.INVALID_PARAMS, 'Unknown tool: ' + String(name).slice(0, 64)));
    var args = (params && params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)) ? params.arguments : {};
    var st = stats[name];
    var t0 = Date.now();
    st.calls++; st.lastAt = t0;
    return Promise.resolve()
      .then(function() { return t.run(args, deps); })
      .then(function(out) {
        st.totalMs += Date.now() - t0;
        if (!t.readOnly) log.info('[mcp] ' + name, { roomId: args.roomId });
        return rpcResult(id, textResult(out));
      }, function(e) {
        st.errors++; st.totalMs += Date.now() - t0;
        if (e instanceof ToolInputError) {
          return rpcResult(id, { content: [{ type: 'text', text: e.message }], isError: true });
        }
        log.warn('[mcp] tool ' + name + ' failed: ' + (e && e.message));
        return rpcResult(id, { content: [{ type: 'text', text: 'Internal error running ' + name }], isError: true });
      });
  }

  // Returns a Promise of the reply, or of null for a notification.
  function dispatch(msg) {
    return Promise.resolve().then(function() { return dispatchSync(msg); });
  }

  function dispatchSync(msg) {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return rpcError(msg && msg.id, ERR.INVALID_REQUEST, 'Invalid JSON-RPC 2.0 request');
    }
    var isNotification = msg.id === undefined || msg.id === null;
    if (isNotification) return null; // notifications/initialized, cancelled, … — nothing to answer
    var id = msg.id;
    switch (msg.method) {
      case 'initialize': {
        var asked = msg.params && msg.params.protocolVersion;
        var version = SUPPORTED_VERSIONS.indexOf(asked) !== -1 ? asked : LATEST_VERSION;
        return rpcResult(id, {
          protocolVersion: version,
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS
        });
      }
      case 'ping': return rpcResult(id, {});
      case 'tools/list': return rpcResult(id, { tools: listTools() });
      case 'tools/call': return callTool(id, msg.params);
      default: return rpcError(id, ERR.METHOD_NOT_FOUND, 'Method not found: ' + msg.method.slice(0, 64));
    }
  }

  function handler(req, res) {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
      res.set('Allow', 'POST');
      return res.status(405).json(rpcError(null, ERR.INVALID_REQUEST, 'Use POST (stateless Streamable HTTP; no SSE stream)'));
    }
    if (!token) return res.status(503).json(rpcError(null, ERR.INTERNAL, 'MCP bridge is not configured (set MCP_BRIDGE_TOKEN)'));
    var origin = req.headers.origin;
    if (origin && allowedOrigins.indexOf(origin) === -1) {
      return res.status(403).json(rpcError(null, ERR.INVALID_REQUEST, 'Origin not allowed'));
    }
    if (!tokenMatches(token, req.headers.authorization)) {
      res.set('WWW-Authenticate', 'Bearer realm="seewhy-mcp"');
      return res.status(401).json(rpcError(null, ERR.INVALID_REQUEST, 'Unauthorized'));
    }
    var now = Date.now();
    if (now - bucket.windowStart >= 60000) { bucket.windowStart = now; bucket.count = 0; }
    if (++bucket.count > rateLimit) {
      res.set('Retry-After', String(Math.ceil((bucket.windowStart + 60000 - now) / 1000)));
      return res.status(429).json(rpcError(null, ERR.INTERNAL, 'Rate limit exceeded'));
    }
    var body = req.body;
    if (body === undefined || body === null || (typeof body === 'object' && !Array.isArray(body) && !Object.keys(body).length)) {
      return res.status(400).json(rpcError(null, ERR.PARSE, 'Expected a JSON-RPC message body'));
    }
    if (Array.isArray(body)) {
      return res.status(400).json(rpcError(null, ERR.INVALID_REQUEST, 'JSON-RPC batches are not supported'));
    }
    return dispatch(body).then(null, function(e) {
      log.warn('[mcp] dispatch failed: ' + (e && e.message));
      return rpcError(body.id, ERR.INTERNAL, 'Internal error');
    }).then(function(reply) {
      if (reply === null) return res.status(202).end();
      if (body.method === 'initialize' && reply.result) res.set('Mcp-Protocol-Version', reply.result.protocolVersion);
      return res.status(200).json(reply);
    });
  }

  function status() {
    return {
      configured: !!token,
      readOnly: readOnly,
      protocolVersion: LATEST_VERSION,
      server: SERVER_INFO,
      tools: tools.map(function(t) {
        var s = stats[t.name];
        return {
          name: t.name, title: t.title, description: t.description, readOnly: t.readOnly,
          calls: s.calls, errors: s.errors, avgMs: s.calls ? Math.round(s.totalMs / s.calls) : null, lastAt: s.lastAt
        };
      })
    };
  }

  return { handler: handler, dispatch: dispatch, status: status };
}

module.exports = {
  createMcpBridge: createMcpBridge,
  mergeOverlay: mergeOverlay,
  buildOverlayPatch: buildOverlayPatch,
  SUPPORTED_VERSIONS: SUPPORTED_VERSIONS,
  _TOOLS: TOOLS
};

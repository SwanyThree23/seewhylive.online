'use strict';
// Overlay feed: a read-only Server-Sent Events stream per room for OBS browser
// sources (chat overlay, featured message, alerts). Clients authenticate with
// a signed overlay token (see audienceToken, purpose "overlay"); this module
// only fans events out and keeps a short backlog for late joiners.

var BACKLOG = 30;
var MAX_CLIENTS_PER_ROOM = 20;
var HEARTBEAT_MS = 20000;

function create(opts) {
  opts = opts || {};
  var maxClients = opts.maxClientsPerRoom || MAX_CLIENTS_PER_ROOM;
  var rooms = new Map();   // roomId → { clients:Set<res>, chat:[], pinned:null }
  var seq = 0;

  function _room(roomId) {
    var r = rooms.get(roomId);
    if (!r) { r = { clients: new Set(), chat: [], pinned: null }; rooms.set(roomId, r); }
    return r;
  }

  function _write(res, event, data) {
    try { res.write('id: ' + (++seq) + '\nevent: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'); } catch (e) {}
  }

  // Attach an HTTP response as a client. → false if the room is full.
  function add(roomId, req, res) {
    var r = _room(roomId);
    if (r.clients.size >= maxClients) return false;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write('retry: 3000\n\n');
    r.clients.add(res);
    _write(res, 'hello', { chat: r.chat.slice(), pinned: r.pinned });
    var hb = setInterval(function() { try { res.write(': hb\n\n'); } catch (e) {} }, HEARTBEAT_MS);
    if (hb.unref) hb.unref();
    function done() { clearInterval(hb); r.clients.delete(res); }
    req.on('close', done);
    res.on('error', done);
    return true;
  }

  // event: chat | pin | unpin | alert | clear
  function publish(roomId, event, data) {
    var r = rooms.get(roomId);
    if (event === 'chat' || event === 'pin' || event === 'unpin') r = _room(roomId);
    if (!r) return 0;
    if (event === 'chat') { r.chat.push(data); if (r.chat.length > BACKLOG) r.chat.shift(); }
    if (event === 'pin') r.pinned = data;
    if (event === 'unpin') r.pinned = null;
    if (event === 'clear') { r.chat = []; r.pinned = null; }
    r.clients.forEach(function(res) { _write(res, event, data); });
    return r.clients.size;
  }

  // Remove a message everywhere (host deleted it in chat).
  function remove(roomId, id) {
    var r = rooms.get(roomId);
    if (!r) return;
    r.chat = r.chat.filter(function(m) { return m.id !== id; });
    r.clients.forEach(function(res) { _write(res, 'delete', { id: id }); });
  }

  // Disconnect everyone (tokens revoked) and forget the room.
  function closeRoom(roomId) {
    var r = rooms.get(roomId);
    if (!r) return;
    r.clients.forEach(function(res) { try { res.end(); } catch (e) {} });
    rooms.delete(roomId);
  }

  function count(roomId) { var r = rooms.get(roomId); return r ? r.clients.size : 0; }

  return { add: add, publish: publish, remove: remove, closeRoom: closeRoom, count: count };
}

// Build the overlay alert for something that happened on SeeWhy LIVE itself
// (gift, Super Chat, subscription, follow). Amounts come in cents and go out
// in dollars, like the external bridges' alerts. → payload, or null.
var NATIVE_KINDS = { tip: 1, gift: 1, sub: 1, follow: 1 };
function nativeAlert(a) {
  a = a || {};
  if (!NATIVE_KINDS[a.kind]) return null;
  var name = String(a.username || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60);
  if (!name) return null;
  var out = {
    id: String(a.id || ('n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7))),
    kind: a.kind, source: 'seewhy', username: name,
    message: String(a.message || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300),
    amount: 0, currency: null,
    ts: a.ts || Math.floor(Date.now() / 1000)
  };
  var cents = Math.floor(Number(a.amountCents) || 0);
  if (cents > 0) { out.amount = cents / 100; out.currency = 'USD'; }
  if (a.detail) out.detail = String(a.detail).slice(0, 60);
  if (a.tts) out.tts = true;
  if (a.test) out.test = true;
  return out;
}

module.exports = { nativeAlert: nativeAlert, create: create, BACKLOG: BACKLOG };

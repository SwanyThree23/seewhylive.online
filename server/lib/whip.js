'use strict';
// WHIP (RFC 9725) ingest and WHEP playback on the mediasoup SFU.
//
//   POST   /api/whip/:roomId        Authorization: Bearer <ingest key>   → 201 + SDP answer
//   POST   /api/whep/:roomId        (Bearer optional, see authorizeWatch) → 201 + SDP answer
//   PATCH  /api/whip|whep/session/:id                                    → 405 (ICE-lite, no trickle needed)
//   DELETE /api/whip|whep/session/:id                                    → 200, tears the session down
//
// WHIP: OBS (or any WHIP encoder) publishes straight into a SeeWhy room. Its
// audio/video become ordinary SFU producers, so the feed shows up as a stage
// tile, is part of the host's program mix, and reaches Guest Destinations and
// the RTMP bridge like any camera.
// WHEP: outside players watch the room's program feed (the same composite the
// RTMP bridge sends to YouTube & co.) at WebRTC latency.
//
// Session ids are 128-bit random and act as the capability for PATCH/DELETE.

var crypto = require('crypto');
var express = require('express');
var whipSdp = require('./whipSdp');

var ROOM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
var SESSION_RE = /^[a-f0-9]{32}$/;

function bearer(req) {
  var m = /^Bearer\s+(\S+)\s*$/i.exec(String(req.headers.authorization || ''));
  return m ? m[1] : '';
}

function create(opts) {
  var ms = opts.mediasoup;
  var log = opts.logger || { info: function() {}, warn: function() {}, error: function() {} };
  var limits = Object.assign({ whipPerRoom: 4, whepPerRoom: 100, whepTotal: 500, connectTimeoutMs: 30000, disconnectGraceMs: 20000 }, opts.limits || {});
  var sessions = new Map(); // id → session

  function countBy(type, roomId) {
    var n = 0;
    sessions.forEach(function(s) { if (s.type === type && (!roomId || s.roomId === roomId)) n++; });
    return n;
  }

  function closeSession(s, reason) {
    if (!s || s.closed) return;
    s.closed = true;
    sessions.delete(s.id);
    if (s.timer) clearTimeout(s.timer);
    (s.producerIds || []).forEach(function(pid) { try { ms.closeProducer(pid); } catch (e) {} });
    try { ms.closeTransport(s.transport.id); } catch (e) {}
    if (s.aux) { releaseAux(s.aux); s.aux = null; }
    log.info('[' + s.type + '] session closed', { roomId: s.roomId, reason: reason, durationMs: Date.now() - s.createdAt });
    if (s.type === 'whip' && opts.onPublishEnd) {
      try { opts.onPublishEnd(s.roomId, s.feed); } catch (e) { log.warn('[whip] onPublishEnd: ' + e.message); }
    }
  }

  function watchTransport(s) {
    var t = s.transport;
    // Never connected → give up; connected then lost → short grace for ICE to recover.
    s.timer = setTimeout(function() { closeSession(s, 'connect-timeout'); }, limits.connectTimeoutMs);
    t.on('dtlsstatechange', function(state) {
      if (state === 'connected') {
        if (s.timer) { clearTimeout(s.timer); s.timer = null; }
        (s.consumers || []).forEach(function(c) { if (c.kind === 'video') c.requestKeyFrame().catch(function() {}); });
      } else if (state === 'failed' || state === 'closed') {
        closeSession(s, 'dtls-' + state);
      }
    });
    t.on('icestatechange', function(state) {
      if (state === 'disconnected') {
        if (s.timer) clearTimeout(s.timer);
        s.timer = setTimeout(function() { closeSession(s, 'ice-disconnected'); }, limits.disconnectGraceMs);
      } else if (state === 'connected' || state === 'completed') {
        if (s.timer && t.dtlsState === 'connected') { clearTimeout(s.timer); s.timer = null; }
      }
    });
    // Room torn down (end-broadcast, empty room) closes the router → transport.
    t.observer.on('close', function() { closeSession(s, 'transport-closed'); });
  }

  async function newSession(type, roomId) {
    await ms.getOrCreateRouter(roomId);
    var created = await ms.createWebRtcTransport(roomId);
    var s = { id: crypto.randomBytes(16).toString('hex'), type: type, roomId: roomId, transport: created.transport, createdAt: Date.now(), producerIds: [], consumers: [] };
    sessions.set(s.id, s);
    return s;
  }

  // ── WHIP ──────────────────────────────────────────────────────────────────
  async function publish(roomId, offerSdp, auth) {
    var offer = whipSdp.parseOffer(offerSdp);
    var live = offer.sections.filter(function(x) { return !x.rejected; });
    if (!live.length) throw new whipSdp.SdpError('offer has no active media');
    if (live.some(function(x) { return x.direction === 'recvonly' || x.direction === 'inactive'; })) {
      throw new whipSdp.SdpError('WHIP offers must be sendonly');
    }
    var kinds = {};
    live.forEach(function(x) {
      if (kinds[x.kind]) throw new whipSdp.SdpError('one ' + x.kind + ' m-line only');
      kinds[x.kind] = 1;
      if (x.rids.length) throw new whipSdp.SdpError('simulcast WHIP is not supported; send a single encoding');
    });
    await ms.getOrCreateRouter(roomId);
    var caps = ms.getRouterRtpCapabilities(roomId);

    var s = await newSession('whip', roomId);
    s.feed = { feedId: 'whip-' + s.id.slice(0, 10), userId: auth.userId, label: auth.label || 'OBS', producers: [] };
    try {
      var answerSections = [];
      for (var i = 0; i < offer.sections.length; i++) {
        var sec = offer.sections[i];
        if (sec.rejected) { answerSections.push({ offerSection: sec, rtpParameters: null }); continue; }
        var cands = whipSdp.producerCandidates(sec, caps);
        var produced = null, lastErr = null;
        for (var j = 0; j < cands.length && !produced; j++) {
          var rtpParameters = whipSdp.producerRtpParameters(sec, cands[j]);
          try {
            var r = await ms.createProducer(s.transport.id, rtpParameters, sec.kind, s.feed.feedId, { source: 'whip', ownerId: auth.userId, label: s.feed.label });
            produced = { producerId: r.producerId, rtpParameters: rtpParameters };
          } catch (e) { lastErr = e; }
        }
        if (!produced) {
          if (lastErr) log.warn('[whip] ' + sec.kind + ' produce failed: ' + lastErr.message);
          throw new whipSdp.SdpError('no supported ' + sec.kind + ' codec (send H.264 or VP8 video, Opus audio)');
        }
        s.producerIds.push(produced.producerId);
        s.feed.producers.push({ producerId: produced.producerId, kind: sec.kind });
        answerSections.push({ offerSection: sec, rtpParameters: produced.rtpParameters, direction: 'recvonly' });
      }
      var roles = whipSdp.dtlsRoles(offer.setup);
      await ms.connectTransport(s.transport.id, { role: roles.remoteRole, fingerprints: [offer.fingerprint] });
      var answer = whipSdp.buildAnswer(offer, s.transport, answerSections);
      watchTransport(s);
      if (opts.onPublishStart) opts.onPublishStart(roomId, s.feed);
      log.info('[whip] publishing', { roomId: roomId, feedId: s.feed.feedId, kinds: Object.keys(kinds) });
      return { session: s, answer: answer };
    } catch (e) {
      closeSession(s, 'setup-failed');
      throw e;
    }
  }

  // ── WHEP ──────────────────────────────────────────────────────────────────
  // Consumers send with their router's payload types, but the player's offer
  // decides which numbers it decodes. So each distinct offer layout gets a
  // small aux router whose codecs carry the player's payload types; the room's
  // program producers are piped into it. Players with the same layout (e.g.
  // every Chrome) share one router per room; it closes with its last viewer.
  var auxRouters = new Map(); // roomId|signature → { router, refs, piped: {producerId: true} }

  function sameH264Profile(a, b) {
    var pa = String(a['profile-level-id'] || '42e01f').toLowerCase();
    var pb = String(b['profile-level-id'] || '42e01f').toLowerCase();
    try {
      var h264 = require('h264-profile-level-id');
      return h264.isSameProfile(a, b);
    } catch (e) { return pa.slice(0, 2) === pb.slice(0, 2); }
  }

  function offerCodecFor(sec, src) {
    var mime = src.mimeType.toLowerCase();
    return sec.codecs.filter(function(c) {
      if (c.mimeType.toLowerCase() !== mime || c.clockRate !== src.clockRate) return false;
      if (sec.kind === 'audio' && (c.channels || 1) !== (src.channels || 1)) return false;
      if (/h264$/.test(mime)) {
        if (Number(c.parameters['packetization-mode'] || 0) !== Number(src.parameters['packetization-mode'] || 0)) return false;
        if (!sameH264Profile(c.parameters, src.parameters)) return false;
      }
      return true;
    })[0] || null;
  }

  async function auxRouterFor(roomId, plan) {
    var sig = roomId + '|' + plan.map(function(p) { return p.kind + ':' + p.src.mimeType + ':' + p.offerCodec.payloadType + ':' + JSON.stringify(p.src.parameters || {}); }).join('|');
    var aux = auxRouters.get(sig);
    if (!aux) {
      var codecs = plan.map(function(p) {
        var c = { kind: p.kind, mimeType: p.src.mimeType, clockRate: p.src.clockRate, parameters: p.src.parameters || {}, preferredPayloadType: p.offerCodec.payloadType };
        if (p.src.channels) c.channels = p.src.channels;
        return c;
      });
      aux = { sig: sig, router: await ms.createAuxRouter(codecs), refs: 0, piped: {} };
      auxRouters.set(sig, aux);
      aux.router.observer.on('close', function() { auxRouters.delete(sig); });
    }
    for (var i = 0; i < plan.length; i++) {
      if (!aux.piped[plan[i].producerId]) {
        await ms.pipeProducerTo(plan[i].producerId, aux.router);
        aux.piped[plan[i].producerId] = true;
      }
    }
    return aux;
  }

  function releaseAux(aux) {
    if (!aux) return;
    aux.refs--;
    if (aux.refs <= 0) { auxRouters.delete(aux.sig); try { aux.router.close(); } catch (e) {} }
  }

  async function play(roomId, offerSdp) {
    var offer = whipSdp.parseOffer(offerSdp);
    var targets = opts.pickPlaybackProducers(roomId);
    if (!targets || (!targets.audio && !targets.video)) {
      var nf = new Error('room is not broadcasting'); nf.status = 404; throw nf;
    }
    // Plan: which offered m-line receives which source producer, at which PT.
    var plan = [];
    var bySection = {};
    offer.sections.forEach(function(sec) {
      if (sec.rejected || bySection[sec.kind] || (sec.direction !== 'recvonly' && sec.direction !== 'sendrecv')) return;
      var pid = targets[sec.kind];
      var prod = pid && ms.getProducerObject(pid);
      if (!prod) return;
      var src = prod.rtpParameters.codecs.filter(function(c) { return !/\/rtx$/i.test(c.mimeType); })[0];
      var oc = src && offerCodecFor(sec, src);
      if (!oc) return;
      bySection[sec.kind] = sec.mid;
      plan.push({ kind: sec.kind, mid: sec.mid, producerId: pid, src: src, offerCodec: oc });
    });
    if (!plan.length) throw new whipSdp.SdpError('player offered no codec we can send (need recvonly VP8/H.264 and/or Opus)');

    var aux = await auxRouterFor(roomId, plan);
    aux.refs++;
    var created = await ms.createWebRtcTransportOn(aux.router);
    var s = { id: crypto.randomBytes(16).toString('hex'), type: 'whep', roomId: roomId, transport: created.transport, createdAt: Date.now(), producerIds: [], consumers: [], aux: aux };
    sessions.set(s.id, s);
    try {
      var answerSections = [];
      for (var i = 0; i < offer.sections.length; i++) {
        var sec = offer.sections[i];
        var p = plan.filter(function(x) { return x.mid === sec.mid; })[0];
        if (!p) { answerSections.push({ offerSection: sec, rtpParameters: null }); continue; }
        var cap = { kind: p.kind, mimeType: p.offerCodec.mimeType, preferredPayloadType: p.offerCodec.payloadType, clockRate: p.offerCodec.clockRate, parameters: p.offerCodec.parameters, rtcpFeedback: p.offerCodec.rtcpFeedback };
        if (p.offerCodec.channels) cap.channels = p.offerCodec.channels;
        // No RTX: its payload type can't be pinned to the player's; NACK without
        // RTX is off too, so recovery is by PLI keyframe (fine for playback).
        var consumer = await s.transport.consume({ producerId: p.producerId, rtpCapabilities: { codecs: [cap], headerExtensions: [] }, enableRtx: false, paused: false });
        s.consumers.push(consumer);
        consumer.on('producerclose', function() { closeSession(s, 'source-ended'); });
        var rp = consumer.rtpParameters;
        answerSections.push({ offerSection: sec, rtpParameters: { codecs: rp.codecs, headerExtensions: rp.headerExtensions, encodings: rp.encodings, rtcp: rp.rtcp }, direction: 'sendonly', msid: 'seewhy-' + roomId.slice(0, 8) });
      }
      var roles = whipSdp.dtlsRoles(offer.setup);
      await s.transport.connect({ dtlsParameters: { role: roles.remoteRole, fingerprints: [offer.fingerprint] } });
      var answer = whipSdp.buildAnswer(offer, s.transport, answerSections);
      watchTransport(s);
      return { session: s, answer: answer };
    } catch (e) {
      closeSession(s, 'setup-failed');
      throw e;
    }
  }

  // ── HTTP ──────────────────────────────────────────────────────────────────
  var router = express.Router();
  var sdpBody = express.text({ type: ['application/sdp', 'text/plain'], limit: '64kb' });

  // Mounted under /api: only touch WHIP/WHEP paths, never the rest of the API.
  router.use(['/whip', '/whep'], function(req, res, next) {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Methods', 'POST, PATCH, DELETE, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-Match');
    res.set('Access-Control-Expose-Headers', 'Location, ETag, Link');
    res.set('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  function fail(res, e, type) {
    if (e instanceof whipSdp.SdpError) return res.status(400).type('text/plain').send(e.message);
    if (e && e.status) return res.status(e.status).type('text/plain').send(e.message);
    log.error('[' + type + '] ' + (e && e.message));
    return res.status(500).type('text/plain').send('internal error');
  }

  function sdpResponse(res, type, result) {
    res.status(201);
    res.set('Content-Type', 'application/sdp');
    res.set('Location', '/api/' + type + '/session/' + result.session.id);
    res.set('ETag', '"' + result.session.id.slice(0, 16) + '"');
    res.send(result.answer);
  }

  router.post('/whip/:roomId', sdpBody, function(req, res) {
    var roomId = String(req.params.roomId);
    if (!ROOM_ID_RE.test(roomId)) return res.status(404).type('text/plain').send('no such room');
    if (!req.is('application/sdp')) return res.status(415).type('text/plain').send('Content-Type must be application/sdp');
    var key = bearer(req);
    if (!key) { res.set('WWW-Authenticate', 'Bearer'); return res.status(401).type('text/plain').send('missing bearer token'); }
    Promise.resolve(opts.authorizePublish(roomId, key)).then(function(auth) {
      if (!auth || !auth.ok) {
        res.set('WWW-Authenticate', 'Bearer');
        return res.status(auth && auth.status || 401).type('text/plain').send(auth && auth.error || 'unauthorized');
      }
      if (countBy('whip', roomId) >= limits.whipPerRoom) return res.status(503).type('text/plain').send('too many WHIP feeds in this room');
      return publish(roomId, req.body, auth).then(function(r) {
        if (typeof opts.onPublish === 'function') { try { opts.onPublish(roomId); } catch (e) {} }
        sdpResponse(res, 'whip', r);
      });
    }).catch(function(e) { fail(res, e, 'whip'); });
  });

  router.post('/whep/:roomId', sdpBody, function(req, res) {
    var roomId = String(req.params.roomId);
    if (!ROOM_ID_RE.test(roomId)) return res.status(404).type('text/plain').send('no such room');
    if (!req.is('application/sdp')) return res.status(415).type('text/plain').send('Content-Type must be application/sdp');
    Promise.resolve(opts.authorizeWatch(roomId, bearer(req))).then(function(auth) {
      if (!auth || !auth.ok) return res.status(auth && auth.status || 403).type('text/plain').send(auth && auth.error || 'forbidden');
      if (countBy('whep', roomId) >= limits.whepPerRoom || countBy('whep') >= limits.whepTotal) {
        return res.status(503).type('text/plain').send('too many WHEP viewers; use HLS');
      }
      return play(roomId, req.body).then(function(r) { sdpResponse(res, 'whep', r); });
    }).catch(function(e) { fail(res, e, 'whep'); });
  });

  ['whip', 'whep'].forEach(function(type) {
    router.patch('/' + type + '/session/:id', function(req, res) {
      // mediasoup is ICE-lite with all candidates in the answer: trickle and
      // ICE restarts over PATCH are not supported (RFC 9725 §4.3.1 allows 405).
      res.set('Allow', 'DELETE');
      return res.status(405).end();
    });
    router.delete('/' + type + '/session/:id', function(req, res) {
      var id = String(req.params.id);
      var s = SESSION_RE.test(id) ? sessions.get(id) : null;
      if (!s || s.type !== type) return res.status(404).end();
      closeSession(s, 'client-delete');
      return res.status(200).end();
    });
  });

  function stats() {
    var out = { whip: 0, whep: 0, rooms: {} };
    sessions.forEach(function(s) {
      out[s.type]++;
      var r = out.rooms[s.roomId] = out.rooms[s.roomId] || { whip: 0, whep: 0 };
      r[s.type]++;
    });
    return out;
  }

  function feedsForRoom(roomId) {
    var out = [];
    sessions.forEach(function(s) { if (s.type === 'whip' && s.roomId === roomId) out.push(s.feed); });
    return out;
  }

  function closeRoom(roomId, reason) {
    sessions.forEach(function(s) { if (s.roomId === roomId) closeSession(s, reason || 'room-closed'); });
  }

  function closeFeed(roomId, feedId, reason) {
    var hit = false;
    sessions.forEach(function(s) {
      if (s.type === 'whip' && s.roomId === roomId && s.feed && s.feed.feedId === feedId) { hit = true; closeSession(s, reason || 'closed'); }
    });
    return hit;
  }

  // Every WHIP publish authorised by this user's ingest key (key rotation).
  function closeUserPublishes(userId, reason) {
    var n = 0;
    sessions.forEach(function(s) {
      if (s.type === 'whip' && s.feed && s.feed.userId === userId) { n++; closeSession(s, reason || 'key-rotated'); }
    });
    return n;
  }

  function closeAll(reason) { sessions.forEach(function(s) { closeSession(s, reason || 'shutdown'); }); }

  return { router: router, stats: stats, feedsForRoom: feedsForRoom, closeRoom: closeRoom, closeFeed: closeFeed, closeUserPublishes: closeUserPublishes, closeAll: closeAll, _sessions: sessions, _publish: publish, _play: play };
}

module.exports = { create: create };

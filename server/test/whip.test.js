'use strict';
// Like test/helpers.js: never let the logger reach for /var/log on CI.
process.env.LOG_DIR = process.env.LOG_DIR || require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'seewhy-test-logs-'));
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var sdpTransform = require('sdp-transform');
var whipSdp = require('../lib/whipSdp');

var OBS = fs.readFileSync(path.join(__dirname, 'fixtures', 'whip-obs-offer.sdp'), 'utf8');
var CHROME_WHEP = fs.readFileSync(path.join(__dirname, 'fixtures', 'whep-chrome-offer.sdp'), 'utf8');

test('parseOffer reads an OBS WHIP offer', function() {
  var o = whipSdp.parseOffer(OBS);
  assert.strictEqual(o.setup, 'actpass');
  assert.strictEqual(o.fingerprint.algorithm, 'sha-256');
  assert.deepStrictEqual(o.sections.map(function(s) { return s.kind + ':' + s.mid + ':' + s.direction; }), ['audio:0:sendonly', 'video:1:sendonly']);
  var v = o.sections[1];
  assert.strictEqual(v.codecs[0].mimeType, 'video/H264');
  assert.strictEqual(v.codecs[0].parameters['profile-level-id'], '640c1f');
  assert.deepStrictEqual(v.ssrcs, [2222222222]);
  assert.strictEqual(o.sections[0].codecs[0].channels, 2);
  // All-digit hex must stay a string (regression: '640028' became a Number).
  var hi = whipSdp.parseOffer(OBS.replace('640c1f', '640028')).sections[1];
  assert.strictEqual(hi.codecs[0].parameters['profile-level-id'], '640028');
  assert.strictEqual(hi.codecs[0].parameters['packetization-mode'], 1);
});

test('parseOffer rejects junk, missing DTLS/ICE and odd m-lines', function() {
  assert.throws(function() { whipSdp.parseOffer('hello'); }, whipSdp.SdpError);
  assert.throws(function() { whipSdp.parseOffer(OBS.replace(/a=fingerprint:[^\r\n]*\r\n/g, '')); }, /fingerprint/);
  assert.throws(function() { whipSdp.parseOffer(OBS.replace(/a=ice-ufrag:[^\r\n]*\r\n/g, '')); }, /ICE/);
  assert.throws(function() { whipSdp.parseOffer(OBS.replace('m=audio 9 UDP/TLS/RTP/SAVPF 111', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel')); }, /unsupported m-line/);
});

test('DTLS roles follow the offer', function() {
  assert.deepStrictEqual(whipSdp.dtlsRoles('actpass'), { remoteRole: 'client', answerSetup: 'passive' });
  assert.deepStrictEqual(whipSdp.dtlsRoles('active'), { remoteRole: 'client', answerSetup: 'passive' });
  assert.deepStrictEqual(whipSdp.dtlsRoles('passive'), { remoteRole: 'server', answerSetup: 'active' });
});

test('producer candidates skip RTX/RED/FEC and H.264 packetization-mode 0', function() {
  var caps = { codecs: [{ kind: 'video', mimeType: 'video/VP8' }, { kind: 'video', mimeType: 'video/H264' }, { kind: 'audio', mimeType: 'audio/opus' }] };
  var sec = whipSdp.parseOffer(OBS.replace('packetization-mode=1', 'packetization-mode=0')).sections[1];
  assert.strictEqual(whipSdp.producerCandidates(sec, caps).length, 0);
  var ok = whipSdp.parseOffer(OBS).sections[1];
  var c = whipSdp.producerCandidates(ok, caps);
  assert.strictEqual(c.length, 1);
  var rp = whipSdp.producerRtpParameters(ok, c[0]);
  assert.strictEqual(rp.mid, '1');
  assert.strictEqual(rp.codecs[0].payloadType, 96);
  assert.deepStrictEqual(rp.encodings, [{ ssrc: 2222222222 }]);
});

// ── Real mediasoup: the router accepts OBS's profiles, and WHEP answers use
//    the player's payload types (regression: Consumer PTs ≠ offer PTs). ─────
test('mediasoup: OBS High-profile WHIP publish and Chrome WHEP playback negotiate', async function(t) {
  var ms = require('../mediasoup');
  await ms.createWorkers();
  var whip = require('../lib/whip').create({
    mediasoup: ms,
    limits: { connectTimeoutMs: 60000 },
    authorizePublish: function() { return { ok: true, userId: 'host-1', label: 'Host · OBS' }; },
    authorizeWatch: function() { return { ok: true }; },
    pickPlaybackProducers: function(roomId) {
      var ps = ms.getRoomProducers(roomId);
      var v = ps.filter(function(p) { return p.kind === 'video'; })[0];
      var a = ps.filter(function(p) { return p.kind === 'audio'; })[0];
      return { video: v && v.producerId, audio: a && a.producerId };
    }
  });
  var room = 'test-room-' + Date.now();
  t.after(function() { whip.closeAll('test'); ms.cleanupRoom(room); });

  for (var _i = 0, profiles = ['640c1f', '640028', '4d001f', '42e01f']; _i < profiles.length; _i++) {
    var r = await whip._publish(room, OBS.replace('640c1f', profiles[_i]), { userId: 'host-1', label: 'Host · OBS' });
    var ans = sdpTransform.parse(r.answer);
    assert.strictEqual(ans.icelite, 'ice-lite');
    assert.strictEqual(ans.media[1].direction, 'recvonly');
    assert.strictEqual(ans.media[1].rtp[0].codec, 'H264');
    assert.strictEqual(ans.media[1].rtp[0].payload, 96, 'answer keeps the encoder payload type');
    assert.strictEqual(ans.media[0].setup, 'passive');
    assert.ok(ans.media[0].candidates.length > 0);
    assert.strictEqual(r.session.feed.producers.length, 2);
    if (_i < profiles.length - 1) whip.closeFeed(room, r.session.feed.feedId, 'next');
  }

  var p = await whip._play(room, CHROME_WHEP);
  var a = sdpTransform.parse(p.answer);
  var offer = sdpTransform.parse(CHROME_WHEP);
  a.media.forEach(function(m, i) {
    var offered = {};
    offer.media[i].rtp.forEach(function(x) { offered[x.payload] = x.codec.toLowerCase(); });
    if (m.direction === 'inactive') return;
    assert.strictEqual(m.direction, 'sendonly');
    m.rtp.forEach(function(x) {
      assert.strictEqual(offered[x.payload], x.codec.toLowerCase(), m.type + ' PT ' + x.payload + ' must mean ' + x.codec + ' in the offer too');
    });
    assert.ok(m.ssrcs && m.ssrcs.length, 'sendonly m-line announces its SSRC');
  });
  assert.strictEqual(a.media[0].rtp[0].codec, 'H264');
  assert.strictEqual(a.media[1].rtp[0].codec, 'opus');
  assert.strictEqual(a.media[1].rtp[0].payload, 111);

  // A second identical player reuses the aux router; both close cleanly.
  var p2 = await whip._play(room, CHROME_WHEP);
  assert.strictEqual(p2.session.aux, p.session.aux);
  assert.strictEqual(whip.stats().whep, 2);
});

// Regression: Chrome's WHIP offer carries the toffset header extension, which
// mediasoup 3.34 rejects; it must be dropped so browsers can publish.
test('mediasoup: a Chrome WHIP publish (with toffset) produces audio and video', async function(t) {
  var CHROME_WHIP = fs.readFileSync(path.join(__dirname, 'fixtures', 'whip-chrome-offer.sdp'), 'utf8');
  assert.ok(/rtp-hdrext:toffset/.test(CHROME_WHIP), 'fixture still carries toffset');
  var ms = require('../mediasoup');
  await ms.createWorkers();
  var whip = require('../lib/whip').create({
    mediasoup: ms,
    limits: { connectTimeoutMs: 60000 },
    authorizePublish: function() { return { ok: true, userId: 'host-1', label: 'Host · browser' }; },
    authorizeWatch: function() { return { ok: true }; },
    pickPlaybackProducers: function() { return {}; }
  });
  var room = 'chrome-room-' + Date.now();
  t.after(function() { whip.closeAll('test'); ms.cleanupRoom(room); });
  var r = await whip._publish(room, CHROME_WHIP, { userId: 'host-1', label: 'Host · browser' });
  assert.deepStrictEqual(r.session.feed.producers.map(function(p) { return p.kind; }).sort(), ['audio', 'video']);
  var ans = sdpTransform.parse(r.answer);
  ans.media.forEach(function(m) {
    (m.ext || []).forEach(function(e) { assert.notStrictEqual(e.uri, 'urn:ietf:params:rtp-hdrext:toffset'); });
  });
});

test('mediasoup: rotating an ingest key ends only that user\'s WHIP publishes', async function(t) {
  var ms = require('../mediasoup');
  await ms.createWorkers();
  var whip = require('../lib/whip').create({
    mediasoup: ms,
    limits: { connectTimeoutMs: 60000 },
    authorizePublish: function() { return { ok: true }; },
    authorizeWatch: function() { return { ok: true }; },
    pickPlaybackProducers: function() { return null; }
  });
  var room = 'test-rotate-' + Date.now();
  t.after(function() { whip.closeAll('test'); ms.cleanupRoom(room); });
  await whip._publish(room, OBS, { userId: 'host-1', label: 'Host · OBS' });
  var other = await whip._publish(room, OBS, { userId: 'cohost-2', label: 'Cohost · OBS' });
  assert.strictEqual(whip.feedsForRoom(room).length, 2);
  assert.strictEqual(whip.closeUserPublishes('host-1', 'key-rotated'), 1);
  assert.deepStrictEqual(whip.feedsForRoom(room).map(function(f) { return f.feedId; }), [other.session.feed.feedId]);
  assert.strictEqual(whip.closeUserPublishes('host-1'), 0);
});

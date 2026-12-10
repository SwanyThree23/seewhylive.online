'use strict';
// Pure SDP <-> mediasoup translation for WHIP (RFC 9725) and WHEP.
//
// A WHIP client (OBS, GStreamer, a browser) POSTs an SDP offer with sendonly
// audio/video; we turn each m-section into mediasoup producer rtpParameters
// and answer recvonly. A WHEP client POSTs a recvonly offer; we read its codec
// capabilities, mediasoup picks what to send, and we answer sendonly.
//
// mediasoup's WebRtcTransport is ICE-lite with one bundled transport, so the
// answer is always: a=ice-lite, one BUNDLE group, our ICE/DTLS on every m-line.

var sdpTransform = require('sdp-transform');

var SUPPORTED_EXT_URIS = {
  'urn:ietf:params:rtp-hdrext:sdes:mid': 1,
  'urn:ietf:params:rtp-hdrext:ssrc-audio-level': 1,
  'http://www.webrtc.org/experiments/rtp-hdrext/abs-send-time': 1,
  'http://www.ietf.org/id/draft-holmer-rmcat-transport-wide-cc-extensions-01': 1,
  'urn:3gpp:video-orientation': 1
  // Not toffset: mediasoup 3.34 refuses it ("invalid RtpHeaderExtensionUri"),
  // which failed every Chrome WHIP publish. Browsers and OBS work without it.
};

function SdpError(message) { this.message = message; this.name = 'SdpError'; }
SdpError.prototype = Object.create(Error.prototype);

function parseFmtp(config) {
  var out = {};
  String(config || '').split(';').forEach(function(kv) {
    var i = kv.indexOf('=');
    if (i < 0) return;
    var k = kv.slice(0, i).trim();
    var v = kv.slice(i + 1).trim();
    if (!k) return;
    // profile-level-id is hex: '640028' must stay a string, not become a number.
    out[k] = (/^\d+$/.test(v) && k !== 'profile-level-id') ? Number(v) : v;
  });
  return out;
}

function fmtpString(params) {
  return Object.keys(params || {}).map(function(k) { return k + '=' + params[k]; }).join(';');
}

// Parse an offer into what both WHIP and WHEP need. Throws SdpError.
function parseOffer(sdp) {
  if (typeof sdp !== 'string' || sdp.length < 20 || sdp.length > 65536 || sdp.indexOf('v=0') !== 0) {
    throw new SdpError('body must be an SDP offer');
  }
  var s;
  try { s = sdpTransform.parse(sdp); } catch (e) { throw new SdpError('unparseable SDP'); }
  var media = s.media || [];
  if (!media.length) throw new SdpError('offer has no media');
  if (media.length > 4) throw new SdpError('too many m-lines');

  var fp = s.fingerprint || (media[0] && media[0].fingerprint);
  if (!fp || !fp.type || !fp.hash) throw new SdpError('offer has no DTLS fingerprint');
  var setup = media[0].setup || s.setup || 'actpass';
  var ufrag = media[0].iceUfrag || s.iceUfrag;
  var pwd = media[0].icePwd || s.icePwd;
  if (!ufrag || !pwd) throw new SdpError('offer has no ICE credentials');

  var sections = media.map(function(m, idx) {
    if (m.type !== 'audio' && m.type !== 'video') throw new SdpError('unsupported m-line: ' + m.type);
    if (m.port === 0) return { index: idx, kind: m.type, mid: m.mid != null ? String(m.mid) : String(idx), rejected: true };
    var fmtps = {};
    (m.fmtp || []).forEach(function(f) { fmtps[f.payload] = parseFmtp(f.config); });
    var fbs = {};
    (m.rtcpFb || []).forEach(function(f) {
      var key = String(f.payload);
      (fbs[key] = fbs[key] || []).push({ type: f.type, parameter: f.subtype || '' });
    });
    var codecs = (m.rtp || []).map(function(r) {
      var c = {
        mimeType: m.type + '/' + r.codec,
        payloadType: r.payload,
        clockRate: r.rate,
        parameters: fmtps[r.payload] || {},
        rtcpFeedback: (fbs[String(r.payload)] || []).concat(fbs['*'] || [])
      };
      if (m.type === 'audio') c.channels = r.encoding ? Number(r.encoding) : 1;
      return c;
    });
    var ssrcs = [];
    var cname = null;
    (m.ssrcs || []).forEach(function(x) {
      if (ssrcs.indexOf(x.id) < 0) ssrcs.push(x.id);
      if (x.attribute === 'cname' && !cname) cname = x.value;
    });
    var fid = null;
    (m.ssrcGroups || []).forEach(function(g) {
      if (g.semantics === 'FID') {
        var p = String(g.ssrcs).split(' ').map(Number);
        if (p.length === 2) fid = { ssrc: p[0], rtxSsrc: p[1] };
      }
    });
    return {
      index: idx,
      kind: m.type,
      mid: m.mid != null ? String(m.mid) : String(idx),
      direction: m.direction || 'sendrecv',
      codecs: codecs,
      extensions: (m.ext || []).map(function(e) { return { id: e.value, uri: e.uri }; }),
      ssrcs: ssrcs,
      fid: fid,
      cname: cname,
      rids: (m.rids || []).map(function(r) { return r.id; })
    };
  });

  return { fingerprint: { algorithm: fp.type.toLowerCase(), value: fp.hash }, setup: setup, sections: sections };
}

// Remote DTLS role → what we tell mediasoup, and the a=setup we answer with.
function dtlsRoles(offerSetup) {
  if (offerSetup === 'passive') return { remoteRole: 'server', answerSetup: 'active' };
  return { remoteRole: 'client', answerSetup: 'passive' }; // actpass / active
}

function isRtx(c) { return /\/rtx$/i.test(c.mimeType); }

// Candidate producer codecs for a WHIP m-section, in the offerer's order:
// [{ codec, rtx|null }]. mediasoup has the final say (transport.produce
// throws on a codec the router can't take); callers try them in turn.
function producerCandidates(section, routerCaps) {
  var supported = (routerCaps.codecs || []).filter(function(c) { return c.kind === section.kind && !isRtx(c); })
    .map(function(c) { return c.mimeType.toLowerCase(); });
  var out = [];
  section.codecs.forEach(function(c) {
    if (isRtx(c) || /\/(red|ulpfec|flexfec-03|cn|telephone-event)$/i.test(c.mimeType)) return;
    if (supported.indexOf(c.mimeType.toLowerCase()) < 0) return;
    if (/h264$/i.test(c.mimeType) && Number(c.parameters['packetization-mode'] || 0) !== 1) return;
    var rtx = null;
    section.codecs.forEach(function(r) {
      if (isRtx(r) && Number(r.parameters.apt) === c.payloadType) rtx = r;
    });
    out.push({ codec: c, rtx: rtx });
  });
  return out;
}

function producerRtpParameters(section, cand) {
  var codec = {
    mimeType: cand.codec.mimeType,
    payloadType: cand.codec.payloadType,
    clockRate: cand.codec.clockRate,
    parameters: cand.codec.parameters,
    rtcpFeedback: cand.codec.rtcpFeedback
  };
  if (cand.codec.channels) codec.channels = cand.codec.channels;
  var codecs = [codec];
  if (cand.rtx) codecs.push({ mimeType: cand.rtx.mimeType, payloadType: cand.rtx.payloadType, clockRate: cand.rtx.clockRate, parameters: { apt: cand.codec.payloadType }, rtcpFeedback: [] });

  var encoding = {};
  if (section.fid && section.fid.ssrc) {
    encoding.ssrc = section.fid.ssrc;
    if (cand.rtx) encoding.rtx = { ssrc: section.fid.rtxSsrc };
  } else if (section.ssrcs.length) {
    encoding.ssrc = section.ssrcs[0];
  }
  // No a=ssrc (e.g. some WHIP encoders): mediasoup routes by MID and learns the SSRC.
  return {
    mid: section.mid,
    codecs: codecs,
    headerExtensions: section.extensions.filter(function(e) { return SUPPORTED_EXT_URIS[e.uri]; }),
    encodings: [encoding],
    rtcp: { cname: section.cname || ('whip-' + section.mid), reducedSize: true }
  };
}

// WHEP: what the player can receive, as mediasoup RtpCapabilities.
function consumerCapabilities(offer) {
  var codecs = [];
  var exts = [];
  offer.sections.forEach(function(sec) {
    if (sec.rejected) return;
    sec.codecs.forEach(function(c) {
      var cap = { kind: sec.kind, mimeType: c.mimeType, preferredPayloadType: c.payloadType, clockRate: c.clockRate, parameters: c.parameters, rtcpFeedback: c.rtcpFeedback };
      if (c.channels) cap.channels = c.channels;
      codecs.push(cap);
    });
    sec.extensions.forEach(function(e) {
      if (!SUPPORTED_EXT_URIS[e.uri]) return;
      if (exts.some(function(x) { return x.kind === sec.kind && x.uri === e.uri; })) return;
      exts.push({ kind: sec.kind, uri: e.uri, preferredId: e.id, preferredEncrypt: false, direction: 'sendrecv' });
    });
  });
  return { codecs: codecs, headerExtensions: exts };
}

function candidateLines(iceCandidates) {
  return (iceCandidates || []).map(function(c) {
    var o = {
      foundation: c.foundation, component: 1, transport: c.protocol, priority: c.priority,
      ip: c.address || c.ip, port: c.port, type: c.type
    };
    if (c.protocol === 'tcp') o.tcptype = c.tcpType || 'passive';
    return o;
  });
}

function rtpLines(rtpParameters) {
  var rtp = [], fmtp = [], fb = [];
  rtpParameters.codecs.forEach(function(c) {
    var name = c.mimeType.split('/')[1];
    var r = { payload: c.payloadType, codec: name, rate: c.clockRate };
    if (c.channels && c.channels > 1) r.encoding = c.channels;
    rtp.push(r);
    var cfg = fmtpString(c.parameters);
    if (cfg) fmtp.push({ payload: c.payloadType, config: cfg });
    (c.rtcpFeedback || []).forEach(function(f) {
      var o = { payload: c.payloadType, type: f.type };
      if (f.parameter) o.subtype = f.parameter;
      fb.push(o);
    });
  });
  return { rtp: rtp, fmtp: fmtp, rtcpFb: fb, payloads: rtpParameters.codecs.map(function(c) { return c.payloadType; }).join(' ') };
}

// sections: [{ offerSection, rtpParameters|null, direction: 'recvonly'|'sendonly'|'inactive', msid? }]
function buildAnswer(offer, transport, sections) {
  var fps = (transport.dtlsParameters && transport.dtlsParameters.fingerprints) || [];
  var fp = fps.filter(function(f) { return f.algorithm === 'sha-256'; })[0] || fps[0];
  var roles = dtlsRoles(offer.setup);
  var cands = candidateLines(transport.iceCandidates);
  var mids = sections.map(function(s) { return s.offerSection.mid; });
  var sessionId = String(Date.now()) + String(Math.floor(Math.random() * 1000));

  var media = sections.map(function(s) {
    var sec = s.offerSection;
    var m = {
      type: sec.kind, port: 9, protocol: 'UDP/TLS/RTP/SAVPF',
      connection: { version: 4, ip: '0.0.0.0' },
      mid: sec.mid,
      iceUfrag: transport.iceParameters.usernameFragment,
      icePwd: transport.iceParameters.password,
      fingerprint: { type: fp.algorithm, hash: fp.value },
      setup: roles.answerSetup,
      candidates: cands,
      endOfCandidates: 'end-of-candidates',
      rtcpMux: 'rtcp-mux',
      rtcpRsize: 'rtcp-rsize',
      direction: s.rtpParameters ? s.direction : 'inactive'
    };
    if (s.rtpParameters) {
      var l = rtpLines(s.rtpParameters);
      m.rtp = l.rtp; m.fmtp = l.fmtp; m.rtcpFb = l.rtcpFb; m.payloads = l.payloads;
      m.ext = (s.rtpParameters.headerExtensions || []).map(function(e) { return { value: e.id, uri: e.uri }; });
      if (s.direction === 'sendonly') {
        var enc = s.rtpParameters.encodings[0] || {};
        var cname = (s.rtpParameters.rtcp && s.rtpParameters.rtcp.cname) || 'seewhy';
        var msid = s.msid || 'seewhy';
        m.msid = msid + ' ' + sec.kind + '-' + sec.mid;
        m.ssrcs = [{ id: enc.ssrc, attribute: 'cname', value: cname }];
        if (enc.rtx && enc.rtx.ssrc) {
          m.ssrcs.push({ id: enc.rtx.ssrc, attribute: 'cname', value: cname });
          m.ssrcGroups = [{ semantics: 'FID', ssrcs: enc.ssrc + ' ' + enc.rtx.ssrc }];
        }
      }
    } else {
      // Keep the offered formats so the m-line stays valid; nothing flows.
      m.rtp = sec.codecs.slice(0, 1).map(function(c) { return { payload: c.payloadType, codec: c.mimeType.split('/')[1], rate: c.clockRate }; });
      m.payloads = m.rtp.map(function(r) { return r.payload; }).join(' ');
    }
    return m;
  });

  return sdpTransform.write({
    version: 0,
    origin: { username: '-', sessionId: sessionId, sessionVersion: 2, netType: 'IN', ipVer: 4, address: '127.0.0.1' },
    name: '-',
    timing: { start: 0, stop: 0 },
    icelite: 'ice-lite',
    groups: [{ type: 'BUNDLE', mids: mids.join(' ') }],
    msidSemantic: { semantic: 'WMS', token: '*' },
    media: media
  });
}

module.exports = {
  SdpError: SdpError,
  parseOffer: parseOffer,
  dtlsRoles: dtlsRoles,
  producerCandidates: producerCandidates,
  producerRtpParameters: producerRtpParameters,
  consumerCapabilities: consumerCapabilities,
  buildAnswer: buildAnswer
};

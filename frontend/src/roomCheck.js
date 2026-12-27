// Room check: what this device actually receives from every camera in the
// room. Pure helpers (no DOM), shared with the server tests.

// One tile's verdict from two samples taken ~1 s apart.
// s: { name, own, frames0, frames1, time0, time1, width, camOff, hasAudio, audioLive, level }
export function tileVerdict(s) {
  var moving = (s.frames1 > s.frames0) || (s.time1 > s.time0 + 0.2);
  var picture = s.camOff ? 'off' : (s.width > 0 && moving ? 'ok' : (s.width > 0 ? 'frozen' : 'none'));
  var sound = !s.hasAudio ? 'none' : (!s.audioLive ? 'none' : (s.level > 0.01 ? 'ok' : 'quiet'));
  return { name: s.name || 'Someone', own: !!s.own, picture: picture, sound: sound };
}

// Pass when every other camera shows a moving picture (cameras turned off on
// purpose are skipped). Sound is reported, not required: people can be quiet.
export function overall(tiles) {
  var others = tiles.filter(function (t) { return !t.own && t.picture !== 'off'; });
  if (!others.length) return { pass: null, text: 'No other cameras yet' };
  var bad = others.filter(function (t) { return t.picture !== 'ok'; });
  return bad.length
    ? { pass: false, text: bad.length + ' of ' + others.length + ' camera' + (others.length === 1 ? '' : 's') + ' not coming through' }
    : { pass: true, text: 'All ' + others.length + ' camera' + (others.length === 1 ? '' : 's') + ' coming through' };
}

var PIC = { ok: 'moving picture', frozen: 'FROZEN', none: 'NO PICTURE', off: 'camera off' };
var SND = { ok: 'sound', quiet: 'connected, quiet', none: 'NO SOUND' };

// "relayed through TURN (UDP) · 42 ms" / "direct · 18 ms" for one transport
// route from rtcManager.connectionRoute(); '' when unknown.
export function routeLabel(r) {
  if (!r || r.route === 'unknown') return '';
  var p = r.protocol ? ' (' + String(r.protocol).toUpperCase() + ')' : '';
  return (r.route === 'relay' ? 'relayed through TURN' + p : 'direct' + p) + (r.rttMs != null ? ' \u00b7 ' + r.rttMs + ' ms' : '');
}

// The text testers paste into the results sheet. Never includes keys or links.
export function resultsText(r) {
  var lines = [
    'SeeWhy room check · ' + r.when,
    'Server: ' + (r.commit || 'unknown') + (r.turn === false ? ' · TURN OFF' : ''),
    'This device: ' + r.device + ' · ' + r.network + ' · ' + r.role + (r.direct ? ' · DIRECT mode' : ''),
    'Result: ' + r.summary
  ];
  if (r.route && (routeLabel(r.route.receive) || routeLabel(r.route.send))) {
    lines.splice(3, 0, 'Connection: receiving ' + (routeLabel(r.route.receive) || 'unknown') + (r.route.send ? ' / sending ' + (routeLabel(r.route.send) || 'unknown') : ''));
  }
  r.tiles.forEach(function (t) {
    if (t.own) { lines.push('- ' + t.name + ' (me): ' + PIC[t.picture]); return; }
    lines.push('- ' + t.name + ': ' + PIC[t.picture] + (t.secs != null ? ' after ' + t.secs + ' s' : '') + ', ' + SND[t.sound]);
  });
  return lines.join('\n');
}

// "Chrome 131 on Android" from a user agent string.
export function deviceLabel(ua) {
  var u = String(ua || '');
  var os = /iPhone|iPad/.test(u) ? (/iPad/.test(u) ? 'iPad' : 'iPhone') : /Android/.test(u) ? 'Android' : /Mac OS X/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : 'device';
  var m = /Edg\/(\d+)/.exec(u) || null, b = 'Edge';
  if (!m) { m = /Firefox\/(\d+)/.exec(u); b = 'Firefox'; }
  if (!m) { m = /CriOS\/(\d+)/.exec(u) || /Chrome\/(\d+)/.exec(u); b = 'Chrome'; }
  if (!m) { m = /Version\/(\d+).*Safari/.exec(u); b = 'Safari'; }
  return (m ? b + ' ' + m[1] : 'Browser') + ' on ' + os;
}

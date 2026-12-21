// Second app copy of frontend/src/media.js; keep the two in step.
// Camera and mic access shared by every screen that goes on air.
//
// Asking for camera and mic together fails as a whole when either one is
// missing, busy or refused, so a guest with no webcam (or who only allowed
// the mic) used to get nothing. openMedia asks for both, then falls back to
// each one alone, and returns whatever the person allowed.

function err(name, message) {
  var e = new Error(message || name);
  e.name = name;
  return e;
}

export function mediaSupported() {
  return !!(typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

// 'denied' | 'none' | 'busy' | 'insecure' | 'unsupported' | 'other'
export function reasonOf(e) {
  var n = e && e.name;
  if (n === 'NotAllowedError' || n === 'PermissionDeniedError' || n === 'SecurityError') {
    if (typeof window !== 'undefined' && window.isSecureContext === false) return 'insecure';
    return 'denied';
  }
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError' || n === 'ConstraintNotSatisfiedError') return 'none';
  if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return 'busy';
  if (n === 'InsecureContext') return 'insecure';
  if (n === 'Unsupported') return 'unsupported';
  return 'other';
}

// Plain words for a reason. `what` is 'camera', 'mic' or 'camera and mic'.
export function explain(reason, what) {
  var w = what || 'camera and mic';
  if (reason === 'denied') return 'Allow ' + w + ' access: tap the lock or camera icon by the address bar, choose Allow, then try again.';
  if (reason === 'none') return 'No ' + w + ' found on this device.';
  if (reason === 'busy') return 'Your ' + w + ' is in use by another app or tab. Close it, then try again.';
  if (reason === 'insecure') return 'Camera and mic only work on the secure (https) site.';
  if (reason === 'unsupported') return 'This browser can\u2019t use a camera or mic. Try Chrome, Safari or Firefox.';
  return 'Couldn\u2019t start your ' + w + '. Try again.';
}

// Pinned devices can vanish (unplugged, new phone); retry without the pin.
export function relax(c) {
  if (!c || c === true) return c;
  var out = {};
  Object.keys(c).forEach(function(k) {
    if (k === 'deviceId' || k === 'facingMode') {
      var v = c[k];
      if (v && typeof v === 'object' && v.exact) return; // drop the pin
      out[k] = v;
    } else {
      out[k] = c[k];
    }
  });
  return Object.keys(out).length ? out : true;
}

function pinned(c) {
  return !!(c && typeof c === 'object' && ((c.deviceId && c.deviceId.exact) || (c.facingMode && c.facingMode.exact)));
}

async function ask(gum, kind, c) {
  var req = kind === 'video' ? { video: c, audio: false } : { video: false, audio: c };
  try {
    return await gum(req);
  } catch (e) {
    if (pinned(c) && reasonOf(e) !== 'denied') {
      var r = kind === 'video' ? { video: relax(c), audio: false } : { video: false, audio: relax(c) };
      return await gum(r);
    }
    throw e;
  }
}

// openMedia({ video, audio }) -> { stream, video, audio, missing }
//   video/audio: constraints, true, or false to skip.
//   missing: { video: reason } / { audio: reason } for what didn't start.
// Throws (with .reason) only when nothing wanted could start.
export async function openMedia(want, opts) {
  want = want || { video: true, audio: true };
  var gum = (opts && opts.getUserMedia) || (mediaSupported() ? navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices) : null);
  var wantV = !!want.video, wantA = !!want.audio;
  if (!wantV && !wantA) throw Object.assign(err('TypeError', 'Nothing requested'), { reason: 'other' });
  if (!gum) {
    var insecure = typeof window !== 'undefined' && window.isSecureContext === false;
    var u = insecure ? err('InsecureContext') : err('Unsupported');
    u.reason = reasonOf(u);
    throw u;
  }

  // One prompt for both when possible.
  if (wantV && wantA) {
    try {
      var both = await gum({ video: want.video, audio: want.audio });
      return result(both, {});
    } catch (e) {
      // A denied combined prompt in most browsers denies both; still ask each
      // alone, since some let people allow one and block the other.
      void e;
    }
  }

  var tracks = [], missing = {}, firstErr = null;
  if (wantA) {
    try { (await ask(gum, 'audio', want.audio)).getTracks().forEach(function(t) { tracks.push(t); }); }
    catch (e) { missing.audio = reasonOf(e); firstErr = firstErr || e; }
  }
  if (wantV) {
    try { (await ask(gum, 'video', want.video)).getTracks().forEach(function(t) { tracks.push(t); }); }
    catch (e) { missing.video = reasonOf(e); firstErr = firstErr || e; }
  }
  if (!tracks.length) {
    // Prefer "denied" over "none" so people see the fix they can make.
    var reason = missing.audio === 'denied' || missing.video === 'denied' ? 'denied' : (missing.video || missing.audio || reasonOf(firstErr));
    var f = firstErr || err('NotFoundError');
    f.reason = reason;
    f.missing = missing;
    throw f;
  }
  var Stream = (opts && opts.MediaStream) || (typeof MediaStream !== 'undefined' ? MediaStream : null);
  var stream = Stream ? new Stream(tracks) : { getTracks: function() { return tracks; }, getVideoTracks: function() { return tracks.filter(function(t) { return t.kind === 'video'; }); }, getAudioTracks: function() { return tracks.filter(function(t) { return t.kind === 'audio'; }); } };
  return result(stream, missing);
}

function result(stream, missing) {
  return {
    stream: stream,
    video: stream.getVideoTracks().length > 0,
    audio: stream.getAudioTracks().length > 0,
    missing: missing,
  };
}

// Short label for what's missing, e.g. "Mic only: no camera found".
export function partialNote(res) {
  if (!res || !res.missing) return '';
  if (res.missing.video && res.audio) return 'Mic only \u2014 ' + (res.missing.video === 'denied' ? 'camera blocked' : res.missing.video === 'busy' ? 'camera in use' : 'no camera found');
  if (res.missing.audio && res.video) return 'Camera only \u2014 ' + (res.missing.audio === 'denied' ? 'mic blocked' : res.missing.audio === 'busy' ? 'mic in use' : 'no mic found');
  return '';
}

// Warm-up: ask once early so the real request doesn't prompt again; frees
// the devices straight away. Never throws.
export function warmUp(want) {
  return openMedia(want || { video: true, audio: true })
    .then(function(r) { r.stream.getTracks().forEach(function(t) { t.stop(); }); return r; })
    .catch(function() { return null; });
}

export function stopStream(s) {
  if (s && s.getTracks) s.getTracks().forEach(function(t) { try { t.stop(); } catch (e) { void e; } });
}

'use strict';

// Stream keys must never reach a log. FFmpeg prints its output URL, key and
// all, in its startup header ("Output #0, flv, to 'rtmp://…/KEY'") and in
// connection errors ("rtmp://…/KEY: Input/output error"), so its stderr is
// redacted before it is logged anywhere.

var Transform = require('stream').Transform;

// Last path segment of an RTMP(S) URL: where every platform puts the key.
var RTMP_URL_RE = /(rtmps?:\/\/[^\s'"]*\/)([^\s'"\/:]+)/gi;

function redact(text, keys) {
  var s = String(text);
  // Known keys first, wherever they appear (even outside a URL).
  (keys || []).forEach(function(k) {
    if (k) s = s.split(String(k)).join('<key>');
  });
  return s.replace(RTMP_URL_RE, '$1<key>');
}

// Keys of an FFmpeg command's FLV outputs (the URL after each '-f flv').
function outputKeys(args) {
  var keys = [];
  (args || []).forEach(function(a, i) {
    if (i > 0 && args[i - 1] === 'flv' && /^rtmps?:\/\//i.test(a)) {
      var seg = String(a).replace(/\/+$/, '').split('/').pop();
      if (seg) keys.push(seg);
    }
  });
  return keys;
}

// Transform stream that redacts whole lines: a key split across two stderr
// chunks is still caught. FFmpeg ends progress lines with \r, others with \n.
function stream(keys) {
  var buf = '';
  return new Transform({
    transform: function(chunk, enc, cb) {
      buf += chunk.toString();
      var cut = Math.max(buf.lastIndexOf('\n'), buf.lastIndexOf('\r'));
      var out = '';
      if (cut >= 0) {
        out = buf.slice(0, cut + 1);
        buf = buf.slice(cut + 1);
      } else if (buf.length > 8192) { // no line end at all: don't buffer forever
        out = buf;
        buf = '';
      }
      if (out) this.push(redact(out, keys));
      cb();
    },
    flush: function(cb) {
      if (buf) this.push(redact(buf, keys));
      buf = '';
      cb();
    }
  });
}

module.exports = { redact: redact, outputKeys: outputKeys, stream: stream };

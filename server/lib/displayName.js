'use strict';
// Everyone in a room has a display name: no anonymous viewers or panel guests.
// (The embedded player is separate: it plays over WHEP/HLS and never joins.)
// Placeholders the old "join anonymously" path handed out, or that clients
// fall back to, don't count as a name.
var PLACEHOLDER = /^(guest|viewer|anon|anonymous|user|unknown|null|undefined)[\s_-]*\d*$/i;

function clean(name) {
  var n = String(name == null ? '' : name).replace(/[\x00-\x1F\x7F]/g, '').trim();
  n = n.replace(/^[🛡✂🎤📡\s]+/u, '').trim(); // reserved system-message prefixes
  return n.slice(0, 32);
}

function isRealName(name) {
  var n = clean(name);
  return n.length >= 2 && !PLACEHOLDER.test(n);
}

module.exports = { clean: clean, isRealName: isRealName };

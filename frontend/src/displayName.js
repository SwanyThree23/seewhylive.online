// Everyone in a room needs a real display name (no anonymous viewers or
// panel guests). Mirrors server/lib/displayName.js.
var PLACEHOLDER = /^(guest|viewer|anon|anonymous|user|unknown|null|undefined)[\s_-]*\d*$/i;

export function cleanName(name) {
  return String(name == null ? '' : name).replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 32);
}

export function isRealName(name) {
  var n = cleanName(name);
  return n.length >= 2 && !PLACEHOLDER.test(n);
}

// The saved name, or '' when there is none or it is a leftover placeholder
// (e.g. "Guest4821" from the old "join anonymously" button).
export function savedName() {
  try { var n = localStorage.getItem('sw_username'); return isRealName(n) ? cleanName(n) : ''; } catch (e) { return ''; }
}

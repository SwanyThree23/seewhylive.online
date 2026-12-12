// The Sounds pad: built-in effects plus your own short clips, played through
// the music mixer so they go out with your mic (guests, viewers, restreams
// and recordings all hear them once, in sync). Your clips are kept in this
// browser (IndexedDB); nothing is uploaded.
import { titleOf } from './musicBed.js';

export var MAX_SOUNDS = 24;
export var MAX_SOUND_BYTES = 5 * 1024 * 1024;
export var MAX_LABEL = 24;

export function labelOf(name) {
  var t = titleOf(name);
  return t.length > MAX_LABEL ? t.slice(0, MAX_LABEL - 1) + '…' : t;
}

export function acceptSounds(files, already) {
  var ok = [], skipped = [];
  var room = MAX_SOUNDS - (already || 0);
  Array.prototype.forEach.call(files || [], function (f) {
    var audio = String(f.type || '').indexOf('audio/') === 0 || /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm)$/i.test(f.name || '');
    if (!audio) skipped.push({ name: f.name, why: 'not an audio file' });
    else if (f.size > MAX_SOUND_BYTES) skipped.push({ name: f.name, why: 'over 5 MB (sounds are for short clips: use Music for songs)' });
    else if (ok.length >= room) skipped.push({ name: f.name, why: 'pad is full (' + MAX_SOUNDS + ' sounds)' });
    else ok.push(f);
  });
  return { ok: ok, skipped: skipped };
}

// Number keys 1–9 then 0 fire the first ten pads.
export function keyIndex(key) {
  if (!/^[0-9]$/.test(String(key))) return -1;
  var n = Number(key);
  return n === 0 ? 9 : n - 1;
}

// Built-in sound labels are stored upper-case; show them in sentence case.
export function niceLabel(label) {
  var s = String(label || '').toLowerCase();
  if (s === 'lol' || s === 'goat') return s.toUpperCase();
  return s.replace(/(^|\s)\S/g, function (m) { return m.toUpperCase(); });
}

var DB = 'sw_sound_pad', STORE = 'sounds';
function open() {
  return new Promise(function (res, rej) {
    if (typeof indexedDB === 'undefined') { rej(new Error('no indexedDB')); return; }
    var r = indexedDB.open(DB, 1);
    r.onupgradeneeded = function () { r.result.createObjectStore(STORE, { keyPath: 'id' }); };
    r.onsuccess = function () { res(r.result); };
    r.onerror = function () { rej(r.error); };
  });
}
function tx(mode, fn) {
  return open().then(function (db) {
    return new Promise(function (res, rej) {
      var t = db.transaction(STORE, mode);
      var out = fn(t.objectStore(STORE));
      t.oncomplete = function () { db.close(); res(out && out.result !== undefined ? out.result : undefined); };
      t.onerror = function () { db.close(); rej(t.error); };
    });
  });
}
export function listMySounds() {
  return tx('readonly', function (s) { return s.getAll(); }).then(function (rows) {
    return (rows || []).sort(function (a, b) { return a.added - b.added; });
  }).catch(function () { return []; });
}
export function saveMySound(file) {
  var row = { id: 'my_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), label: labelOf(file.name), blob: file, added: Date.now() };
  return tx('readwrite', function (s) { s.put(row); }).then(function () { return row; });
}
export function deleteMySound(id) {
  return tx('readwrite', function (s) { s.delete(id); }).catch(function () {});
}

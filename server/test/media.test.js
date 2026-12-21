'use strict';
// frontend/src/media.js: keep whatever device the person allows.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '../../frontend/src/media.js')).href);
function track(kind) { return { kind, stop() { this.stopped = true; } }; }
function fakeStream(tracks) {
  return { getTracks: () => tracks, getVideoTracks: () => tracks.filter(t => t.kind === 'video'), getAudioTracks: () => tracks.filter(t => t.kind === 'audio') };
}
function E(name) { const e = new Error(name); e.name = name; return e; }
// devices: { video: 'ok'|errName, audio: 'ok'|errName }
function gumFor(devices, calls) {
  return async (req) => {
    calls && calls.push(req);
    const tr = [];
    for (const k of ['video', 'audio']) {
      if (!req[k]) continue;
      const st = devices[k];
      const c = req[k];
      if (st === 'pinned' && c && c.deviceId && c.deviceId.exact) throw E('OverconstrainedError');
      if (st !== 'ok' && st !== 'pinned') throw E(st);
      tr.push(track(k));
    }
    return fakeStream(tr);
  };
}
const MS = function(tracks) { return fakeStream(tracks); };

test('both devices: one request, both kept', async () => {
  const { openMedia } = await load();
  const calls = [];
  const r = await openMedia({ video: true, audio: true }, { getUserMedia: gumFor({ video: 'ok', audio: 'ok' }, calls), MediaStream: MS });
  assert.equal(calls.length, 1);
  assert.ok(r.video && r.audio);
});

test('no camera: still gets the mic, says so', async () => {
  const { openMedia, partialNote } = await load();
  const r = await openMedia({ video: true, audio: true }, { getUserMedia: gumFor({ video: 'NotFoundError', audio: 'ok' }), MediaStream: MS });
  assert.equal(r.video, false);
  assert.equal(r.audio, true);
  assert.equal(r.missing.video, 'none');
  assert.match(partialNote(r), /Mic only/);
});

test('camera blocked, mic allowed: mic kept', async () => {
  const { openMedia, partialNote } = await load();
  const r = await openMedia({ video: true, audio: true }, { getUserMedia: gumFor({ video: 'NotAllowedError', audio: 'ok' }), MediaStream: MS });
  assert.ok(r.audio && !r.video);
  assert.match(partialNote(r), /camera blocked/);
});

test('no mic: camera kept', async () => {
  const { openMedia, partialNote } = await load();
  const r = await openMedia({ video: true, audio: true }, { getUserMedia: gumFor({ video: 'ok', audio: 'NotFoundError' }), MediaStream: MS });
  assert.ok(r.video && !r.audio);
  assert.match(partialNote(r), /Camera only/);
});

test('saved camera unplugged: falls back to any camera', async () => {
  const { openMedia } = await load();
  const r = await openMedia({ video: { deviceId: { exact: 'gone' }, width: { ideal: 1280 } }, audio: true }, { getUserMedia: gumFor({ video: 'pinned', audio: 'ok' }), MediaStream: MS });
  assert.ok(r.video && r.audio);
});

test('everything blocked: throws with reason denied and plain advice', async () => {
  const { openMedia, explain } = await load();
  await assert.rejects(
    openMedia({ video: true, audio: true }, { getUserMedia: gumFor({ video: 'NotAllowedError', audio: 'NotAllowedError' }), MediaStream: MS }),
    (e) => { assert.equal(e.reason, 'denied'); assert.match(explain(e.reason), /Allow/); return true; });
});

test('no devices at all: reason none', async () => {
  const { openMedia } = await load();
  await assert.rejects(openMedia({ video: true, audio: true }, { getUserMedia: gumFor({ video: 'NotFoundError', audio: 'NotFoundError' }), MediaStream: MS }), (e) => e.reason === 'none');
});

test('mic only request never asks for the camera', async () => {
  const { openMedia } = await load();
  const calls = [];
  const r = await openMedia({ video: false, audio: true }, { getUserMedia: gumFor({ video: 'ok', audio: 'ok' }, calls), MediaStream: MS });
  assert.ok(r.audio && !r.video);
  assert.ok(calls.every(c => !c.video));
});

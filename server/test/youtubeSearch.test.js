'use strict';

// GET /api/youtube/search: the YouTube API key stays on the server.

var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var h = require('./helpers');
var youtubeSearch = require('../routes/youtubeSearch');

var calls = [];
var reply = { ok: true, status: 200, body: {} };
function fakeFetch(url) {
  calls.push(url);
  return Promise.resolve({ ok: reply.ok, status: reply.status, json: function() { return Promise.resolve(reply.body); } });
}
var key = 'SERVER-YT-KEY';
var api;
test.before(async function() {
  api = await h.startApi(youtubeSearch.create({ fetch: fakeFetch, getKey: function() { return key; }, perMinute: 1000 }));
});
test.after(function() { api.server.close(); });

function search(q, signedOut) {
  return h.call(api.base, 'GET', '/search?q=' + encodeURIComponent(q), signedOut ? {} : { user: 'u1' })
    .then(async function(r) { return { status: r.status, body: await r.json().catch(function() { return {}; }) }; });
}

test('youtube search: signed in, returns trimmed results; key only goes to Google', async function() {
  calls.length = 0;
  reply = { ok: true, status: 200, body: { items: [
    { id: { videoId: 'abc123' }, snippet: { title: 'Lo-fi', channelTitle: 'Chan', thumbnails: { default: { url: 'https://i.ytimg.com/a.jpg' } } } },
    { id: { channelId: 'not-a-video' }, snippet: { title: 'skip me' } }
  ] } };
  var r = await search('lofi beats');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { items: [{ id: 'abc123', title: 'Lo-fi', channel: 'Chan', thumb: 'https://i.ytimg.com/a.jpg' }] });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^https:\/\/www\.googleapis\.com\/youtube\/v3\/search\?/);
  assert.match(calls[0], /q=lofi%20beats/);
  assert.match(calls[0], /key=SERVER-YT-KEY/);
  assert.ok(!JSON.stringify(r.body).includes(key), 'key never returned');
});

test('youtube search: needs sign-in', async function() {
  var r = await search('x', true);
  assert.equal(r.status, 401);
});

test('youtube search: not configured is a quiet 503, upstream errors are not echoed', async function() {
  key = '';
  var r = await search('x');
  assert.equal(r.status, 503);
  assert.equal(r.body.available, false);
  key = 'SERVER-YT-KEY';
  reply = { ok: false, status: 403, body: { error: { message: 'API key SERVER-YT-KEY project 123 quota exceeded' } } };
  var u = await search('x');
  assert.equal(u.status, 502);
  assert.ok(!JSON.stringify(u.body).includes('SERVER-YT-KEY'));
  assert.ok(!JSON.stringify(u.body).includes('project'));
});

test('youtube search: no YouTube key in the browser bundle', function() {
  var src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'components', 'video', 'VideoSourcePicker.jsx'), 'utf8');
  assert.ok(!/VITE_YOUTUBE_API_KEY|googleapis\.com/.test(src));
  assert.ok(/\/youtube\/search\?q=/.test(src));
});

'use strict';
// The browser side of viewer sources (frontend/src/visitSource.js): buckets only.
var test = require('node:test');
var assert = require('node:assert');
var path = require('path');
var url = require('url');

test('visit buckets: source site, device and region', async function() {
  var m = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'frontend', 'src', 'visitSource.js')).href);
  var sourceOf = m.sourceOf, deviceOf = m.deviceOf, regionOf = m.regionOf;
    assert.equal(sourceOf('?room=x', 'https://www.youtube.com/watch?v=1'), 'youtube');
    assert.equal(sourceOf('?room=x', 'https://t.co/abc'), 'x');
    assert.equal(sourceOf('?room=x', 'https://mail.google.com/mail/u/0/'), 'email');
    assert.equal(sourceOf('?room=x', 'https://www.google.com/'), 'google');
    assert.equal(sourceOf('?room=x&src=qr', ''), 'qr');
    assert.equal(sourceOf('?room=x&utm_source=ig', ''), 'instagram');
    assert.equal(sourceOf('?room=x', ''), 'direct');
    assert.equal(sourceOf('?room=x', 'https://blog.example.com/'), 'other');
    assert.equal(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', true, 390), 'phone');
    assert.equal(deviceOf('Mozilla/5.0 (iPad; CPU OS 17_0)', true, 820), 'tablet');
    assert.equal(deviceOf('Mozilla/5.0 (Linux; Android 14; SM-X710)', true, 800), 'tablet');
    assert.equal(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', false, 1080), 'computer');
    assert.equal(regionOf('America/Chicago'), 'americas');
    assert.equal(regionOf('Australia/Sydney'), 'oceania');
    assert.equal(regionOf('UTC'), 'other');
});

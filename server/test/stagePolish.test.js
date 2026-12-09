'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');

var src = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
var ms  = fs.readFileSync(path.join(__dirname, '..', 'mediasoup.js'), 'utf8');

test('producer pause/resume broadcasts carry kind and owner', function() {
  assert.match(ms, /function getProducerInfo\(producerId\)[\s\S]*?return \{ kind: entry\.kind, guestId: entry\.guestId[,\s}]/);
  assert.match(ms, /getProducerInfo: getProducerInfo/);
  assert.match(src, /emit\('producer-paused', \{ producerId: producerId, kind: _ppInfo\.kind \|\| null, guestId: socket\.data\.guestId \}\)/);
  assert.match(src, /emit\('producer-resumed', \{ producerId: producerId, kind: _prInfo\.kind \|\| null, guestId: socket\.data\.guestId \}\)/);
});

test('pause/resume still require the caller to own the producer', function() {
  ['producer-pause', 'producer-resume'].forEach(function(ev) {
    var h = src.slice(src.indexOf("socket.on('" + ev + "'"));
    h = h.slice(0, h.indexOf('\n  });'));
    assert.match(h, /producerOwners\.get\(producerId\) !== socket\.data\.guestId\) return;/);
  });
});

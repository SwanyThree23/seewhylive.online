'use strict';
// nginx drops the server's add_header lines inside any location that has its
// own add_header. Every page location on the main site must repeat them.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const conf = fs.readFileSync(path.join(__dirname, '..', '..', 'nginx', 'nginx.conf'), 'utf8');

function block(start) {
  const i = conf.indexOf(start);
  assert.ok(i >= 0, 'missing ' + start);
  let depth = 0;
  for (let j = conf.indexOf('{', i); j < conf.length; j++) {
    if (conf[j] === '{') depth++;
    else if (conf[j] === '}' && --depth === 0) return conf.slice(i, j + 1);
  }
  throw new Error('unclosed ' + start);
}
// The block's own lines, without any nested location.
function own(b) {
  let out = '', depth = 0;
  for (const ch of b) { if (ch === '{') depth++; if (depth <= 1 && ch !== '}') out += ch; if (ch === '}') depth--; }
  return out;
}

test('nginx: the app page, its HTML and the service worker keep every security header', () => {
  for (const loc of ['location = /sw.js {', 'location ~* \\.html$ {']) {
    const b = own(block(loc));
    assert.match(b, /add_header Cache-Control/, loc + ' sets its own header (so it must repeat the rest)');
    for (const h of ['X-Frame-Options SAMEORIGIN', 'X-Content-Type-Options nosniff', 'Strict-Transport-Security', 'Referrer-Policy', 'Content-Security-Policy']) {
      assert.ok(b.includes('add_header ' + h), loc + ' is missing ' + h);
    }
    assert.ok(!/expires -1/.test(b), loc + ': no second Cache-Control from expires');
  }
  const assets = own(block('location ~* \\.(js|css'));
  assert.ok(assets.includes('add_header X-Content-Type-Options nosniff') && assets.includes('add_header Strict-Transport-Security'), 'assets keep nosniff and HSTS');
});

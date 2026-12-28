'use strict';
const test = require('node:test');
const assert = require('node:assert');
const rn = require('../lib/recordingNames');

test('recording names: clean titles and safe file names', () => {
  assert.strictEqual(rn.cleanTitle('  Episode 12\nwith <Gus>  '), 'Episode 12 with Gus');
  assert.strictEqual(rn.cleanTitle(null), '');
  assert.strictEqual(rn.cleanTitle('x'.repeat(200)).length, rn.MAX);
  assert.strictEqual(rn.fileBase('Épisode 12: "Live"', 'Gus Green', 'abc'), 'Episode-12-Live-Gus-Green');
  assert.strictEqual(rn.fileBase('', 'Gus Green', 'c0631b1a'), 'c0631b1a', 'no name keeps the old id');
  assert.strictEqual(rn.fileBase('../../etc/passwd', '', ''), 'etc-passwd');
  assert.strictEqual(rn.fileBase('🎉🎉', '', ''), 'recording');
  assert.doesNotMatch(rn.fileBase('a"b\\c\r\nd', 'x/y', ''), /["\\\r\n/]/);
});

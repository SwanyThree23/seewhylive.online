'use strict';
var test = require('node:test');
var assert = require('node:assert');
var q = require('../lib/promptSqueeze');

function show(n) {
  var out = [];
  for (var i = 0; i < n; i++) {
    var ts = '[' + String(Math.floor(i / 60)).padStart(2, '0') + ':' + String(i % 60).padStart(2, '0') + '] ';
    out.push(ts + (i % 9 === 0 ? 'Yeah.' : i % 13 === 0 ? 'The raffle winner is Dana with 1,250 points, not Marco.' : 'um so you know we are just hanging out and talking about the the stuff that is going on today ' + i));
  }
  out.push('[99:59] Final word: tickets are $20, not free, see you Friday.');
  return out.join('\n');
}

test('filler, stutters and empty lines go; meaning stays', function() {
  assert.strictEqual(q.cleanSpeech('Um, so I I I think, you know, the price is $20 and uh it is not free.'), 'so I think, the price is $20 and it is not free.');
  var g = q.dropGlue('So the price of the ticket is $20 and it is not free for the VIP section, minus 10% at 9 pm. I like it.');
  ['$20', 'not', 'VIP', 'minus', '10%', '9', 'like'].forEach(function(w) { assert.ok(g.indexOf(w) !== -1, w + ' kept in: ' + g); });
  assert.ok(!/\bthe\b/.test(g) && !/\bof\b/.test(g));
});

test('a short show only loses filler; a long one fits its budget and keeps its ending', function() {
  var small = q.squeeze(show(20), 60000);
  assert.deepStrictEqual(small.steps, ['filler']);
  assert.ok(small.text.indexOf('the stuff') !== -1, 'glue words stay when it already fits');
  var big = q.squeeze(show(900), 8000);
  assert.ok(big.after <= 8000, big.after);
  assert.ok(big.whole && big.steps.indexOf('cut') === -1, 'nothing cut off the end');
  assert.match(big.text, /\[99:59\] Final word: tickets \$20, not free, see you Friday\./);
  assert.match(big.text, /Dana 1,250 points, not Marco/);
  assert.ok(big.savedPct > 50 && big.tokensAfter < big.tokensBefore);
  assert.ok(!/\bum\b/.test(big.text));
  // Lines keep their order and timestamps.
  var stamps = big.text.split('\n').map(function(l) { return l.slice(1, 6); });
  assert.deepStrictEqual(stamps.slice().sort(), stamps);
});

test('fillerOnly never drops words or lines', function() {
  var r = q.squeeze(show(900), 8000, { fillerOnly: true });
  assert.ok(r.text.indexOf('the stuff') !== -1 && r.droppedLines === 0);
  assert.ok(r.steps.indexOf('cut') !== -1 && r.text.length <= 8000 + 20);
});

test('Remix Studio and the notebook send the squeezed show to the AI, not the raw one', function() {
  var fs = require('fs'); var path = require('path');
  var rs = fs.readFileSync(path.join(__dirname, '..', 'lib', 'showRemix.js'), 'utf8');
  assert.ok(!/<transcript>\\n' \+ asText\(row\)/.test(rs));
  assert.equal((rs.match(/<transcript>\\n' \+ forAI\(row/g) || []).length, 2);
  assert.match(rs, /fillerOnly: kind === 'clean'/);
  var nb = fs.readFileSync(path.join(__dirname, '..', 'lib', 'showNotebook.js'), 'utf8');
  assert.match(nb, /showRemixLib\.forAI\(s\.row, each\)\.text/);
});

'use strict';
// Squeeze a long show transcript before it goes to an AI, so the AI reads the
// whole show (not just the first hour) for fewer tokens. Runs locally: nothing
// is sent anywhere and no model is used.
//
// Speech is full of words that carry almost no information. In order, until
// the text fits its budget:
//   1. always: spoken filler (um, uh, you know...), stutters ("I I I"),
//      back-to-back repeated lines, and lines that are only "yeah" / "okay".
//   2. if still too long: glue words (the, a, of, is...) inside lines.
//   3. if still too long: whole lines that say least (most predictable words,
//      scored by how rare each word is in this show), spread across the whole
//      show instead of cutting off the end. The first and last lines stay.
// Always kept: timestamps, numbers and units, money, symbols such as - + % $,
// negations (not, no, never, n't, without...), words with capitals (names),
// and every line's order.

var FILLER_PHRASES = /\b(?:you know|i mean|kind of like|sort of like)\b,?\s*/gi;
var FILLER_WORDS = /(^|\s)(?:u+m+|u+h+m*|e+r+m*|a+h+|hmm+|mm+-?hmm+|uh-huh)[,.!?]*(?=\s|$)/gi;
var STUTTER = /\b(\w+)(?:[\s,]+\1\b)+/gi;
var EMPTY_LINE = /^(?:yeah|yes|yep|ok(?:ay)?|right|sure|cool|nice|wow|oh|so|alright|all right|mhm|hm+)[\s.,!?]*$/i;

// Glue words: dropped only in step 2. Never negations, never numbers.
var GLUE = new Set(('a an the of to in on at for from by with as is are was were be been being am ' +
  'that this these those it its it\'s there here then than just really very actually basically literally ' +
  'and so well gonna wanna kinda sorta pretty quite also too into onto').split(/\s+/));
var KEEP = /^(?:not|no|never|nor|none|nothing|nobody|without|cannot|can't|won't|don't|doesn't|didn't|isn't|aren't|wasn't|weren't|shouldn't|wouldn't|couldn't|haven't|hasn't|hadn't|but|except|only|if|unless|before|after|minus|plus|less|more|most|least|all|every|each)$/i;
var SPECIAL = /[0-9$€£¥%+\-=<>/#@&*×÷]/;

function tokensOf(chars) { return Math.ceil(chars / 4); }

function splitLine(line) {
  var m = /^(\[\d{1,3}:\d{2}(?::\d{2})?\]\s*)(.*)$/.exec(line);
  return m ? { stamp: m[1], text: m[2] } : { stamp: '', text: line };
}

function cleanSpeech(text) {
  return text.replace(FILLER_PHRASES, '').replace(FILLER_WORDS, '$1').replace(STUTTER, '$1')
    .replace(/\s+([,.!?])/g, '$1').replace(/,\s*,/g, ',').replace(/\s{2,}/g, ' ').replace(/^[,\s]+/, '').trim();
}

function dropGlue(text) {
  return text.split(/\s+/).filter(function(w) {
    if (!w) return false;
    var bare = w.replace(/^[^\w'$€£-]+|[^\w'%]+$/g, '');
    if (!bare) return true;
    if (SPECIAL.test(w) || KEEP.test(bare) || /[A-Z]/.test(bare.slice(1)) ) return true;
    return !GLUE.has(bare.toLowerCase());
  }).join(' ');
}

function wordsOf(text) { return (text.toLowerCase().match(/[a-z0-9$%'-]+/g) || []); }

// budget: characters allowed. Returns { text, before, after, savedPct, steps, droppedLines, whole }.
// opts.fillerOnly: step 1 only (for a clean rewrite of the transcript itself).
function squeeze(input, budget, opts) {
  var raw = String(input || '');
  var before = raw.length;
  budget = Math.max(200, Math.floor(budget || 60000));
  var steps = [];
  var lines = raw.split('\n').map(splitLine);
  var prev = '';
  lines = lines.map(function(l) { return { stamp: l.stamp, text: cleanSpeech(l.text) }; }).filter(function(l, i, all) {
    var key = l.text.toLowerCase();
    var keep = l.text && !(EMPTY_LINE.test(l.text) && i !== 0 && i !== all.length - 1) && key !== prev;
    if (keep) prev = key;
    return keep;
  });
  steps.push('filler');
  var size = function() { return lines.reduce(function(n, l) { return n + l.stamp.length + l.text.length + 1; }, 0); };
  var light = !!(opts && opts.fillerOnly);
  if (size() > budget && !light) {
    lines = lines.map(function(l) { return { stamp: l.stamp, text: dropGlue(l.text) || l.text }; });
    steps.push('glue');
  }
  var dropped = 0;
  if (size() > budget && lines.length > 2 && !light) {
    // Self-information: a word said once in the show tells the AI more than one
    // said 300 times. A line's score is the average surprise of its words.
    var freq = {}; var total = 0;
    lines.forEach(function(l) { wordsOf(l.text).forEach(function(w) { freq[w] = (freq[w] || 0) + 1; total++; }); });
    var scored = lines.map(function(l, i) {
      var ws = wordsOf(l.text);
      var info = ws.reduce(function(n, w) { return n + Math.log2(total / freq[w]); }, 0);
      if (SPECIAL.test(l.text)) info *= 1.5; // numbers, prices, scores
      return { i: i, score: ws.length ? info / Math.sqrt(ws.length) : 0, len: l.stamp.length + l.text.length + 1 };
    });
    // A line said again later (a catchphrase, a repeated ask) goes first.
    var seen = new Set();
    scored.forEach(function(x) { var key = lines[x.i].text.toLowerCase(); if (seen.has(key)) x.score = -1; else seen.add(key); });
    var order = scored.slice(1, -1).sort(function(a, b) { return a.score - b.score; });
    var cut = new Set(); var have = size();
    for (var k = 0; k < order.length && have > budget; k++) { cut.add(order[k].i); have -= order[k].len; }
    dropped = cut.size;
    lines = lines.filter(function(l, i) { return !cut.has(i); });
    steps.push('lines');
  }
  var text = lines.map(function(l) { return l.stamp + l.text; }).join('\n');
  if (text.length > budget) { text = text.slice(0, budget) + '\n[cut for length]'; steps.push('cut'); }
  return { text: text, before: before, after: text.length, savedPct: before ? Math.max(0, Math.round((1 - text.length / before) * 100)) : 0,
    tokensBefore: tokensOf(before), tokensAfter: tokensOf(text.length), steps: steps, droppedLines: dropped, whole: steps.indexOf('cut') === -1 };
}

module.exports = { squeeze: squeeze, cleanSpeech: cleanSpeech, dropGlue: dropGlue, tokensOf: tokensOf };

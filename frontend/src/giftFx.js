// Stage gift animations (GiftBurst.jsx). The room's 'gift-received' handler
// calls emitGift(); this decides what plays: one gift at a time, repeats from
// the same fan within 3 s fold into "×N", a short queue so a gift storm
// never turns into a minute of animations.

export var COMBO_MS = 3000;
export var MAX_QUEUE = 8;

// Bigger gifts get a bigger moment. valueCents -> 'small' | 'medium' | 'big'
export function giftTier(valueCents) {
  var c = Number(valueCents) || 0;
  if (c >= 2000) return 'big';
  if (c >= 500) return 'medium';
  return 'small';
}

export var DURATION_MS = { small: 2400, medium: 3400, big: 5000 };

function clean(s, max) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}

// gift-received payload -> what the stage shows.
export function toBurst(g, now) {
  var emoji = clean(g && g.emoji, 8) || '🎁';
  return {
    key: String((g && g.id) || now) + ':' + now,
    from: clean(g && g.fromUser, 40) || 'Someone',
    emoji: emoji,
    name: clean(g && g.name, 40) || 'a gift',
    valueCents: Math.max(0, Math.floor(Number(g && g.valueCents) || 0)),
    tier: giftTier(g && g.valueCents),
    count: 1,
    at: now,
  };
}

export function createGiftQueue(opts) {
  opts = opts || {};
  var now = opts.now || Date.now;
  var current = null;
  var queue = [];

  function sameFan(a, b) { return a && b && a.from === b.from && a.emoji === b.emoji; }

  // -> 'combo' (folded into what's playing or waiting), 'queued', 'dropped'
  function push(g) {
    var b = toBurst(g, now());
    if (current && sameFan(current, b) && b.at - current.at < COMBO_MS + DURATION_MS[current.tier]) {
      current.count += 1; current.valueCents += b.valueCents; current.tier = giftTier(current.valueCents);
      return 'combo';
    }
    var last = queue[queue.length - 1];
    if (last && sameFan(last, b)) { last.count += 1; last.valueCents += b.valueCents; last.tier = giftTier(last.valueCents); return 'combo'; }
    if (queue.length >= MAX_QUEUE) {
      // Keep the moment for a big gift: drop the oldest small one instead.
      var i = queue.findIndex(function(x) { return x.tier === 'small'; });
      if (b.tier === 'small' || i < 0) return 'dropped';
      queue.splice(i, 1);
    }
    queue.push(b);
    return 'queued';
  }
  // The next burst to play, or null.
  function next() { current = queue.shift() || null; if (current) current.at = now(); return current; }
  function playing() { return current; }
  function size() { return queue.length; }
  return { push: push, next: next, playing: playing, size: size };
}

// One shared queue per page, like relayStatus.
var listeners = new Set();
export function emitGift(g) { listeners.forEach(function(cb) { try { cb(g); } catch (e) {} }); }
export function onGift(cb) { listeners.add(cb); return function() { listeners.delete(cb); }; }

export function burstLabel(b) {
  return b.from + ' sent ' + b.emoji + ' ' + b.name + (b.count > 1 ? ' ×' + b.count : '');
}

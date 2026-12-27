// The gift card page (server/lib/giftCards.js):
//   ?song=<id> | ?replay=<id>   buy a gift card for that item's creator
//   ?gift_session=<cs_…>        back from Stripe: the card's link to send
//   ?card=<secret>              the card holder: balance and what to spend it on
var ID_RE = /^[A-Za-z0-9_-]{12}$/;
var SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
var TOKEN_RE = /^[A-Za-z0-9_-]{24}$/;
var q = new URLSearchParams(window.location.search);
var $ = function(k) { return document.getElementById(k); };
function dollars(c) { return '$' + (c / 100).toFixed(c % 100 ? 2 : 0); }
function show(k) { ['loading', 'none', 'buy', 'ready', 'have'].forEach(function(x) { $(x).hidden = x !== k; }); }
function json(r) { return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok) throw new Error(j.error || 'Something went wrong.'); return j; }); }
function post(url, body) { return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(json); }

var song = ID_RE.test(q.get('song') || '') ? q.get('song') : '';
var replay = ID_RE.test(q.get('replay') || '') ? q.get('replay') : '';
var session = SESSION_RE.test(q.get('gift_session') || '') ? q.get('gift_session') : '';
var card = TOKEN_RE.test(q.get('card') || '') ? q.get('card') : '';

if (song || replay) {
  var src = song ? { song: song } : { replay: replay };
  fetch('/api/gift-cards/for?' + new URLSearchParams(src)).then(json).then(function(f) {
    $('buyfor').textContent = 'for ' + f.creatorName + '’s shop';
    $('buynote').textContent = 'Spend it on ' + f.creatorName + '’s songs, episodes and replays.';
    var pick = f.amounts.indexOf(2500) >= 0 ? 2500 : f.amounts[0];
    function paint() {
      $('buyamt').textContent = dollars(pick);
      $('pay').textContent = 'Buy ' + dollars(pick) + ' gift card';
      Array.prototype.forEach.call($('amts').children, function(b) { b.setAttribute('aria-pressed', String(+b.dataset.c === pick)); });
    }
    f.amounts.forEach(function(c) {
      var b = document.createElement('button');
      b.type = 'button'; b.dataset.c = c; b.textContent = dollars(c); b.setAttribute('data-testid', 'gift-amount-' + c);
      b.addEventListener('click', function() { pick = c; paint(); });
      $('amts').appendChild(b);
    });
    paint();
    if (!f.open) { $('pay').disabled = true; $('msg').textContent = f.creatorName + ' isn’t selling gift cards right now.'; }
    $('pay').addEventListener('click', function() {
      $('pay').disabled = true; $('msg').textContent = '';
      post('/api/gift-cards/buy', Object.assign({ cents: pick }, src)).then(function(j) {
        if (!/^https:\/\/checkout\.stripe\.com\//.test(j.url || '')) throw new Error('Checkout could not open.');
        window.location.href = j.url;
      }).catch(function(e) { $('msg').textContent = e.message + ' Nothing was charged.'; $('pay').disabled = false; });
    });
    show('buy');
  }).catch(function(e) { $('nonewhy').textContent = e.message; $('none').querySelector('h1').textContent = 'Gift cards aren’t available here'; show('none'); });
} else if (session) {
  post('/api/gift-cards/claim', { session: session }).then(function(c) {
    $('readyamt').textContent = dollars(c.cents);
    $('readyfor').textContent = 'for ' + c.creatorName + '’s shop';
    $('link').value = c.link;
    $('copy').addEventListener('click', function() {
      $('link').select();
      Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(c.link)).then(function() { $('copy').textContent = 'Copied'; }, function() { document.execCommand('copy'); });
    });
    if (navigator.share) {
      $('share').hidden = false;
      $('share').addEventListener('click', function() { navigator.share({ title: 'A gift card for you', text: 'A ' + dollars(c.cents) + ' gift card for ' + c.creatorName + '’s shop on SeeWhy LIVE', url: c.link }).catch(function() {}); });
    }
    show('ready');
  }).catch(function(e) { $('nonewhy').textContent = e.message + ' If you just paid, wait a moment and reload this page.'; $('none').querySelector('h1').textContent = 'We couldn’t find this gift card yet'; show('none'); });
} else if (card) {
  fetch('/api/gift-cards/card/' + card).then(json).then(function(c) {
    // Remembered on this device so the song and replay pages can offer it at checkout.
    try { localStorage.setItem('sw_gift', JSON.stringify({ t: card, n: c.creatorName })); } catch (e) { /* private mode */ }
    $('haveamt').textContent = dollars(c.balanceCents);
    $('havefor').textContent = 'for ' + c.creatorName + '’s shop';
    $('havetitle').textContent = c.balanceCents ? 'You have a gift card!' : 'This gift card has been spent';
    $('havenote').textContent = c.balanceCents
      ? dollars(c.balanceCents) + ' left of ' + dollars(c.cents) + '. Pick something below; the card is used at checkout on this device. It never expires.'
      : 'Thanks for supporting ' + c.creatorName + '.';
    var box = $('items');
    if (!c.items.length) box.textContent = c.creatorName + ' has nothing for sale right now. Keep this link: the card never expires.';
    c.items.forEach(function(x) {
      var a = document.createElement('a');
      var path = String(x.url || '').replace(/^https?:\/\/[^/]+/, '');
      if (!/^\/(song|replay)\.html\?id=[A-Za-z0-9_-]{12}$/.test(path)) return;
      a.href = path; a.className = 'item';
      var t = document.createElement('span'); t.textContent = (x.kind === 'replay' ? '🎬 ' : '🎵 ') + x.title;
      var p = document.createElement('span'); p.textContent = dollars(x.priceCents);
      a.appendChild(t); a.appendChild(p); box.appendChild(a);
    });
    show('have');
  }).catch(function() { show('none'); });
} else show('none');

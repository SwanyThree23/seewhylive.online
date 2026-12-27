// The public replay page (replay.html?id=<replay>): preview, buy, download.
import { attachCode, attachGift, showMore } from '../saleCode.js';
var ID_RE = /^[A-Za-z0-9_-]{12}$/;
var SESSION_RE = /^(cs_(test|live)_[A-Za-z0-9]{10,200}|gc_[A-Za-z0-9]{24})$/; // gc_: paid in full with a gift card
var q = new URLSearchParams(window.location.search);
var id = ID_RE.test(q.get('id') || '') ? q.get('id') : '';
var session = SESSION_RE.test(q.get('replay_session') || '') ? q.get('replay_session') : '';
var $ = function(k) { return document.getElementById(k); };
var base = '/api/replay-sales/' + encodeURIComponent(id);
var codeBox = attachCode({ onChange: function() { if (giftBox) giftBox.refresh(); }, base: base, buy: document.getElementById('buy'), label: function(p) { return 'Buy replay · ' + p; } });
var giftBox = attachGift({ base: base, buy: document.getElementById('buy'), codeBox: codeBox, give: '/gift.html?replay=' + encodeURIComponent(id), label: function(p) { return 'Buy replay · ' + p; } });

function show(k) { ['loading', 'none', 'replay'].forEach(function(x) { $(x).hidden = x !== k; }); }
function dollars(c) { return '$' + (c / 100).toFixed(2); }

if (!id) show('none');
else fetch(base).then(function(r) { return r.ok ? r.json() : null; }).then(function(s) {
  if (!s && session) {
    // Bought, but no longer for sale: the download still works.
    document.title = 'Your replay · SeeWhy LIVE';
    $('title').textContent = 'Your replay';
    $('preview').parentNode.hidden = true;
    $('buy').hidden = true;
    $('paid').hidden = false;
    $('dl').href = base + '/download?session=' + encodeURIComponent(session);
    return show('replay');
  }
  if (!s) return show('none');
  document.title = s.title + ' · SeeWhy LIVE';
  $('title').textContent = s.title;
  $('by').textContent = 'by ' + s.creatorName;
  $('meta').textContent = 'Live replay · ' + s.date + (s.minutes ? ' · ' + s.minutes + ' min' : '');
  $('preview').src = base + '/preview';
  $('buy').textContent = 'Buy replay · ' + dollars(s.priceCents);
  $('buy').disabled = !s.open;
  if (s.open && !session) { codeBox.setPrice(s.priceCents); giftBox.start(); } else { codeBox.hide(); giftBox.hide(); }
  $('closed').hidden = !!s.open;
  if (session) {
    $('paid').hidden = false;
    if (/^gc_/.test(session)) { var pn = $('paid').querySelector('.note'); if (pn) pn.textContent = 'Paid with your gift card. Bookmark this page: the download link works 5 times for 30 days.'; }
    $('dl').href = base + '/download?session=' + encodeURIComponent(session);
    $('buy').hidden = true;
    showMore($('paid'), s.creatorName, s.more);
  }
  show('replay');
}).catch(function() { show('none'); });

$('buy').addEventListener('click', function() {
  $('buy').disabled = true;
  $('msg').textContent = '';
  fetch(base + '/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: codeBox.code(), gift: giftBox.gift() }) }).then(function(r) {
    return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok || !j.url) throw new Error(j.error || 'Checkout could not open.'); return j; });
  }).then(function(j) {
    // A gift card that covers it all comes straight back to this page, already paid.
    var same = new RegExp('^/replay\\.html\\?id=[A-Za-z0-9_-]{12}&replay_session=gc_[A-Za-z0-9]{24}$');
    if (!/^https:\/\/checkout\.stripe\.com\//.test(j.url) && !same.test(j.url)) throw new Error('Checkout could not open.');
    window.location.href = j.url;
  }).catch(function(e) { $('msg').textContent = e.message + ' Nothing was charged.'; $('buy').disabled = false; });
});

// The public song page (song.html?id=<listing>): preview, buy, download.
import { attachCode, attachGift, showMore } from '../saleCode.js';
var ID_RE = /^[A-Za-z0-9_-]{12}$/;
var SESSION_RE = /^(cs_(test|live)_[A-Za-z0-9]{10,200}|gc_[A-Za-z0-9]{24})$/; // gc_: paid in full with a gift card
var q = new URLSearchParams(window.location.search);
var id = ID_RE.test(q.get('id') || '') ? q.get('id') : '';
var session = SESSION_RE.test(q.get('song_session') || '') ? q.get('song_session') : '';
var $ = function(k) { return document.getElementById(k); };
var base = '/api/songs/' + encodeURIComponent(id);
var codeBox = attachCode({ onChange: function() { if (giftBox) giftBox.refresh(); }, base: base, buy: document.getElementById('buy'), label: function(p) { return (kind === 'drama' ? 'Buy episode · ' : 'Buy MP3 · ') + p; } });
var giftBox = attachGift({ base: base, buy: document.getElementById('buy'), codeBox: codeBox, give: '/gift.html?song=' + encodeURIComponent(id), label: function(p) { return (kind === 'drama' ? 'Buy episode · ' : 'Buy MP3 · ') + p; } });
var kind = 'song';

function show(k) { ['loading', 'none', 'song'].forEach(function(x) { $(x).hidden = x !== k; }); }
function dollars(c) { return '$' + (c / 100).toFixed(2); }

if (!id) show('none');
else fetch(base).then(function(r) { return r.ok ? r.json() : null; }).then(function(s) {
  if (!s) return show('none');
  document.title = s.title + ' · SeeWhy LIVE';
  $('title').textContent = s.title;
  $('by').textContent = 'by ' + s.creatorName;
  if (s.story) { $('story').textContent = s.story; $('story').hidden = false; }
  if (s.kind === 'drama') {
    $('art').textContent = '🎬';
    $('terms').textContent = s.free ? 'Free to listen and download. Made with Remix Studio by the creator.' : 'Secure payment by Stripe. You get the full episode as an MP3 download. 90% goes to the creator.';
    $('none').querySelector('h1').textContent = 'This episode isn\u2019t available';
    if (s.series) { $('ep').textContent = 'Episode ' + s.episode + ' · ' + s.series; $('ep').hidden = false; }
  }
  if (s.episodes && s.episodes.length > 1) {
    s.episodes.forEach(function(e) {
      var li = document.createElement('li');
      var label = 'Episode ' + e.episode + ': ' + e.title + (e.free ? ' (free)' : ' · ' + dollars(e.priceCents));
      if (e.current) { var b = document.createElement('strong'); b.textContent = label + ' (this one)'; li.appendChild(b); }
      else { var a = document.createElement('a'); a.href = '/song.html?id=' + encodeURIComponent(e.id); a.textContent = label; li.appendChild(a); }
      $('eplist').appendChild(li);
    });
    $('eps').hidden = false;
  }
  if (s.free) {
    // A free episode: the whole thing plays here, no checkout.
    $('free').hidden = false;
    $('full').src = base + '/listen';
    $('freedl').href = base + '/download';
    $('preview').parentNode.hidden = true;
    $('buy').hidden = true;
    show('song');
    return;
  }
  $('preview').src = base + '/preview';
  $('buy').textContent = (s.kind === 'drama' ? 'Buy episode · ' : 'Buy MP3 · ') + dollars(s.priceCents);
  $('buy').disabled = !s.open;
  kind = s.kind;
  if (s.open && !session) { codeBox.setPrice(s.priceCents); giftBox.start(); } else { codeBox.hide(); giftBox.hide(); }
  $('closed').hidden = !!s.open;
  if (session) {
    $('paid').hidden = false;
    if (/^gc_/.test(session)) { var pn = $('paid').querySelector('.note'); if (pn) pn.textContent = 'Paid with your gift card. Bookmark this page: the download link works 5 times for 30 days.'; }
    $('dl').href = base + '/download?session=' + encodeURIComponent(session);
    $('buy').hidden = true;
    showMore($('paid'), s.creatorName, s.more);
  }
  show('song');
}).catch(function() { show('none'); });

$('buy').addEventListener('click', function() {
  $('buy').disabled = true;
  $('msg').textContent = '';
  fetch(base + '/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: codeBox.code(), gift: giftBox.gift() }) }).then(function(r) {
    return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok || !j.url) throw new Error(j.error || 'Checkout could not open.'); return j; });
  }).then(function(j) {
    // A gift card that covers it all comes straight back to this page, already paid.
    var same = new RegExp('^/song\\.html\\?id=[A-Za-z0-9_-]{12}&song_session=gc_[A-Za-z0-9]{24}$');
    if (!/^https:\/\/checkout\.stripe\.com\//.test(j.url) && !same.test(j.url)) throw new Error('Checkout could not open.');
    window.location.href = j.url;
  }).catch(function(e) { $('msg').textContent = e.message + ' Nothing was charged.'; $('buy').disabled = false; });
});

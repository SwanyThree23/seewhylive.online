// The public song page (song.html?id=<listing>): preview, buy, download.
var ID_RE = /^[A-Za-z0-9_-]{12}$/;
var SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
var q = new URLSearchParams(window.location.search);
var id = ID_RE.test(q.get('id') || '') ? q.get('id') : '';
var session = SESSION_RE.test(q.get('song_session') || '') ? q.get('song_session') : '';
var $ = function(k) { return document.getElementById(k); };
var base = '/api/songs/' + encodeURIComponent(id);

function show(k) { ['loading', 'none', 'song'].forEach(function(x) { $(x).hidden = x !== k; }); }
function dollars(c) { return '$' + (c / 100).toFixed(2); }

if (!id) show('none');
else fetch(base).then(function(r) { return r.ok ? r.json() : null; }).then(function(s) {
  if (!s) return show('none');
  document.title = s.title + ' · SeeWhy LIVE';
  $('title').textContent = s.title;
  $('by').textContent = 'by ' + s.creatorName;
  if (s.story) { $('story').textContent = s.story; $('story').hidden = false; }
  $('preview').src = base + '/preview';
  $('buy').textContent = 'Buy MP3 · ' + dollars(s.priceCents);
  $('buy').disabled = !s.open;
  $('closed').hidden = !!s.open;
  if (session) {
    $('paid').hidden = false;
    $('dl').href = base + '/download?session=' + encodeURIComponent(session);
    $('buy').hidden = true;
  }
  show('song');
}).catch(function() { show('none'); });

$('buy').addEventListener('click', function() {
  $('buy').disabled = true;
  $('msg').textContent = '';
  fetch(base + '/checkout', { method: 'POST' }).then(function(r) {
    return r.json().catch(function() { return {}; }).then(function(j) { if (!r.ok || !j.url) throw new Error(j.error || 'Checkout could not open.'); return j; });
  }).then(function(j) {
    if (!/^https:\/\/checkout\.stripe\.com\//.test(j.url)) throw new Error('Checkout could not open.');
    window.location.href = j.url;
  }).catch(function(e) { $('msg').textContent = e.message + ' Nothing was charged.'; $('buy').disabled = false; });
});

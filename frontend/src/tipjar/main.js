import { parseTipJar, dollars, centsFrom } from './options.js';

var o = parseTipJar(window.location);
var $ = function(id) { return document.getElementById(id); };
if (o.theme === 'light') document.documentElement.className = 'light';

var info = null;
var chosen = 0;

function show(id) {
  ['loading', 'nojar', 'thanks', 'form'].forEach(function(k) { $(k).hidden = k !== id; });
}

function amount() {
  var typed = centsFrom($('other').value, info.min, info.max);
  return $('other').value.trim() ? typed : chosen;
}

function refresh() {
  var c = amount();
  $('go').disabled = !info.open || !c;
  $('go').textContent = c ? 'Tip ' + dollars(c) : ($('other').value.trim() ? 'Enter $1 to $500' : 'Tip');
  Array.prototype.forEach.call($('amounts').children, function(b) {
    b.setAttribute('aria-pressed', !$('other').value.trim() && Number(b.dataset.c) === chosen ? 'true' : 'false');
  });
}

function render() {
  document.title = 'Tip ' + info.name + ' · SeeWhy LIVE';
  $('title').textContent = 'Tip ' + info.name;
  $('share').textContent = info.creatorShare + '% goes straight to ' + info.name;
  var av = $('av');
  if (info.avatarUrl) av.style.backgroundImage = 'url("' + info.avatarUrl.replace(/["\\]/g, '') + '")';
  else av.textContent = info.avatarEmoji || info.name.charAt(0).toUpperCase();
  info.amounts.forEach(function(c, i) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'amt'; b.dataset.c = String(c);
    b.setAttribute('data-testid', 'tipjar-amount');
    b.textContent = dollars(c);
    b.addEventListener('click', function() { chosen = c; $('other').value = ''; refresh(); });
    $('amounts').appendChild(b);
    if (i === 1 || info.amounts.length === 1) chosen = c;
  });
  if (o.compact) { $('fields').hidden = true; $('noteL').hidden = true; $('otherL').hidden = true; }
  if (!info.open) $('closed').textContent = info.name + " hasn't opened tips yet.";
  if (o.cancelled) $('msg').textContent = 'Payment cancelled. Nothing was charged.';
  refresh();
  show('form');
}

$('other').addEventListener('input', refresh);

$('form').addEventListener('submit', function(e) {
  e.preventDefault();
  var c = amount();
  if (!c || !info.open) return;
  // Open the tab now, inside the click, so pop-up blockers allow it.
  var tab = null;
  try { tab = window.open('', '_blank'); } catch (err) { tab = null; }
  $('go').disabled = true; $('msg').textContent = ''; $('cont').hidden = true;
  fetch('/api/tipjar/' + encodeURIComponent(o.username) + '/checkout', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amountCents: c, name: $('name').value, message: $('note').value })
  }).then(function(r) {
    return r.json().catch(function() { return {}; }).then(function(j) {
      if (!r.ok || !/^https:\/\/checkout\.stripe\.com\//.test(j.url || '')) throw new Error(j.error || 'Checkout could not open. Nothing was charged.');
      if (tab && !tab.closed) { tab.opener = null; tab.location.href = j.url; }
      $('cont').href = j.url; $('cont').hidden = false;
      $('msg').textContent = '';
    });
  }).catch(function(err) {
    if (tab && !tab.closed) tab.close();
    $('msg').textContent = err.message;
  }).finally(refresh);
});

function load() {
  if (!o.username) { show('nojar'); return; }
  var q = o.amounts ? '?amounts=' + encodeURIComponent(o.amounts) : '';
  fetch('/api/tipjar/' + encodeURIComponent(o.username) + q).then(function(r) {
    if (!r.ok) throw new Error('no');
    return r.json();
  }).then(function(j) { info = j; render(); }).catch(function() { show('nojar'); });
}

if (o.session) {
  fetch('/api/tipjar/session/' + o.session).then(function(r) { return r.ok ? r.json() : null; }).then(function(s) {
    if (s && s.paid) {
      $('thanksT').textContent = 'Thank you' + (s.senderName && s.senderName !== 'Someone' ? ', ' + s.senderName : '') + '!';
      $('thanksS').textContent = 'Your ' + dollars(s.amountCents) + ' tip is on its way to ' + (s.creatorName || 'the creator') + '. You can close this tab.';
      show('thanks');
    } else load();
  }).catch(load);
} else load();

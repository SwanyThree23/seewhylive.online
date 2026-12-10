// OBS browser source: /overlay/<roomId>?t=<overlay token>&mode=chat|featured|alerts
// Optional: &max=<messages, 3-30> &fade=<seconds a chat line stays, 0 = forever>
//           &fs=<font px> &sound=0 (alerts) &sources=twitch,youtube (chat filter)
// Reads the room's read-only event stream; never sends anything back.
import { sourceInfo, kindIcon, amountText } from '../chatSources.js';

var q = new URLSearchParams(location.search);
var parts = location.pathname.split('/').filter(Boolean);
var roomId = decodeURIComponent(parts[1] || '');
var token = q.get('t') || '';
var mode = ['chat', 'featured', 'alerts'].indexOf(q.get('mode')) >= 0 ? q.get('mode') : 'chat';
var maxLines = Math.max(3, Math.min(30, parseInt(q.get('max'), 10) || 10));
var fadeSec = q.has('fade') ? Math.max(0, parseInt(q.get('fade'), 10) || 0) : 60;
var sound = q.get('sound') !== '0';
var onlySources = (q.get('sources') || '').split(',').map(function(s) { return s.trim().toLowerCase(); }).filter(Boolean);
if (q.get('fs')) document.documentElement.style.setProperty('--fs', Math.max(10, Math.min(64, parseInt(q.get('fs'), 10) || 18)) + 'px');

var chatEl = document.getElementById('chat');
var featEl = document.getElementById('featured');
var alertEl = document.getElementById('alert');
var errEl = document.getElementById('err');

function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function showErr(t) { errEl.textContent = t; errEl.style.display = t ? 'block' : 'none'; }

function srcChip(source) {
  var si = sourceInfo(source);
  var c = el('span', 'src', si.label);
  c.style.color = si.color; c.style.borderColor = si.color;
  return c;
}

// ── chat ──
function addChat(m) {
  if (mode !== 'chat' || !m || !m.id) return;
  if (onlySources.length && onlySources.indexOf(m.source || 'seewhy') < 0) return;
  if (chatEl.querySelector('[data-id="' + CSS.escape(m.id) + '"]')) return;
  var row = el('div', 'msg' + (m.kind ? ' event' : '') + (m.host ? ' host' : ''));
  row.setAttribute('data-id', m.id);
  row.setAttribute('data-testid', 'overlay-msg');
  if (m.source && m.source !== 'seewhy') row.appendChild(srcChip(m.source));
  var name = el('span', 'name', (m.kind ? kindIcon(m.kind) + ' ' : '') + m.username + (m.kind ? '' : ':'));
  if (m.color && /^#[0-9a-f]{3,8}$/i.test(m.color)) name.style.color = m.color;
  row.appendChild(name);
  var text = m.kind && m.amount ? amountText(m.amount, m.currency) + (m.message ? ' · ' + m.message : '') : (m.translated || m.message);
  row.appendChild(el('span', 'text', text));
  chatEl.appendChild(row);
  while (chatEl.children.length > maxLines) chatEl.removeChild(chatEl.firstChild);
  if (fadeSec > 0) setTimeout(function() { row.classList.add('out'); setTimeout(function() { row.remove(); }, 450); }, fadeSec * 1000);
}
function delChat(id) { var r = chatEl.querySelector('[data-id="' + CSS.escape(id) + '"]'); if (r) r.remove(); }

// ── featured (pinned) ──
function setFeatured(p) {
  if (mode !== 'featured') return;
  if (!p || !p.message) { featEl.style.display = 'none'; return; }
  featEl.querySelector('.name').textContent = p.username || '';
  featEl.querySelector('.text').textContent = p.message;
  featEl.style.display = 'none'; void featEl.offsetWidth; featEl.style.display = 'block';
}

// ── alerts: one at a time, queued ──
var queue = [], showing = false, actx = null;
function chime(kind) {
  if (!sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    var notes = kind === 'raid' ? [392, 523, 659, 784] : kind === 'tip' || kind === 'gift' ? [659, 880, 1175] : [523, 784];
    notes.forEach(function(f, i) {
      var o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * 0.12;
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + 0.4);
    });
  } catch (e) {}
}
var WHAT = { tip: 'sent a tip', gift: 'sent a gift', sub: 'subscribed', follow: 'followed', raid: 'is raiding' };
function nextAlert() {
  if (showing || !queue.length) return;
  var a = queue.shift(); showing = true;
  alertEl.querySelector('.icon').textContent = kindIcon(a.kind);
  alertEl.querySelector('.who').textContent = a.username || 'Someone';
  var what = WHAT[a.kind] || a.kind;
  if (a.amount) what += a.kind === 'raid' ? ' with ' + a.amount + ' viewers' : ' · ' + amountText(a.amount, a.currency);
  if (a.source && a.source !== 'seewhy') what += ' on ' + sourceInfo(a.source).label;
  alertEl.querySelector('.what').textContent = what;
  alertEl.querySelector('.note').textContent = a.message || '';
  alertEl.classList.remove('show'); void alertEl.offsetWidth; alertEl.classList.add('show');
  chime(a.kind);
  setTimeout(function() { alertEl.classList.remove('show'); setTimeout(function() { showing = false; nextAlert(); }, 600); }, Math.max(4000, Math.min(9000, 3000 + (a.message || '').length * 40)));
}
function addAlert(a) { if (mode !== 'alerts' || !a) return; if (queue.length < 20) queue.push(a); nextAlert(); }

// ── stream ──
if (!roomId || !token) {
  showErr('Overlay link is incomplete. Copy it again from SeeWhy LIVE.');
} else {
  var es = new EventSource('/api/overlay/' + encodeURIComponent(roomId) + '/events?t=' + encodeURIComponent(token));
  function on(name, fn) { es.addEventListener(name, function(e) { try { fn(JSON.parse(e.data)); } catch (_e) {} }); }
  on('hello', function(h) { showErr(''); chatEl.textContent = ''; (h.chat || []).forEach(addChat); setFeatured(h.pinned); });
  on('chat', addChat);
  on('delete', function(d) { delChat(d.id); });
  on('pin', setFeatured);
  on('unpin', function() { setFeatured(null); });
  on('alert', addAlert);
  on('clear', function() { chatEl.textContent = ''; setFeatured(null); });
  es.onopen = function() { showErr(''); };
  es.onerror = function() {
    // 401/403 close the stream for good (readyState 2): the link was revoked or expired.
    if (es.readyState === 2) showErr('This overlay link no longer works. Make a new one in SeeWhy LIVE.');
  };
}

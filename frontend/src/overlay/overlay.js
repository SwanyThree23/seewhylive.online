// OBS browser source: /overlay/<roomId>?t=<overlay token>&mode=chat|featured|alerts
// Optional: &max=<messages, 3-30> &fade=<seconds a chat line stays, 0 = forever>
//           &fs=<font px> &sources=twitch,youtube (filter, chat and alerts)
// Alerts:   &kinds=tip,gift,sub,follow,raid  &min=<dollars, tips/gifts below are skipped>
//           &dur=<seconds on screen>  &sound=0  &confetti=0  &tts=1 (read Voice Super Chats aloud)
//           &tts=all (read every tip message aloud)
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
var alertKinds = (q.get('kinds') || '').split(',').map(function(s) { return s.trim().toLowerCase(); }).filter(Boolean);
var minDollars = Math.max(0, parseFloat(q.get('min')) || 0);
var durSec = q.has('dur') ? Math.max(2, Math.min(30, parseFloat(q.get('dur')) || 0)) : 0;
var confettiOn = q.get('confetti') !== '0';
var ttsMode = q.get('tts') === 'all' ? 'all' : q.get('tts') === '1' ? 'voice' : '';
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

// Dollar value for the min filter (BITS are 1¢ each; other currencies taken at face value).
function dollars(a) { var n = Number(a.amount) || 0; return a.currency === 'BITS' ? n / 100 : n; }

// Confetti burst on a full-screen canvas, no library.
var cv = null;
function confetti(big) {
  if (!confettiOn) return;
  if (!cv) { cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5'; document.body.appendChild(cv); }
  var W = cv.width = innerWidth, H = cv.height = innerHeight, ctx = cv.getContext('2d');
  var colors = ['#C9A84C', '#F0E8D4', '#FF1A3C', '#E8C46A', '#ffffff'];
  var bits = [];
  for (var i = 0; i < (big ? 160 : 80); i++) bits.push({ x: W / 2, y: H / 2, vx: (Math.random() - .5) * 16, vy: -Math.random() * 14 - 4, r: Math.random() * 6.28, vr: (Math.random() - .5) * .4, s: 5 + Math.random() * 6, c: colors[i % colors.length] });
  var start = performance.now();
  (function frame(t) {
    ctx.clearRect(0, 0, W, H);
    var alive = false;
    bits.forEach(function(b) {
      b.vy += .45; b.vx *= .99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
      if (b.y < H + 20) alive = true;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.c; ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); ctx.restore();
    });
    if (alive && t - start < 4000) requestAnimationFrame(frame); else ctx.clearRect(0, 0, W, H);
  })(start);
}

function speak(text) {
  try {
    if (!window.speechSynthesis || !text) return;
    var u = new SpeechSynthesisUtterance(text.slice(0, 200));
    u.rate = 1; u.pitch = 1;
    speechSynthesis.speak(u);
  } catch (e) {}
}
function nextAlert() {
  if (showing || !queue.length) return;
  var a = queue.shift(); showing = true;
  alertEl.querySelector('.icon').textContent = kindIcon(a.kind);
  alertEl.querySelector('.who').textContent = a.username || 'Someone';
  var what = a.detail && a.kind === 'tip' ? 'sent a ' + a.detail : a.detail && a.kind === 'sub' ? 'subscribed · ' + a.detail : (WHAT[a.kind] || a.kind);
  if (a.amount) what += a.kind === 'raid' ? ' with ' + a.amount + ' viewers' : ' · ' + amountText(a.amount, a.currency);
  if (a.source && a.source !== 'seewhy') what += ' on ' + sourceInfo(a.source).label;
  alertEl.querySelector('.what').textContent = what;
  alertEl.querySelector('.note').textContent = a.message || '';
  alertEl.querySelector('.test').style.display = a.test ? 'inline-block' : 'none';
  alertEl.classList.remove('show'); void alertEl.offsetWidth; alertEl.classList.add('show');
  chime(a.kind);
  var d = dollars(a);
  if (a.kind === 'raid' || ((a.kind === 'tip' || a.kind === 'gift' || a.kind === 'sub') && d >= 5)) confetti(d >= 20 || a.kind === 'raid');
  if (a.message && a.kind === 'tip' && (ttsMode === 'all' || (ttsMode === 'voice' && a.tts))) speak(a.username + ' says: ' + a.message);
  var ms = durSec ? durSec * 1000 : Math.max(4000, Math.min(9000, 3000 + (a.message || '').length * 40));
  setTimeout(function() { alertEl.classList.remove('show'); setTimeout(function() { showing = false; nextAlert(); }, 600); }, ms);
}
function addAlert(a) {
  if (mode !== 'alerts' || !a || !a.kind) return;
  if (alertKinds.length && alertKinds.indexOf(a.kind) < 0) return;
  if (onlySources.length && onlySources.indexOf(a.source || 'seewhy') < 0) return;
  if (minDollars && (a.kind === 'tip' || a.kind === 'gift') && dollars(a) < minDollars) return;
  if (queue.length < 20) queue.push(a);
  nextAlert();
}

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

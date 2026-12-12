// Scenes: one tap sets the stage layout, the lower third, the ticker and the
// be-right-back screen together. They go through room state (one batched
// patch), so co-hosts' screens, viewers and the program feed (restreams,
// recordings) all switch at once. Scenes are saved per browser.
import { bgById } from './backgrounds.js';

export var MAX_SCENES = 12;
export var LAYOUTS = [
  { id: 'grid', label: 'Grid', icon: '▦' },
  { id: 'featured', label: 'Spotlight', icon: '▣' },
  { id: 'split', label: 'Side by side', icon: '◫' }
];

function str(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : ''; }

export function newId() { return 'sc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

// A scene: { id, name, layout, lowerThird: {text, subtitle}|null,
//            ticker: string|null, brb: {msg}|null,
//            bg?: background id | null }  (bg left out = keep the current one)
export function sanitizeScene(s) {
  if (!s || typeof s !== 'object') return null;
  var layout = LAYOUTS.some(function (l) { return l.id === s.layout; }) ? s.layout : 'grid';
  var lt = s.lowerThird && str(s.lowerThird.text, 120) ? { text: str(s.lowerThird.text, 120), subtitle: str(s.lowerThird.subtitle, 120) } : null;
  var ticker = str(s.ticker, 200) || null;
  var brb = s.brb ? { msg: str(s.brb.msg, 100) } : null;
  var out = { id: /^[\w-]{1,40}$/.test(String(s.id)) ? String(s.id) : newId(), name: str(s.name, 40) || 'Scene', layout: layout, lowerThird: lt, ticker: ticker, brb: brb };
  if (s.bg === null) out.bg = null;
  else if (s.bg !== undefined && bgById(s.bg)) out.bg = s.bg;
  return out;
}

export function starterScenes(title, hostName) {
  var show = str(title, 120) || 'Live now';
  return [
    { id: 'st_intro', name: 'Intro', layout: 'featured', lowerThird: { text: show, subtitle: str(hostName, 120) }, ticker: null, brb: null },
    { id: 'st_talk', name: 'Conversation', layout: 'grid', lowerThird: null, ticker: null, brb: null },
    { id: 'st_two', name: 'Interview', layout: 'split', lowerThird: null, ticker: null, brb: null },
    { id: 'st_brb', name: 'Be right back', layout: 'featured', lowerThird: null, ticker: null, brb: { msg: 'Back in a few minutes' } },
    { id: 'st_outro', name: 'Outro', layout: 'featured', lowerThird: { text: 'Thanks for watching', subtitle: show }, ticker: null, brb: null }
  ].map(sanitizeScene);
}

// What's on screen now, from room state + the layout, as a scene.
export function captureScene(keys, layout, name) {
  var k = keys || {};
  var val = function (key) { return k[key] ? k[key].value : null; };
  var ch = val('chyron'), tk = val('ticker'), brb = val('brb');
  return sanitizeScene({
    id: newId(), name: name, layout: layout, bg: val('stageBg') || null,
    lowerThird: ch ? { text: ch.text, subtitle: ch.subtitle } : null,
    ticker: tk ? tk.text : null,
    brb: brb ? { msg: brb.msg } : null
  });
}

// The room-state changes that put a scene on air. The lower third keeps
// whatever style/colour is current, so a scene never fights the overlay
// editor's look.
export function sceneChanges(scene, keys) {
  var s = sanitizeScene(scene);
  var cur = keys && keys.chyron && keys.chyron.value;
  return [
    { key: 'layout', value: s.layout },
    { key: 'chyron', value: s.lowerThird ? { text: s.lowerThird.text, subtitle: s.lowerThird.subtitle, type: (cur && cur.type) || 'lower-third', color: (cur && cur.color) || '#C9A84C' } : null },
    { key: 'ticker', value: s.ticker ? { text: s.ticker } : null },
    { key: 'brb', value: s.brb ? { msg: s.brb.msg } : null }
  ].concat(s.bg !== undefined ? [{ key: 'stageBg', value: s.bg }] : []);
}

// Is this scene what's on air right now?
export function sceneMatches(scene, keys, layout) {
  var s = sanitizeScene(scene);
  var on = captureScene(keys, layout, '');
  var same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
  return s.layout === on.layout && same(s.lowerThird, on.lowerThird) && s.ticker === on.ticker && same(s.brb, on.brb) &&
    (s.bg === undefined || s.bg === on.bg);
}

export function describe(scene) {
  var s = sanitizeScene(scene);
  var bits = [(LAYOUTS.filter(function (l) { return l.id === s.layout; })[0] || LAYOUTS[0]).label];
  if (s.brb) bits.push('BRB screen');
  if (s.lowerThird) bits.push('lower third');
  if (s.ticker) bits.push('ticker');
  if (s.bg) bits.push((bgById(s.bg) || {}).name || 'background');
  return bits.join(' · ');
}

var STORE = 'sw_scenes';
export function loadScenes(title, hostName) {
  try {
    var raw = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (Array.isArray(raw) && raw.length) return raw.map(sanitizeScene).filter(Boolean).slice(0, MAX_SCENES);
  } catch (e) { /* fall through */ }
  return starterScenes(title, hostName);
}
export function saveScenes(list) {
  try { localStorage.setItem(STORE, JSON.stringify((list || []).slice(0, MAX_SCENES))); } catch (e) { /* private */ }
}

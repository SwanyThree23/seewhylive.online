'use strict';
// /api/ai-backgrounds — make a stage background from a description (hosts
// who may broadcast), list mine, and serve the images (public by
// unguessable id, so viewers' browsers and the program feed can load them).
var path = require('path');
var express = require('express');
var { rateLimit } = require('express-rate-limit');
var requireAuth = require('./middleware/auth');
var aiBackgrounds = require('./lib/aiBackgrounds');
var logger = require('./lib/logger');

var DIR = process.env.AI_BG_DIR || path.join(path.dirname(process.env.DB_PATH || '/opt/seewhy/data/seewhy.db'), 'ai-backgrounds');
var MODEL = process.env.AI_BG_MODEL || 'gpt-image-1';

var client = null;
var clientKey = null;
async function generate(prompt) {
  if (!process.env.OPENAI_API_KEY) { var e = new Error('no key'); e.code = 'no_key'; throw e; }
  // Rebuilt when the key changes (Admin -> Server keys saves it without a restart).
  if (!client || clientKey !== process.env.OPENAI_API_KEY) { var { OpenAI } = require('openai'); clientKey = process.env.OPENAI_API_KEY; client = new OpenAI({ apiKey: clientKey }); }
  var res = await client.images.generate({ model: MODEL, prompt: prompt, size: '1536x1024', n: 1 });
  var b64 = res && res.data && res.data[0] && res.data[0].b64_json;
  if (!b64) throw new Error('no image returned');
  return Buffer.from(b64, 'base64');
}

var store = aiBackgrounds.create({ dir: DIR, generate: generate });
var router = express.Router();

function uid(req) { return String(req.user.userId || req.user.id || ''); }
function noStore(req, res, next) { res.set('Cache-Control', 'no-store'); next(); }

var makeLimit = rateLimit({
  windowMs: 60 * 1000, max: 3,
  keyGenerator: function (req) { return req.user ? uid(req) : req.ip; },
  standardHeaders: true, legacyHeaders: false, validate: { xForwardedForHeader: false },
  message: { ok: false, error: 'Slow down a little: try again in a minute.' }
});

router.get('/mine', requireAuth, noStore, function (req, res) {
  var me = uid(req);
  var u = store.usage(me);
  res.json({ ok: true, items: store.list(me), available: !!process.env.OPENAI_API_KEY,
    left: { hour: Math.max(0, store.limits.perHour - u.hour), day: Math.max(0, store.limits.perDay - u.day) } });
});

router.post('/', requireAuth, noStore, makeLimit, async function (req, res) {
  var me = uid(req);
  if (!me || me.indexOf('anon') === 0) return res.status(401).json({ ok: false, error: 'Sign in to make backgrounds.' });
  var ages = req.app.locals.ageAssurance;
  if (req.user.role !== 'admin' && (!ages || !ages.status(me).canBroadcast)) {
    return res.status(403).json({ ok: false, error: 'AI backgrounds are for verified broadcasters (21+).' });
  }
  var body = req.body || {};
  var out = await store.make(me, body.prompt, String(body.mood || 'none'));
  if (!out.ok) {
    if (out.status >= 500) logger.warn('[ai-backgrounds] generate failed for ' + me + ' (' + out.status + ')');
    return res.status(out.status).json({ ok: false, error: out.error });
  }
  res.json(out);
});

router.get('/:file', function (req, res) {
  var m = /^(ai-[a-f0-9]{16})\.png$/.exec(String(req.params.file));
  var f = m ? store.fileFor(m[1]) : null;
  if (!f) return res.status(404).end();
  res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-site' });
  res.sendFile(f);
});

module.exports = router;
module.exports._store = store;

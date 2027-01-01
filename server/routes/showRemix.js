'use strict';
// /api/remix — a host's saved show transcripts and what they make from them
// (lib/showRemix.js). Everything is owner-only: a transcript is readable,
// remixable and deletable only by the host whose show it was.
var express = require('express');
var rateLimit = require('express-rate-limit');
var requireAuth = require('../middleware/auth');

module.exports = function(remix, opts) {
  var o = opts || {};
  var router = express.Router();
  var uid = function(req) { return String((req.user && (req.user.userId || req.user.id)) || ''); };
  router.use(requireAuth, function(req, res, next) {
    res.set('Cache-Control', 'no-store');
    var u = uid(req);
    if (!u || u === 'anon') return res.status(401).json({ error: 'Sign in to use Remix Studio.' });
    next();
  });
  var aiLimit = rateLimit({ windowMs: 60 * 1000, max: 6, keyGenerator: uid, standardHeaders: true, legacyHeaders: false,
    message: { error: 'One moment: a few requests a minute.' } });
  // AI tools are a paid-plan feature (Creator and up) once PLAN_ENFORCEMENT
  // is on; saving and reading transcripts stays free for everyone.
  var planGate = function(req, res, next) {
    var b = o.billing && o.billing();
    if (b && !b.can(uid(req), 'aiRemix')) return res.status(402).json({ error: 'AI remixes come with the Creator plan and up.', upgrade: true });
    next();
  };
  var wrap = function(fn) {
    return function(req, res) {
      Promise.resolve().then(function() { return fn(req, res); }).catch(function(e) {
        res.status(e.status || 500).json(Object.assign({ error: e.status ? e.message : 'Something went wrong. Try again.' }, e.upgrade ? { upgrade: true } : {}));
      });
    };
  };

  // Auto-remix settings: what's made after every show (lib/showRemix.js).
  router.get('/auto', wrap(function(req, res) { res.json(remix.getAuto(uid(req))); }));
  router.put('/auto', planGate, wrap(function(req, res) { res.json(remix.setAuto(uid(req), req.body || {})); }));

  // Story bible series (lib/storyBible.js): cast, voices and places kept the same every episode.
  var bible = o.bible;
  if (bible) {
    router.get('/bibles', wrap(function(req, res) { res.set('Cache-Control', 'private, no-store'); res.json({ bibles: bible.list(uid(req)), voices: bible.VOICES.map(function(v) { return { id: v, label: bible.VOICE_LABELS[v] }; }) }); }));
    router.post('/bibles', wrap(function(req, res) { res.json(bible.save(uid(req), req.body || {})); }));
    router.post('/bibles/suggest', planGate, aiLimit, wrap(async function(req, res) { res.json(await bible.suggest(uid(req), String((req.body && req.body.showId) || ''))); }));
    router.get('/bibles/:bid', wrap(function(req, res) { res.json(bible.get(uid(req), req.params.bid)); }));
    router.put('/bibles/:bid', wrap(function(req, res) { res.json(bible.save(uid(req), req.body || {}, req.params.bid)); }));
    router.delete('/bibles/:bid', wrap(function(req, res) { bible.remove(uid(req), req.params.bid); res.json({ ok: true }); }));
  }

  // Show notebooks (lib/showNotebook.js): several shows and notes as one set of sources.
  var nb = o.notebook;
  if (nb) {
    router.get('/notebooks', wrap(function(req, res) { res.json(Object.assign({ notebooks: nb.list(uid(req)) }, nb.status())); }));
    router.post('/notebooks', wrap(function(req, res) { res.json(nb.create(uid(req), req.body || {})); }));
    router.get('/notebooks/:nb', wrap(function(req, res) { res.json(nb.get(uid(req), req.params.nb)); }));
    router.patch('/notebooks/:nb', wrap(function(req, res) { res.json(nb.rename(uid(req), req.params.nb, req.body && req.body.title)); }));
    router.delete('/notebooks/:nb', wrap(function(req, res) { nb.remove(uid(req), req.params.nb); res.json({ ok: true }); }));
    router.get('/pastes', wrap(function(req, res) { res.set('Cache-Control', 'private, no-store'); res.json({ pastes: nb.listPastes(uid(req)) }); }));
    router.post('/pastes', wrap(function(req, res) { res.json(nb.savePaste(uid(req), req.body || {})); }));
    router.delete('/pastes/:pid', wrap(function(req, res) { nb.removePaste(uid(req), req.params.pid); res.json({ ok: true }); }));
    router.post('/to-notebook', wrap(function(req, res) { res.json(nb.exportTo(uid(req), req.body || {})); }));
    router.put('/notebooks/:nb/shelf', wrap(function(req, res) { res.json(nb.shelve(uid(req), req.params.nb, !!(req.body && req.body.on))); }));
    router.get('/notebooks/:nb/export', wrap(function(req, res) { res.set('Cache-Control', 'private, no-store'); res.json(nb.exportText(uid(req), req.params.nb)); }));
    router.post('/notebooks/:nb/questions', wrap(function(req, res) { res.json(nb.saveQuestion(uid(req), req.params.nb, req.body && req.body.question)); }));
    router.delete('/notebooks/:nb/questions/:qid', wrap(function(req, res) { res.json(nb.removeQuestion(uid(req), req.params.nb, req.params.qid)); }));
    router.post('/notebooks/:nb/shows', wrap(function(req, res) { res.json(nb.addShow(uid(req), req.params.nb, String((req.body && req.body.showId) || ''))); }));
    router.post('/notebooks/:nb/notes', wrap(function(req, res) { res.json(nb.addNote(uid(req), req.params.nb, req.body || {})); }));
    router.delete('/notebooks/:nb/sources/:sid', wrap(function(req, res) { res.json(nb.removeSource(uid(req), req.params.nb, req.params.sid)); }));
    router.post('/notebooks/:nb/make', planGate, aiLimit, wrap(async function(req, res) { var k = String((req.body && req.body.kind) || ''); res.json(await nb.make(uid(req), req.params.nb, k, req.body && (k === 'panel' ? req.body.panel : req.body.podcast))); }));
    router.post('/notebooks/:nb/ask', planGate, aiLimit, wrap(async function(req, res) { res.json({ answer: await nb.question(uid(req), req.params.nb, req.body && req.body.question) }); }));
    router.post('/notebook-outputs/:oid/audio', planGate, aiLimit, wrap(async function(req, res) { res.json(await nb.podcastAudio(uid(req), req.params.oid)); }));
    router.get('/notebook-outputs/:oid/audio', wrap(function(req, res) { res.type('audio/mpeg').sendFile(nb.audioPath(uid(req), req.params.oid)); }));
    router.delete('/notebook-outputs/:oid', wrap(function(req, res) { nb.removeOutput(uid(req), req.params.oid); res.json({ ok: true }); }));
    // Voices and videos of a Podcast overview / Panel discussion (lib/notebookMedia.js).
    var media = o.media;
    if (media) {
      var nocache = function(res) { res.set('Cache-Control', 'private, no-store'); };
      router.get('/media/engines', wrap(function(req, res) { nocache(res); res.json(media.engines(uid(req))); }));
      router.get('/media/catalog/:provider', aiLimit, wrap(async function(req, res) {
        var p = String(req.params.provider);
        if (p !== 'heygen' && p !== 'elevenlabs') return res.status(404).json({ error: 'Not found.' });
        nocache(res); res.json(await media.catalog(uid(req), p));
      }));
      router.put('/media/voice-server', wrap(function(req, res) { res.json({ voiceServer: media.setVoiceServer(uid(req), req.body || {}) }); }));
      router.delete('/media/voice-server', wrap(function(req, res) { media.setVoiceServer(uid(req), { remove: true }); res.json({ ok: true }); }));
      router.post('/media/voice-server/test', aiLimit, wrap(async function(req, res) {
        var buf = await media.testVoiceServer(uid(req), req.body && req.body.voice);
        nocache(res); res.type('audio/mpeg').send(buf);
      }));
      // The creator's own pictures for speaker cards. The body is the raw image.
      router.get('/media/cast/:grp', wrap(function(req, res) { nocache(res); res.json({ cast: media.savedCast(uid(req), req.params.grp) }); }));
      router.put('/media/cast/:grp', wrap(function(req, res) { res.json({ cast: media.saveCast(uid(req), req.params.grp, req.body || {}) }); }));
      router.delete('/media/cast/:grp', wrap(function(req, res) { media.forgetCast(uid(req), req.params.grp); res.json({ ok: true }); }));
      router.get('/media/stills', wrap(function(req, res) { nocache(res); res.json({ stills: media.stills(uid(req)) }); }));
      router.post('/media/stills', aiLimit, function(req, res) {
        var info;
        try { info = media.stillCheck(uid(req), req.headers['content-type'], parseInt(req.headers['content-length'], 10) || 0); }
        catch (e) { req.resume(); return res.status(e.status || 500).json({ error: e.status ? e.message : 'Upload failed.' }); }
        var fs = require('fs');
        var tmp = require('path').join(require('os').tmpdir(), 'nbs-' + require('crypto').randomUUID());
        var out = fs.createWriteStream(tmp), bytes = 0, done = false;
        var fail = function(status, msg) { if (done) return; done = true; out.destroy(); fs.rm(tmp, { force: true }, function() {}); req.unpipe(out); req.resume(); res.status(status).json({ error: msg }); };
        req.on('data', function(c) { bytes += c.length; if (bytes > info.max) fail(413, 'Pictures can be up to 10 MB.'); });
        req.on('aborted', function() { fail(400, 'The upload stopped. Try again.'); });
        out.on('error', function() { fail(500, 'Upload failed.'); });
        out.on('finish', function() {
          if (done) return; done = true;
          if (!bytes) { fs.rm(tmp, { force: true }, function() {}); return res.status(400).json({ error: 'The file was empty.' }); }
          media.stillAdd(uid(req), tmp).then(function(m) { res.json(m); }, function(e) { fs.rm(tmp, { force: true }, function() {}); res.status(e.status || 500).json({ error: e.status ? e.message : 'Upload failed.' }); });
        });
        req.pipe(out);
      });
      router.get('/media/stills/:sid', wrap(function(req, res) {
        var f = media.stillFile(uid(req), req.params.sid);
        res.set('Cache-Control', 'private, max-age=3600'); res.type('image/jpeg').sendFile(f);
      }));
      router.delete('/media/stills/:sid', wrap(function(req, res) { media.stillRemove(uid(req), req.params.sid); res.json({ ok: true }); }));
      router.get('/media/videos', wrap(function(req, res) { nocache(res); res.json({ videos: media.videos(uid(req)) }); }));
      router.get('/notebook-outputs/:oid/media', wrap(function(req, res) { nocache(res); res.json({ jobs: media.list(uid(req), req.params.oid) }); }));
      router.post('/notebook-outputs/:oid/media', planGate, aiLimit, wrap(function(req, res) { res.json(media.start(uid(req), req.params.oid, req.body || {})); }));
      router.post('/notebooks/:nb/media-all', planGate, aiLimit, wrap(function(req, res) { res.json(media.startAll(uid(req), req.params.nb, req.body || {})); }));
      router.get('/media/:jid', wrap(function(req, res) { nocache(res); res.json(media.get(uid(req), req.params.jid)); }));
      router.get('/media/:jid/file', wrap(function(req, res) {
        var f = media.filePath(uid(req), req.params.jid);
        nocache(res); res.type(/\.mp4$/.test(f) ? 'video/mp4' : 'audio/mpeg').sendFile(f);
      }));
      router.post('/media/:jid/share', wrap(function(req, res) { res.json(media.share(uid(req), req.params.jid)); }));
      router.delete('/media/:jid/share', wrap(function(req, res) { media.unshare(uid(req), req.params.jid); res.json({ ok: true }); }));
      router.delete('/media/:jid', wrap(function(req, res) { media.remove(uid(req), req.params.jid); res.json({ ok: true }); }));
    }
  }

  // Music Studio songs (no show needed). Listed before '/:id' so 'studio' isn't read as a show id.
  router.get('/studio/songs', wrap(function(req, res) { res.json({ songs: remix.studioSongs(uid(req)), music: !!remix.status(uid(req)).music, left: remix.songsLeft(uid(req)) }); }));
  router.post('/studio/songs', planGate, aiLimit, wrap(async function(req, res) { res.json(await remix.studioSong(uid(req), req.body || {})); }));
  var shorts = require('../lib/shortsPlan').create({ db: remix.db, remix: remix });
  router.get('/studio/shorts', wrap(function(req, res) { res.json({ plans: shorts.list(uid(req), req.query.track ? String(req.query.track) : '') }); }));
  router.post('/studio/shorts', planGate, aiLimit, wrap(async function(req, res) { res.json(await shorts.make(uid(req), req.body || {})); }));
  router.delete('/studio/shorts/:id', wrap(function(req, res) { shorts.remove(uid(req), req.params.id); res.json({ ok: true }); }));
  // 🌙 Video maker (lib/videoPlan.js): titles and an editable script, one shot per sentence.
  var video = o.video || require('../lib/videoPlan').create({ db: remix.db, remix: remix });
  // Step 2 (lib/videoRender.js): make the MP4 in the background; pause, adjust, resume.
  var render = o.render;
  if (render) {
    router.get('/video/render', wrap(function(req, res) { res.json(Object.assign({ renders: render.list(uid(req), req.query.plan ? String(req.query.plan) : '') }, render.status(uid(req)))); }));
    router.post('/video/plans/:id/render', planGate, aiLimit, wrap(function(req, res) { res.json(render.start(uid(req), req.params.id, req.body || {})); }));
    router.post('/video/render/:rid/pause', wrap(function(req, res) { res.json(render.pause(uid(req), req.params.rid)); }));
    router.post('/video/render/:rid/resume', planGate, wrap(function(req, res) { res.json(render.resume(uid(req), req.params.rid)); }));
    router.delete('/video/render/:rid', wrap(function(req, res) { render.remove(uid(req), req.params.rid); res.json({ ok: true }); }));
    // Swap a line's shot for the creator's own photo or clip. The body is the
    // raw file; it streams to disk and stops at the size limit.
    router.get('/video/plans/:id/media', wrap(function(req, res) { res.json({ media: render.mediaList(uid(req), req.params.id) }); }));
    router.post('/video/plans/:id/media', aiLimit, function(req, res) {
      var info;
      try { info = render.mediaCheck(uid(req), req.params.id, req.headers['content-type'], parseInt(req.headers['content-length'], 10) || 0); }
      catch (e) { req.resume(); return res.status(e.status || 500).json({ error: e.status ? e.message : 'Upload failed.' }); }
      var tmp = require('path').join(require('os').tmpdir(), 'vm-' + require('crypto').randomUUID());
      var out = require('fs').createWriteStream(tmp), bytes = 0, done = false;
      var fail = function(status, msg) { if (done) return; done = true; out.destroy(); require('fs').rm(tmp, { force: true }, function() {}); req.unpipe(out); req.resume(); res.status(status).json({ error: msg }); };
      req.on('data', function(c) { bytes += c.length; if (bytes > info.max) fail(413, info.kind === 'image' ? 'Photos can be up to 15 MB.' : 'Clips can be up to 48 MB. Trim it first.'); });
      req.on('aborted', function() { fail(400, 'The upload stopped. Try again.'); });
      out.on('error', function() { fail(500, 'Upload failed.'); });
      out.on('finish', function() {
        if (done) return; done = true;
        if (!bytes) { require('fs').rm(tmp, { force: true }, function() {}); return res.status(400).json({ error: 'The file was empty.' }); }
        render.mediaAdd(uid(req), req.params.id, info, tmp).then(function(m) { res.json(m); }, function(e) { require('fs').rm(tmp, { force: true }, function() {}); res.status(e.status || 500).json({ error: e.status ? e.message : 'Upload failed.' }); });
      });
      req.pipe(out);
    });
    router.get('/video/media/:mid', wrap(function(req, res) {
      var m = render.mediaPath(uid(req), req.params.mid, !!req.query.thumb);
      res.set('Cache-Control', 'private, max-age=3600');
      res.type(m.ext === 'mov' ? 'video/quicktime' : m.ext === 'jpg' ? 'image/jpeg' : (m.kind + '/' + m.ext)).sendFile(m.file);
    }));
    router.delete('/video/media/:mid', wrap(function(req, res) { render.mediaRemove(uid(req), req.params.mid); res.json({ ok: true }); }));
    router.get('/video/render/:rid/video', wrap(function(req, res) {
      var f = render.videoPath(uid(req), req.params.rid);
      if (req.query.download) res.attachment('video.mp4');
      res.type('video/mp4').sendFile(f);
    }));
  }
  // 🖼 Still ad: a picture made from a plan (hook, own photo, call to action).
  router.get('/video/plans/:id/poster', aiLimit, wrap(async function(req, res) {
    if (!render) return res.status(503).json({ error: 'Making pictures isn’t switched on for this server.' });
    var f = await render.poster(uid(req), req.params.id, String(req.query.shape || 'square'));
    res.set('Cache-Control', 'private, no-store');
    res.type('png').sendFile(f);
  }));
  // 🎠 Carousel: make the slides (one call), then fetch each picture.
  router.post('/video/plans/:id/carousel', aiLimit, wrap(async function(req, res) {
    if (!render) return res.status(503).json({ error: 'Making pictures isn’t switched on for this server.' });
    res.json(await render.carousel(uid(req), req.params.id, String((req.body || {}).shape || 'square')));
  }));
  router.get('/video/plans/:id/carousel/:n', wrap(function(req, res) {
    if (!render) return res.status(503).json({ error: 'Making pictures isn’t switched on for this server.' });
    var f = render.slidePath(uid(req), req.params.id, req.params.n);
    res.set('Cache-Control', 'private, no-store');
    res.type('png').sendFile(f);
  }));
  // Ad maker: product → audience problems and wanted results → several ads (each a video plan).
  router.get('/video/ads', wrap(function(req, res) { res.json({ sets: video.adSets(uid(req)) }); }));
  router.post('/video/ads', planGate, aiLimit, wrap(async function(req, res) { res.json(await video.ads(uid(req), req.body || {})); }));
  router.get('/video/ads/:id', wrap(function(req, res) { res.json(video.adSet(uid(req), req.params.id)); }));
  router.delete('/video/ads/:id', wrap(function(req, res) { video.removeAdSet(uid(req), req.params.id); res.json({ ok: true }); }));
  // Make every ad in the set with the same settings, up to the daily video limit.
  router.post('/video/ads/:id/render', planGate, aiLimit, wrap(function(req, res) {
    if (!render) return res.status(503).json({ error: 'Making videos isn’t switched on for this server.' });
    var set = video.adSet(uid(req), req.params.id), started = [], skipped = [];
    var todo = set.planIds.filter(function(pid) {
      // Ads already made are skipped (so "tap again tomorrow" only makes the rest), unless asked to remake all.
      var last = render.list(uid(req), pid)[0];
      if (last && last.status === 'done' && !(req.body && req.body.again)) { skipped.push({ planId: pid, why: 'already made' }); return false; }
      return true;
    });
    for (var i = 0; i < todo.length; i++) {
      try { started.push(render.start(uid(req), todo[i], req.body || {})); }
      catch (e) {
        if (!e.status) throw e;
        if (e.status === 409) { skipped.push({ planId: todo[i], why: 'already being made' }); continue; }
        if (e.status === 429) { skipped = skipped.concat(todo.slice(i).map(function(pid) { return { planId: pid, why: 'daily limit' }; })); break; }
        throw e; // e.g. voices switched off: the same for every ad
      }
    }
    res.json({ started: started, skipped: skipped });
  }));
  router.get('/video/plans', wrap(function(req, res) { res.json({ plans: video.list(uid(req)), formats: require('../lib/videoPlan').FORMATS }); }));
  router.post('/video/ideas', planGate, aiLimit, wrap(async function(req, res) { res.json(await video.ideas(uid(req), req.body || {})); }));
  router.post('/video/plans', planGate, aiLimit, wrap(async function(req, res) { res.json(await video.script(uid(req), req.body || {})); }));
  router.put('/video/plans/:id', wrap(function(req, res) { res.json(video.save(uid(req), req.params.id, req.body || {})); }));
  router.delete('/video/plans/:id', wrap(function(req, res) { video.remove(uid(req), req.params.id); if (render) render.purgePlan(uid(req), req.params.id); res.json({ ok: true }); }));
  router.delete('/studio/songs/:id', wrap(function(req, res) { remix.removeStudioSong(uid(req), req.params.id); res.json({ ok: true }); }));

  router.get('/', wrap(function(req, res) { res.json(Object.assign({ shows: remix.list(uid(req)), usedToday: remix.usedToday(uid(req)) }, remix.status(uid(req)))); }));
  router.get('/:id', wrap(function(req, res) { res.json(remix.get(uid(req), req.params.id)); }));
  router.delete('/:id', wrap(function(req, res) { remix.remove(uid(req), req.params.id); res.json({ ok: true }); }));
  router.post('/:id/make', planGate, aiLimit, wrap(async function(req, res) {
    res.json(await remix.remix(uid(req), req.params.id, String((req.body && req.body.kind) || ''), req.body && req.body.podcast, { bibleId: req.body && req.body.bibleId ? String(req.body.bibleId) : null }));
  }));
  router.post('/:id/ask', planGate, aiLimit, wrap(async function(req, res) {
    res.json({ answer: await remix.question(uid(req), req.params.id, req.body && req.body.question) });
  }));
  router.post('/make/:remixId/audio', planGate, aiLimit, wrap(async function(req, res) {
    res.json(await remix.makeAudio(uid(req), req.params.remixId));
  }));
  router.get('/make/:remixId/audio', wrap(function(req, res) {
    res.type('audio/mpeg').sendFile(remix.audioPath(uid(req), req.params.remixId));
  }));
  // Premium: a comic storyboard's panels drawn as pictures (lib/comicArt.js).
  if (o.comic) {
    var comicLimit = rateLimit({ windowMs: 60 * 1000, max: 2, keyGenerator: uid, standardHeaders: true, legacyHeaders: false,
      message: { error: 'One moment: the pictures are being drawn.' } });
    router.get('/make/:remixId/comic', wrap(function(req, res) { res.json(o.comic.status(uid(req), req.params.remixId)); }));
    router.post('/make/:remixId/comic', comicLimit, wrap(async function(req, res) { var b = req.body || {}; res.json(await o.comic.drawAll(uid(req), req.params.remixId, { style: String(b.style || '').slice(0, 20), redraw: b.redraw === true, preview: b.preview === true, card: b.card && typeof b.card === 'object' ? b.card : null })); }));
    router.post('/make/:remixId/comic/:n/fix', comicLimit, wrap(async function(req, res) { res.json(await o.comic.fixPanel(uid(req), req.params.remixId, req.params.n, (req.body || {}).note)); }));
    router.post('/make/:remixId/comic/versions/:v/restore', wrap(function(req, res) { res.json(o.comic.restore(uid(req), req.params.remixId, req.params.v)); }));
    router.get('/make/:remixId/comic/:n', wrap(function(req, res) {
      if (!/^[1-6]$/.test(String(req.params.n))) return res.status(404).json({ error: 'No such panel.' });
      res.type('image/png').sendFile(o.comic.panelPath(uid(req), req.params.remixId, req.params.n));
    }));
  }
  return router;
};

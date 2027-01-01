'use strict';
// AI key lending: the host, co-hosts and room/panel admins lend their own AI
// keys (OpenRouter, OpenAI, ElevenLabs) to a show. The show's AI features
// then run on them: AURA the AI co-host (OpenRouter) and live captions for
// broadcast-software feeds (OpenAI speech-to-text).
//
// Same rules as channel lending (lib/channelLend.js): the key stays in the
// lender's own encrypted vault entry ('aikey:<provider>'); a loan stores only
// lender, provider and room; others see "Cora's OpenRouter 🔒 · used 12
// times", never the key; the lender takes it back at any time; it ends with
// the show. A room uses the first lent key that still works, then the host's
// own saved key, then the server's own key (if the server has one).
//
// Own keys: the same sealed entry is each creator's personal AI key (saved in
// Settings → AI keys). Their own shows and their own AI tools (Remix Studio,
// notebooks) run on it, so it's billed to their account, not the server's.

var serverKeys = require('./serverKeys');

var PROVIDERS = {
  openrouter: { env: 'OPENROUTER_API_KEY', label: 'OpenRouter', powers: 'AURA, the AI co-host' },
  openai: { env: 'OPENAI_API_KEY', label: 'OpenAI', powers: 'live captions for OBS feeds' },
  elevenlabs: { env: 'ELEVENLABS_API_KEY', label: 'ElevenLabs', powers: 'AI voices, notebook podcasts and panels' },
  heygen: { env: 'HEYGEN_API_KEY', label: 'HeyGen', powers: 'talking-avatar videos of notebook podcasts and panels' },
};
// What each provider's key can power in a show. A lender can limit a loan to
// some of these (and to a number of uses).
var FEATURES = {
  openrouter: [{ id: 'aura', label: 'AURA chat replies' }, { id: 'cohost', label: 'AI co-host' }, { id: 'autopilot', label: 'Autopilot messages' }],
  openai: [{ id: 'captions', label: 'Live captions' }],
  elevenlabs: [{ id: 'voices', label: 'AI voices' }, { id: 'notebook', label: 'Host\u2019s notebook voices' }],
  heygen: [{ id: 'avatars', label: 'Host\u2019s avatar videos' }],
};
var FEATURE_LABEL = { aura: 'AURA', cohost: 'AI co-host', captions: 'Captions', voices: 'AI voices', notebook: 'Notebook voices', avatars: 'Avatar videos' };

// deps: { db, vault, now, hostOf(roomId) -> userId }
function create(deps) {
  var vault = deps.vault;
  var loans = require('./channelLend').create({ db: deps.db, now: deps.now, table: 'ai_key_loans', maxPerLender: 3, maxPerRoom: 6, roomTitle: deps.roomTitle });
  var vaultId = function(p) { return 'aikey:' + p; };

  // Checks and seals a pasted key into the lender's own vault. Throws { status, message } on a bad key.
  function seal(lenderId, provider, raw) {
    var p = PROVIDERS[provider];
    if (!p) { var e = new Error('Pick OpenRouter, OpenAI, ElevenLabs or HeyGen.'); e.status = 400; throw e; }
    var v = serverKeys.check(p.env, raw).value; // same shape checks as the admin key page
    vault.saveKey(lenderId, vaultId(provider), v);
  }
  function saved(lenderId) {
    try { return vault.listGuestKeyMeta(lenderId).filter(function(k) { return k.destId.indexOf('aikey:') === 0; }).map(function(k) { return k.destId.slice(6); }); }
    catch (e) { return []; }
  }
  // A creator's own saved key, or null.
  function own(userId, provider) {
    if (!userId || !PROVIDERS[provider]) return null;
    try { return vault.getDecryptedKey(String(userId), vaultId(provider)) || null; } catch (e) { return null; }
  }
  function hasSaved(lenderId, provider) { try { return vault.hasKey(lenderId, vaultId(provider)); } catch (e) { return false; } }
  function forget(lenderId, provider) {
    try { vault.deleteKey(lenderId, vaultId(provider)); } catch (e) { /* none */ }
    return loans.revokePlatform(lenderId, provider);
  }

  // The key a room's AI should use for this provider: { key, loanId } from
  // the first approved loan whose key still opens, or null (use the server's).
  // feature: 'aura' | 'cohost' | 'captions' | 'voices'; a loan whose lender
  // left it out (or whose use limit is reached) is skipped.
  function keyFor(roomId, provider, feature) {
    if (!roomId || !PROVIDERS[provider]) return null;
    var list = loans.approved(roomId).filter(function(l) { return l.platform === provider && (!feature || loans.allows(l, feature)); }).sort(function(a, b) { return a.created_at - b.created_at; });
    for (var i = 0; i < list.length; i++) {
      var k = null;
      try { k = vault.getDecryptedKey(list[i].lender_id, vaultId(provider)); } catch (e) { k = null; }
      if (k) return { key: k, loanId: list[i].id };
      loans.fail(list[i].id, 'saved key missing');
    }
    var host = deps.hostOf ? deps.hostOf(roomId) : null;
    var hk = host ? own(host, provider) : null;
    return hk ? { key: hk, loanId: null, own: true } : null;
  }
  // A request made with a lent key: count it; a rejected key ends the loan.
  // Returns { ended: true, roomId } when this use reached the lender's limit.
  function used(loanId, ok, status, feature) {
    if (!loanId) return { ended: false };
    var res = loans.bump(loanId, FEATURE_LABEL[feature] || feature || null, ok);
    if (!ok && (status === 401 || status === 403)) loans.fail(loanId, 'the AI service refused the key');
    return res || { ended: false };
  }
  // Server key, or a lent one, for this room?
  function available(roomId, provider, feature) { return !!(process.env[PROVIDERS[provider].env]) || !!keyFor(roomId, provider, feature); }

  return Object.assign({}, loans, { PROVIDERS: PROVIDERS, FEATURES: FEATURES, seal: seal, own: own, saved: saved, hasSaved: hasSaved, forget: forget, keyFor: keyFor, used: used, available: available });
}

module.exports = { create: create, PROVIDERS: PROVIDERS, FEATURES: FEATURES };

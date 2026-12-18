'use strict';
// Audio Stage voice: who may send their mic, and what everyone is told.
//
// A stage is { speakers: [...], listeners: [...] } (index.js stageRooms).
// Speakers send one audio track each through the SFU, tagged
// appData.source 'audio-stage' so it never becomes a video tile, a recording
// track or the broadcast's sound. Listeners subscribe to every speaker's
// producerId from the public list.

var SOURCE = 'audio-stage';

function findSpeaker(stage, userId) {
  if (!stage || userId == null) return null;
  var id = String(userId);
  for (var i = 0; i < stage.speakers.length; i++) {
    if (String(stage.speakers[i].userId) === id) return stage.speakers[i];
  }
  return null;
}

// Only a current speaker, and only audio.
function mayProduce(stage, userId, kind) {
  return kind === 'audio' && !!findSpeaker(stage, userId);
}

// Records the speaker's live producer. Returns the one it replaces (to close), or null.
function setProducer(stage, userId, producerId) {
  var spk = findSpeaker(stage, userId);
  if (!spk) return null;
  var old = spk.producerId && spk.producerId !== producerId ? spk.producerId : null;
  spk.producerId = producerId;
  return old;
}

// Clears and returns an entry's producer (demote, leave, disconnect).
function takeProducer(entry) {
  if (!entry || !entry.producerId) return null;
  var id = entry.producerId;
  entry.producerId = null;
  return id;
}

// Forgets a producer that closed on its own. True when it belonged to a speaker.
function dropProducer(stage, producerId) {
  if (!stage || !producerId) return false;
  for (var i = 0; i < stage.speakers.length; i++) {
    if (stage.speakers[i].producerId === producerId) { stage.speakers[i].producerId = null; return true; }
  }
  return false;
}

// What the room sees. No user ids: each socket is told its own stageId privately.
function publicList(arr) {
  return arr.map(function(e) {
    return {
      stageId: e.stageId, username: e.username, speaking: e.speaking, muted: e.muted,
      handRaised: e.handRaised, producerId: e.producerId || null,
    };
  });
}

function isStageProducer(p) {
  return !!(p && p.appData && p.appData.source === SOURCE);
}

module.exports = {
  SOURCE: SOURCE,
  findSpeaker: findSpeaker,
  mayProduce: mayProduce,
  setProducer: setProducer,
  takeProducer: takeProducer,
  dropProducer: dropProducer,
  publicList: publicList,
  isStageProducer: isStageProducer,
};

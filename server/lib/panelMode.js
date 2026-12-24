'use strict';
// Panel mode: a few panelists on camera, a large audience that watches.
// The host turns it on in one tap: the stage locks (the audience asks before
// joining), the number of seats on camera is capped, and one extra "question
// seat" lets the host bring a raised hand up for a set time. When the time is
// up the questioner goes back to watching by themselves.
//
// State lives on the room object: room.panel = { on, seats, askSeconds,
// asker: { userId, username, until } | null, prevLocked }.

var MIN_SEATS = 2;
var MAX_SEATS = 12;          // stageQueue.MAX_ON_STAGE is 20; panels stay small
var DEFAULT_SEATS = 4;
var ASK_CHOICES = [60, 120, 180, 300];
var DEFAULT_ASK = 120;

function clampInt(v, lo, hi, dflt) {
  var n = parseInt(v, 10);
  if (!isFinite(n)) return dflt;
  return Math.max(lo, Math.min(hi, n));
}

// Settings from the host: { on, seats, askSeconds } -> cleaned copy.
function normalize(input) {
  var d = input || {};
  var ask = parseInt(d.askSeconds, 10);
  return {
    on: !!d.on,
    seats: clampInt(d.seats, MIN_SEATS, MAX_SEATS, DEFAULT_SEATS),
    askSeconds: ASK_CHOICES.indexOf(ask) >= 0 ? ask : DEFAULT_ASK,
  };
}

function isOn(room) { return !!(room && room.panel && room.panel.on); }

// Turn on, change or turn off. Returns { changed, lockStage: bool|null }:
// lockStage is what the stage lock should become (null = leave it).
function set(room, input, currentlyLocked) {
  var next = normalize(input);
  var prev = room.panel || null;
  if (!next.on) {
    if (!isOn(room)) return { changed: false, lockStage: null };
    var restore = !!(prev && prev.prevLocked);
    room.panel = { on: false, seats: prev.seats, askSeconds: prev.askSeconds, asker: null, prevLocked: false };
    return { changed: true, lockStage: restore, endedAsker: prev.asker || null };
  }
  room.panel = {
    on: true,
    seats: next.seats,
    askSeconds: next.askSeconds,
    asker: prev && prev.on ? prev.asker : null,
    prevLocked: prev && prev.on ? prev.prevLocked : !!currentlyLocked,
  };
  return { changed: true, lockStage: true };
}

// How many people may be on camera (host and co-hosts count). The question
// seat adds one while someone holds it.
function limit(room) {
  if (!isOn(room)) return Infinity;
  return room.panel.seats + (room.panel.asker ? 1 : 0);
}

// Reserve the question seat for userId. Returns { ok } or { ok:false, reason }.
function startAsk(room, userId, username, now) {
  if (!isOn(room)) return { ok: false, reason: 'panel_off' };
  if (room.panel.asker && room.panel.asker.userId !== userId) return { ok: false, reason: 'asker_busy' };
  room.panel.asker = { userId: userId, username: String(username || 'Guest').slice(0, 40), until: now + room.panel.askSeconds * 1000 };
  return { ok: true, asker: room.panel.asker };
}

// Free the question seat. Returns the asker that held it, or null.
function endAsk(room, userId) {
  if (!room || !room.panel || !room.panel.asker) return null;
  if (userId && room.panel.asker.userId !== userId) return null;
  var a = room.panel.asker;
  room.panel.asker = null;
  return a;
}

function isAsker(room, userId) {
  return !!(room && room.panel && room.panel.asker && room.panel.asker.userId === userId);
}

// What everyone in the room may see (no ids beyond the asker's user id,
// which the roster already shows).
function publicState(room, onStageCount) {
  var p = room && room.panel;
  if (!p || !p.on) return { on: false };
  return {
    on: true,
    seats: p.seats,
    askSeconds: p.askSeconds,
    onStage: onStageCount,
    asker: p.asker ? { userId: p.asker.userId, username: p.asker.username, until: p.asker.until } : null,
  };
}

module.exports = {
  MIN_SEATS: MIN_SEATS, MAX_SEATS: MAX_SEATS, DEFAULT_SEATS: DEFAULT_SEATS,
  ASK_CHOICES: ASK_CHOICES, DEFAULT_ASK: DEFAULT_ASK,
  normalize: normalize, isOn: isOn, set: set, limit: limit,
  startAsk: startAsk, endAsk: endAsk, isAsker: isAsker, publicState: publicState,
};

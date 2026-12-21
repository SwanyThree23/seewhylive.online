// Instant UI with rollback, in the style of roomSync.js's patch():
// show the result at once, undo it if the server says no.
//
// optimistic({ apply, run, rollback }) → Promise<{ ok, error }>
//   apply()    change local state now
//   run()      the request; resolve truthy/ok on success
//   rollback() undo apply() when run() fails or rejects
export function optimistic(o) {
  try { o.apply(); } catch (e) {}
  return Promise.resolve().then(o.run).then(function(res) {
    var ok = res === true || (res && res.ok !== false && res.success !== false && !res.error);
    if (!ok) { try { o.rollback(); } catch (e) {} return { ok: false, error: (res && res.error) || 'failed' }; }
    return { ok: true, result: res };
  }, function(err) {
    try { o.rollback(); } catch (e) {}
    return { ok: false, error: (err && err.message) || 'network' };
  });
}

// ── Chat: my message shows the moment I send it ────────────────────────────
// The server broadcasts chat back to the room (with a real id) after it is
// checked and translated. Until then my copy is pending, with a local id and
// no `id`, so reply/report/reactions stay hidden on it.
var _seq = 0;
export function pendingChat(username, payload) {
  _seq += 1;
  return {
    localId: 'local-' + Date.now().toString(36) + '-' + _seq,
    pending: true,
    username: username || 'Guest',
    message: payload.message,
    translated: payload.message,
    type: payload.type,
    replyTo: payload.replyTo,
    ts: Math.floor(Date.now() / 1000),
  };
}

// A message arrived: if it's mine, it replaces my oldest pending one.
export function receiveChat(list, msg, myName) {
  var out = list;
  // Matched by name, or by text in case the server shows my name differently.
  if (msg && !msg.isSystem && !msg.isBot) {
    var at = list.findIndex(function(m) { return m.pending && ((myName && msg.username === myName && m.username === myName) || m.message === msg.message); });
    if (at >= 0) out = list.slice(0, at).concat(list.slice(at + 1));
  }
  return out.slice(-200).concat([msg]);
}

export function failChat(list, localId) {
  return list.map(function(m) { return m.localId === localId && m.pending ? Object.assign({}, m, { pending: false, failed: true }) : m; });
}

// The server refused (muted, slow mode): drop my newest pending message.
export function dropNewestPending(list, myName) {
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i].pending && list[i].username === myName) return list.slice(0, i).concat(list.slice(i + 1));
  }
  return list;
}

export function removeLocal(list, localId) {
  return list.filter(function(m) { return m.localId !== localId; });
}

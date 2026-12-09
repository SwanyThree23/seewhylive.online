'use strict';
// "That's a wrap" — what viewers see when a stream ends, and the public thread
// the conversation continues in. Viewers never receive host earnings or gifter data.

var ROOM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function isRoomId(id) { return typeof id === 'string' && ROOM_ID_RE.test(id); }

function publicWrap(d) {
  d = d || {};
  return {
    roomId:          d.roomId,
    ts:              d.ts,
    recap:           false,
    hostName:        String(d.hostName || '').slice(0, 80),
    title:           String(d.title || '').slice(0, 120),
    chatCount:       Math.max(0, d.chatCount | 0),
    peakViewers:     Math.max(0, d.peakViewers | 0),
    threadAvailable: !!d.threadAvailable
  };
}

function publicThread(meta, posts, chat) {
  meta = meta || {};
  return {
    hostName: String(meta.host_name || '').slice(0, 80),
    title:    String(meta.title || '').slice(0, 120),
    endedAt:  meta.ended_at || null,
    announcements: (posts || []).map(function(p) {
      return { id: p.id, author: p.author_name, body: p.body, ts: p.created_at };
    }),
    messages: (chat || []).map(function(m) {
      return { id: m.id, user: m.username, text: m.message, ts: m.ts };
    })
  };
}

module.exports = { isRoomId: isRoomId, publicWrap: publicWrap, publicThread: publicThread };

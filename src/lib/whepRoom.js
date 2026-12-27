// The room a WHEP link should point at: the live room if there is one, else
// the host's own permanent room from their credentials.
export function whepRoom(liveRoomId, creds) {
  var live = liveRoomId && liveRoomId !== 'main' ? String(liveRoomId) : '';
  if (live) return live;
  if (creds && creds.room_id) return String(creds.room_id);
  var m = creds && /^\/embed\/([A-Za-z0-9_-]{1,64})$/.exec(String(creds.watch_path || ''));
  return m ? m[1] : '';
}

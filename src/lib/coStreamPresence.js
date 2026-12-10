import { base44 } from '@/api/base44Client';

// CoStreamDestination.platform only accepts this set.
var ALLOWED = ['youtube', 'twitch', 'facebook', 'tiktok', 'kick', 'custom'];

function platformFor(p) {
  return ALLOWED.indexOf(p) === -1 ? 'custom' : p;
}

async function findPresence(roomId, userId, label) {
  var list = await base44.entities.CoStreamDestination.filter(
    { room_id: roomId, owner_id: userId },
    'created_date',
    100
  );
  return (list || []).find(function(d) { return d.label === label; }) || null;
}

/**
 * A participant's own RTMP destination holds their private stream key, so only
 * they can read it. This mirrors it into the room-visible CoStreamDestination
 * record — that is what puts every guest's audience into the room's preview
 * grid, reach card and health monitor.
 */
export async function publishPresence({ roomId, userId, userName, platform, label, serverUrl, status }) {
  if (!roomId || !userId || !label) return;
  var payload = {
    platform: platformFor(platform),
    label: label,
    server_url: serverUrl || '',
    status: status || 'ready',
  };
  var match = await findPresence(roomId, userId, label);
  if (match) {
    await base44.entities.CoStreamDestination.update(match.id, payload);
    return;
  }
  await base44.entities.CoStreamDestination.create(Object.assign({
    room_id: roomId,
    owner_id: userId,
    owner_name: userName || '',
    viewer_count: 0,
    brought_count: 0,
  }, payload));
}

export async function unpublishPresence({ roomId, userId, label }) {
  if (!roomId || !userId || !label) return;
  var match = await findPresence(roomId, userId, label);
  if (match) await base44.entities.CoStreamDestination.delete(match.id);
}
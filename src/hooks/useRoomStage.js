import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

// Every room has exactly one implicit main stage. Stamping this id onto a
// participant is what puts them on stage — there is no separate Stage record
// to go stale or fail to load.
export var MAIN_STAGE = { id: 'main', name: 'Main Stage', type: 'main', layout: 'grid' };

function rows(res) {
  if (!res) return [];
  return Array.isArray(res) ? res : (res.items || []);
}

/**
 * Backs a room's roster and stage queue on the Participant entity, so
 * accepting a request actually puts the guest on stage and every device sees
 * it. Replaces the old call to a Node server that isn't part of this app.
 */
export default function useRoomStage(roomId) {
  var qc = useQueryClient();

  var roomQuery = useQuery({
    queryKey: ['room', roomId],
    queryFn: function() { return base44.entities.Room.get(roomId); },
    enabled: !!roomId,
  });

  var participantsQuery = useQuery({
    queryKey: ['room-participants', roomId],
    queryFn: function() {
      return base44.entities.Participant
        .filter({ room_id: roomId }, { sort: 'created_date', limit: 200 })
        .then(rows);
    },
    enabled: !!roomId,
  });

  // Live roster — everyone still in the room.
  var participants = useMemo(function() {
    return rows(participantsQuery.data).filter(function(p) { return p && !p.left_at; });
  }, [participantsQuery.data]);

  // Realtime: a raised hand, a stage move or a host mute lands on every device.
  useEffect(function() {
    if (!roomId) return;
    var unsub = base44.entities.Participant.subscribe(function(event) {
      var rec = event && event.data;
      if (!rec || rec.room_id !== roomId) return;
      qc.invalidateQueries({ queryKey: ['room-participants', roomId] });
    });
    return function() { if (typeof unsub === 'function') unsub(); };
  }, [roomId, qc]);

  function refresh() {
    qc.invalidateQueries({ queryKey: ['room-participants', roomId] });
  }

  async function join(user, room) {
    if (!roomId || !user) return null;
    var mine = participants.find(function(p) { return p.user_id === user.id; });
    if (mine) {
      // Rejoining a room whose row was closed out — bring it back to life.
      if (mine.left_at || mine.status === 'offline') {
        var back = await base44.entities.Participant.update(mine.id, {
          left_at: null,
          status: 'online',
          joined_at: new Date().toISOString(),
        });
        refresh();
        return back;
      }
      return mine;
    }
    var hosting = !!(room && room.host_id === user.id);
    var created = await base44.entities.Participant.create({
      room_id: roomId,
      host_id: (room && room.host_id) || '',
      user_id: user.id,
      user_name: user.full_name || user.email || 'Guest',
      user_avatar: user.avatar_url || '',
      role: hosting ? 'host' : 'audience',
      // The host is always on the main stage; the audience waits off it.
      stage_id: hosting ? MAIN_STAGE.id : null,
      stage_order: hosting ? 0 : null,
      status: 'online',
      joined_at: new Date().toISOString(),
      hand_raised: false,
    });
    refresh();
    return created;
  }

  async function updateParticipant(id, updates) {
    if (!id) return null;
    var updated = await base44.entities.Participant.update(id, updates);
    refresh();
    return updated;
  }

  async function leave(user) {
    if (!user) return;
    var mine = participants.find(function(p) { return p.user_id === user.id; });
    if (!mine) return;
    await base44.entities.Participant.update(mine.id, {
      left_at: new Date().toISOString(),
      status: 'offline',
      hand_raised: false,
      hand_raised_at: null,
    });
    refresh();
  }

  var stages = useMemo(function() { return [MAIN_STAGE]; }, []);

  return {
    room: roomQuery.data || null,
    isLoading: roomQuery.isLoading,
    participants: participants,
    stages: stages,
    refresh: refresh,
    join: join,
    updateParticipant: updateParticipant,
    leave: leave,
  };
}
import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import MultiDestinationPreview from './MultiDestinationPreview';
import AudienceReachCard from './AudienceReachCard';
import CoStreamHealthMonitor from './CoStreamHealthMonitor';

/**
 * Host-side co-stream studio: every destination feeding this room, its audience
 * and its connection health — all live across devices.
 */
export default function CoStreamStudio({ roomId, user, hostViewers = 0 }) {
  var [destinations, setDestinations] = useState([]);
  // Lifted from the health monitor so each preview tile can show its own
  // DROPPED badge when that destination stops answering.
  var [health, setHealth] = useState({});

  useEffect(function() {
    if (!roomId) return;
    var cancelled = false;

    base44.entities.CoStreamDestination.filter({ room_id: roomId }, 'created_date', 50)
      .then(function(list) { if (!cancelled) setDestinations(list || []); })
      .catch(function() {});

    var unsub = base44.entities.CoStreamDestination.subscribe(function(event) {
      var d = event && event.data;
      if (!d || d.room_id !== roomId) return;
      setDestinations(function(prev) {
        var rest = prev.filter(function(x) { return x.id !== d.id; });
        return event.type === 'delete' ? rest : rest.concat([d]);
      });
    });

    return function() { cancelled = true; if (unsub) unsub(); };
  }, [roomId]);

  async function addDestination(data) {
    try {
      await base44.entities.CoStreamDestination.create({
        room_id: roomId,
        owner_id: user.id,
        owner_name: data.owner_name,
        platform: data.platform,
        label: data.label,
        server_url: data.server_url,
        status: 'ready',
        viewer_count: 0,
        brought_count: 0,
      });
      toast.success(data.label + ' wired — ready to go live');
    } catch (_) {
      toast.error('Could not add that destination.');
    }
  }

  async function toggleLive(dest) {
    var goingLive = dest.status !== 'live';
    try {
      await base44.entities.CoStreamDestination.update(dest.id, {
        status: goingLive ? 'live' : 'offline',
        went_live_at: goingLive ? new Date().toISOString() : dest.went_live_at,
      });
    } catch (_) {
      toast.error('Could not update that destination.');
    }
  }

  if (!roomId) return null;

  return (
    <div className="space-y-1.5">
      <AudienceReachCard destinations={destinations} hostViewers={hostViewers} />
      <MultiDestinationPreview
        destinations={destinations}
        currentUserId={user && user.id}
        onAdd={addDestination}
        onToggleLive={toggleLive}
        health={health}
      />
      <CoStreamHealthMonitor destinations={destinations} onHealth={setHealth} />
    </div>
  );
}
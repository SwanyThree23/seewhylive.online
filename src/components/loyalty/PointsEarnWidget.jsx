import { useEffect } from 'react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';

/**
 * Invisible component that auto-awards watch-time loyalty points every 5 minutes.
 */
export default function PointsEarnWidget({ userId, creatorId, roomId, isHost }) {
  var qc = useQueryClient();

  var awardMutation = useMutation({
    mutationFn: async function({ reason }) {
      var existing = await base44.entities.ViewerLoyalty.filter({ user_id: userId, creator_id: creatorId }).then(function(r) { return r[0]; }).catch(function() { return null; });
      var pts = 10;
      if (existing && existing.id) {
        return base44.entities.ViewerLoyalty.update(existing.id, { loyalty_points: (existing.loyalty_points || 0) + pts, updated_at: new Date().toISOString() });
      }
      return base44.entities.ViewerLoyalty.create({ user_id: userId, creator_id: creatorId, room_id: roomId, loyalty_points: pts, created_at: new Date().toISOString() });
    },
    onSuccess: function() { qc.invalidateQueries({ queryKey: ['viewer-loyalty', userId, creatorId] }); },
    onError: function() { toast.error('Action failed.'); },
  });

  useEffect(function() {
    if (!userId || !creatorId || isHost) return;
    var interval = setInterval(function() {
      awardMutation.mutate({ reason: 'watch_time', metadata: {} });
    }, 5 * 60 * 1000);
    return function() { clearInterval(interval); };
  }, [userId, creatorId, isHost]);

  return null;
}
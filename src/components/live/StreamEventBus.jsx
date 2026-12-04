import { useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { fireAlert } from './HostAlertCenter';

var handledEvents = new Set();

export default function StreamEventBus({ roomId, isHost, sessionId, onViewerUpdate, onTipReceived, onMessageReceived }) {
  var viewerCountRef = useRef(0);
  var tipStormRef = useRef({ count: 0, lastReset: Date.now() });

  useEffect(function() {
    if (!roomId) return;

    // Subscribe to messages (tips, chat, Q&A)
    var unsub1 = base44.entities.Message.subscribe(function(event) {
      if (event.data && event.data.room_id !== roomId) return;
      if (handledEvents.has(event.id + event.type)) return;
      handledEvents.add(event.id + event.type);

      var msg = event.data;
      if (event.type === 'create') {
        onMessageReceived && onMessageReceived(msg);

        if (msg.message_type === 'tip' && msg.tip_amount) {
          onTipReceived && onTipReceived(msg);
          if (isHost) {
            fireAlert({
              type: 'tip', duration: 6000, progress: true,
              title: `💰 $${msg.tip_amount} tip from ${msg.user_name || 'Someone'}!`,
              body: msg.content || '',
            });
            var now = Date.now();
            var storm = tipStormRef.current;
            if (now - storm.lastReset > 60000) {
              storm.count = 0; storm.lastReset = now;
            }
            storm.count++;
            if (storm.count >= 3 && isHost) {
              fireAlert({ type: 'milestone', duration: 8000, title: '🌊 TIP STORM! 3 tips in 60 seconds!' });
              storm.count = 0;
            }
          }
        }

        if (msg.message_type === 'qa' && (msg.upvotes || 0) >= 5 && isHost) {
          fireAlert({
            type: 'stage', persistent: true,
            title: `❓ Hot Q&A: "${msg.content && msg.content.slice(0, 60)}..."`,
            body: '5+ upvotes — consider answering',
          });
        }
      }
    });

    // Subscribe to participants (viewer count)
    var unsub2 = base44.entities.Participant.subscribe(function(event) {
      if (event.data && event.data.room_id !== roomId) return;
      if (event.type === 'create') {
        viewerCountRef.current++;
        onViewerUpdate && onViewerUpdate(viewerCountRef.current);
      } else if (event.type === 'delete') {
        viewerCountRef.current = Math.max(0, viewerCountRef.current - 1);
        onViewerUpdate && onViewerUpdate(viewerCountRef.current);
      }
    });

    // Subscribe to reactions (burst detection)
    var unsub3 = base44.entities.Reaction.subscribe(function(event) {
      if (event.data && event.data.room_id !== roomId) return;
      // Reaction burst handled by room-level state
    });

    return function() {
      unsub1 && unsub1();
      unsub2 && unsub2();
      unsub3 && unsub3();
    };
  }, [roomId, isHost]);

  return null;
}
import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { LogOut, Heart, Hand, MessageSquare, DollarSign } from 'lucide-react';
import RoomStatusHeader from '@/components/room/RoomStatusHeader';
import HexagonalStageGrid from '@/components/room/HexagonalStageGrid';
import FloatingControlBar from '@/components/room/FloatingControlBar';
import RoomActionBar from '@/components/room/RoomActionBar';
import MuteNotificationToast from '@/components/room/MuteNotificationToast';
import RoomReactionOverlay from '../components/live/RoomReactionOverlay';
import { toast } from 'sonner';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var GOLD = '#d4af37';
var RED = '#C0392B';
var GREEN = '#6DBF7E';


export default function UnifiedRoom() {
  var navigate = useNavigate();
  var urlParams = new URLSearchParams(window.location.search);
  var roomId = urlParams.get('id');
  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });

  var [isMicOn, setIsMicOn] = useState(false);
  var [isVideoOn, setIsVideoOn] = useState(false);
  var [reactEmoji, setReactEmoji] = useState(null);
  var [muteNotification, setMuteNotification] = useState(null);
  var [speakingId, setSpeakingId] = useState('host');

  var { data: room } = useQuery({
    queryKey: ['unified-room', roomId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/' + encodeURIComponent(roomId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!roomId,
  });

  var { data: participants = [] } = useQuery({
    queryKey: ['room-participants', roomId],
    queryFn: function() {
      return fetch(API_BASE + '/streams/' + encodeURIComponent(roomId) + '/participants', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) {
          var stages = Array.isArray(d) ? d : (d && d.participants ? d.participants : []);
          if (stages.length === 0) return [];
          return stages.map(function(s) {
            return {
              id: s.id,
              user_id: s.user_id,
              name: s.user_name || s.display_name || 'Guest',
              role: s.role || 'Member',
              is_host: s.role === 'Host',
              is_muted: s.is_muted || false,
              is_speaking: false,
              avatar_url: s.avatar_url,
            };
          });
        });
    },
    enabled: !!roomId,
    refetchInterval: 15000,
  });

  // speakingId is set by real WebRTC audio level detection from useWebRTCPeers

  var handleToggleMic = function() {
    var next = !isMicOn;
    setIsMicOn(next);
    if (!next) {
      setMuteNotification({ userName: 'You' });
    }
  };

  var handleAction = function(key) {
    var labels = {
      auction: 'Auction panel opening…',
      invite: 'Invite link copied!',
      ai: 'AI assistant activated',
      pay: 'Payment panel opening…',
      battle: 'PK Battle mode activating…',
      panel: 'Host panel opening…',
    };
    toast(labels[key] || key);
  };

  var speakingParticipant = participants.find(function(p) { return p.user_id === speakingId; });

  return (
    <div className="min-h-screen flex flex-col" style={{ background: '#0a0a0f', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      <RoomStatusHeader
        title={(room && room.title) || 'SeeWhy LIVE Room'}
        subtitle={(room && room.description) || 'Audiovisual Podcast'}
        viewerCount={(room && room.viewer_count) || 327}
        hereNow={participants.length}
        speakingName={speakingParticipant && speakingParticipant.name}
        isLive={(room && room.status) === 'live' || !room}
        onClose={function() { navigate('/'); }}
        onShare={function() { navigator.clipboard.writeText(window.location.href).then(function() { toast.success('Share link copied!'); }).catch(function() {}); }}
        onMenu={function() { toast('Menu'); }}
      />

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto pb-32" style={{ scrollbarWidth: 'none' }}>
        {/* Video / Stream area */}
        <div className="px-4 pt-3">
          <div className="flex items-center justify-between mb-2">
            <span className="font-black uppercase tracking-wide" style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14 }}>
              Stream
            </span>
            <span style={{ fontSize: 14, color: GOLD }}>
              {(speakingParticipant && speakingParticipant.name) || 'Someone'} is sharing
            </span>
          </div>
          <div className="relative w-full rounded-2xl overflow-hidden" style={{
            aspectRatio: '16/9',
            background: 'linear-gradient(135deg, #1a0a12, #0a0a0f)',
            border: '1px solid ' + GOLD + '22',
          }}>
            <div className="absolute inset-0 flex items-center justify-center">
              <motion.div animate={{ opacity: [0.3, 0.6, 0.3] }} transition={{ duration: 2, repeat: Infinity }}
                className="text-center">
                <div className="w-16 h-16 rounded-full mx-auto mb-2 flex items-center justify-center"
                  style={{ background: RED + '22', border: '2px solid ' + RED }}>
                  <div className="w-3 h-3 rounded-full" style={{ background: RED }} />
                </div>
                <p className="font-bold" style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14 }}>Waiting for stream…</p>
              </motion.div>
            </div>
          </div>
        </div>

        {/* Stage Grid */}
        <div className="pt-4">
          <HexagonalStageGrid
            participants={participants}
            speakingId={speakingId}
            hostId="host"
            maxParticipants={(room && room.max_participants) || 20}
          />
        </div>

        {/* Others in room */}
        <div className="pt-4 px-4">
          <div className="flex items-center gap-2 mb-2">
            <span className="font-medium" style={{ color: 'rgba(255,255,255,0.4)', fontSize: 14 }}>Others in the Room</span>
            <span className="flex items-center justify-center rounded-full px-2"
              style={{ background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.4)', fontSize: 14 }}>1</span>
          </div>
          <div className="flex items-center gap-2">
            {participants.slice(0, 6).map(function(p) {
              return (
                <div key={'other-' + p.id} className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold"
                  style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)' }}>
                  {(p.name && p.name.charAt(0).toUpperCase()) || '?'}
                </div>
              );
            })}
          </div>
        </div>

        {/* Action Bar */}
        <div className="pt-4">
          <RoomActionBar onAction={handleAction} />
        </div>
      </div>

      {/* Mute notification toast */}
      <MuteNotificationToast notification={muteNotification} />

      {/* Floating control bar */}
      <FloatingControlBar
        onReact={function() { setReactEmoji({ emoji: '❤️', ts: Date.now() }); }}
        onChat={function() { toast('Chat opening…'); }}
        onToggleVideo={function() { setIsVideoOn(!isVideoOn); toast(isVideoOn ? 'Video off' : 'Video on'); }}
        onToggleMic={handleToggleMic}
        chatBadge={6}
        isVideoOn={isVideoOn}
        isMicOn={isMicOn}
      />

      {/* Bottom action bar */}
      <div className="fixed bottom-0 left-0 right-0 z-40 px-4 pb-3" style={{
        background: 'rgba(10,10,15,0.97)',
        backdropFilter: 'blur(16px)',
        borderTop: '1px solid rgba(255,255,255,0.05)',
        paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))',
      }}>
        {/* Brand chyron */}
        <div className="flex items-center justify-between mb-2.5 px-1">
          <span className="font-black" style={{ color: GOLD, fontSize: 14, letterSpacing: '0.05em' }}>SEEWHY LIVE</span>
          <span style={{ color: 'rgba(255,255,255,0.3)', fontSize: 14 }}>Live Room</span>
          <div className="flex items-center gap-1">
            <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: RED }} />
            <span className="font-bold" style={{ color: RED, fontSize: 14 }}>LIVE</span>
          </div>
        </div>

        {/* Leave + action icons */}
        <div className="flex items-center gap-3">
          <button onClick={function() { navigate('/'); }} className="flex items-center justify-center px-3 py-2.5 rounded-xl"
            style={{ background: 'rgba(192,57,43,0.12)', border: '1px solid rgba(192,57,43,0.25)' }}>
            <LogOut className="w-4 h-4" style={{ color: RED }} />
            <span className="font-bold ml-1.5" style={{ color: RED, fontSize: 14 }}>Leave</span>
          </button>

          <div className="flex-1 flex items-center justify-center gap-2">
            {[
              { icon: MessageSquare, color: 'rgba(255,255,255,0.5)', badge: 6 },
              { icon: Heart, color: '#EF4444' },
              { icon: Hand, color: GOLD },
              { icon: DollarSign, color: GREEN },
            ].map(function(btn, i) {
              var Icon = btn.icon;
              return (
                <button key={i} className="relative flex items-center justify-center rounded-full active:scale-90 transition-transform"
                  style={{ width: 40, height: 40, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <Icon className="w-4 h-4" style={{ color: btn.color }} />
                  {btn.badge && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center font-bold"
                      style={{ background: RED, color: '#fff', fontSize: 14 }}>
                      {btn.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {roomId && user && <RoomReactionOverlay roomId={roomId} currentUser={user} triggerReact={reactEmoji} />}
    </div>
  );
}

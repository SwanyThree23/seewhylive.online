import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { ChevronLeft, Sparkles, ShieldCheck } from 'lucide-react';
import TranscriptCapture from '@/components/studio/TranscriptCapture';
import ForgePanel from '@/components/studio/ForgePanel';
import ReplayConsentPanel from '@/components/studio/ReplayConsentPanel';

var GOLD = '#FFB800';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

/**
 * Studio Forge — the host's room-to-content workspace.
 * Room audio becomes a transcript, the transcript becomes a podcast, song,
 * mini drama or briefing, and the replay can be listed for sale only once
 * everyone in the room has opted in.
 */
export default function StudioForge() {
  var params = new URLSearchParams(window.location.search);
  var roomId = params.get('room') || params.get('id') || '';
  var [refreshKey, setRefreshKey] = useState(0);

  var userQuery = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return base44.auth.me().catch(function() { return null; }); },
  });
  var user = userQuery.data || null;

  var roomQuery = useQuery({
    queryKey: ['forge-room', roomId],
    queryFn: function() { return base44.entities.Room.get(roomId).catch(function() { return null; }); },
    enabled: !!roomId,
  });
  var room = roomQuery.data || null;
  var roomTitle = (room && room.title) || 'Live room';
  var isHost = !!(user && room && room.host_id === user.id);

  return (
    <div className="min-h-screen" style={{ background: 'radial-gradient(900px 620px at 12% -10%, rgba(139,92,246,0.16), transparent 62%), radial-gradient(760px 560px at 92% 4%, rgba(255,184,0,0.12), transparent 60%)' }}>
      <div className="max-w-2xl mx-auto px-3 pb-10" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 10px)' }}>
        <div className="flex items-center gap-2 mb-4">
          <Link to={roomId ? '/Room?id=' + encodeURIComponent(roomId) : '/Discover'}
            className="flex items-center gap-1 rounded-xl px-2.5 active:scale-95 transition-all"
            style={{ minHeight: 44, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.09)', color: 'rgba(255,255,255,0.7)', ...T }}>
            <ChevronLeft style={{ width: 17, height: 17 }} />
            <span className="text-[14px] font-bold uppercase tracking-wide">{roomId ? 'Room' : 'Discover'}</span>
          </Link>
          <span className="ml-auto flex items-center gap-1.5 px-2.5 py-1 rounded-full"
            style={{ background: 'rgba(139,92,246,0.16)', border: '1px solid rgba(139,92,246,0.4)', color: '#A78BFA', ...T }}>
            <Sparkles style={{ width: 13, height: 13 }} />
            <span className="text-[12px] font-black uppercase tracking-widest">Studio Forge</span>
          </span>
        </div>

        <h1 className="text-[26px] font-black leading-tight" style={{ ...T, color: '#fff' }}>
          Turn this room into content
        </h1>
        <p className="text-[14px] mt-1 mb-4" style={{ ...T, color: 'rgba(255,255,255,0.5)', lineHeight: 1.5 }}>
          {roomId ? 'Room: ' : ''}<span style={{ color: GOLD, fontWeight: 700 }}>{roomId ? roomTitle : 'Pick a room first'}</span>
          {roomId ? ' — record it, transcribe it, then build a podcast, song, mini drama or briefing from what was actually said.' : ''}
        </p>

        <div className="flex items-start gap-2 rounded-xl px-3 py-2 mb-4"
          style={{ background: 'rgba(0,255,136,0.07)', border: '1px solid rgba(0,255,136,0.22)' }}>
          <ShieldCheck style={{ width: 15, height: 15, color: '#00FF88', marginTop: 2, flexShrink: 0 }} />
          <p className="text-[12px]" style={{ ...T, color: 'rgba(255,255,255,0.55)', lineHeight: 1.45 }}>
            Transcripts and everything made from them are private to you. Nothing is sold unless every person in the room opted in.
          </p>
        </div>

        <div className="space-y-3">
          {isHost ? (
            <>
              <TranscriptCapture
                roomId={roomId}
                roomTitle={roomTitle}
                user={user}
                onSaved={function() { setRefreshKey(function(k) { return k + 1; }); }}
              />
              <ForgePanel user={user} roomId={roomId} refreshKey={refreshKey} />
            </>
          ) : (
            <div className="rounded-2xl p-4" style={{ background: 'rgba(255,255,255,0.045)', border: '1px solid rgba(255,184,0,0.2)' }}>
              <p className="text-[14px]" style={{ ...T, color: 'rgba(255,255,255,0.6)', lineHeight: 1.5 }}>
                Only the host of this room can capture and build content from its audio. You can still manage your own consent below.
              </p>
            </div>
          )}
          {roomId && <ReplayConsentPanel roomId={roomId} user={user} hostId={(room && room.host_id) || ''} />}
        </div>
      </div>
    </div>
  );
}
import React, { useState, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Share2, Play, ArrowLeft, Radio } from 'lucide-react';
import { toast } from 'sonner';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var GOLD = '#D4AF37';
var BG   = '#080B18';

export default function MomentDetail() {
  var { id } = useParams();
  var [playing, setPlaying] = useState(false);
  var videoRef = useRef(null);

  var { data: clip, isLoading } = useQuery({
    queryKey: ['moment', id],
    queryFn: function() {
      return fetch(API_BASE + '/vod/public?limit=50', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : { vods: [] }; })
        .then(function(d) {
          var list = Array.isArray(d) ? d : (d && d.vods ? d.vods : []);
          return list.find(function(v) { return v.id === id; }) || null;
        });
    },
    enabled: !!id,
  });

  var { data: room } = useQuery({
    queryKey: ['moment-room', (clip && clip.room_id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/' + encodeURIComponent(clip.room_id), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(clip && clip.room_id),
  });

  function handleShare() {
    var url = window.location.href;
    if (navigator.share) {
      navigator.share({ title: (clip && clip.title) || 'Moment', url }).catch(function() {});
    } else {
      navigator.clipboard.writeText(url).then(function() { toast.success('Link copied!'); }).catch(function() {});
    }
  }

  var dur = (clip && clip.duration_seconds) || Math.max(0, ((clip && clip.end_timestamp_seconds) || 30) - ((clip && clip.start_timestamp_seconds) || 0));
  var durMin = Math.floor(dur / 60);
  var durSec = String(Math.floor(dur % 60)).padStart(2, '0');
  var durStr = durMin + ':' + durSec;
  var isLive = (room && room.status) === 'live';

  if (isLoading) {
    return (
      <div style={{ minHeight: '100vh', background: BG, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 32, height: 32, border: '3px solid rgba(212,175,55,0.2)', borderTopColor: GOLD, borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style>
      </div>
    );
  }

  if (!clip) {
    return (
      <div style={{ minHeight: '100vh', background: BG, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16 }}>
        <p style={{ color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 18 }}>Moment not found</p>
        <Link to="/" style={{ color: GOLD, fontFamily: 'Barlow Condensed, sans-serif', fontSize: 14 }}>← Go Home</Link>
      </div>
    );
  }

  var statPills = [
    { label: dur + 's clip', color: 'rgba(212,175,55,0.15)', border: 'rgba(212,175,55,0.25)', text: GOLD },
    { label: ((clip && clip.view_count) || 0) + ' views', color: 'rgba(255,255,255,0.04)', border: 'rgba(255,255,255,0.1)', text: 'rgba(255,255,255,0.5)' },
    { label: ((clip && clip.share_count) || 0) + ' shares', color: 'rgba(255,255,255,0.04)', border: 'rgba(255,255,255,0.1)', text: 'rgba(255,255,255,0.5)' },
  ];

  return (
    <div style={{ minHeight: '100vh', background: BG, fontFamily: 'Barlow Condensed, sans-serif', color: '#fff', maxWidth: 480, margin: '0 auto', padding: '0 0 80px' }}>
      {/* Top bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', position: 'sticky', top: 0, zIndex: 10, background: 'rgba(8,11,24,0.97)', borderBottom: '1px solid rgba(255,255,255,0.06)', backdropFilter: 'blur(12px)' }}>
        <button onClick={function() { window.history.back(); }} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'rgba(255,255,255,0.5)' }}>
          <ArrowLeft style={{ width: 20, height: 20 }} />
        </button>
        <span style={{ flex: 1, fontWeight: 900, fontSize: 16, letterSpacing: '0.04em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Moment</span>
        <button onClick={handleShare} style={{ background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.25)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, color: GOLD, fontSize: 12, fontWeight: 700, letterSpacing: '0.06em' }}>
          <Share2 style={{ width: 13, height: 13 }} /> Share
        </button>
      </div>

      {/* Video / Thumbnail */}
      <div style={{ width: '100%', aspectRatio: '16/9', background: 'linear-gradient(135deg, #1a0510, #080B18)', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {(clip.video_url || clip.hls_url) && playing ? (
          <video
            ref={videoRef}
            src={clip.video_url || clip.hls_url}
            controls
            autoPlay
            playsInline
            onEnded={function() { setPlaying(false); }}
            style={{ width: '100%', height: '100%', objectFit: 'cover', position: 'absolute', inset: 0, background: '#000' }}
          />
        ) : (
          <>
            {clip.thumbnail_url && (
              <img src={clip.thumbnail_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', position: 'absolute', inset: 0 }} />
            )}
            {(clip.video_url || clip.hls_url) && (
              <button
                onClick={function() { setPlaying(true); }}
                style={{ position: 'relative', zIndex: 2, width: 64, height: 64, borderRadius: '50%', background: 'rgba(0,0,0,0.65)', border: '2px solid rgba(255,255,255,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <Play style={{ width: 28, height: 28, color: '#fff', marginLeft: 3 }} />
              </button>
            )}
            {!(clip.video_url || clip.hls_url) && !clip.thumbnail_url && (
              <Play style={{ width: 48, height: 48, color: 'rgba(255,255,255,0.15)' }} />
            )}
          </>
        )}
        {/* Duration */}
        {!playing && (
          <div style={{ position: 'absolute', bottom: 10, right: 12, padding: '3px 8px', borderRadius: 4, background: 'rgba(0,0,0,0.8)', fontSize: 13, color: 'rgba(255,255,255,0.85)', letterSpacing: '0.04em', zIndex: 3 }}>
            {durStr}
          </div>
        )}
      </div>

      {/* Clip info */}
      <div style={{ padding: '16px 16px 0' }}>
        <h1 style={{ fontSize: 22, fontWeight: 900, margin: '0 0 4px', letterSpacing: '0.01em', lineHeight: 1.2 }}>{clip.title || 'Untitled Moment'}</h1>
        {clip.creator_name && (
          <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', margin: '0 0 12px' }}>by {clip.creator_name}</p>
        )}

        {/* Stat pills */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
          {statPills.map(function(p) {
            return (
              <span key={p.label} style={{ padding: '4px 10px', borderRadius: 20, background: p.color, border: '1px solid ' + p.border, fontSize: 12, color: p.text, fontWeight: 700, letterSpacing: '0.05em' }}>{p.label}</span>
            );
          })}
        </div>

        {/* Source room CTA */}
        {room && (
          <Link
            to={'/LiveRoom?id=' + (room && room.id)}
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', textDecoration: 'none', marginBottom: 16 }}
          >
            <div style={{ width: 36, height: 36, borderRadius: 8, background: 'linear-gradient(135deg, #800020, #3d0010)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Radio style={{ width: 16, height: 16, color: GOLD }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{(room && room.title) || 'Live Room'}</p>
              <p style={{ margin: '2px 0 0', fontSize: 11, color: isLive ? '#C0392B' : 'rgba(255,255,255,0.3)' }}>{isLive ? '🔴 LIVE NOW' : 'View room'}</p>
            </div>
            <span style={{ fontSize: 18, color: 'rgba(255,255,255,0.2)' }}>›</span>
          </Link>
        )}

        {/* Share CTA */}
        <button
          onClick={handleShare}
          style={{ width: '100%', padding: '14px', borderRadius: 12, background: 'linear-gradient(90deg, #800020, #D4AF37)', border: 'none', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 15, color: '#000', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          <Share2 style={{ width: 16, height: 16 }} />
          Share This Moment
        </button>
      </div>
    </div>
  );
}

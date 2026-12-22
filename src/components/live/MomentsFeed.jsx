import { useNavigate } from 'react-router-dom';
import React, { useState, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Heart, Share2, Eye, TrendingUp, Users, Play, Zap } from 'lucide-react';
import { toast } from 'sonner';
var GOLD = '#FFB800';
var BURG = '#2A2A48';
var OBS = '#07050A';
var DIM = 'rgba(255,255,255,0.4)';
function engagementScore(clip) {
  return (clip.view_count || 0) + (clip.share_count || 0) * 5 + (clip.like_count || 0) * 3;
}
function MomentCard({
  clip,
  currentUserId,
  onLike
}) {
  var navigate = useNavigate();
  var dur = clip.duration_seconds || 30;
  var minutes = Math.floor(dur / 60);
  var seconds = String(dur % 60).padStart(2, '0');
  var liked = clip.liked_by && clip.liked_by.includes && clip.liked_by.includes(currentUserId);
  return <motion.div layout initial={{
    opacity: 0,
    y: 10
  }} animate={{
    opacity: 1,
    y: 0
  }} exit={{
    opacity: 0,
    scale: 0.95
  }} style={{
    borderRadius: 12,
    overflow: 'hidden',
    border: '1px solid rgba(255,184,0,0.12)',
    background: 'rgba(13,6,24,0.92)',
    cursor: 'pointer'
  }}>
      {/* Thumbnail area — tap to open moment detail */}
      <div onClick={function () {
      navigate(`/moments/${clip.id}`);
    }} style={{
      height: 140,
      background: `linear-gradient(135deg, ${BURG}55, ${OBS})`,
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    }}>
        {clip.thumbnail_url ? <img src={clip.thumbnail_url} alt="" style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        position: 'absolute',
        inset: 0
      }} /> : <Play style={{
        width: 36,
        height: 36,
        color: 'rgba(255,255,255,0.3)'
      }} />}
        {/* Duration badge */}
        <div style={{
        position: 'absolute',
        bottom: 6,
        right: 8,
        padding: '2px 7px',
        borderRadius: 4,
        background: 'rgba(0,0,0,0.8)',
        fontFamily: 'Barlow Condensed, sans-serif',
        fontSize: 11,
        color: 'rgba(255,255,255,0.85)'
      }}>
          {minutes}:{seconds}
        </div>
        {/* Hype badge */}
        {engagementScore(clip) > 50 && <div style={{
        position: 'absolute',
        top: 6,
        left: 8,
        padding: '2px 8px',
        borderRadius: 4,
        background: 'rgba(255,184,0,0.15)',
        border: '1px solid rgba(255,184,0,0.35)',
        fontFamily: 'Barlow Condensed, sans-serif',
        fontSize: 10,
        color: GOLD,
        letterSpacing: 1,
        display: 'flex',
        alignItems: 'center',
        gap: 3
      }}>
            <Zap style={{
          width: 10,
          height: 10
        }} /> TRENDING
          </div>}
      </div>

      {/* Content */}
      <div style={{
      padding: '10px 12px 8px'
    }}>
        <div style={{
        fontFamily: 'Barlow Condensed, sans-serif',
        fontSize: 14,
        fontWeight: 700,
        color: 'rgba(255,255,255,0.9)',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        marginBottom: 3
      }}>
          {clip.title || 'Untitled Moment'}
        </div>
        {clip.creator_name && <div style={{
        fontSize: 11,
        color: DIM,
        marginBottom: 7
      }}>{clip.creator_name}</div>}

        {/* Stats row */}
        <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        marginBottom: 8
      }}>
          <span style={{
          display: 'flex',
          alignItems: 'center',
          gap: 3,
          fontSize: 11,
          color: DIM
        }}>
            <Eye style={{
            width: 11,
            height: 11
          }} /> {(clip.view_count || 0).toLocaleString()}
          </span>
          <span style={{
          display: 'flex',
          alignItems: 'center',
          gap: 3,
          fontSize: 11,
          color: DIM
        }}>
            <Share2 style={{
            width: 11,
            height: 11
          }} /> {clip.share_count || 0}
          </span>
        </div>

        {/* Actions */}
        <div style={{
        display: 'flex',
        gap: 6
      }}>
          <button onClick={function () {
          return onLike(clip);
        }} style={{
          flex: 1,
          padding: '5px 8px',
          borderRadius: 6,
          cursor: 'pointer',
          background: liked ? 'rgba(255,184,0,0.15)' : 'rgba(255,255,255,0.04)',
          border: liked ? '1px solid rgba(255,184,0,0.35)' : '1px solid rgba(255,255,255,0.08)',
          color: liked ? GOLD : DIM,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          fontFamily: 'Barlow Condensed, sans-serif',
          fontSize: 11,
          letterSpacing: 0.5,
          transition: 'all 0.15s'
        }}>
            <Heart style={{
            width: 12,
            height: 12,
            fill: liked ? GOLD : 'none'
          }} />
            {clip.like_count || 0}
          </button>
          <button onClick={function () {
          var url = `${window.location.origin}/moments/${clip.id}`;
          if (navigator.share) {
            navigator.share({
              title: clip.title || 'Moment',
              url
            }).catch(function () {});
          } else {
            navigator.clipboard.writeText(url).then(function () {
              return toast.success('Link copied!');
            }).catch(function () {});
          }
        }} style={{
          padding: '5px 10px',
          borderRadius: 6,
          cursor: 'pointer',
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.08)',
          color: DIM,
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          fontFamily: 'Barlow Condensed, sans-serif',
          fontSize: 11
        }}>
            <Share2 style={{
            width: 12,
            height: 12
          }} />
          </button>
        </div>
      </div>
    </motion.div>;
}

/**
 * MomentsFeed — clip discovery with Following and Trending tabs.
 * Props: { currentUserId, followingIds }
 */
export default function MomentsFeed({
  currentUserId,
  followingIds = []
}) {
  var [mode, setMode] = useState(function () {
    try {
      return localStorage.getItem('moments_tab') || 'trending';
    } catch {
      return 'trending';
    }
  });
  var qc = useQueryClient();
  var {
    data: allClips = [],
    isLoading
  } = useQuery({
    queryKey: ['moments-all'],
    queryFn: function () {
      return base44.entities.StreamClip.list('-created_date', 80);
    },
    refetchInterval: 30000
  });

  // Atomic like via optimistic update + RPC
  var likeMutation = useMutation({
    mutationFn: async function (clip) {
      var alreadyLiked = clip.liked_by && clip.liked_by.includes && clip.liked_by.includes(currentUserId);
      var newLikedBy = alreadyLiked ? (clip.liked_by || []).filter(function (id) {
        return id !== currentUserId;
      }) : [...(clip.liked_by || []), currentUserId];
      var delta = alreadyLiked ? -1 : 1;
      return base44.entities.StreamClip.update(clip.id, {
        liked_by: newLikedBy,
        like_count: Math.max(0, (clip.like_count || 0) + delta)
      });
    },
    onMutate: async function (clip) {
      await qc.cancelQueries({
        queryKey: ['moments-all']
      });
      var prev = qc.getQueryData(['moments-all']);
      var alreadyLiked = clip.liked_by && clip.liked_by.includes && clip.liked_by.includes(currentUserId);
      qc.setQueryData(['moments-all'], function (old) {
        return (old || []).map(function (c) {
          return c.id !== clip.id ? c : {
            ...c,
            liked_by: alreadyLiked ? (c.liked_by || []).filter(function (id) {
              return id !== currentUserId;
            }) : [...(c.liked_by || []), currentUserId],
            like_count: Math.max(0, (c.like_count || 0) + (alreadyLiked ? -1 : 1))
          };
        });
      });
      return {
        prev
      };
    },
    onError: function (_err, _clip, ctx) {
      qc.setQueryData(['moments-all'], ctx && ctx.prev);
    },
    onSettled: function () {
      return qc.invalidateQueries({
        queryKey: ['moments-all']
      });
    }
  });
  var sorted = useCallback(function () {
    if (mode === 'following') {
      return allClips.filter(function (c) {
        return followingIds.includes(c.creator_id);
      }).sort(function (a, b) {
        return new Date(b.created_date) - new Date(a.created_date);
      });
    }
    // Trending: engagement score descending
    return allClips.slice().sort(function (a, b) {
      return engagementScore(b) - engagementScore(a);
    });
  }, [allClips, mode, followingIds]);
  var clips = sorted();
  return <div style={{
    padding: '0 0 24px'
  }}>
      {/* Tab bar */}
      <div style={{
      display: 'flex',
      gap: 4,
      marginBottom: 16
    }}>
        {[{
        key: 'trending',
        label: 'Trending',
        icon: TrendingUp
      }, {
        key: 'following',
        label: 'Following',
        icon: Users
      }].map(function ({
        key,
        label,
        icon: Icon
      }) {
        return <button key={key} onClick={function () {
          setMode(key);
          try {
            localStorage.setItem('moments_tab', key);
          } catch {}
        }} style={{
          padding: '6px 16px',
          borderRadius: 8,
          cursor: 'pointer',
          background: mode === key ? 'rgba(255,184,0,0.15)' : 'rgba(255,255,255,0.04)',
          border: mode === key ? `1px solid rgba(255,184,0,0.4)` : '1px solid rgba(255,255,255,0.08)',
          color: mode === key ? GOLD : DIM,
          fontFamily: 'Barlow Condensed, sans-serif',
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          transition: 'all 0.15s'
        }}>
            <Icon style={{
            width: 13,
            height: 13
          }} />
            {label.toUpperCase()}
          </button>;
      })}
      </div>

      {isLoading ? <div style={{
      textAlign: 'center',
      padding: '32px 0',
      color: DIM,
      fontFamily: 'Barlow Condensed, sans-serif',
      fontSize: 13
    }}>
          Loading moments…
        </div> : clips.length === 0 ? <div style={{
      textAlign: 'center',
      padding: '32px 0',
      color: DIM,
      fontFamily: 'Barlow Condensed, sans-serif',
      fontSize: 13
    }}>
          {mode === 'following' ? 'No moments from creators you follow yet.' : 'No moments yet — be the first to clip!'}
        </div> : <motion.div layout style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
      gap: 12
    }}>
          <AnimatePresence mode="popLayout">
            {clips.map(function (clip) {
          return <MomentCard key={clip.id} clip={clip} currentUserId={currentUserId} onLike={function (c) {
            return likeMutation.mutate(c);
          }} />;
        })}
          </AnimatePresence>
        </motion.div>}
    </div>;
}
import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Radio, Users, DollarSign,
  Play, Heart, Eye, Share2, ArrowLeft, Zap, Video
} from "lucide-react";
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import CreatorBridge from '../components/social/CreatorBridge';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import CreatorProfileSetup from '../components/profile/CreatorProfileSetup';
import DirectPayments from '../components/live/DirectPayments';
import { createPageUrl } from '../utils';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var G = {
  gold: "#d4af37",
  crimson: "#8B0000",
  crimsonBright: "#C41E3A",
  cyan: "#6DBF7E",
  volt: "#D4AF37",
  purple: "#D4854A",
  gray: "#888",
  grayDim: "#444",
};

var BADGE_COLORS = {
  super_fan: { color: "#D4AF37", bg: "rgba(212,175,55,0.15)", icon: "👑" },
  top_supporter: { color: "#C0392B", bg: "rgba(192,57,43,0.15)", icon: "❤️" },
  raid_master: { color: "#D4AF37", bg: "rgba(212,175,55,0.12)", icon: "⚡" },
  poll_champion: { color: "#800020", bg: "rgba(128,0,32,0.15)", icon: "🏆" },
  chat_legend: { color: "#D4AF37", bg: "rgba(212,175,55,0.1)", icon: "💬" },
  watch_streak: { color: "#D4854A", bg: "rgba(212,133,74,0.15)", icon: "🔥" },
  gifter: { color: "#C9A84C", bg: "rgba(201,168,76,0.12)", icon: "🎁" },
  first_subscriber: { color: "#d4af37", bg: "rgba(212,175,55,0.15)", icon: "⭐" },
};

var RARITY_COLORS = {
  common: "#888",
  rare: "#D4AF37",
  epic: "#800020",
  legendary: "#C9A84C",
};

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <div style={{
      background: "rgba(255,255,255,0.04)",
      border: "1px solid rgba(255,255,255,0.08)",
      borderRadius: 12,
      padding: "14px 12px",
      textAlign: "center",
      flex: 1,
    }}>
      <Icon style={{ color, margin: "0 auto 6px", display: "block" }} size={20} />
      <div style={{ fontFamily: "Barlow Condensed, sans-serif", fontSize: 22, fontWeight: 700, color, lineHeight: 1 }}>
        {value}
      </div>
      <div style={{ fontSize: 10, color: G.gray, fontFamily: "Share Tech Mono, monospace", marginTop: 3, letterSpacing: 1 }}>
        {label}
      </div>
    </div>
  );
}

function PastStreamCard({ room }) {
  var date = room.ended_at ? new Date(room.ended_at).toLocaleDateString() : "Unknown date";
  return (
    <motion.div whileHover={{ scale: 1.02 }} style={{
      background: "rgba(255,255,255,0.03)",
      border: "1px solid rgba(255,255,255,0.07)",
      borderRadius: 10,
      overflow: "hidden",
      cursor: "pointer",
    }}>
      <div style={{
        height: 80,
        background: "linear-gradient(135deg, #1a0a00, #2d1810)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
      }}>
        <Play size={28} style={{ color: G.gold, opacity: 0.7 }} />
        <div style={{
          position: "absolute",
          top: 6,
          right: 6,
          background: "rgba(0,0,0,0.7)",
          borderRadius: 4,
          padding: "2px 6px",
          fontFamily: "Share Tech Mono, monospace",
          fontSize: 11,
          color: G.gray,
        }}>
          {room.duration_seconds ? Math.round(room.duration_seconds / 60) + "m" : "—"}
        </div>
      </div>
      <div style={{ padding: "8px 10px" }}>
        <div style={{ fontFamily: "Barlow Condensed, sans-serif", fontSize: 13, fontWeight: 700, color: "#fff", marginBottom: 3 }}>
          {room.title || "Untitled Stream"}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontFamily: "Share Tech Mono, monospace", fontSize: 11, color: G.gray }}>{date}</span>
          {room.viewer_count > 0 && (
            <span style={{ fontFamily: "Share Tech Mono, monospace", fontSize: 11, color: G.cyan, display: "flex", alignItems: "center", gap: 3 }}>
              <Eye size={9} /> {room.viewer_count}
            </span>
          )}
        </div>
      </div>
    </motion.div>
  );
}

function ScheduledCard({ room }) {
  var date = room.scheduled_start ? new Date(room.scheduled_start) : null;
  var dateStr = date ? date.toLocaleDateString([], { month: "short", day: "numeric" }) : "TBD";
  var timeStr = date ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <div style={{
      background: "rgba(212,175,55,0.06)",
      border: "1px solid rgba(212,175,55,0.2)",
      borderRadius: 10,
      padding: "12px 14px",
      display: "flex",
      alignItems: "center",
      gap: 12,
    }}>
      <div style={{
        width: 44,
        height: 44,
        borderRadius: 10,
        background: "rgba(212,175,55,0.12)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}>
        <div style={{ fontFamily: "Barlow Condensed, sans-serif", fontSize: 16, fontWeight: 900, color: G.gold, lineHeight: 1 }}>{dateStr.split(" ")[1]}</div>
        <div style={{ fontFamily: "Share Tech Mono, monospace", fontSize: 11, color: G.gray, textTransform: "uppercase" }}>{dateStr.split(" ")[0]}</div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "Barlow Condensed, sans-serif", fontSize: 14, fontWeight: 700, color: "#fff", marginBottom: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {room.title || "Upcoming Stream"}
        </div>
        <div style={{ fontFamily: "Share Tech Mono, monospace", fontSize: 11, color: G.gray }}>{timeStr}</div>
      </div>
      <div style={{ flexShrink: 0 }}>
        <span style={{
          background: "rgba(212,175,55,0.15)",
          border: "1px solid rgba(212,175,55,0.3)",
          borderRadius: 20,
          padding: "2px 8px",
          fontFamily: "Barlow Condensed, sans-serif",
          fontSize: 11,
          color: G.gold,
          fontWeight: 700,
          letterSpacing: 1,
        }}>SOON</span>
      </div>
    </div>
  );
}

export default function CreatorPublicProfile() {
  var qc = useQueryClient();
  var [showCreatorSetup, setShowCreatorSetup] = useState(false);
  var urlParams = new URLSearchParams(window.location.search);
  var creatorId = urlParams.get("id");
  var navigate = useNavigate();

  var { data: currentUser } = useQuery({
    queryKey: ["currentUser"],
    queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
  });
  var user = currentUser;
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, null);

  var { data: profile } = useQuery({
    queryKey: ["creatorProfile", creatorId],
    queryFn: function() {
      return fetch(API_BASE + '/profile/' + encodeURIComponent(creatorId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!creatorId,
  });

  var { data: pastStreams = [] } = useQuery({
    queryKey: ["pastStreams", creatorId],
    queryFn: function() {
      return fetch(API_BASE + '/vod/public?userId=' + encodeURIComponent(creatorId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : { vods: [] }; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.vods ? d.vods : []); });
    },
    enabled: !!creatorId,
  });

  var { data: scheduledStreams = [] } = useQuery({
    queryKey: ["scheduledStreams", creatorId],
    queryFn: function() {
      return fetch(API_BASE + '/schedule/public?userId=' + encodeURIComponent(creatorId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : { events: [] }; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.events ? d.events : []); });
    },
    enabled: !!creatorId,
  });

  var { data: badges = [] } = useQuery({
    queryKey: ["creatorBadges", creatorId],
    queryFn: function() {
      return fetch(API_BASE + '/rewards/leaderboard?userId=' + encodeURIComponent(creatorId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : []; });
    },
    enabled: !!creatorId,
  });

  var { data: transactions = [] } = useQuery({
    queryKey: ["creatorTips", creatorId],
    queryFn: function() {
      return fetch(API_BASE + '/creator/analytics?userId=' + encodeURIComponent(creatorId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return (d && d.recentEarnings) ? d.recentEarnings : []; });
    },
    enabled: !!creatorId,
  });

  var followStatusKey = ['follow-status', (currentUser && currentUser.id), creatorId];
  var { data: isFollowing = false } = useQuery({
    queryKey: followStatusKey,
    queryFn: function() {
      return fetch('/api/follows/status/' + encodeURIComponent(creatorId), { credentials: 'include' })
        .then(function(r) { return r.json(); })
        .then(function(d) { return !!(d && d.following); })
        .catch(function() { return false; });
    },
    enabled: !!(currentUser && currentUser.id && creatorId && currentUser.id !== creatorId),
  });

  var isOwnProfile = currentUser && currentUser.id === creatorId;
  var totalEarned = transactions.reduce(function(sum, t) { return sum + (t.creator_payout || 0); }, 0);
  var totalStreams = pastStreams.length;
  var followerCount = (profile && profile.follower_count) || 0;
  var [followToast, setFollowToast] = useState('');
  var [payOpen, setPayOpen] = useState(false);
  var videoPosts = pastStreams.filter(function(r) { return r.type === 'video'; });
  var liveStreams = pastStreams.filter(function(r) { return r.type !== 'video'; });

  function handleFollow() {
    if (!currentUser) { setFollowToast('Sign in to follow'); setTimeout(function() { setFollowToast(''); }, 2500); return; }
    var method = isFollowing ? 'DELETE' : 'POST';
    qc.setQueryData(followStatusKey, !isFollowing);
    fetch('/api/follows/' + encodeURIComponent(creatorId), { method: method, credentials: 'include' })
      .then(function(r) { return r.json(); })
      .then(function() { qc.invalidateQueries({ queryKey: followStatusKey }); })
      .catch(function() { qc.setQueryData(followStatusKey, isFollowing); });
    if (!isFollowing) {
      setFollowToast('Following!');
      fetch(API_BASE + '/notifications/broadcast', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: 'You have a new follower!' }) });
    } else {
      setFollowToast('Unfollowed');
    }
    setTimeout(function() { setFollowToast(''); }, 2500);
  }

  function handleShare() {
    var url = window.location.href;
    if (navigator.share) {
      navigator.share({ title: (profile && profile.display_name) || 'SeeWhy LIVE Creator', url: url }).catch(function() {});
    } else {
      navigator.clipboard.writeText(url).then(function() {
        setFollowToast('Link copied!');
        setTimeout(function() { setFollowToast(''); }, 2500);
      }).catch(function() {});
    }
  }

  useEffect(function() {
    if (!creatorId && currentUser) {
      navigate('/CreatorPublicProfile?id=' + currentUser.id, { replace: true });
    }
  }, [creatorId, currentUser]);

  return (
    <div style={{ minHeight: "100vh", background: "#080808", color: "#fff", fontFamily: "Rajdhani, sans-serif", paddingBottom: 80 }}>

      {/* Header */}
      <div style={{
        background: "rgba(13,13,13,0.98)",
        borderBottom: "1px solid rgba(212,175,55,0.15)",
        padding: "12px 16px",
        display: "flex",
        alignItems: "center",
        gap: 12,
        position: "sticky",
        top: 0,
        zIndex: 50,
      }}>
        <button onClick={function() { navigate(-1); }} style={{ background: "none", border: "none", color: G.gray, cursor: "pointer", padding: 4 }}>
          <ArrowLeft size={20} />
        </button>
        <span style={{ fontFamily: "Orbitron, monospace", fontSize: 13, color: G.gold, fontWeight: 700, flex: 1 }}>
          CREATOR PROFILE
        </span>
        {isOwnProfile && (
          <Link to="/SeeWhyLIVEv17">
            <button style={{
              background: "linear-gradient(135deg, #8B0000, #d4af37)",
              border: "none",
              borderRadius: 8,
              padding: "6px 14px",
              color: "#000",
              fontFamily: "Barlow Condensed, sans-serif",
              fontWeight: 900,
              fontSize: 12,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}>
              <Radio size={14} /> GO LIVE
            </button>
          </Link>
        )}
      </div>

      {/* Hero Banner */}
      <div style={{
        height: 140,
        background: (profile && profile.banner_url)
          ? 'url(' + profile.banner_url + ') center/cover'
          : "linear-gradient(135deg, #1A0505 0%, #2d0a00 40%, #1a1200 100%)",
        position: "relative",
        borderBottom: "1px solid rgba(212,175,55,0.1)",
      }}>
        <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.3)" }} />
      </div>

      {/* Avatar + Name */}
      <div style={{ padding: "0 16px", marginTop: -32, position: "relative", zIndex: 2 }}>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 12 }}>
          <div style={{
            width: 72, height: 72,
            borderRadius: 16,
            background: "linear-gradient(135deg, #8B0000, #d4af37)",
            border: "3px solid #080808",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 28,
            overflow: "hidden",
            flexShrink: 0,
          }}>
            {(profile && profile.avatar_url)
              ? <img src={profile.avatar_url} alt="avatar" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              : "🎤"}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {followToast && <span style={{ color: G.gold, fontSize: 11, marginRight: 4 }}>{followToast}</span>}
            {!isOwnProfile && (
              <button onClick={handleFollow} style={{
                background: isFollowing ? "rgba(212,175,55,0.25)" : "rgba(212,175,55,0.1)",
                border: '1px solid ' + (isFollowing ? G.gold : "rgba(212,175,55,0.3)"),
                borderRadius: 8,
                padding: "6px 14px",
                color: G.gold,
                fontFamily: "Barlow Condensed, sans-serif",
                fontWeight: 700,
                fontSize: 12,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}>
                <Heart size={13} fill={isFollowing ? G.gold : "none"} /> {isFollowing ? "Following" : "Follow"}
              </button>
            )}
            <button onClick={handleShare} style={{
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 8,
              padding: "6px 10px",
              color: G.gray,
              cursor: "pointer",
            }}>
              <Share2 size={14} />
            </button>
          </div>
        </div>

        <div style={{ marginBottom: 6 }}>
          <div style={{ fontFamily: "Barlow Condensed, sans-serif", fontSize: 24, fontWeight: 900, color: "#fff", lineHeight: 1 }}>
            {(profile && profile.display_name) || (currentUser && currentUser.full_name) || "Creator"}
          </div>
          {(profile && profile.bio) && (
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", marginTop: 5, lineHeight: 1.4 }}>
              {profile.bio}
            </div>
          )}
        </div>

        {(profile && profile.category) && (
          <div style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            background: "rgba(212,175,55,0.1)",
            border: "1px solid rgba(212,175,55,0.25)",
            borderRadius: 20,
            padding: "3px 10px",
            fontFamily: "Barlow Condensed, sans-serif",
            fontSize: 11,
            color: G.gold,
            fontWeight: 700,
            letterSpacing: 1,
            marginBottom: 14,
          }}>
            <Zap size={10} /> {profile.category.toUpperCase()}
          </div>
        )}

        {/* Stats row */}
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <StatCard icon={Users} label="FOLLOWERS" value={followerCount} color={G.cyan} />
          <StatCard icon={Video} label="STREAMS" value={liveStreams.length} color={G.gold} />
          <StatCard icon={DollarSign} label="EARNED" value={"$" + totalEarned.toFixed(0)} color="#6DBF7E" />
        </div>

        {/* Support Directly button */}
        {!isOwnProfile && (
          <button
            onClick={function() { setPayOpen(true); }}
            style={{ width: '100%', minHeight: 46, borderRadius: 12, background: 'linear-gradient(135deg, #FFB800, #FF8C00)', border: 'none', color: '#000', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 14, textTransform: 'uppercase', letterSpacing: '0.1em', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 20 }}
          >
            <DollarSign size={16} /> Support {(profile && profile.display_name) || 'Creator'} Directly
          </button>
        )}
      </div>

      {/* Fan Badges */}
      {badges.length > 0 && (
        <div style={{ padding: "0 16px 20px" }}>
          <div style={{ fontFamily: "Orbitron, monospace", fontSize: 10, color: G.gold, letterSpacing: 3, marginBottom: 10 }}>
            🏅 TOP FAN BADGES
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {badges.map(function(badge) {
              var badgeStyle = BADGE_COLORS[badge.badge_type] || { color: G.gray, bg: "rgba(255,255,255,0.05)", icon: "🎖️" };
              var rColor = RARITY_COLORS[badge.rarity] || G.gray;
              return (
                <motion.div key={badge.id} whileHover={{ scale: 1.05 }}
                  style={{
                    background: badgeStyle.bg,
                    border: '1px solid ' + badgeStyle.color + '44',
                    borderRadius: 10,
                    padding: "8px 12px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 4,
                    minWidth: 72,
                  }}>
                  <span style={{ fontSize: 22 }}>{badgeStyle.icon}</span>
                  <span style={{ fontFamily: "Barlow Condensed, sans-serif", fontSize: 11, color: badgeStyle.color, fontWeight: 700, textAlign: "center", lineHeight: 1.2 }}>
                    {badge.title}
                  </span>
                  <span style={{ fontFamily: "Share Tech Mono, monospace", fontSize: 7, color: rColor, letterSpacing: 1 }}>
                    {badge.rarity && badge.rarity.toUpperCase()}
                  </span>
                </motion.div>
              );
            })}
          </div>
        </div>
      )}

      {/* Upcoming Scheduled Sessions */}
      {scheduledStreams.length > 0 && (
        <div style={{ padding: "0 16px 20px" }}>
          <div style={{ fontFamily: "Orbitron, monospace", fontSize: 10, color: G.gold, letterSpacing: 3, marginBottom: 10 }}>
            📅 UPCOMING SESSIONS
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {scheduledStreams.map(function(room) {
              return <ScheduledCard key={room.id} room={room} />;
            })}
          </div>
        </div>
      )}

      {/* Video Posts */}
      {videoPosts.length > 0 && (
        <div style={{ padding: "0 16px 20px" }}>
          <div style={{ fontFamily: "Orbitron, monospace", fontSize: 10, color: G.gold, letterSpacing: 3, marginBottom: 10 }}>
            🎬 VIDEO POSTS
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
            {videoPosts.map(function(post) {
              return (
                <Link key={post.id} to={createPageUrl('VideoViewer') + '?id=' + post.id} style={{ textDecoration: 'none' }}>
                  <motion.div whileHover={{ scale: 1.02 }} style={{ borderRadius: 12, overflow: 'hidden', background: 'rgba(7,7,15,0.9)', border: '1px solid rgba(255,255,255,0.07)', cursor: 'pointer' }}>
                    <div style={{ height: 90, position: 'relative', background: 'linear-gradient(135deg, rgba(0,80,160,0.3), rgba(7,7,15,0.9))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {post.thumbnail_url
                        ? <img src={post.thumbnail_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', position: 'absolute', inset: 0 }} />
                        : <span style={{ fontSize: 24 }}>🎬</span>
                      }
                      <div style={{ position: 'absolute', top: 5, left: 5, padding: '1px 5px', borderRadius: 4, background: 'rgba(0,0,0,0.75)', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 9, color: 'rgba(255,255,255,0.7)' }}>VIDEO</div>
                    </div>
                    <div style={{ padding: '7px 9px 9px' }}>
                      <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 12, color: '#F0E8D4', margin: '0 0 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{post.title || 'Video Post'}</p>
                      <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, color: 'rgba(255,255,255,0.35)', margin: 0 }}>👁 {post.viewer_count || 0}</p>
                    </div>
                  </motion.div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Past Streams */}
      <div style={{ padding: "0 16px 20px" }}>
        <div style={{ fontFamily: "Orbitron, monospace", fontSize: 10, color: G.gold, letterSpacing: 3, marginBottom: 10 }}>
          📼 PAST STREAMS
        </div>
        {liveStreams.length > 0 ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
            {liveStreams.map(function(room) {
              return <PastStreamCard key={room.id} room={room} />;
            })}
          </div>
        ) : (
          <div style={{
            background: "rgba(255,255,255,0.03)",
            border: "1px solid rgba(255,255,255,0.06)",
            borderRadius: 10,
            padding: "24px",
            textAlign: "center",
          }}>
            <Video size={28} style={{ color: G.grayDim, margin: "0 auto 8px" }} />
            <div style={{ color: G.gray, fontFamily: "Share Tech Mono, monospace", fontSize: 11 }}>No past streams yet</div>
            {isOwnProfile && (
              <Link to="/SeeWhyLIVEv17">
                <button style={{
                  marginTop: 12,
                  background: "linear-gradient(135deg, #8B0000, #d4af37)",
                  border: "none",
                  borderRadius: 8,
                  padding: "8px 18px",
                  color: "#000",
                  fontFamily: "Barlow Condensed, sans-serif",
                  fontWeight: 900,
                  fontSize: 13,
                  cursor: "pointer",
                }}>
                  🔴 GO LIVE NOW
                </button>
              </Link>
            )}
          </div>
        )}
      </div>

      {/* Recent Tips */}
      {transactions.length > 0 && (
        <div style={{ padding: "0 16px 20px" }}>
          <div style={{ fontFamily: "Orbitron, monospace", fontSize: 10, color: G.gold, letterSpacing: 3, marginBottom: 10 }}>
            💰 RECENT SUPPORT
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {transactions.slice(0, 5).map(function(t) {
              return (
                <div key={t.id} style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  background: "rgba(212,175,55,0.05)",
                  border: "1px solid rgba(212,175,55,0.12)",
                  borderRadius: 8,
                  padding: "8px 12px",
                }}>
                  <span style={{ fontSize: 16 }}>💎</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontFamily: "Barlow Condensed, sans-serif", fontSize: 13, color: "#fff" }}>
                      {t.transaction_type === "subscription" ? "New subscriber" : "Direct support"}
                    </div>
                    <div style={{ fontFamily: "Share Tech Mono, monospace", fontSize: 11, color: G.gray }}>
                      {t.payment_method && t.payment_method.toUpperCase()}
                    </div>
                  </div>
                  <div style={{ fontFamily: "Barlow Condensed, sans-serif", fontSize: 16, fontWeight: 700, color: "#6DBF7E" }}>
                    ${(t.creator_payout && t.creator_payout.toFixed(2)) || "—"}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <SwanAIRecommendations roomId={null} currentLayout="profile" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={null} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <CreatorProfileSetup user={user} isOpen={showCreatorSetup} onClose={function() { setShowCreatorSetup(false); }} />
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={0} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={creatorId || null} roomId={null} currentUser={currentUser || null} />
      <HostAlertCenter />
      <ViewerCount count={0} peakViewers={0} />
      {/* Creator Studios */}
      <div style={{ margin: '0 0 16px', padding: 16, borderRadius: 16, border: '1px solid rgba(123,45,139,0.22)', background: 'rgba(13,6,24,0.5)' }}>
        <p style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(176,102,204,0.7)', marginBottom: 12 }}>Creator Studios</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 10 }}>
          {[
            { emoji: '🎬', label: 'Micro Drama', sub: 'Episode creator', href: 'EpisodeCreatorStudio', color: '#7B2D8B' },
            { emoji: '🎵', label: 'AI Music', sub: 'Beat & vocal studio', href: 'AIMusic', color: '#00A8E8' },
            { emoji: '🎙️', label: 'Podcast Studio', sub: 'AI-assisted pods', href: 'PodcastStudio', color: '#B066CC' },
          ].map(function(s) {
            return (
              <Link key={s.href} to={createPageUrl(s.href)} style={{ textDecoration: 'none' }}>
                <div style={{ borderRadius: 12, padding: '10px 12px', border: '1px solid rgba(123,45,139,0.18)', background: 'rgba(255,255,255,0.03)', cursor: 'pointer' }}>
                  <div style={{ fontSize: 20, marginBottom: 4 }}>{s.emoji}</div>
                  <div style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: s.color, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{s.label}</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif', marginTop: 2 }}>{s.sub}</div>
                </div>
              </Link>
            );
          })}
        </div>
        <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none' }}>
          <div style={{ borderRadius: 12, padding: '8px 12px', textAlign: 'center', fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.08em', background: 'rgba(123,45,139,0.1)', border: '1px solid rgba(123,45,139,0.3)', color: '#B066CC', cursor: 'pointer' }}>
            🎬 Launch Episode Creator Studio →
          </div>
        </Link>
      </div>
      <BackgroundCustomizer />
      <DirectPayments
        isOpen={payOpen}
        onClose={function() { setPayOpen(false); }}
        creatorName={(profile && profile.display_name) || 'Creator'}
        creatorId={creatorId}
        isHost={false}
      />
    </div>
  );
}

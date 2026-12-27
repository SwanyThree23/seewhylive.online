'use strict';
import React, { useState, useEffect, useRef } from 'react';
import SignalBars from './SignalBars';
import AvatarPortrait from './AvatarPortrait.jsx';
import PullToRefresh from './PullToRefresh.jsx';
import LiveRoomCard from './LiveRoomCard.jsx';
import JustEndedCard from './JustEndedCard.jsx';
import { pickJustEnded, windowOf } from './justEnded.js';
import AdSlot from './growth/AdSlot.jsx';
import { api as growthApi } from './growth/api.js';
import PromoBanner from './PromoBanner.jsx';

var GENRE_COLORS = {
  Tournament: '#C0392B',
  Domino: 'var(--gold)',
  Music: 'var(--gold)',
  Podcast: '#7B5DA6',
  Lifestyle: '#4A8A7A',
  Tech: 'var(--gold)',
  Talk: '#12897C',
};

var CATEGORIES = ['ALL', 'MUSIC', 'GAMING', 'TECH', 'EDUCATION', 'BUSINESS', 'SPORTS', 'LIFESTYLE'];

var TRENDING_CHANNELS = [
  { id: 'tc1', name: 'AI Verse Podcast',      handle: '@aiverse',   emoji: '🎙', color: 'var(--gold-ink)', live: false },
  { id: 'tc2', name: 'Memoirs of a Shy Girl', handle: '@shygirl',   emoji: '📖', color: '#FF6B9D', live: false },
  { id: 'tc3', name: 'Domino Entertainment',  handle: '@dominoent', emoji: '🎲', color: 'var(--gold-ink)', live: false },
];

var QUICK_ACTIONS = [
  { id: 'golive',  label: 'Go Live',      icon: '📡', color: '#C0392B' },
  { id: 'watch',   label: 'Watch Party',  icon: '📺', color: 'var(--gold-ink)' },
  { id: 'battles', label: 'PK Battles',   icon: '⚡', color: 'var(--gold-ink)' },
  { id: 'vod',     label: 'VOD Library',  icon: '🎬', color: 'var(--gold-ink)' },
  { id: 'create',  label: 'Create Room',  icon: '➕', color: 'var(--muted)' },
];

function formatFollowers(n) {
  if (n >= 1000) {
    return Math.floor(n / 1000) + 'K';
  }
  return '' + n;
}

var QUICK_ACTION_TABS = {
  watch:   'watchparty',
  battles: 'pkbattle-arena',
  vod:     'vod',
  create:  'room',
};

function _discoverAuthHeaders() {
  var tok = '';
  try { tok = localStorage.getItem('sw_token') || ''; } catch(e) {}
  return tok ? { 'Authorization': 'Bearer ' + tok } : {};
}

// Badge text for who can watch a live room: FREE, FOLLOWERS, SUBSCRIBERS or the
// entry price. Comes from the server (/api/rooms/live access + priceCents).
export var accessLabel = function(access, priceCents) {
  if (access === 'paid') return priceCents > 0 ? '$' + (Math.floor(priceCents) / 100).toFixed(2) : 'paid';
  if (access === 'subscribers') return 'subscribers';
  if (access === 'followers') return 'followers';
  return 'free';
};

export default function DiscoverTab(props) {
  // Phones: fewer rows (the bottom bar has Go Live; the top tabs have Creators).
  var isPhone = typeof window !== 'undefined' && window.innerWidth < 760;
  var addToast     = props.addToast;
  var socket       = props.socket;
  var onSwitchTab  = props.onSwitchTab;
  var role         = props.role || 'viewer';

  var queryState = useState('');
  var query = queryState[0];
  var setQuery = queryState[1];

  var streamsState = useState([]);
  var streams = streamsState[0];
  var setStreams = streamsState[1];

  var creatorsState = useState([]);
  var creators = creatorsState[0];
  var setCreators = creatorsState[1];

  var liveRoomsState = useState([]);
  var liveRooms = liveRoomsState[0];
  var setLiveRooms = liveRoomsState[1];

  var viewState = useState('streams');
  var view = viewState[0];
  var setView = viewState[1];

  var loadingState = useState(false);
  var loading = loadingState[0];
  var setLoading = loadingState[1];

  var totalLiveState = useState(0);
  var totalLive = totalLiveState[0];
  var setTotalLive = totalLiveState[1];

  var activeCategoryState = useState('ALL');
  var activeCategory = activeCategoryState[0];
  var setActiveCategory = activeCategoryState[1];

  var contentTabState = useState('live');
  var contentTab = contentTabState[0];
  var setContentTab = contentTabState[1];

  var notifsState = useState(function() {
    try { return JSON.parse(localStorage.getItem('sw_notifications') || '[]'); } catch(e) { return []; }
  });
  var notifs    = notifsState[0];
  var setNotifs = notifsState[1];

  var notifOpenState = useState(false);
  var notifOpen    = notifOpenState[0];
  var setNotifOpen = notifOpenState[1];

  var followingState = useState(function() {
    try { return JSON.parse(localStorage.getItem('sw_following') || '[]'); } catch(e) { return []; }
  });
  var following    = followingState[0];
  var setFollowing = followingState[1];

  var upcomingState = useState([]);
  var upcoming      = upcomingState[0];
  var setUpcoming   = upcomingState[1];

  var upcomingLoadingState = useState(false);
  var upcomingLoading    = upcomingLoadingState[0];
  var setUpcomingLoading = upcomingLoadingState[1];

  var communityPostsState  = useState([]);
  var communityPosts       = communityPostsState[0];
  var setCommunityPosts    = communityPostsState[1];
  var communityLoadingState = useState(false);
  var communityLoading     = communityLoadingState[0];
  var setCommunityLoading  = communityLoadingState[1];
  var communityBodyState   = useState('');
  var communityBody        = communityBodyState[0];
  var setCommunityBody     = communityBodyState[1];
  var communityPostingState = useState(false);
  var communityPosting     = communityPostingState[0];
  var setCommunityPosting  = communityPostingState[1];

  var trendingCreatorsState = useState(TRENDING_CHANNELS);
  var trendingCreators      = trendingCreatorsState[0];
  var setTrendingCreators   = trendingCreatorsState[1];
  // true once the list holds SeeWhy creators instead of the featured YouTube channels
  var [creatorsAreLocal, setCreatorsAreLocal] = useState(false);

  var unreadCount = notifs.filter(function(n) { return !n.read; }).length;

  var debounceRef = useRef(null);
  var searchSeqRef = useRef(0);

  useEffect(function() {
    return function() { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, []);

  // The newest public replay from the last few days, with how many were there.
  var [justEnded, setJustEnded] = React.useState(null);
  useEffect(function() {
    var cancelled = false;
    fetch('/api/vod/public?limit=10').then(function(r) { return r.ok ? r.json() : null; }).then(function(d) {
      var vod = pickJustEnded(d && d.vods);
      if (!vod || cancelled) return;
      var w = windowOf(vod);
      setJustEnded({ vod: vod, attendance: null });
      return fetch('/api/replay/attendance?roomId=' + encodeURIComponent(vod.stream_id) + '&from=' + w.from + '&to=' + w.to)
        .then(function(r) { return r.ok ? r.json() : null; })
        .then(function(a) { if (!cancelled && a && a.attendance) setJustEnded({ vod: vod, attendance: a.attendance }); });
    }).catch(function() {});
    return function() { cancelled = true; };
  }, []);

  useEffect(function() {
    var fetchLiveRooms = function() {
      fetch('/api/rooms/live')
        .then(function(r) { return r.json(); })
        .then(function(d) {
          if (!d || !Array.isArray(d.rooms)) return;
          setTotalLive(d.rooms.length);
          setLiveRooms(d.rooms);
          if (d.rooms.length > 0) {
            var realStreams = d.rooms.map(function(room) {
              return {
                id:           room.roomId,
                title:        room.title || 'SeeWhy LIVE Stream',
                hostName:     room.hostName || room.roomId.slice(0, 8),
                viewerCount:  room.viewers,
                genre:        room.category || 'Domino',
                isLive:       room.isLive,
                durationMins: room.startedAt ? Math.floor((Date.now() / 1000 - room.startedAt) / 60) : 0,
                tier:         accessLabel(room.access, room.priceCents),
                category:     room.category || 'SPORTS',
                fromApi:      true
              };
            });
            setStreams(function(prev) {
              var mockFallback = prev.filter(function(s) { return !s.fromApi; });
              return realStreams.concat(mockFallback);
            });
          }
        })
        .catch(function() {});
    }
    fetchLiveRooms();
    var iv = setInterval(fetchLiveRooms, 15000);
    return function() { clearInterval(iv); };
  }, []);

  // ── Fetch /api/active-rooms on mount for live room data ──
  useEffect(function() {
    fetch('/api/active-rooms')
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (data && data.rooms && data.rooms.length > 0) {
          var roomStreams = data.rooms.map(function(room) {
            return {
              id:           room.id,
              title:        room.title || 'Live Stream',
              hostName:     room.hostName || 'Host',
              viewerCount:  room.viewerCount || 0,
              genre:        room.category || 'GENERAL',
              isLive:       true,
              durationMins: 0,
              tier:         'free',
              category:     room.category || 'GENERAL',
              fromApi:      true
            };
          });
          setStreams(function(prev) {
            var mockFallback = prev.filter(function(s) { return !s.fromApi; });
            return roomStreams.concat(mockFallback);
          });
        }
      })
      .catch(function() {});
  }, []);

  // ── Socket: real-time trending rooms from server ──
  useEffect(function() {
    if (!socket) return;
    var onTrending = function(data) {
      if (!data || !Array.isArray(data.rooms) || data.rooms.length === 0) return;
      var ranked = data.rooms.map(function(r) {
        return {
          id:           r.roomId,
          title:        r.title || 'SeeWhy LIVE Stream',
          hostName:     r.hostId ? r.hostId.slice(0, 8) : 'Host',
          viewerCount:  (r.viewers || 0) + (r.guests || 0),
          genre:        'Live',
          isLive:       true,
          durationMins: 0,
          tier:         'free',
          category:     'GENERAL',
          score:        r.score || 0,
          fromApi:      true,
          fromSocket:   true
        };
      });
      setStreams(function(prev) {
        var mockFallback = prev.filter(function(s) { return !s.fromSocket && !s.fromApi; });
        return ranked.concat(mockFallback);
      });
      setTotalLive(ranked.length);
    }
    socket.on('livehome:trending', onTrending);
    return function() { socket.off('livehome:trending', onTrending); };
  }, [socket]);

  // ── Fetch upcoming scheduled streams when tab is selected ──
  useEffect(function() {
    if (contentTab !== 'upcoming') return;
    if (upcoming.length > 0) return;
    setUpcomingLoading(true);
    fetch('/api/schedule/public')
      .then(function(r) { return r.json(); })
      .then(function(d) {
        setUpcoming(Array.isArray(d) ? d : []);
        setUpcomingLoading(false);
      })
      .catch(function() { setUpcomingLoading(false); });
  }, [contentTab]);

  // ── Fetch community posts when tab is selected ──
  useEffect(function() {
    if (contentTab !== 'community') return;
    setCommunityLoading(true);
    var roomId = props.roomId || 'global';
    fetch('/api/community?roomId=' + encodeURIComponent(roomId))
      .then(function(r) { return r.json(); })
      .then(function(d) {
        setCommunityPosts(Array.isArray(d.posts) ? d.posts : []);
        setCommunityLoading(false);
      })
      .catch(function() { setCommunityLoading(false); });
  }, [contentTab]);

  // ── Fetch trending creators from API ──
  useEffect(function() {
    fetch('/api/users/creators')
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (!d || !Array.isArray(d.creators) || d.creators.length === 0) return;
        var CHANNEL_COLORS = ['var(--gold)', '#FF6B9D', '#7B5DA6', '#4A8A7A', '#12897C', '#C0392B'];
        var CHANNEL_EMOJIS = ['🎙', '📡', '🎲', '🎬', '🎵', '🏆', '📖', '💡'];
        var mapped = d.creators.slice(0, 10).map(function(c, i) {
          return {
            id:     c.id,
            name:   c.displayName || c.id.slice(0, 12),
            handle: '@' + (c.displayName || c.id).toLowerCase().replace(/\s+/g, '').slice(0, 15),
            emoji:  CHANNEL_EMOJIS[i % CHANNEL_EMOJIS.length],
            color:  CHANNEL_COLORS[i % CHANNEL_COLORS.length],
            live:   false,
          };
        });
        setTrendingCreators(mapped);
        setCreatorsAreLocal(true);
      })
      .catch(function() {});
  }, []);

  // ── Socket: listen for notification events ──
  useEffect(function() {
    if (!socket) return;
    var onNotification = function(data) {
      if (!data) return;
      var entry = Object.assign({ id: Date.now(), ts: Date.now(), read: false }, data);
      setNotifs(function(prev) {
        return [entry].concat(prev).slice(0, 50);
      });
    }
    socket.on('notification', onNotification);
    return function() { socket.off('notification', onNotification); };
  }, [socket]);

  useEffect(function() {
    try { localStorage.setItem('sw_notifications', JSON.stringify(notifs)); } catch(e) {}
  }, [notifs]);

  var markAllRead = function() {
    var next = notifs.map(function(n) { return Object.assign({}, n, { read: true }); });
    try { localStorage.setItem('sw_notifications', JSON.stringify(next)); } catch(e) {}
    setNotifs(next);
  }

  var toggleFollow = function(username) {
    var idx = following.indexOf(username);
    var next;
    if (idx >= 0) {
      next = following.filter(function(u) { return u !== username; });
      if (addToast) addToast('Unfollowed @' + username, 'info');
    } else {
      next = following.concat([username]);
      if (addToast) addToast('Following @' + username, 'success');
    }
    try { localStorage.setItem('sw_following', JSON.stringify(next)); } catch(e) {}
    setFollowing(next);
  }

  var handleQueryChange = function(e) {
    var val = e.target.value;
    setQuery(val);
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(function() {
      if (!val.trim()) {
        setStreams([]);
        setCreators([]);
        return;
      }
      setLoading(true);
      searchSeqRef.current += 1;
      var seq = searchSeqRef.current;
      var streamsUrl = '/api/search?q=' + encodeURIComponent(val) + '&type=streams';
      var creatorsUrl = '/api/search?q=' + encodeURIComponent(val) + '&type=creators';
      Promise.all([
        fetch(streamsUrl).then(function(r) { return r.json(); }).catch(function() { return { results: [] }; }),
        fetch(creatorsUrl).then(function(r) { return r.json(); }).catch(function() { return { results: [] }; }),
      ]).then(function(results) {
        if (seq !== searchSeqRef.current) return;
        setStreams(results[0].results || []);
        setCreators(results[1].results || []);
        setLoading(false);
      });
    }, 300);
  }

  var renderLiveBadge = function(isLive) {
    if (isLive) {
      return React.createElement(
        'span',
        {
          style: {
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            background: 'rgba(192,57,43,.15)',
            border: '1px solid rgba(192,57,43,.4)',
            borderRadius: 4,
            padding: '1px 6px',
            fontFamily: "'DM Mono',monospace",
            fontSize: 9,
            color: '#C0392B',
            letterSpacing: 1,
          }
        },
        React.createElement('span', {
          style: {
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: '#C0392B',
            display: 'inline-block',
            animation: 'pulse 1.2s ease-in-out infinite',
          }
        }),
        'LIVE'
      );
    }
    return React.createElement(
      'span',
      {
        style: {
          background: 'rgba(93,99,112,.12)',
          border: '1px solid rgba(61,48,32,.3)',
          borderRadius: 4,
          padding: '1px 6px',
          fontFamily: "'DM Mono',monospace",
          fontSize: 9,
          color: 'var(--muted)',
          letterSpacing: 1,
        }
      },
      'ENDED'
    );
  }

  var renderStreamCard = function(stream) {
    var genreColor = GENRE_COLORS[stream.genre] || 'var(--muted)';
    var isTrending = stream.viewerCount >= 2000;
    return React.createElement(
      'div',
      {
        key: stream.id,
        style: {
          background: 'rgba(var(--bg-rgb),.95)',
          border: '1px solid rgba(var(--ink-rgb),.07)',
          borderRadius: 8,
          padding: '10px 12px',
          marginBottom: 8,
          cursor: 'pointer',
        },
        onClick: function() {
          var roomId = stream.id;
          if (roomId) {
            window.location.href = window.location.origin + '?room=' + encodeURIComponent(roomId);
          } else {
            addToast('Room unavailable', 'info');
          }
        }
      },
      React.createElement(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 } },
        renderLiveBadge(stream.isLive),
        isTrending
          ? React.createElement(
              'span',
              {
                style: {
                  fontFamily: "'DM Mono',monospace",
                  fontSize: 9,
                  color: 'var(--gold-ink)',
                  letterSpacing: 1,
                }
              },
              '🔥 TRENDING'
            )
          : null
      ),
      React.createElement(
        'div',
        {
          style: {
            fontFamily: "'Barlow Condensed',sans-serif",
            fontWeight: 700,
            fontSize: 14,
            color: 'var(--text)',
            marginBottom: 2,
          }
        },
        stream.title
      ),
      React.createElement(
        'div',
        {
          style: {
            fontFamily: "'Barlow Condensed',sans-serif",
            fontSize: 11,
            color: 'var(--muted)',
            marginBottom: 6,
          }
        },
        stream.hostName
      ),
      React.createElement(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
        React.createElement(
          'span',
          { style: { display: 'inline-flex', alignItems: 'center', gap: 4 } },
          React.createElement(SignalBars, { isActive: stream.isLive, count: 5, color: stream.isLive ? '#C0392B' : 'var(--muted)' }),
          React.createElement(
            'span',
            {
              style: {
                fontFamily: "'DM Mono',monospace",
                fontSize: 10,
                color: 'var(--muted)',
                marginLeft: 4,
              }
            },
            (stream.viewerCount != null ? stream.viewerCount.toLocaleString() : '0')
          )
        ),
        React.createElement(
          'span',
          {
            style: {
              background: 'rgba(0,0,0,.3)',
              border: '1px solid ' + genreColor,
              borderRadius: 4,
              padding: '1px 6px',
              fontFamily: "'DM Mono',monospace",
              fontSize: 9,
              color: genreColor,
              letterSpacing: 1,
            }
          },
          stream.genre
        ),
        React.createElement(
          'span',
          {
            style: {
              fontFamily: "'DM Mono',monospace",
              fontSize: 9,
              color: 'var(--muted)',
            }
          },
          stream.isLive ? (stream.durationMins + 'm') : 'ENDED'
        ),
        React.createElement(
          'span',
          {
            style: {
              background: 'rgba(var(--gold-rgb),.1)',
              border: '1px solid rgba(var(--gold-rgb),.25)',
              borderRadius: 4,
              padding: '1px 6px',
              fontFamily: "'DM Mono',monospace",
              fontSize: 9,
              color: 'var(--gold-ink)',
              letterSpacing: 1,
              textTransform: 'uppercase',
            }
          },
          stream.tier
        )
      )
    );
  }

  var renderCreatorCard = function(creator) {
    var bio = creator.bio || '';
    var bioCut = bio.length > 60 ? bio.slice(0, 60) + '...' : bio;
    return React.createElement(
      'div',
      {
        key: creator.id,
        style: {
          background: 'rgba(var(--bg-rgb),.95)',
          border: '1px solid rgba(var(--ink-rgb),.07)',
          borderRadius: 8,
          padding: '10px 12px',
          marginBottom: 8,
          display: 'flex',
          alignItems: 'flex-start',
          gap: 10,
        }
      },
      React.createElement(AvatarPortrait, { username: creator.username, size: 52, isLive: creator.isLive }),
      React.createElement(
        'div',
        { style: { flex: 1, minWidth: 0 } },
        React.createElement(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 2 } },
          React.createElement(
            'span',
            {
              style: {
                fontFamily: "'Barlow Condensed',sans-serif",
                fontWeight: 700,
                fontSize: 14,
                color: 'var(--text)',
              }
            },
            creator.displayName
          ),
          creator.isLive ? renderLiveBadge(true) : null,
          React.createElement(
            'span',
            {
              style: {
                background: 'rgba(var(--gold-rgb),.1)',
                border: '1px solid rgba(var(--gold-rgb),.25)',
                borderRadius: 4,
                padding: '1px 5px',
                fontFamily: "'DM Mono',monospace",
                fontSize: 8,
                color: 'var(--gold-ink)',
                letterSpacing: 1,
                textTransform: 'uppercase',
              }
            },
            creator.tier
          )
        ),
        React.createElement(
          'div',
          {
            style: {
              fontFamily: "'DM Mono',monospace",
              fontSize: 10,
              color: 'var(--muted)',
              marginBottom: 3,
            }
          },
          '@' + creator.username
        ),
        React.createElement(
          'div',
          {
            className: 'selectable-text',
            style: {
              fontFamily: "'Barlow Condensed',sans-serif",
              fontSize: 12,
              color: 'var(--muted)',
              marginBottom: 6,
            }
          },
          bioCut
        ),
        React.createElement(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 8 } },
          React.createElement(
            'span',
            {
              style: {
                fontFamily: "'DM Mono',monospace",
                fontSize: 10,
                color: 'var(--muted)',
              }
            },
            formatFollowers(creator.followerCount) + ' followers'
          ),
          React.createElement(
            'button',
            {
              onClick: function() { toggleFollow(creator.username); },
              style: {
                background: following.indexOf(creator.username) >= 0 ? 'rgba(var(--gold-rgb),.15)' : 'rgba(192,57,43,.15)',
                border: '1px solid ' + (following.indexOf(creator.username) >= 0 ? 'rgba(var(--gold-rgb),.4)' : 'rgba(192,57,43,.4)'),
                borderRadius: 4,
                padding: '3px 10px',
                fontFamily: "'Barlow Condensed',sans-serif",
                fontWeight: 700,
                fontSize: 11,
                color: following.indexOf(creator.username) >= 0 ? 'var(--gold)' : '#C0392B',
                cursor: 'pointer',
              }
            },
            following.indexOf(creator.username) >= 0 ? '✓ FOLLOWING' : 'FOLLOW'
          )
        )
      )
    );
  }

  var renderToggleBtn = function(label, val) {
    var active = view === val;
    return React.createElement(
      'button',
      {
        onClick: function() { setView(val); },
        style: {
          flex: 1,
          background: active ? 'rgba(192,57,43,.15)' : 'transparent',
          border: '1px solid ' + (active ? 'rgba(192,57,43,.4)' : 'rgba(var(--ink-rgb),.07)'),
          borderRadius: 6,
          padding: '7px 0',
          fontFamily: "'Barlow Condensed',sans-serif",
          fontWeight: 700,
          fontSize: 13,
          color: active ? '#C0392B' : 'var(--muted)',
          cursor: 'pointer',
          letterSpacing: 1,
        }
      },
      label
    );
  }

  var renderQuickActions = function() {
    return React.createElement(
      'div',
      {
        style: {
          overflowX: 'auto',
          display: 'flex',
          gap: 8,
          padding: '0 0 8px 0',
          marginBottom: 10,
          WebkitOverflowScrolling: 'touch',
        }
      },
      QUICK_ACTIONS.map(function(item) {
        var routed = (item.id === 'golive' && props.onGoLive) || (QUICK_ACTION_TABS[item.id] && onSwitchTab);
        return React.createElement(
          'button',
          {
            key: item.id,
            disabled: !routed,
            onClick: routed ? function() {
              if (item.id === 'golive') { props.onGoLive(); return; }
              onSwitchTab(QUICK_ACTION_TABS[item.id]);
            } : null,
            style: {
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              background: 'rgba(var(--surf-rgb),.8)',
              border: '1px solid ' + (routed ? 'color-mix(in srgb,' + item.color + ' 27%,transparent)' : 'color-mix(in srgb,var(--dim) 27%,transparent)'),
              borderRadius: 20,
              padding: '6px 12px',
              fontFamily: "'Barlow Condensed',sans-serif",
              fontWeight: 700,
              fontSize: 10,
              color: routed ? item.color : '#4A3F30',
              cursor: routed ? 'pointer' : 'not-allowed',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              letterSpacing: 0.5,
              opacity: routed ? 1 : 0.5,
            }
          },
          item.icon + ' ' + item.label
        );
      })
    );
  }

  var renderContentTabs = function() {
    var tabs = [
      { id: 'live',      label: 'LIVE NOW' },
      { id: 'upcoming',  label: 'UPCOMING' },
      { id: 'community', label: 'COMMUNITY' },
    ];
    return React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          gap: 6,
          marginBottom: 10,
        }
      },
      tabs.map(function(tab) {
        var active = contentTab === tab.id;
        return React.createElement(
          'button',
          {
            key: tab.id,
            onClick: function() { setContentTab(tab.id); },
            style: {
              flex: 1,
              background: active ? 'rgba(var(--gold-rgb),.2)' : 'transparent',
              border: '1px solid ' + (active ? 'rgba(var(--gold-rgb),.4)' : 'rgba(var(--ink-rgb),.06)'),
              borderRadius: 6,
              padding: '6px 0',
              fontFamily: "'Barlow Condensed',sans-serif",
              fontWeight: 700,
              fontSize: 11,
              color: active ? 'var(--gold)' : 'var(--muted)',
              cursor: 'pointer',
              letterSpacing: 1,
            }
          },
          tab.label
        );
      })
    );
  }

  var renderCategoryPills = function() {
    return React.createElement(
      'div',
      {
        style: {
          overflowX: 'auto',
          display: 'flex',
          gap: 6,
          padding: '4px 0',
          marginBottom: 10,
          WebkitOverflowScrolling: 'touch',
        }
      },
      CATEGORIES.map(function(cat) {
        var active = activeCategory === cat;
        return React.createElement(
          'button',
          {
            key: cat,
            onClick: function() { setActiveCategory(cat); },
            style: {
              background: active ? 'var(--gold)' : 'rgba(var(--ink-rgb),.04)',
              border: active ? 'none' : '1px solid rgba(var(--ink-rgb),.08)',
              borderRadius: 20,
              padding: '4px 12px',
              fontFamily: "'Barlow Condensed',sans-serif",
              fontWeight: 700,
              fontSize: 10,
              color: active ? 'var(--bg)' : 'var(--muted)',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              letterSpacing: 0.5,
            }
          },
          cat
        );
      })
    );
  }

  var renderFeaturedYouTube = function() {
    return React.createElement(
      'div',
      {
        style: {
          background: 'rgba(var(--surf-rgb),.8)',
          border: '1px solid rgba(var(--ink-rgb),.07)',
          borderRadius: 10,
          padding: '12px 14px',
          marginBottom: 12,
          marginTop: 4,
        }
      },
      React.createElement(
        'div',
        { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 } },
        React.createElement(
          'div',
          {
            style: {
              fontFamily: "'Bebas Neue',sans-serif",
              fontSize: 16,
              color: 'var(--text)',
              letterSpacing: 1.2,
            }
          },
          creatorsAreLocal ? 'Creators on SeeWhy' : 'Featured on YouTube'
        ),
        React.createElement(
          'span',
          {
            style: {
              background: 'rgba(255,0,0,.15)',
              border: '1px solid rgba(255,0,0,.35)',
              borderRadius: 4,
              padding: '2px 8px',
              fontFamily: "'DM Mono',monospace",
              fontSize: 9,
              color: '#C0392B',
              letterSpacing: 1,
              cursor: 'pointer',
            }
          },
          creatorsAreLocal ? '★' : '▶ YT'
        )
      ),
      React.createElement(
        'div',
        {
          style: {
            fontFamily: "'DM Mono',monospace",
            fontSize: 8,
            color: 'var(--muted)',
            letterSpacing: 1.2,
            marginBottom: 8,
          }
        },
        'TRENDING CHANNELS'
      ),
      React.createElement(
        'div',
        {
          style: {
            overflowX: 'auto',
            display: 'flex',
            gap: 8,
            WebkitOverflowScrolling: 'touch',
          }
        },
        trendingCreators.map(function(channel) {
          return React.createElement(
            'div',
            {
              key: channel.id,
              style: {
                background: 'rgba(var(--surf-rgb),.8)',
                border: '1px solid rgba(var(--ink-rgb),.07)',
                borderRadius: 10,
                padding: '8px 10px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
                flexShrink: 0,
                minWidth: 90,
                cursor: 'pointer',
              }
            },
            React.createElement(
              'div',
              { style: { position: 'relative' } },
              React.createElement(
                'div',
                {
                  style: {
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: 'rgba(var(--surf-rgb),.9)',
                    border: '2px solid ' + channel.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 16,
                  }
                },
                channel.emoji
              ),
              channel.live
                ? React.createElement(
                    'span',
                    {
                      style: {
                        position: 'absolute',
                        top: -2,
                        right: -2,
                        background: '#C0392B',
                        borderRadius: 3,
                        padding: '0px 3px',
                        fontFamily: "'DM Mono',monospace",
                        fontSize: 7,
                        color: '#fff',
                        letterSpacing: 0.5,
                        lineHeight: '12px',
                      }
                    },
                    'LIVE'
                  )
                : null
            ),
            React.createElement(
              'div',
              {
                style: {
                  fontFamily: "'Barlow Condensed',sans-serif",
                  fontWeight: 700,
                  fontSize: 11,
                  color: 'var(--text)',
                  textAlign: 'center',
                  lineHeight: 1.2,
                }
              },
              channel.name
            ),
            React.createElement(
              'div',
              {
                style: {
                  fontFamily: "'DM Mono',monospace",
                  fontSize: 7,
                  color: 'var(--muted)',
                }
              },
              channel.handle
            )
          );
        })
      )
    );
  }

  var renderMobileBanner = function() {
    return React.createElement(
      'div',
      {
        style: {
          background: 'linear-gradient(135deg,rgba(128,0,32,.15),rgba(var(--gold-rgb),.08))',
          border: '1px solid rgba(var(--gold-rgb),.2)',
          borderRadius: 12,
          padding: '14px',
          marginTop: 4,
        }
      },
      React.createElement(
        'div',
        { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 } },
        React.createElement(
          'div',
          {
            style: {
              fontFamily: "'Bebas Neue',sans-serif",
              fontSize: 16,
              color: 'var(--gold-ink)',
              letterSpacing: 1.2,
            }
          },
          '📱 SEEWHY LIVE MOBILE'
        ),
        React.createElement(
          'span',
          {
            style: {
              background: 'rgba(var(--gold-rgb),.15)',
              border: '1px solid rgba(var(--gold-rgb),.3)',
              borderRadius: 4,
              padding: '2px 7px',
              fontFamily: "'DM Mono',monospace",
              fontSize: 8,
              color: 'var(--gold-ink)',
              letterSpacing: 1,
            }
          },
          'COMING SOON'
        )
      ),
      React.createElement(
        'div',
        {
          style: {
            fontFamily: "'Barlow Condensed',sans-serif",
            fontSize: 11,
            color: 'var(--muted)',
            marginBottom: 3,
          }
        },
        'Go live from your phone'
      ),
      React.createElement(
        'div',
        { style: { display: 'flex', gap: 8 } },
        React.createElement(
          'span',
          {
            style: {
              background: 'rgba(93,99,112,.1)',
              border: '1px solid rgba(61,48,32,.25)',
              borderRadius: 6,
              padding: '4px 12px',
              fontFamily: "'Barlow Condensed',sans-serif",
              fontWeight: 700,
              fontSize: 10,
              color: 'var(--muted)',
              letterSpacing: 0.5,
            }
          },
          '🍎 iOS COMING SOON'
        ),
        React.createElement(
          'span',
          {
            style: {
              background: 'rgba(93,99,112,.1)',
              border: '1px solid rgba(61,48,32,.25)',
              borderRadius: 6,
              padding: '4px 12px',
              fontFamily: "'Barlow Condensed',sans-serif",
              fontWeight: 700,
              fontSize: 10,
              color: 'var(--muted)',
              letterSpacing: 0.5,
            }
          },
          '🤖 ANDROID COMING'
        )
      )
    );
  }

  var renderComingSoon = function(label) {
    return React.createElement(
      'div',
      {
        style: {
          textAlign: 'center',
          padding: '24px',
          color: 'var(--muted)',
          fontFamily: "'DM Mono',monospace",
          fontSize: 10,
        }
      },
      label
    );
  }

  var fmtScheduledAt = function(ts) {
    if (!ts) return '';
    var d = new Date(ts * 1000);
    var now = new Date();
    var diff = d - now;
    if (diff < 0) return 'started';
    var mins = Math.floor(diff / 60000);
    if (mins < 60) return 'in ' + mins + 'm';
    var hrs = Math.floor(mins / 60);
    if (hrs < 24) return 'in ' + hrs + 'h';
    var days = Math.floor(hrs / 24);
    return 'in ' + days + 'd';
  }

  var renderUpcomingCard = function(ev) {
    return React.createElement(
      'div',
      {
        key: ev.id,
        style: {
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '10px 12px',
          borderBottom: '1px solid rgba(var(--ink-rgb),.04)',
          cursor: 'default',
        }
      },
      React.createElement('div', {
        style: {
          width: 36, height: 36, borderRadius: 8, flexShrink: 0,
          background: 'rgba(var(--gold-rgb),.12)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 16,
        }
      }, '📅'),
      React.createElement('div', { style: { flex: 1, minWidth: 0 } },
        React.createElement('div', {
          style: {
            fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700,
            fontSize: 13, color: 'var(--text)',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }
        }, ev.title || 'Untitled Stream'),
        React.createElement('div', {
          style: {
            fontFamily: '"DM Sans",sans-serif', fontSize: 10, color: 'var(--muted)',
            marginTop: 2,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }
        }, (ev.category ? ev.category + ' · ' : '') + (ev.desc ? ev.desc.slice(0, 60) : ''))
      ),
      React.createElement('div', {
        style: {
          display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0, gap: 3
        }
      },
        React.createElement('span', {
          style: {
            fontFamily: "'DM Mono',monospace", fontSize: 9, fontWeight: 700,
            color: 'var(--gold-ink)', background: 'rgba(var(--gold-rgb),.12)',
            borderRadius: 4, padding: '2px 6px',
          }
        }, fmtScheduledAt(ev.scheduled_at)),
        ev.rsvp_count > 0 && React.createElement('span', {
          style: { fontFamily: '"DM Sans",sans-serif', fontSize: 9, color: 'var(--muted)' }
        }, ev.rsvp_count + ' RSVP' + (ev.rsvp_count !== 1 ? 's' : ''))
      )
    );
  }

  var isHostRole = role === 'host' || role === 'owner' || role === 'admin';

  var handleCommunityPost = function() {
    var body = communityBody.trim();
    if (!body) return;
    var roomId = props.roomId || 'global';
    setCommunityPosting(true);
    fetch('/api/community', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, _discoverAuthHeaders()),
      body: JSON.stringify({ roomId: roomId, body: body, authorName: props.username || 'Host' }),
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        setCommunityPosting(false);
        if (d.success && d.post) {
          setCommunityPosts(function(prev) { return [d.post].concat(prev); });
          setCommunityBody('');
          if (addToast) addToast('Post published!', 'success');
        } else {
          if (addToast) addToast(d.error || 'Post failed', 'error');
        }
      })
      .catch(function() { setCommunityPosting(false); if (addToast) addToast('Network error', 'error'); });
  }

  var handleCommunityDelete = function(postId) {
    fetch('/api/community/' + postId, { method: 'DELETE', headers: _discoverAuthHeaders() })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d.success) setCommunityPosts(function(prev) { return prev.filter(function(p) { return p.id !== postId; }); });
      })
      .catch(function() {});
  }

  var renderCommunityTab = function() {
    if (communityLoading) return renderComingSoon('LOADING...');
    return React.createElement('div', { style: { padding: '0 2px' } },
      isHostRole && React.createElement('div', {
        style: {
          background: 'rgba(var(--surf-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.18)',
          borderRadius: 10, padding: '12px 14px', marginBottom: 12,
        }
      },
        React.createElement('div', {
          style: { fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)', letterSpacing: 1.2, marginBottom: 8 }
        }, 'POST TO COMMUNITY'),
        React.createElement('textarea', {
          value: communityBody,
          onChange: function(e) { setCommunityBody(e.target.value.slice(0, 500)); },
          placeholder: 'Share an update with your community...',
          rows: 3,
          style: {
            width: '100%', boxSizing: 'border-box',
            background: 'rgba(var(--bg-rgb),.9)', border: '1px solid rgba(var(--gold-rgb),.18)',
            borderRadius: 7, padding: '8px 10px', color: 'var(--text)',
            fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13,
            outline: 'none', resize: 'none',
            marginBottom: 8,
          }
        }),
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
          React.createElement('span', {
            style: { fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }
          }, (communityBody.length) + '/500'),
          React.createElement('button', {
            disabled: !communityBody.trim() || communityPosting,
            onClick: handleCommunityPost,
            style: {
              background: communityBody.trim() ? 'linear-gradient(135deg,#800020,#C01838)' : 'rgba(80,0,20,.3)',
              border: 'none', borderRadius: 7, padding: '7px 16px',
              color: communityBody.trim() ? 'var(--gold)' : 'var(--muted)',
              fontFamily: "'Bebas Neue',sans-serif", fontSize: 12, letterSpacing: 1.2,
              cursor: communityBody.trim() ? 'pointer' : 'not-allowed',
            }
          }, communityPosting ? 'POSTING...' : 'POST')
        )
      ),
      communityPosts.length === 0 && React.createElement('div', {
        style: {
          background: 'rgba(var(--surf-rgb),.5)', border: '1px dashed rgba(var(--gold-rgb),.1)',
          borderRadius: 10, padding: '24px 16px', textAlign: 'center',
        }
      },
        React.createElement('div', { style: { fontSize: 32, marginBottom: 8, opacity: 0.3 } }, '📢'),
        React.createElement('div', {
          style: { fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', letterSpacing: 1 }
        }, 'NO COMMUNITY POSTS YET')
      ),
      React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
        communityPosts.map(function(post) {
          var ago = '';
          var diff = Math.floor(Date.now() / 1000) - (post.created_at || 0);
          if (diff < 60) ago = 'just now';
          else if (diff < 3600) ago = Math.floor(diff / 60) + 'm ago';
          else if (diff < 86400) ago = Math.floor(diff / 3600) + 'h ago';
          else ago = Math.floor(diff / 86400) + 'd ago';
          return React.createElement('div', {
            key: post.id,
            style: {
              background: 'rgba(var(--surf-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.1)',
              borderRadius: 10, padding: '12px 14px',
            }
          },
            React.createElement('div', {
              style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }
            },
              React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
                React.createElement('div', {
                  style: {
                    width: 28, height: 28, borderRadius: '50%', background: '#800020',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, color: 'var(--text)',
                    flexShrink: 0,
                  }
                }, (post.author_name || '?').slice(0, 1).toUpperCase()),
                React.createElement('div', null,
                  React.createElement('div', {
                    style: { fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)', letterSpacing: 0.5 }
                  }, post.author_name || 'Creator'),
                  React.createElement('div', {
                    style: { fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }
                  }, ago)
                )
              ),
              isHostRole && React.createElement('button', {
                onClick: function() { handleCommunityDelete(post.id); },
                style: { background: 'transparent', border: 'none', color: 'var(--muted)', fontSize: 12, cursor: 'pointer', padding: '0 4px' }
              }, '✕')
            ),
            React.createElement('div', {
              style: {
                fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, color: 'var(--text)',
                lineHeight: 1.4, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
              }
            }, post.body)
          );
        })
      )
    );
  }

  var filteredStreams = activeCategory === 'ALL'
    ? streams
    : streams.filter(function(s) { return s.category === activeCategory; });

  var filteredCreators = creators;

  var enterRoom = function(roomId) {
    if (!roomId) { addToast('Room unavailable', 'info'); return; }
    window.location.href = window.location.origin + '?room=' + encodeURIComponent(roomId);
  };

  var cardRooms = (activeCategory === 'ALL'
      ? liveRooms
      : liveRooms.filter(function(r) { return (r.category || '') === activeCategory; })
    ).slice(0, 6);
  var cardRoomIds = {};
  cardRooms.forEach(function(r) { cardRoomIds[r.roomId] = true; });

  // Promoted (boosted) cards report views and opens back to the creator's boost stats.
  var promotedKey = cardRooms.filter(function(r) { return r.promoted; }).map(function(r) { return r.roomId; }).join(',');
  React.useEffect(function() {
    if (!promotedKey) return;
    growthApi('/boosts/seen', { method: 'POST', body: { roomIds: promotedKey.split(','), kind: 'impressions' } }).catch(function() {});
  }, [promotedKey]);
  var enterCard = function(id) {
    var hit = cardRooms.filter(function(r) { return r.roomId === id && r.promoted; })[0];
    if (hit) growthApi('/boosts/seen', { method: 'POST', body: { roomIds: [id], kind: 'clicks' } }).catch(function() {});
    return enterRoom(id);
  };

  var renderLiveRoomCards = function() {
    // A replay of a room that is live again right now would be confusing.
    var replay = justEnded && !cardRooms.some(function(r) { return r.roomId === justEnded.vod.stream_id; })
      ? React.createElement(JustEndedCard, { key: 'just-ended', vod: justEnded.vod, attendance: justEnded.attendance, addToast: addToast })
      : null;
    if (!cardRooms.length) return replay;
    return React.createElement('div', { style: { marginBottom: 6 } },
      cardRooms.map(function(room, i) {
        return React.createElement(LiveRoomCard, { key: room.roomId, room: room, index: i, onEnter: enterCard });
      }),
      replay,
      React.createElement('div', { style: { margin: '8px 0' } }, React.createElement(AdSlot, { placement: 'discover' }))
    );
  };

  var handleRefresh = function() {
    fetch('/api/active-rooms')
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d && d.rooms) {
          var mapped = d.rooms.map(function(room) {
            return {
              id: room.id || room.roomId,
              title: room.title || 'Live Stream',
              hostName: room.hostName || 'Host',
              viewerCount: room.viewerCount || room.viewers || 0,
              genre: room.category || 'GENERAL',
              isLive: true,
              durationMins: 0,
              tier: 'free',
              category: room.category || 'GENERAL',
              fromApi: true
            };
          });
          setStreams(mapped);
        }
      })
      .catch(function() {});
  }

  return React.createElement(
    PullToRefresh,
    { onRefresh: handleRefresh },
    React.createElement(
    'div',
    {
      style: {
        background: 'var(--bg)',
        minHeight: '100vh',
        padding: '12px 10px 50px',
        position: 'relative',
      }
    },
    // ── Notification Bell ──
    React.createElement(
      'div',
      { style: { position: 'absolute', top: 12, right: 10, zIndex: 100 } },
      React.createElement(
        'button',
        {
          onClick: function() { setNotifOpen(function(v) { return !v; }); if (!notifOpen) markAllRead(); },
          style: { background: 'rgba(var(--surf-rgb),.9)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 20, padding: '5px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, position: 'relative' }
        },
        React.createElement('span', { style: { fontSize: 14 } }, '🔔'),
        unreadCount > 0
          ? React.createElement(
              'span',
              { style: { background: '#FF1A3C', color: '#fff', fontFamily: "'DM Mono',monospace", fontSize: 8, borderRadius: 999, padding: '0 4px', minWidth: 14, textAlign: 'center', lineHeight: '14px' } },
              unreadCount > 9 ? '9+' : String(unreadCount)
            )
          : null
      ),
      notifOpen
        ? React.createElement(
            'div',
            {
              style: { position: 'absolute', top: 32, right: 0, background: 'rgba(var(--surf-rgb),.97)', border: '1px solid rgba(var(--gold-rgb),.15)', borderRadius: 10, width: 260, maxHeight: 320, overflowY: 'auto', boxShadow: '0 4px 20px rgba(0,0,0,.5)', zIndex: 200 }
            },
            React.createElement(
              'div',
              { style: { padding: '8px 12px', borderBottom: '1px solid rgba(var(--gold-rgb),.1)', fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', letterSpacing: 1 } },
              'NOTIFICATIONS'
            ),
            notifs.length === 0
              ? React.createElement(
                  'div',
                  { style: { padding: '16px 12px', textAlign: 'center', fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' } },
                  'No notifications yet'
                )
              : notifs.slice(0, 10).map(function(n, i) {
                  return React.createElement(
                    'div',
                    { key: n.id || i, style: { padding: '8px 12px', borderBottom: '1px solid rgba(var(--ink-rgb),.04)', background: n.read ? 'transparent' : 'rgba(var(--gold-rgb),.05)' } },
                    React.createElement(
                      'div',
                      { style: { fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12, color: 'var(--text)', marginBottom: 2 } },
                      n.message || n.text || JSON.stringify(n)
                    ),
                    React.createElement(
                      'div',
                      { style: { fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' } },
                      n.ts ? new Date(n.ts).toLocaleTimeString() : ''
                    )
                  );
                })
          )
        : null
    ),
    isPhone ? null : renderQuickActions(),
    React.createElement(
      'div',
      {
        style: {
          background: 'rgba(var(--bg-rgb),.95)',
          border: '1px solid rgba(var(--ink-rgb),.07)',
          borderRadius: 10,
          padding: '14px 14px 10px',
          marginBottom: 12,
        }
      },
      React.createElement(
        'div',
        {
          style: {
            fontFamily: "'Bebas Neue',sans-serif",
            fontSize: 24,
            color: 'var(--gold-ink)',
            letterSpacing: 1.5,
            marginBottom: 2,
          }
        },
        'DISCOVER SEEWHY LIVE'
      ),
      React.createElement(
        'div',
        {
          style: {
            fontFamily: "'Barlow Condensed',sans-serif",
            fontSize: 12,
            color: 'var(--muted)',
            marginBottom: 10,
          }
        },
        totalLive + ' streams live right now'
      ),
      React.createElement(
        'div',
        { style: { position: 'relative' } },
        React.createElement(
          'span',
          {
            style: {
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              fontSize: 14,
              pointerEvents: 'none',
            }
          },
          '🔍'
        ),
        React.createElement('input', {
          value: query,
          onChange: handleQueryChange,
          placeholder: 'Search streams, creators, genres...',
          style: {
            width: '100%',
            background: 'rgba(var(--surf-rgb),.8)',
            border: '1px solid rgba(var(--ink-rgb),.07)',
            borderRadius: 6,
            padding: '8px 10px 8px 34px',
            fontFamily: "'Barlow Condensed',sans-serif",
            fontSize: 13,
            color: 'var(--text)',
            outline: 'none',
            boxSizing: 'border-box',
          }
        })
      )
    ),
    isPhone && view === 'streams' ? null : React.createElement(
      'div',
      { style: { display: 'flex', gap: 6, marginBottom: 10 } },
      renderToggleBtn('STREAMS', 'streams'),
      renderToggleBtn('CREATORS', 'creators')
    ),
    React.createElement(PromoBanner, null),
    renderContentTabs(),
    renderCategoryPills(),
    loading
      ? React.createElement(
          'div',
          {
            style: {
              textAlign: 'center',
              color: 'var(--muted)',
              fontFamily: "'Barlow Condensed',sans-serif",
              fontSize: 13,
              padding: 20,
            }
          },
          'Searching...'
        )
      : contentTab === 'upcoming'
        ? (upcomingLoading
            ? renderComingSoon('LOADING...')
            : upcoming.length === 0
              ? renderComingSoon('NO UPCOMING STREAMS SCHEDULED')
              : React.createElement('div', null, upcoming.map(renderUpcomingCard))
          )
        : contentTab === 'community'
          ? renderCommunityTab()
          : view === 'streams'
            ? React.createElement('div', null,
                contentTab === 'live' ? renderLiveRoomCards() : null,
                (contentTab === 'live'
                  ? filteredStreams.filter(function(s) { return !cardRoomIds[s.id]; })
                  : filteredStreams
                ).map(renderStreamCard))
            : React.createElement('div', null, filteredCreators.map(renderCreatorCard)),
    renderFeaturedYouTube(),
    // Phones already go live here: the "app coming soon" card would confuse.
    isPhone ? null : renderMobileBanner()
  )
  );
}

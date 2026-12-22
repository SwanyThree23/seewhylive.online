import React, { useState, useEffect, useRef } from 'react';
import AvatarPortrait from './AvatarPortrait.jsx';
import SelectSheet from './SelectSheet.jsx';

var CREATORS = [];

var CATS = ['All', 'Domino', 'Music', 'Tech', 'Fitness'];

var CAT_COLORS = { Domino: 'var(--gold)', Music: 'var(--gold)', Tech: 'var(--gold)', Fitness: 'var(--gold)', All: 'var(--muted)' };

function fmtFollowers(n) {
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
  return String(n);
}

var CREATOR_BIO = {};

export default function CreatorDiscoveryTab({ addToast, isLive, socket, roomId, username }) {
  var [filter,          setFilter]          = useState('All');
  var [sortBy,          setSortBy]          = useState('live');
  var [following,       setFollowing]       = useState({});
  var [search,          setSearch]          = useState('');
  var [profile,         setProfile]         = useState(null);
  var [filterLive,      setFilterLive]      = useState(false);
  var [apiCreators,     setApiCreators]     = useState(null);
  var [liveViewerCounts, setLiveViewerCounts] = useState(function() {
    var init = {};
    for (var i = 0; i < CREATORS.length; i++) {
      init[CREATORS[i].id] = CREATORS[i].viewers;
    }
    return init;
  });
  var [livePulse, setLivePulse] = useState(false);
  var pulseRef = useRef(null);

  // Fetch real creators and live viewer counts
  useEffect(function() {
    Promise.all([
      fetch('/api/users/creators').then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; }),
      fetch('/api/discover/live').then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; }),
    ]).then(function(results) {
      var creatorsData = results[0];
      var liveData     = results[1];
      var liveMap = {};
      if (liveData && liveData.streams) {
        for (var i = 0; i < liveData.streams.length; i++) {
          var s = liveData.streams[i];
          var key = (s.creatorUsername || '').toLowerCase();
          if (key) liveMap[key] = s.viewerCount || 0;
        }
      }
      if (!creatorsData || !creatorsData.creators || !creatorsData.creators.length) return;
      var merged = creatorsData.creators.map(function(c) {
        var nameKey  = (c.displayName || '').toLowerCase();
        var vCount   = liveMap.hasOwnProperty(nameKey) ? liveMap[nameKey] : 0;
        var isOnline = liveMap.hasOwnProperty(nameKey);
        return {
          id:        c.id,
          name:      c.displayName || c.id,
          handle:    (c.displayName || c.id).toLowerCase().replace(/\s+/g, ''),
          flag:      '🌐',
          category:  'Creator',
          followers: c.streamCount * 12,
          live:      isOnline,
          viewers:   vCount,
          color:     'var(--gold-ink)',
        };
      });
      setApiCreators(merged);
      var liveViewers = {};
      for (var j = 0; j < merged.length; j++) {
        liveViewers[merged[j].id] = merged[j].viewers;
      }
      setLiveViewerCounts(function(prev) { return Object.assign({}, prev, liveViewers); });
    });
  }, []);

  useEffect(function() {
    pulseRef.current = setInterval(function() {
      setLivePulse(function(v) { return !v; });
    }, 800);
    return function() { clearInterval(pulseRef.current); };
  }, []);

  var toggleFollow = function(id, name) {
    var next = Object.assign({}, following, { [id]: !following[id] });
    setFollowing(next);
    if (addToast) addToast(next[id] ? 'Following ' + name : 'Unfollowed ' + name, 'info');
  }

  var allCreators = apiCreators || CREATORS;

  var visible = allCreators.filter(function(c) {
    var matchesCat = filter === 'All' || c.category === filter;
    var matchesSearch = !search.trim() || c.name.toLowerCase().indexOf(search.toLowerCase()) !== -1 || c.handle.toLowerCase().indexOf(search.toLowerCase()) !== -1;
    var matchesLive = !filterLive || c.live;
    return matchesCat && matchesSearch && matchesLive;
  }).sort(function(a, b) {
    if (sortBy === 'live') {
      if (a.live !== b.live) return a.live ? -1 : 1;
      return b.viewers - a.viewers;
    }
    if (sortBy === 'followers') return b.followers - a.followers;
    if (sortBy === 'viewers')   return b.viewers - a.viewers;
    return 0;
  });

  var liveCount = allCreators.filter(function(c) { return c.live; }).length;

  var liveDotStyle = {
    display: 'inline-block',
    width: 8,
    height: 8,
    borderRadius: '50%',
    background: '#FF1A3C',
    marginRight: 4,
    boxShadow: livePulse ? '0 0 8px 3px rgba(255,26,60,.7)' : '0 0 3px 1px rgba(255,26,60,.3)',
    transition: 'box-shadow 0.4s',
  };

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 430 }}>

      {/* YOU'RE LIVE banner */}
      {isLive && (
        <div style={{ background: 'rgba(255,26,60,.1)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 8, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={liveDotStyle} />
          <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 13, color: '#FF6B81', letterSpacing: 1.2 }}>YOU'RE LIVE</span>
          <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', marginLeft: 4 }}>Your stream is active · viewer counts updating live</span>
        </div>
      )}

      {/* Header */}
      <div style={{ background: 'rgba(var(--gold-rgb),.06)', border: '1px solid rgba(var(--gold-rgb),.22)', borderRadius: 10, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>🔭 CREATOR DISCOVERY</div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>{allCreators.length} creators · {liveCount} live now</div>
        </div>
        <SelectSheet
          label="Sort By"
          value={sortBy}
          options={[
            { value: 'live',      label: 'Sort: LIVE' },
            { value: 'followers', label: 'Sort: FOLLOWERS' },
            { value: 'viewers',   label: 'Sort: VIEWERS' },
          ]}
          onChange={function(v) { setSortBy(v); }}
          style={{ minWidth: 120 }}
        />
      </div>

      {/* Search */}
      <input
        value={search}
        onChange={function(e) { setSearch(e.target.value); }}
        placeholder="Search creators..."
        style={{ background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: '8px 12px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12, outline: 'none' }}
      />

      {/* Category filter + LIVE NOW chip */}
      <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 2 }}>
        {/* LIVE NOW filter chip */}
        <button onClick={function() { setFilterLive(function(v) { return !v; }); }}
          style={{ background: filterLive ? 'rgba(255,26,60,.18)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (filterLive ? 'rgba(255,26,60,.55)' : 'var(--dim)'), borderRadius: 999, padding: '3px 12px', color: filterLive ? '#FF6B81' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer', flexShrink: 0, letterSpacing: 1, display: 'flex', alignItems: 'center', gap: 4 }}>
          {filterLive && <span style={liveDotStyle} />}
          LIVE NOW
        </button>
        {CATS.map(function(c) {
          var active = filter === c;
          var color  = CAT_COLORS[c] || 'var(--muted)';
          return (
            <button key={c} onClick={function() { setFilter(c); }}
              style={{ background: active ? 'color-mix(in srgb,' + color + ' 13%,transparent)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (active ? 'color-mix(in srgb,' + color + ' 40%,transparent)' : 'var(--dim)'), borderRadius: 999, padding: '3px 12px', color: active ? color : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer', flexShrink: 0, letterSpacing: 1 }}>
              {c.toUpperCase()}
            </button>
          );
        })}
      </div>

      {/* Profile detail panel */}
      {profile && (
        <div style={{ background: 'rgba(var(--surf-rgb),.95)', border: '1px solid ' + 'color-mix(in srgb,' + profile.color + ' 27%,transparent)', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 52, height: 52, borderRadius: 12, background: 'color-mix(in srgb,' + profile.color + ' 9%,transparent)', border: '2px solid ' + 'color-mix(in srgb,' + profile.color + ' 67%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26 }}>{profile.flag}</div>
              <div>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 16, color: 'var(--text)' }}>{profile.name}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>@{profile.handle}</div>
              </div>
            </div>
            <button onClick={function() { setProfile(null); }} style={{ background: 'none', border: '1px solid var(--dim)', borderRadius: 6, padding: '3px 8px', color: 'var(--muted)', fontSize: 10, cursor: 'pointer' }}>✕</button>
          </div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8.5, color: '#B0A0C0', lineHeight: 1.6, marginBottom: 10 , userSelect: 'text' }}>{(CREATOR_BIO[profile.id] || {bio:''}).bio}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
            {[
              ['FOLLOWERS', fmtFollowers(profile.followers), profile.color],
              ['STREAMS', String((CREATOR_BIO[profile.id] || {streams:0}).streams), 'var(--gold)'],
              ['TOTAL VIEWS', (CREATOR_BIO[profile.id] || {totalViews:'0'}).totalViews, 'var(--gold)'],
            ].map(function(stat) {
              return (
                <div key={stat[0]} style={{ background: 'color-mix(in srgb,' + stat[2] + ' 5%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + stat[2] + ' 15%,transparent)', borderRadius: 8, padding: '8px 6px', textAlign: 'center' }}>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: stat[2], lineHeight: 1 }}>{stat[1]}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 6.5, color: 'var(--muted)', letterSpacing: 1 }}>{stat[0]}</div>
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
            <button
              onClick={function() { toggleFollow(profile.id, profile.name); }}
              style={{ flex: 1, padding: '8px', background: Boolean(following[profile.id]) ? 'color-mix(in srgb,' + profile.color + ' 13%,transparent)' : 'rgba(var(--gold-rgb),.12)', border: '1px solid ' + (Boolean(following[profile.id]) ? 'color-mix(in srgb,' + profile.color + ' 40%,transparent)' : 'color-mix(in srgb,var(--gold) 27%,transparent)'), borderRadius: 7, color: Boolean(following[profile.id]) ? profile.color : 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
              {Boolean(following[profile.id]) ? '✓ FOLLOWING' : '+ FOLLOW'}
            </button>
            <button
              onClick={function() {
                if (socket && roomId) {
                  socket.emit('collab-request', {
                    roomId:     roomId,
                    fromUser:   username || 'Creator',
                    toCreator:  profile.name,
                    type:       'LIVE COLLAB',
                    message:    'Collab request from ' + (username || 'Creator') + ' via Creator Discovery',
                    split:      '50/50'
                  });
                }
                if (addToast) addToast('🤝 Collab request sent to ' + profile.name, 'success');
              }}
              style={{ flex: 1, padding: '8px', background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 7, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
              🤝 COLLAB
            </button>
          </div>
        </div>
      )}

      {/* Creator list */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {visible.length === 0 && (
          <div style={{ padding: '24px 16px', textAlign: 'center', fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)' }}>No creators found — check back soon.</div>
        )}
        {visible.map(function(c) {
          var isFollowing = Boolean(following[c.id]);
          var displayViewers = liveViewerCounts[c.id] !== undefined ? liveViewerCounts[c.id] : c.viewers;
          var avatarBorderColor = c.live
            ? (livePulse ? 'color-mix(in srgb,' + c.color + ' 100%,transparent)' : 'color-mix(in srgb,' + c.color + ' 40%,transparent)')
            : 'color-mix(in srgb,' + c.color + ' 20%,transparent)';
          return (
            <div key={c.id} onClick={function() { setProfile(profile && profile.id === c.id ? null : c); }} style={{ background: c.live ? 'rgba(var(--surf-rgb),.9)' : 'rgba(var(--bg-rgb),.7)', border: '1px solid ' + (profile && profile.id === c.id ? 'color-mix(in srgb,' + c.color + ' 53%,transparent)' : c.live ? 'color-mix(in srgb,' + c.color + ' 20%,transparent)' : 'var(--dim)'), borderRadius: 10, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
              {/* Avatar */}
              <div style={{ flexShrink: 0, filter: c.live && livePulse ? 'drop-shadow(0 0 6px ' + 'color-mix(in srgb,' + c.color + ' 60%,transparent))' : 'none', transition: 'filter .4s' }}>
                <AvatarPortrait username={c.name} size={44} isLive={c.live} />
              </div>

              {/* Info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                  <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: c.live ? 'var(--text)' : 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.name}
                  </span>
                  {c.live && (
                    <span style={{ background: livePulse ? 'rgba(255,26,60,.28)' : 'rgba(255,26,60,.12)', border: '1px solid ' + (livePulse ? 'rgba(255,26,60,.7)' : 'rgba(255,26,60,.35)'), borderRadius: 999, padding: '1px 6px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: '#FF6B81', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 3, transition: 'background .4s, border-color .4s' }}>
                      <span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: '#FF1A3C', boxShadow: livePulse ? '0 0 5px 2px rgba(255,26,60,.8)' : 'none', transition: 'box-shadow .4s' }} />
                      LIVE
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ background: 'color-mix(in srgb,' + (CAT_COLORS[c.category] || 'var(--muted)') + ' 9%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + (CAT_COLORS[c.category] || 'var(--muted)') + ' 27%,transparent)', borderRadius: 999, padding: '1px 7px', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 8, color: CAT_COLORS[c.category] || 'var(--muted)' }}>
                    {c.category}
                  </span>
                  <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)' }}>
                    {fmtFollowers(c.followers)} followers
                  </span>
                  {c.live && displayViewers > 0 && (
                    <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--gold-ink)' }}>
                      👁 {displayViewers.toLocaleString()}
                    </span>
                  )}
                </div>
              </div>

              {/* Follow button */}
              <button
                onClick={function(e) { e.stopPropagation(); toggleFollow(c.id, c.name); }}
                style={{ background: isFollowing ? 'color-mix(in srgb,' + c.color + ' 13%,transparent)' : 'rgba(var(--gold-rgb),.12)', border: '1px solid ' + (isFollowing ? 'color-mix(in srgb,' + c.color + ' 40%,transparent)' : 'color-mix(in srgb,var(--gold) 27%,transparent)'), borderRadius: 7, padding: '6px 12px', color: isFollowing ? c.color : 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, cursor: 'pointer', flexShrink: 0, minWidth: 68, textAlign: 'center' }}>
                {isFollowing ? '✓ FOLLOWING' : '+ FOLLOW'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

'use strict';
import React, { useState, useEffect } from 'react';
import LiveEmailAlert from './LiveEmailAlert.jsx';
import SignalBars from './SignalBars';
import AvatarPortrait from './AvatarPortrait.jsx';
import { optimistic } from '../optimistic.js';
import MusicShelf from './MusicShelf.jsx';
import ReplayShelf from './ReplayShelf.jsx';


function formatJoinDate(dateStr) {
  if (!dateStr) return '';
  var parts = dateStr.split('-');
  var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var y = parts[0];
  var m = parseInt(parts[1], 10) - 1;
  return months[m] + ' ' + y;
}

function formatFollowersLarge(n) {
  if (n >= 1000) {
    return Math.floor(n / 1000) + 'K';
  }
  return '' + n;
}

export default function CreatorProfileTab(props) {
  var addToast = props.addToast;
  var creatorUsername = props.creatorUsername || '';
  var isLive = props.isLive;
  var viewerCount = props.viewerCount;
  var streamTitle = props.streamTitle;
  var socket = props.socket;

  var profileState = useState(null);
  var profile = profileState[0];
  var setProfile = profileState[1];

  var followingState = useState(false);
  var following = followingState[0];
  var setFollowing = followingState[1];

  var followLoadingState = useState(false);
  var followLoading = followLoadingState[0];
  var setFollowLoading = followLoadingState[1];

  var activeSectionState = useState('about');
  var activeSection = activeSectionState[0];
  var setActiveSection = activeSectionState[1];

  // 'loading' | 'ready' | 'missing' (no such user) | 'error' (request failed)
  var loadState = useState('loading');
  var load = loadState[0];
  var setLoad = loadState[1];
  var retryState = useState(0);
  var retry = retryState[0];
  var setRetry = retryState[1];

  var copiedProfileState = useState(false);
  var copiedProfile = copiedProfileState[0];
  var setCopiedProfile = copiedProfileState[1];

  useEffect(function() {
    setProfile(null);
    setFollowing(false);
    setLoad('loading');
    var mounted = true;
    if (!creatorUsername) { setLoad('missing'); return function() { mounted = false; }; }
    fetch('/api/users/' + encodeURIComponent(creatorUsername))
      .then(function(r) {
        if (r.status === 404) return { __missing: true };
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function(d) {
        if (!mounted) return;
        var p = (d && d.username) ? d : null;
        setProfile(p);
        setLoad(p ? 'ready' : 'missing');
        if (p && p.id) {
          var tok = '';
          try { tok = localStorage.getItem('sw_token') || ''; } catch(e) {}
          if (tok) {
            fetch('/api/follows/status/' + encodeURIComponent(p.id), {
              headers: { 'Authorization': 'Bearer ' + tok }
            })
              .then(function(r2) { return r2.ok ? r2.json() : null; })
              .then(function(fd) { if (mounted && fd) setFollowing(!!fd.following); })
              .catch(function() {});
          }
        }
      })
      .catch(function() {
        if (mounted) { setProfile(null); setLoad('error'); }
      });
    return function() { mounted = false; };
  }, [creatorUsername, retry]);

  var handleFollow = function() {
    if (followLoading || !profile || !profile.id) return;
    var next = !following;
    var tok = '';
    try { tok = localStorage.getItem('sw_token') || ''; } catch(e) {}
    if (!tok) { addToast('Sign in to follow', 'error'); return; }
    setFollowLoading(true);
    var method = next ? 'POST' : 'DELETE';
    var bump = function(d) { setProfile(function(p) { return p && p.id === profile.id ? Object.assign({}, p, { followerCount: Math.max(0, (p.followerCount || 0) + d) }) : p; }); };
    // Instant: the button and count change now and change back if the server says no.
    optimistic({
      apply: function() { setFollowing(next); bump(next ? 1 : -1); },
      run: function() {
        return fetch('/api/follows/' + encodeURIComponent(profile.id), { method: method, headers: { 'Authorization': 'Bearer ' + tok } })
          .then(function(r) { return r.ok ? r.json() : { success: false, error: r.status === 401 ? 'signin' : 'http' }; });
      },
      rollback: function() { setFollowing(!next); bump(next ? -1 : 1); },
    }).then(function(res) {
      setFollowLoading(false);
      if (!res.ok) {
        addToast(res.error === 'network' || res.error === 'offline' ? 'Network error — try again' : res.error === 'signin' ? 'Sign in to follow' : 'Could not update follow — try again', 'error');
        return;
      }
      if (socket) socket.emit('follow-creator', { username: profile.username });
      addToast(next ? 'Following @' + profile.username : 'Unfollowed @' + profile.username, next ? 'success' : 'info');
    });
  }

  var handleShareProfile = function() {
    var url = 'https://seewhylive.online/@' + profile.username;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function() {
        setCopiedProfile(true);
        setTimeout(function() { setCopiedProfile(false); }, 2000);
      }).catch(function() {
        addToast('Could not copy link', 'error');
      });
    } else {
      addToast('Copy not supported in this browser', 'error');
    }
  }

  var renderSectionTab = function(label, val) {
    var active = activeSection === val;
    return React.createElement(
      'button',
      {
        onClick: function() { setActiveSection(val); },
        style: {
          flex: 1,
          background: active ? 'rgba(var(--gold-rgb),.12)' : 'transparent',
          border: '1px solid ' + (active ? 'rgba(var(--gold-rgb),.4)' : 'rgba(var(--ink-rgb),.07)'),
          borderRadius: 6,
          padding: '7px 0',
          fontFamily: "'Barlow Condensed',sans-serif",
          fontWeight: 700,
          fontSize: 12,
          color: active ? 'var(--gold)' : 'var(--muted)',
          cursor: 'pointer',
          letterSpacing: 1,
        }
      },
      label
    );
  }

  var renderAboutSection = function() {
    return React.createElement(
      'div',
      {
        style: {
          background: 'rgba(var(--bg-rgb),.95)',
          border: '1px solid rgba(var(--ink-rgb),.07)',
          borderRadius: 10,
          padding: '14px 14px',
          marginTop: 10,
        }
      },
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            gap: 0,
            marginBottom: 14,
          }
        },
        React.createElement(
          'div',
          {
            style: {
              flex: 1,
              textAlign: 'center',
              borderRight: '1px solid rgba(var(--ink-rgb),.07)',
              paddingRight: 10,
            }
          },
          React.createElement(
            'div',
            {
              style: {
                fontFamily: "'Bebas Neue',sans-serif",
                fontSize: 22,
                color: 'var(--gold-ink)',
              }
            },
            formatFollowersLarge(profile.followerCount)
          ),
          React.createElement(
            'div',
            {
              style: {
                fontFamily: "'DM Mono',monospace",
                fontSize: 9,
                color: 'var(--muted)',
                letterSpacing: 1,
              }
            },
            'FOLLOWERS'
          )
        ),
        React.createElement(
          'div',
          {
            style: {
              flex: 1,
              textAlign: 'center',
              borderRight: '1px solid rgba(var(--ink-rgb),.07)',
              padding: '0 10px',
            }
          },
          React.createElement(
            'div',
            {
              style: {
                fontFamily: "'Bebas Neue',sans-serif",
                fontSize: 22,
                color: 'var(--gold-ink)',
              }
            },
            '' + profile.recentStreams.length
          ),
          React.createElement(
            'div',
            {
              style: {
                fontFamily: "'DM Mono',monospace",
                fontSize: 9,
                color: 'var(--muted)',
                letterSpacing: 1,
              }
            },
            'STREAMS'
          )
        ),
        React.createElement(
          'div',
          {
            style: {
              flex: 1,
              textAlign: 'center',
              paddingLeft: 10,
            }
          },
          React.createElement(
            'div',
            {
              style: {
                fontFamily: "'Bebas Neue',sans-serif",
                fontSize: 16,
                color: 'var(--gold-ink)',
              }
            },
            formatJoinDate(profile.joinedDate)
          ),
          React.createElement(
            'div',
            {
              style: {
                fontFamily: "'DM Mono',monospace",
                fontSize: 9,
                color: 'var(--muted)',
                letterSpacing: 1,
              }
            },
            'JOINED'
          )
        )
      ),
      React.createElement(
        'div',
        {
          style: {
            fontFamily: "'Barlow Condensed',sans-serif",
            fontSize: 14,
            color: 'var(--text)',
            lineHeight: 1.5,
            userSelect: 'text',
            WebkitUserSelect: 'text',
          }
        },
        profile.bio
      )
    );
  }

  var renderStreamsSection = function() {
    return React.createElement(
      'div',
      {
        style: {
          marginTop: 10,
        }
      },
      profile.recentStreams.map(function(stream) {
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
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }
          },
          React.createElement(
            'div',
            { style: { flex: 1, minWidth: 0 } },
            React.createElement(
              'div',
              {
                style: {
                  fontFamily: "'Barlow Condensed',sans-serif",
                  fontWeight: 700,
                  fontSize: 14,
                  color: 'var(--text)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  marginBottom: 2,
                }
              },
              stream.title
            ),
            React.createElement(
              'div',
              {
                style: {
                  fontFamily: "'DM Mono',monospace",
                  fontSize: 9,
                  color: 'var(--muted)',
                }
              },
              stream.date
            )
          ),
          React.createElement(
            'div',
            {
              style: {
                background: 'rgba(192,57,43,.1)',
                border: '1px solid rgba(192,57,43,.25)',
                borderRadius: 4,
                padding: '2px 7px',
                fontFamily: "'DM Mono',monospace",
                fontSize: 9,
                color: '#C0392B',
                whiteSpace: 'nowrap',
              }
            },
            stream.viewerPeak.toLocaleString() + ' peak'
          )
        );
      })
    );
  }

  var renderSubscribeSection = function() {
    return React.createElement(
      'div',
      { style: { marginTop: 10 } },
      profile.subscriberTiers.map(function(tier, idx) {
        var accentColor = idx === 0 ? 'var(--gold)' : idx === 1 ? 'var(--gold)' : '#C0392B';
        return React.createElement(
          'div',
          {
            key: tier.name,
            style: {
              background: 'rgba(var(--bg-rgb),.95)',
              border: '1px solid ' + 'color-mix(in srgb,' + accentColor + ' 20%,transparent)',
              borderRadius: 10,
              padding: '14px 14px',
              marginBottom: 10,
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
                  fontSize: 18,
                  color: accentColor,
                  letterSpacing: 1.2,
                }
              },
              tier.name.toUpperCase()
            ),
            React.createElement(
              'div',
              {
                style: {
                  fontFamily: "'Bebas Neue',sans-serif",
                  fontSize: 18,
                  color: 'var(--gold-ink)',
                }
              },
              '$' + (Math.floor(tier.amountCents) / 100).toFixed(2) + '/mo'
            )
          ),
          React.createElement(
            'div',
            { style: { marginBottom: 12 } },
            tier.perks.map(function(perk) {
              return React.createElement(
                'div',
                {
                  key: perk,
                  style: {
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontFamily: "'Barlow Condensed',sans-serif",
                    fontSize: 13,
                    color: 'var(--text)',
                    marginBottom: 3,
                  }
                },
                React.createElement('span', { style: { color: accentColor } }, '✓'),
                perk
              );
            })
          ),
          React.createElement(
            'button',
            {
              onClick: function() {
                var tok = '';
                try { tok = localStorage.getItem('sw_token') || ''; } catch(e2) {}
                if (!tok) { addToast('Sign in to subscribe', 'error'); return; }
                addToast('Opening checkout for ' + tier.name + '…', 'info');
                fetch('/api/payments/subscribe', {
                  method: 'POST',
                  headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { 'Authorization': 'Bearer ' + tok } : {}),
                  body: JSON.stringify({ creatorId: profile.id || '', tier: tier.tier || 'fan', amountCents: tier.amountCents || 500 }),
                })
                  .then(function(r) { return r.json(); })
                  .then(function(d) {
                    if (d && d.url) { window.location.href = d.url; }
                    else { addToast((d && d.error) || 'Could not start checkout', 'error'); }
                  })
                  .catch(function() { addToast('Network error — try again', 'error'); });
              },
              style: {
                width: '100%',
                background: 'color-mix(in srgb,' + accentColor + ' 13%,transparent)',
                border: '1px solid ' + 'color-mix(in srgb,' + accentColor + ' 40%,transparent)',
                borderRadius: 6,
                padding: '9px 0',
                fontFamily: "'Barlow Condensed',sans-serif",
                fontWeight: 700,
                fontSize: 13,
                color: accentColor,
                cursor: 'pointer',
                letterSpacing: 1,
              }
            },
            'SUBSCRIBE'
          )
        );
      })
    );
  }

  if (!profile) {
    return React.createElement(
      'div',
      { style: { background: 'var(--bg)', minHeight: '100vh', padding: '12px 10px 50px', display: 'flex', alignItems: 'center', justifyContent: 'center' } },
      load === 'loading'
        ? React.createElement('div', { style: { fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)', textAlign: 'center' } }, 'Loading profile…')
        : React.createElement('div', { 'data-testid': 'profile-' + load, style: { textAlign: 'center', maxWidth: 300, fontFamily: "Inter,'DM Sans',system-ui,sans-serif" } },
            React.createElement('div', { style: { fontSize: 34, marginBottom: 8 } }, load === 'error' ? '📡' : '👤'),
            React.createElement('div', { style: { fontSize: 17, fontWeight: 700, color: 'var(--text)', marginBottom: 6 } },
              load === 'error' ? 'Couldn’t load the profile' : (props.isOwner ? 'Your profile isn’t set up yet' : 'Creator not found')),
            React.createElement('div', { style: { fontSize: 14, color: 'var(--muted)', lineHeight: 1.45, marginBottom: 16 } },
              load === 'error' ? 'Check your connection and try again.' : (props.isOwner ? 'Add a name, photo and bio so fans know who you are.' : 'The link may be old, or the name changed.')),
            load === 'error'
              ? React.createElement('button', { onClick: function() { setRetry(function(n) { return n + 1; }); }, style: { minHeight: 44, padding: '0 20px', borderRadius: 12, border: '1px solid rgba(var(--gold-rgb),.5)', background: 'rgba(var(--gold-rgb),.12)', color: 'var(--text)', fontSize: 15, cursor: 'pointer' } }, 'Try again')
              : (props.isOwner && props.onSwitchTab
                  ? React.createElement('button', { onClick: function() { props.onSwitchTab('settings'); }, style: { minHeight: 44, padding: '0 20px', borderRadius: 12, border: 'none', background: 'var(--gold)', color: 'var(--on-gold, #111)', fontSize: 15, fontWeight: 600, cursor: 'pointer' } }, 'Set up profile')
                  : null)
          )
    );
  }

  return React.createElement(
    'div',
    {
      style: {
        background: 'var(--bg)',
        minHeight: '100vh',
        padding: '12px 10px 50px',
      }
    },
    React.createElement(
      'div',
      {
        style: {
          background: 'rgba(var(--bg-rgb),.95)',
          border: '1px solid rgba(var(--ink-rgb),.07)',
          borderRadius: 10,
          padding: '16px 14px',
          marginBottom: 10,
        }
      },
      React.createElement(
        'div',
        { style: { display: 'flex', alignItems: 'flex-start', gap: 14, marginBottom: 10 } },
        React.createElement(AvatarPortrait, { username: profile.username || profile.displayName, size: 80, isLive: isLive }),
        React.createElement(
          'div',
          { style: { flex: 1, minWidth: 0 } },
          React.createElement(
            'div',
            {
              style: {
                fontFamily: "'Bebas Neue',sans-serif",
                fontSize: 22,
                color: 'var(--text)',
                letterSpacing: 1,
                marginBottom: 2,
              }
            },
            profile.displayName
          ),
          React.createElement(
            'div',
            {
              style: {
                fontFamily: "'DM Mono',monospace",
                fontSize: 11,
                color: 'var(--muted)',
                marginBottom: 6,
              }
            },
            '@' + profile.username
          ),
          React.createElement(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 } },
            React.createElement(
              'span',
              {
                style: {
                  background: 'rgba(var(--gold-rgb),.1)',
                  border: '1px solid rgba(var(--gold-rgb),.3)',
                  borderRadius: 4,
                  padding: '1px 6px',
                  fontFamily: "'DM Mono',monospace",
                  fontSize: 9,
                  color: 'var(--gold-ink)',
                  letterSpacing: 1,
                  textTransform: 'uppercase',
                }
              },
              profile.tier
            ),
            React.createElement(
              'span',
              {
                style: {
                  fontFamily: "'DM Mono',monospace",
                  fontSize: 10,
                  color: 'var(--muted)',
                }
              },
              formatFollowersLarge(profile.followerCount) + ' followers'
            )
          ),
          React.createElement(
            'div',
            {
              style: {
                fontFamily: "'Barlow Condensed',sans-serif",
                fontSize: 13,
                color: 'var(--muted)',
                lineHeight: 1.4,
                userSelect: 'text',
                WebkitUserSelect: 'text',
              }
            },
            profile.bio
          )
        )
      ),
      React.createElement(React.Fragment, null,
        React.createElement(
        'div',
        { style: { display: 'flex', gap: 8 } },
        React.createElement(
          'button',
          {
            onClick: handleFollow,
            style: {
              flex: 1,
              background: following ? 'rgba(192,57,43,.15)' : 'rgba(var(--gold-rgb),.12)',
              border: '1px solid ' + (following ? 'rgba(192,57,43,.4)' : 'rgba(var(--gold-rgb),.35)'),
              borderRadius: 6,
              padding: '8px 0',
              fontFamily: "'Barlow Condensed',sans-serif",
              fontWeight: 700,
              fontSize: 13,
              color: following ? '#C0392B' : 'var(--gold)',
              cursor: 'pointer',
              letterSpacing: 1,
            }
          },
          following ? 'FOLLOWING' : 'FOLLOW'
        ),
        React.createElement(
          'button',
          {
            onClick: handleShareProfile,
            style: {
              flex: 1,
              background: copiedProfile ? 'rgba(var(--gold-rgb),.12)' : 'rgba(var(--surf-rgb),.8)',
              border: '1px solid ' + (copiedProfile ? 'rgba(var(--gold-rgb),.4)' : 'rgba(var(--ink-rgb),.07)'),
              borderRadius: 6,
              padding: '8px 0',
              fontFamily: "'Barlow Condensed',sans-serif",
              fontWeight: 700,
              fontSize: 13,
              color: copiedProfile ? 'var(--gold)' : 'var(--muted)',
              cursor: 'pointer',
              letterSpacing: 1,
            }
          },
          copiedProfile ? 'COPIED!' : 'SHARE PROFILE'
        )
      ),
        profile && profile.id ? React.createElement(LiveEmailAlert, { creatorId: profile.id }) : null
      )
    ),
    isLive
      ? React.createElement(
          'div',
          {
            style: {
              background: 'rgba(192,57,43,.06)',
              border: '1px solid rgba(192,57,43,.35)',
              borderRadius: 10,
              padding: '12px 14px',
              marginBottom: 10,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }
          },
          React.createElement(
            'div',
            { style: { flex: 1, minWidth: 0 } },
            React.createElement(
              'div',
              {
                style: {
                  fontFamily: "'DM Mono',monospace",
                  fontSize: 10,
                  color: '#C0392B',
                  letterSpacing: 1,
                  marginBottom: 2,
                }
              },
              '🔴 LIVE NOW'
            ),
            React.createElement(
              'div',
              {
                style: {
                  fontFamily: "'Barlow Condensed',sans-serif",
                  fontWeight: 700,
                  fontSize: 14,
                  color: 'var(--text)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }
              },
              streamTitle || 'Live Stream'
            )
          ),
          React.createElement(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 6 } },
            React.createElement(SignalBars, { isActive: true, count: 5 }),
            React.createElement(
              'span',
              {
                style: {
                  fontFamily: "'DM Mono',monospace",
                  fontSize: 10,
                  color: '#C0392B',
                }
              },
              (viewerCount || 0).toLocaleString()
            )
          )
        )
      : null,
    React.createElement(
      'div',
      { style: { display: 'flex', gap: 6, marginBottom: 0 } },
      renderSectionTab('ABOUT', 'about'),
      renderSectionTab('STREAMS', 'streams'),
      renderSectionTab('MUSIC', 'music'),
      renderSectionTab('REPLAYS', 'replays'),
      renderSectionTab('SUBSCRIBE', 'subscribe')
    ),
    activeSection === 'music' ? React.createElement(MusicShelf, { creatorId: profile && profile.id, isOwner: !!props.isOwner }) : null,
    activeSection === 'replays' ? React.createElement(ReplayShelf, { creatorId: profile && profile.id, isOwner: !!props.isOwner }) : null,
    activeSection === 'about' ? renderAboutSection() : null,
    activeSection === 'streams' ? renderStreamsSection() : null,
    activeSection === 'subscribe' ? renderSubscribeSection() : null
  );
}

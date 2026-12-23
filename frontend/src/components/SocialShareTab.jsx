'use strict';
import React, { useState, useEffect, useRef } from 'react';
import AvatarPortrait from './AvatarPortrait.jsx';
import BlueskyPanel from './BlueskyPanel.jsx';

var GOLD_H  = 'var(--gold-hi)';
var BURG    = '#800020';
var BURG_H  = '#C01838';
var TEAL_H  = 'var(--gold)';
var MUTED   = 'var(--muted)';
var TEXT    = 'var(--text)';
var BG1     = 'var(--bg)';
var FAINT   = 'var(--surf)';
var BORDER  = 'rgba(var(--ink-rgb),.07)';
var GLASS   = 'rgba(var(--bg-rgb),.75)';
var fD      = "'Bebas Neue',sans-serif";
var fU      = "'Barlow Condensed',sans-serif";
var fM      = "'DM Mono',monospace";

var STREAM_BASE_URL = 'https://seewhylive.online/watch/';

var COMMUNITY_MEMBERS = [];

var SHARE_PLATFORMS = [
  {
    id: 'twitter',
    name: 'X / Twitter',
    emoji: '🐦',
    color: '#1DA1F2',
    buildShare: function(url, msg) {
      return 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(msg) + '&url=' + encodeURIComponent(url);
    },
    openable: true
  },
  {
    id: 'facebook',
    name: 'Facebook',
    emoji: '📘',
    color: '#1877F2',
    buildShare: function(url, msg) {
      return 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url) + '&quote=' + encodeURIComponent(msg);
    },
    openable: true
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    emoji: '🎵',
    color: '#FF0050',
    buildShare: function(url, msg) { return null; },
    openable: false,
    copyOnly: true,
    copyNote: 'Paste link in your TikTok bio or LIVE description'
  },
  {
    id: 'instagram',
    name: 'Instagram',
    emoji: '📸',
    color: '#E1306C',
    buildShare: function(url, msg) { return null; },
    openable: false,
    copyOnly: true,
    copyNote: 'Paste link in your Instagram bio or Story link'
  },
  {
    id: 'snapchat',
    name: 'Snapchat',
    emoji: '👻',
    color: '#FFFC00',
    textColor: '#000',
    buildShare: function(url, msg) { return null; },
    openable: false,
    copyOnly: true,
    copyNote: 'Paste link in a Snapchat DM or Story'
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    emoji: '💬',
    color: '#25D366',
    buildShare: function(url, msg) {
      return 'https://api.whatsapp.com/send?text=' + encodeURIComponent(msg + '\n' + url);
    },
    openable: true
  },
  {
    id: 'telegram',
    name: 'Telegram',
    emoji: '✈️',
    color: '#0088CC',
    buildShare: function(url, msg) {
      return 'https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(msg);
    },
    openable: true
  },
  {
    id: 'youtube',
    name: 'YouTube Community',
    emoji: '▶',
    color: '#FF0000',
    buildShare: function(url, msg) { return null; },
    openable: false,
    copyOnly: true,
    copyNote: 'Post link in a YouTube Community tab or video description'
  }
];

export default function SocialShareTab({ addToast, isLive, roomId, username }) {
  var streamUrl = STREAM_BASE_URL + (roomId || 'live');
  var defaultMsg = isLive
    ? '🔴 I\'m LIVE on SeeWhy LIVE right now! Come watch: '
    : '📺 Check out my stream on SeeWhy LIVE: ';

  var [customMsg, setCustomMsg] = useState('');
  var [copied, setCopied] = useState('');
  var [view, setView] = useState('share');
  var [mainView, setMainView] = useState('share');
  var [invitedIds, setInvitedIds] = useState({});
  var [communityMembers, setCommunityMembers] = useState(COMMUNITY_MEMBERS);
  var copyTimerRef = useRef(null);

  useEffect(function() {
    return function() { if (copyTimerRef.current) clearTimeout(copyTimerRef.current); };
  }, []);

  useEffect(function() {
    if (mainView !== 'community') return;
    fetch('/api/users/creators')
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (!d || !Array.isArray(d.creators) || d.creators.length === 0) return;
        var mapped = d.creators.slice(0, 10).map(function(c) {
          return {
            id:     c.id,
            name:   c.displayName || c.id.slice(0, 12),
            status: 'ONLINE',
            mutual: false,
          };
        });
        setCommunityMembers(mapped);
      })
      .catch(function() {});
  }, [mainView]);

  var shareMsg = customMsg || defaultMsg;

  var copyToClipboard = function(text, label) {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(function() {
        setCopied(label);
        addToast('✓ ' + label + ' copied to clipboard', 'success');
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(function() { setCopied(''); }, 2000);
      }).catch(function() {
        addToast(text, 'info');
      });
    } else {
      addToast(text, 'info');
    }
  }

  var shareToPlatform = function(platform) {
    if (platform.copyOnly) {
      copyToClipboard(streamUrl, platform.name);
      addToast(platform.emoji + ' ' + platform.copyNote, 'info');
      return;
    }
    var url = platform.buildShare(streamUrl, shareMsg);
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
      addToast('Opening ' + platform.name + '...', 'info');
    }
  }

  var shareNative = function() {
    if (navigator.share) {
      navigator.share({
        title: 'SeeWhy LIVE' + (username ? ' — ' + username : ''),
        text: shareMsg,
        url: streamUrl
      }).then(function() {
        addToast('Shared!', 'success');
      }).catch(function() {
        copyToClipboard(streamUrl, 'Stream link');
      });
    } else {
      copyToClipboard(streamUrl, 'Stream link');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: BG1, overflow: 'hidden' }}>

      {/* Header */}
      <div style={{ padding: '12px 14px', borderBottom: '1px solid ' + BORDER, flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <div style={{ fontFamily: fD, fontSize: 20, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>📡 SOCIAL SHARE</div>
          {isLive && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'rgba(255,26,60,.12)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 999, padding: '3px 10px' }}>
              <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#FF1A3C', boxShadow: '0 0 6px #FF1A3C' }} />
              <span style={{ fontFamily: fU, fontWeight: 700, fontSize: 10, color: '#FF6B81' }}>LIVE NOW</span>
            </div>
          )}
        </div>
        <div style={{ fontFamily: fM, fontSize: 9, color: MUTED }}>
          Share your stream to external platforms · bring viewers in
        </div>
        {/* Main view toggle */}
        <div style={{ display: 'flex', gap: 4, marginTop: 10, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid ' + BORDER, borderRadius: 8, padding: 3 }}>
          {[['share', '📡 SHARE'], ['community', '👥 COMMUNITY']].map(function(t) {
            var active = mainView === t[0];
            return (
              <button key={t[0]} onClick={function() { setMainView(t[0]); }}
                style={{ flex: 1, background: active ? 'rgba(var(--gold-rgb),.14)' : 'transparent', border: 'none', borderRadius: 6, padding: '6px 0', color: active ? 'var(--gold)' : MUTED, fontFamily: fU, fontWeight: 700, fontSize: 11, cursor: 'pointer', letterSpacing: 1 }}>
                {t[1]}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── COMMUNITY VIEW ── */}
      {mainView === 'community' && (
        <div style={{ flex: 1, overflowY: 'auto', padding: '14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontFamily: fM, fontSize: 7, color: MUTED, letterSpacing: 1.2, marginBottom: 2 }}>INVITE TO YOUR STREAM</div>
          {communityMembers.length === 0 && (
            <div style={{ padding: '24px 16px', textAlign: 'center', fontFamily: fM, fontSize: 9, color: MUTED }}>No community members found.</div>
          )}
          {communityMembers.map(function(m) {
            var statusColor = m.status === 'LIVE' ? '#FF1A3C' : m.status === 'ONLINE' ? 'var(--gold)' : 'var(--dim)';
            var wasInvited = Boolean(invitedIds[m.id]);
            return (
              <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: wasInvited ? 'rgba(var(--gold-rgb),.06)' : 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (wasInvited ? 'rgba(var(--gold-rgb),.25)' : BORDER), borderRadius: 10, padding: '10px 12px' }}>
                <div style={{ flexShrink: 0 }}>
                  <AvatarPortrait username={m.name} size={44} isLive={m.status === 'LIVE'} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 13, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: statusColor, boxShadow: m.status !== 'OFFLINE' ? '0 0 5px ' + statusColor : 'none', flexShrink: 0 }} />
                    <span style={{ fontFamily: fM, fontSize: 7.5, color: statusColor, letterSpacing: 1 }}>{m.status}</span>
                    {m.mutual && <span style={{ fontFamily: fM, fontSize: 7, color: 'var(--gold-ink)', marginLeft: 4 }}>· MUTUAL</span>}
                  </div>
                </div>
                <button
                  onClick={function() {
                    if (wasInvited) return;
                    var token = localStorage.getItem('sw_token') || '';
                    fetch('/api/invites', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
                      body: JSON.stringify({ toUserId: m.id, roomId: roomId, message: shareMsg })
                    }).catch(function() {});
                    setInvitedIds(function(prev) { var next = Object.assign({}, prev); next[m.id] = true; return next; });
                    if (addToast) addToast('📨 Invite sent to ' + m.name, 'success');
                  }}
                  style={{ background: wasInvited ? 'rgba(var(--gold-rgb),.15)' : 'rgba(var(--gold-rgb),.12)', border: '1px solid ' + (wasInvited ? 'rgba(var(--gold-rgb),.4)' : 'rgba(var(--gold-rgb),.35)'), borderRadius: 7, padding: '6px 12px', color: wasInvited ? 'var(--gold)' : 'var(--gold)', fontFamily: fU, fontWeight: 700, fontSize: 10, cursor: wasInvited ? 'default' : 'pointer', flexShrink: 0, minWidth: 66, textAlign: 'center', letterSpacing: 1 }}>
                  {wasInvited ? '✓ SENT' : 'INVITE'}
                </button>
              </div>
            );
          })}

          <button
            onClick={function() {
              var token = localStorage.getItem('sw_token') || '';
              communityMembers.forEach(function(m) {
                if (m.status !== 'OFFLINE') {
                  fetch('/api/invites', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
                    body: JSON.stringify({ toUserId: m.id, roomId: roomId, message: shareMsg })
                  }).catch(function() {});
                  setInvitedIds(function(prev) { var next = Object.assign({}, prev); next[m.id] = true; return next; });
                }
              });
              if (addToast) addToast('📨 Invites sent to all online members!', 'success');
            }}
            style={{ marginTop: 4, background: 'linear-gradient(135deg,rgba(var(--gold-rgb),.2),rgba(128,0,32,.12))', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 10, padding: '12px 0', color: 'var(--gold)', fontFamily: fU, fontWeight: 700, fontSize: 13, cursor: 'pointer', letterSpacing: 1.2, textAlign: 'center' }}>
            📨 INVITE ALL ONLINE
          </button>
        </div>
      )}

      {mainView !== 'community' && (
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <BlueskyPanel roomId={roomId} isLive={isLive} addToast={addToast} />

        {/* Stream link card */}
        <div style={{ background: 'rgba(var(--gold-rgb),.06)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 12, padding: '12px 14px' }}>
          <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, letterSpacing: 1.2, marginBottom: 6 }}>YOUR STREAM LINK</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1, fontFamily: fM, fontSize: 9, color: 'var(--gold-ink)', background: 'rgba(var(--bg-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 7, padding: '8px 10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {streamUrl}
            </div>
            <button
              onClick={function() { copyToClipboard(streamUrl, 'Stream link'); }}
              style={{ background: copied === 'Stream link' ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--gold-rgb),.12)', border: '1px solid ' + (copied === 'Stream link' ? 'rgba(var(--gold-rgb),.4)' : 'rgba(var(--gold-rgb),.35)'), borderRadius: 8, padding: '8px 14px', color: copied === 'Stream link' ? 'var(--gold)' : 'var(--gold)', fontFamily: fU, fontWeight: 700, fontSize: 11, cursor: 'pointer', flexShrink: 0, letterSpacing: 1 }}>
              {copied === 'Stream link' ? '✓ COPIED' : '📋 COPY'}
            </button>
          </div>
        </div>

        {/* Custom message */}
        <div style={{ background: FAINT, border: '1px solid ' + BORDER, borderRadius: 12, padding: '12px 14px' }}>
          <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, letterSpacing: 1.2, marginBottom: 6 }}>SHARE MESSAGE</div>
          <textarea
            value={customMsg}
            onChange={function(e) { setCustomMsg(e.target.value); }}
            placeholder={defaultMsg}
            rows={2}
            style={{ width: '100%', background: 'rgba(var(--bg-rgb),.8)', border: '1px solid ' + BORDER, borderRadius: 8, padding: '9px 12px', color: TEXT, fontFamily: fU, fontSize: 12, resize: 'none', outline: 'none', boxSizing: 'border-box', lineHeight: 1.5 }}
          />
          {customMsg && (
            <button
              onClick={function() { setCustomMsg(''); }}
              style={{ background: 'none', border: 'none', color: MUTED, fontFamily: fM, fontSize: 8, cursor: 'pointer', marginTop: 4, padding: 0 }}>
              ✕ reset to default
            </button>
          )}
        </div>

        {/* Native share (mobile) */}
        <button
          onClick={shareNative}
          style={{ background: 'linear-gradient(135deg,rgba(var(--gold-rgb),.2),rgba(128,0,32,.12))', border: '1px solid rgba(var(--gold-rgb),.4)', borderRadius: 10, padding: '13px 0', color: 'var(--gold)', fontFamily: fU, fontWeight: 700, fontSize: 15, cursor: 'pointer', letterSpacing: 1.2, textAlign: 'center' }}>
          📤 SHARE NOW (ALL APPS)
        </button>

        {/* Platform grid */}
        <div style={{ fontFamily: fD, fontSize: 13, color: MUTED, letterSpacing: 1.5, marginBottom: 2 }}>SHARE TO SPECIFIC PLATFORM</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {SHARE_PLATFORMS.map(function(platform) {
            var textColor = platform.textColor || '#fff';
            return (
              <button
                key={platform.id}
                onClick={function() { shareToPlatform(platform); }}
                style={{ background: FAINT, border: '1px solid ' + 'color-mix(in srgb,' + platform.color + ' 20%,transparent)', borderRadius: 10, padding: '11px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, position: 'relative', overflow: 'hidden', textAlign: 'left' }}>
                <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, background: platform.color }} />
                <div style={{ width: 36, height: 36, borderRadius: 8, background: 'color-mix(in srgb,' + platform.color + ' 13%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + platform.color + ' 27%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>
                  {platform.emoji}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 12, color: TEXT }}>{platform.name}</div>
                  <div style={{ fontFamily: fM, fontSize: 7, color: platform.copyOnly ? 'var(--gold)' : TEAL_H, letterSpacing: 0.5 }}>
                    {platform.copyOnly ? '📋 COPY LINK' : '🔗 OPEN & SHARE'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Embed code */}
        <div style={{ background: FAINT, border: '1px solid ' + BORDER, borderRadius: 12, padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, letterSpacing: 1.2 }}>EMBED CODE</div>
            <button
              onClick={function() {
                var code = '<iframe src="' + streamUrl + '/embed" width="560" height="315" frameborder="0" allowfullscreen></iframe>';
                copyToClipboard(code, 'Embed code');
              }}
              style={{ background: copied === 'Embed code' ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--ink-rgb),.06)', border: '1px solid ' + (copied === 'Embed code' ? 'rgba(var(--gold-rgb),.4)' : BORDER), borderRadius: 7, padding: '4px 10px', color: copied === 'Embed code' ? 'var(--gold)' : MUTED, fontFamily: fU, fontWeight: 700, fontSize: 10, cursor: 'pointer', letterSpacing: 1 }}>
              {copied === 'Embed code' ? '✓ COPIED' : '📋 COPY'}
            </button>
          </div>
          <div style={{ fontFamily: fM, fontSize: 8, color: 'var(--gold-ink)', background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 7, padding: '8px 10px', wordBreak: 'break-all', lineHeight: 1.6 }}>
            {'<iframe src="' + streamUrl + '/embed" width="560" height="315" frameborder="0" allowfullscreen></iframe>'}
          </div>
          <div style={{ fontFamily: fM, fontSize: 7, color: MUTED, marginTop: 6 }}>
            Embed your live stream directly on any website or blog
          </div>
        </div>

        {/* External viewer note */}
        <div style={{ background: 'rgba(var(--gold-rgb),.04)', border: '1px solid rgba(var(--gold-rgb),.15)', borderRadius: 8, padding: '10px 12px' }}>
          <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 12, color: 'var(--gold-ink)', marginBottom: 4 }}>🌐 EXTERNAL VIEWERS</div>
          <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, lineHeight: 1.6 }}>
            Anyone who follows your shared link can watch your live stream directly in their browser — no SeeWhy account required. They&apos;ll see your stream, chat, and a prompt to join the app.
          </div>
        </div>

      </div>
      )}
    </div>
  );
}

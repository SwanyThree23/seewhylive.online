import React, { useState, useEffect } from 'react';
import PaymentModeBanner from './PaymentModeBanner.jsx';
import AvatarPortrait from './AvatarPortrait.jsx';
import { useTheme } from '../design/appearance.js';
import { miniAudioEnabled, setMiniAudioEnabled } from './MiniAudioPlayer.jsx';
import { usePushNotifications } from '../usePushNotifications.js';
import DiscordPanel from './DiscordPanel.jsx';
import MessengersPanel from './MessengersPanel.jsx';
import MyAiKeysCard from './MyAiKeysCard.jsx';
import LoanActivityCard from './LoanActivityCard.jsx';

function _authHeaders(extra) {
  var tok = localStorage.getItem('sw_token') || '';
  var h = tok ? { 'Authorization': 'Bearer ' + tok } : {};
  return Object.assign(h, extra || {});
}

var PLATFORM_TIERS = [
  { id: 'free',    label: 'FREE',    priceCents: 0,     color: 'var(--muted)', perks: ['Basic streaming', 'Chat', '1 guest panel', 'Standard quality'] },
  { id: 'creator', label: 'CREATOR', priceCents: 1900,  color: 'var(--gold-ink)', perks: ['All Free', 'Up to 4 panels', 'Analytics', 'Gift receipts', '$19/mo'] },
  { id: 'pro',     label: 'PRO',     priceCents: 4900,  color: 'var(--gold-ink)', perks: ['All Creator', 'Up to 9 panels', 'AURA AI', 'Paywall', 'Priority support', '$49/mo'] },
  { id: 'studio',  label: 'STUDIO',  priceCents: 14900, color: 'var(--gold-ink)', perks: ['All Pro', 'White-label embed', 'Watch Party sync', 'Custom AURA', 'Dedicated support', '$149/mo'] },
];

var AVATAR_EMOJIS = ['🎭','🎲','🎵','🎸','🏆','🎤','🎬','🎨','🔥','💎','⚡','🌊','🦁','🐉','🌙','⭐','🎯','🏀','🎮','💫'];

var SETTINGS_TABS = [
  { id: 'profile',      label: 'PROFILE'      },
  { id: 'appearance',   label: 'APPEARANCE'   },
  { id: 'payouts',      label: 'PAYOUTS'      },
  { id: 'notifications',label: 'NOTIFICATIONS' },
  { id: 'discord',      label: 'DISCORD'      },
  { id: 'messengers',   label: 'TELEGRAM & WHATSAPP' },
  { id: 'aikeys',       label: 'AI KEYS'      },
  { id: 'subscription', label: 'SUBSCRIPTION' },
  { id: 'privacy',      label: 'PRIVACY'      },
];

var inputStyle = {
  width: '100%',
  background: 'rgba(var(--bg-rgb),.8)',
  border: '1px solid rgba(var(--gold-rgb),.18)',
  borderRadius: 8,
  padding: '8px 12px',
  color: 'var(--text)',
  fontFamily: "'Barlow Condensed',sans-serif",
  fontSize: 13,
  boxSizing: 'border-box'
};

var labelStyle = {
  fontFamily: "'DM Mono',monospace",
  fontSize: 8,
  color: 'var(--muted)',
  letterSpacing: 1.2,
  marginBottom: 4,
  display: 'block'
};

var cardStyle = {
  background: 'rgba(var(--surf-rgb),.8)',
  border: '1px solid rgba(var(--gold-rgb),.12)',
  borderRadius: 10,
  padding: '12px 14px'
};

function AppearancePanel() {
  var pair = useTheme(), theme = pair[0], setTheme = pair[1];
  var opts = [
    { id: 'light', label: 'Light', desc: 'Clean and bright. The default.', bg: '#F4F5F7', card: '#FFFFFF', ink: '#121318', gold: '#A97A10' },
    { id: 'dark',  label: 'Dark',  desc: 'Charcoal, easy on the eyes at night.', bg: '#121317', card: '#1F2128', ink: '#F2F3F5', gold: '#E3B341' },
  ];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontSize: 13, color: 'var(--muted)' }}>Choose how SeeWhy LIVE looks on this device. Video always plays on black.</div>
      <div role="radiogroup" aria-label="Appearance" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 10 }}>
        {opts.map(function (o) {
          var on = theme === o.id;
          return (
            <button key={o.id} type="button" role="radio" aria-checked={on} data-testid={'theme-' + o.id}
              onClick={function () { setTheme(o.id); }}
              style={{ textAlign: 'left', cursor: 'pointer', padding: 10, borderRadius: 14, background: 'var(--card)', color: 'var(--text)',
                border: on ? '2px solid var(--gold)' : '2px solid rgba(var(--ink-rgb),.1)', boxShadow: on ? 'var(--shadow)' : 'none' }}>
              <div style={{ height: 64, borderRadius: 10, background: o.bg, padding: 8, boxSizing: 'border-box', display: 'flex', gap: 6, alignItems: 'flex-end' }}>
                <div style={{ flex: 1, height: 34, borderRadius: 6, background: o.card, boxShadow: '0 1px 3px rgba(0,0,0,.15)' }} />
                <div style={{ width: 34, height: 14, borderRadius: 7, background: o.gold }} />
              </div>
              <div style={{ marginTop: 8, fontWeight: 700, fontSize: 15 }}>{(on ? '\u2713 ' : '') + o.label}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{o.desc}</div>
            </button>
          );
        })}
      </div>
      <MiniAudioSetting />
    </div>
  );
}

function MiniAudioSetting() {
  var [on, setOn] = useState(miniAudioEnabled);
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8, padding: 12, borderRadius: 14, background: 'var(--card)', border: '1px solid rgba(var(--ink-rgb),.1)', cursor: 'pointer' }}>
      <span style={{ flex: 1 }}>
        <span style={{ display: 'block', fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>Keep listening when I leave a live room</span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>On phones, a mini player keeps the room's audio going while you browse. Flick it down to close it.</span>
      </span>
      <input type="checkbox" role="switch" aria-checked={on} checked={on} data-testid="mini-audio-pref"
        onChange={function (e) { setOn(e.target.checked); setMiniAudioEnabled(e.target.checked); }}
        style={{ width: 22, height: 22, accentColor: 'var(--gold)', flexShrink: 0 }} />
    </label>
  );
}

export default function SettingsTab({ addToast, username, socket, roomId, isLive }) {
  var [activeTab, setActiveTab] = useState(function() {
    try { if (new URLSearchParams(window.location.search).get('discord')) return 'discord'; } catch (e) {}
    try { if (new URLSearchParams(window.location.search).get('settings') === 'messengers') return 'messengers'; } catch (e) {}
    return 'profile';
  });

  var [displayName, setDisplayName] = useState(function() {
    try { return localStorage.getItem('sw_displayName') || username || 'Creator'; } catch(e) { return username || 'Creator'; }
  });
  var [bio, setBio] = useState(function() {
    try { return localStorage.getItem('sw_bio') || ''; } catch(e) { return ''; }
  });
  var [avatarEmoji, setAvatarEmoji] = useState(function() {
    try { return localStorage.getItem('sw_avatar_emoji') || '🎭'; } catch(e) { return '🎭'; }
  });
  var [profileSaving, setProfileSaving] = useState(false);

  var [stripeConnected, setStripeConnected] = useState(false);
  var [stripeChecking, setStripeChecking] = useState(true);
  var [stripeStatus, setStripeStatus] = useState(null);
  var [payoutLoading, setPayoutLoading] = useState(false);

  var [notifyNewStream, setNotifyNewStream] = useState(true);
  var [notifyTip, setNotifyTip] = useState(true);
  var [notifySubscriber, setNotifySubscriber] = useState(true);
  var [notifyEmailDigest, setNotifyEmailDigest] = useState(true);

  var push = usePushNotifications();
  var [pushSubscribed, setPushSubscribed] = useState(false);
  var [pushLoading, setPushLoading] = useState(false);

  var [currentTier, setCurrentTier] = useState('free');

  var [publicProfile, setPublicProfile] = useState(true);
  var [showEarnings, setShowEarnings] = useState(false);
  var [allowDMs, setAllowDMs] = useState(true);
  var [twoFactor, setTwoFactor] = useState(false);
  var [deleteConfirm, setDeleteConfirm] = useState('');

  useEffect(function() {
    // Load profile + notification prefs + tier from server
    fetch('/api/users/me', { headers: _authHeaders() })
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) {
        if (!d) return;
        if (d.displayName) {
          setDisplayName(d.displayName);
          try { localStorage.setItem('sw_displayName', d.displayName); } catch(e) {}
        }
        if (d.bio) {
          setBio(d.bio);
          try { localStorage.setItem('sw_bio', d.bio); } catch(e) {}
        }
        if (d.avatarEmoji) {
          setAvatarEmoji(d.avatarEmoji);
          try { localStorage.setItem('sw_avatar_emoji', d.avatarEmoji); } catch(e) {}
        }
        if (d.tier) setCurrentTier(d.tier);
        setNotifyNewStream(d.notifyNewStream !== false);
        setNotifyTip(d.notifyTip !== false);
        setNotifySubscriber(d.notifySubscriber !== false);
        setNotifyEmailDigest(d.notifyEmailDigest === true);
      })
      .catch(function() {});
  }, []);

  useEffect(function() {
    try {
      fetch('/api/creator/onboard/status', { headers: _authHeaders() })
        .then(function(r) { return r.json(); })
        .then(function(data) {
          if (data && data.connected) setStripeConnected(true);
          if (data && typeof data.connected === 'boolean') setStripeStatus(data);
          setStripeChecking(false);
        })
        .catch(function() { setStripeChecking(false); });
    } catch(e) { setStripeChecking(false); }
  }, []);

  useEffect(function() {
    try { localStorage.setItem('sw_avatar_emoji', avatarEmoji); } catch(e) {}
  }, [avatarEmoji]);

  useEffect(function() {
    try { localStorage.setItem('sw_displayName', displayName); } catch(e) {}
  }, [displayName]);

  useEffect(function() {
    try { localStorage.setItem('sw_bio', bio); } catch(e) {}
  }, [bio]);

  useEffect(function() {
    push.isSubscribed(function(subbed) { setPushSubscribed(subbed); });
  }, []);

  var saveProfile = function() {
    setProfileSaving(true);
    fetch('/api/users/me', {
      method: 'PUT',
      headers: _authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ displayName: displayName, bio: bio, avatarEmoji: avatarEmoji })
    })
    .then(function(r) {
      if (!r.ok) return r.json().then(function(d) { throw new Error((d && d.error) || 'Save failed'); });
      return r.json();
    })
    .then(function() {
      addToast('Profile saved', 'success');
      setProfileSaving(false);
    })
    .catch(function(err) {
      addToast((err && err.message) ? err.message : 'Failed to save profile', 'error');
      setProfileSaving(false);
    });
  }

  var connectStripe = function() {
    fetch('/api/creator/onboard/link', { headers: _authHeaders() })
      .then(function(r) {
        if (!r.ok) return r.json().then(function(d) { throw new Error((d && d.error) || 'Failed to get Stripe link'); });
        return r.json();
      })
      .then(function(data) {
        if (data && data.url) window.open(data.url, '_blank', 'noopener');
      })
      .catch(function(err) {
        addToast((err && err.message) ? err.message : 'Failed to get Stripe link', 'error');
      });
  }

  // Payouts are Stripe's: earnings go straight to the creator's Stripe
  // account and Stripe pays them to the bank. This opens their dashboard
  // (or back into onboarding while it isn't finished).
  var openStripeDashboard = function() {
    setPayoutLoading(true);
    fetch('/api/connect/dashboard', { headers: _authHeaders() })
      .then(function(r) { return r.json().then(function(d) { if (!r.ok) throw new Error((d && d.error) || 'Could not open Stripe'); return d; }); })
      .then(function(d) { if (d && d.url) window.open(d.url, '_blank', 'noopener'); setPayoutLoading(false); })
      .catch(function(err) { addToast((err && err.message) || 'Could not open Stripe', 'error'); setPayoutLoading(false); });
  }

  var saveNotifications = function() {
    fetch('/api/users/me/notifications', {
      method: 'POST',
      headers: _authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        notifyNewStream: notifyNewStream,
        notifyTip: notifyTip,
        notifySubscriber: notifySubscriber,
        notifyEmailDigest: notifyEmailDigest
      })
    })
    .then(function(r) {
      if (!r.ok) return r.json().then(function(d) { throw new Error((d && d.error) || 'Save failed'); });
      return r.json();
    })
    .then(function() {
      addToast('Notification preferences saved', 'success');
    })
    .catch(function(err) {
      addToast((err && err.message) ? err.message : 'Failed to save notification preferences', 'error');
    });
  }

  var enablePush = function() {
    if (!('Notification' in window)) {
      addToast('Push notifications not supported in this browser', 'error');
      return;
    }
    Notification.requestPermission().then(function(perm) {
      if (perm === 'granted') {
        addToast('Push notifications enabled', 'success');
      } else {
        addToast('Push notification permission denied', 'error');
      }
    });
  }

  var cycleEmoji = function() {
    var idx = AVATAR_EMOJIS.indexOf(avatarEmoji);
    var next = (idx + 1) % AVATAR_EMOJIS.length;
    setAvatarEmoji(AVATAR_EMOJIS[next]);
  }

  var renderToggle = function(value, setter) {
    return (
      <button
        onClick={function() { setter(function(v) { return !v; }); }}
        style={{
          width: 40,
          height: 22,
          borderRadius: 999,
          background: value ? 'var(--gold)' : 'rgba(61,48,32,.25)',
          border: value ? '1px solid var(--gold)' : '1px solid rgba(61,48,32,.4)',
          cursor: 'pointer',
          position: 'relative',
          flexShrink: 0,
          transition: 'background 0.2s'
        }}>
        <div style={{
          position: 'absolute',
          top: 2,
          left: value ? 20 : 2,
          width: 16,
          height: 16,
          borderRadius: '50%',
          background: 'var(--text)',
          transition: 'left 0.2s'
        }} />
      </button>
    );
  }

  var renderProfileTab = function() {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 18 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <AvatarPortrait username={username || 'creator'} size={64} />
            <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', letterSpacing: 1 }}>YOUR AVATAR</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <div
              onClick={cycleEmoji}
              style={{ width: 64, height: 64, borderRadius: '50%', background: 'rgba(var(--gold-rgb),.15)', border: '2px solid rgba(var(--gold-rgb),.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32, cursor: 'pointer' }}>
              {avatarEmoji}
            </div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>Click to change</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'center' }}>
          {AVATAR_EMOJIS.map(function(em) {
            var isActive = em === avatarEmoji;
            return (
              <button
                key={em}
                onClick={function() { setAvatarEmoji(em); }}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: '50%',
                  background: isActive ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--surf-rgb),.5)',
                  border: isActive ? '2px solid var(--gold)' : '1px solid rgba(var(--ink-rgb),.07)',
                  cursor: 'pointer',
                  fontSize: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 0
                }}>
                {em}
              </button>
            );
          })}
        </div>

        <div>
          <span style={labelStyle}>DISPLAY NAME</span>
          <input
            value={displayName}
            onChange={function(e) { setDisplayName(e.target.value); }}
            maxLength={40}
            style={inputStyle}
          />
        </div>

        <div>
          <span style={labelStyle}>{'BIO · ' + bio.length + '/160'}</span>
          <textarea
            value={bio}
            onChange={function(e) { setBio(e.target.value); }}
            maxLength={160}
            rows={3}
            style={Object.assign({}, inputStyle, { resize: 'none', lineHeight: 1.5 })}
          />
        </div>

        <div>
          <span style={labelStyle}>USERNAME</span>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: 'var(--muted)', padding: '8px 12px', background: 'rgba(var(--bg-rgb),.5)', border: '1px solid rgba(var(--ink-rgb),.05)', borderRadius: 8 }}>
            {'@' + (username || 'creator')}
          </div>
        </div>

        <button
          onClick={saveProfile}
          disabled={profileSaving}
          style={{
            width: '100%',
            background: profileSaving ? 'rgba(var(--gold-rgb),.4)' : 'var(--gold)',
            border: '1px solid var(--gold)',
            borderRadius: 8,
            padding: '10px 0',
            color: 'var(--on-gold)',
            fontFamily: "'Bebas Neue',sans-serif",
            fontSize: 14,
            letterSpacing: 1.2,
            cursor: profileSaving ? 'not-allowed' : 'pointer',
            opacity: profileSaving ? 0.7 : 1
          }}>
          {profileSaving ? 'SAVING...' : 'SAVE PROFILE'}
        </button>
      </div>
    );
  }

  var renderPayoutsTab = function() {
    if (stripeChecking) {
      return (
        <div style={Object.assign({}, cardStyle, { color: 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 9 })}>
          Checking Stripe status...
        </div>
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {!stripeConnected ? (
          <div style={{ background: 'rgba(var(--gold-rgb),.1)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 15, color: 'var(--gold-ink)', letterSpacing: 1.2, marginBottom: 6 }}>
              &#x26A0; STRIPE NOT CONNECTED
            </div>
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12, color: 'var(--text)', marginBottom: 10 }}>
              Connect Stripe to receive tips, subscriptions, and payouts
            </div>
            <button
              onClick={connectStripe}
              style={{ background: 'var(--gold)', border: '1px solid var(--gold)', borderRadius: 8, padding: '8px 16px', color: 'var(--on-gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 13, letterSpacing: 1.2, cursor: 'pointer' }}>
              CONNECT STRIPE
            </button>
          </div>
        ) : (
          <div>
            <div style={{ background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 10, padding: '10px 14px', marginBottom: 10 }}>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, color: 'var(--gold-ink)', fontWeight: 700 }}>
                &#x2705; STRIPE CONNECTED
              </div>
            </div>

            <div style={Object.assign({}, cardStyle, { display: 'flex', flexDirection: 'column', gap: 8 })}>
              <div style={labelStyle}>PAYOUTS</div>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, color: 'var(--text)' }}>
                {stripeStatus && stripeStatus.chargesEnabled
                  ? (stripeStatus.payoutsEnabled
                      ? 'Ready. Viewers can pay you, and Stripe sends your earnings to your bank automatically.'
                      : 'Viewers can pay you. Add your bank details in Stripe to get paid out.')
                  : 'Finish your Stripe setup before viewers can pay you.'}
              </div>
              <button
                onClick={openStripeDashboard}
                disabled={payoutLoading}
                style={{ background: 'var(--gold)', border: '1px solid rgba(var(--gold-rgb),.5)', borderRadius: 8, padding: '8px 16px', color: 'var(--bg)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 13, letterSpacing: 1.2, cursor: payoutLoading ? 'wait' : 'pointer' }}>
                {payoutLoading ? 'OPENING...' : (stripeStatus && stripeStatus.detailsSubmitted ? 'OPEN STRIPE DASHBOARD' : 'FINISH STRIPE SETUP')}
              </button>
            </div>
          </div>
        )}

        <div style={{ borderTop: '1px solid rgba(var(--ink-rgb),.07)', paddingTop: 10 }}>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', lineHeight: 1.6 }}>
            90% creator / 10% platform &mdash; this is immutable
          </div>
        </div>

      </div>
    );
  }

  var renderNotificationsTab = function() {
    var rows = [
      { label: '🔴 New Stream Alerts', desc: 'New stream from followed creators', value: notifyNewStream, setter: setNotifyNewStream },
      { label: '💰 Tip Received',      desc: 'Get notified of tips',              value: notifyTip,       setter: setNotifyTip },
      { label: '⭐ New Subscriber',    desc: 'Know when someone subscribes',      value: notifySubscriber,setter: setNotifySubscriber },
      { label: '📧 Weekly Digest',     desc: 'Monday morning stats summary',      value: notifyEmailDigest,setter: setNotifyEmailDigest },
    ];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map(function(row, i) {
          return (
            <div key={i} style={Object.assign({}, cardStyle, { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10 })}>
              <div>
                <div
                  style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12, color: 'var(--text)', fontWeight: 600 }}
                >{row.label}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', marginTop: 2 }}>
                  {row.desc}
                </div>
              </div>
              {renderToggle(row.value, row.setter)}
            </div>
          );
        })}

        <button
          onClick={saveNotifications}
          style={{ width: '100%', background: 'var(--gold)', border: '1px solid var(--gold)', borderRadius: 8, padding: '10px 0', color: 'var(--on-gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, letterSpacing: 1.2, cursor: 'pointer', marginTop: 4 }}>
          SAVE PREFERENCES
        </button>

        {/* Push Notifications */}
        <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid rgba(var(--gold-rgb),.12)', borderRadius: 12, padding: '16px' }}>
          <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1.2, marginBottom: 10 }}>PUSH NOTIFICATIONS</div>
          <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, color: 'var(--muted)', marginBottom: 12, lineHeight: 1.4 }}>
            {push.supported ? 'Get notified when your favorite hosts go live.' : 'Push notifications not supported in this browser.'}
          </div>
          {push.supported && (
            <button
              disabled={pushLoading}
              onClick={function() {
                setPushLoading(true);
                if (pushSubscribed) {
                  push.unsubscribe(function() { setPushSubscribed(false); setPushLoading(false); if (addToast) addToast('Push notifications disabled', 'info'); });
                } else {
                  push.subscribe(username || 'viewer',
                    function() { setPushSubscribed(true); setPushLoading(false); if (addToast) addToast('Push notifications enabled!', 'success'); },
                    function(e) { setPushLoading(false); if (addToast) addToast('Could not enable notifications: ' + (e && e.message ? e.message : String(e)), 'error'); }
                  );
                }
              }}
              style={{ width: '100%', padding: '11px', background: pushSubscribed ? 'rgba(128,0,32,.25)' : 'linear-gradient(135deg,#800020,#C01838)', border: '1px solid ' + (pushSubscribed ? 'rgba(128,0,32,.5)' : 'transparent'), borderRadius: 9, color: pushSubscribed ? '#C01838' : 'var(--gold)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, letterSpacing: 1.2, cursor: pushLoading ? 'wait' : 'pointer' }}>
              {pushLoading ? 'WORKING...' : pushSubscribed ? 'DISABLE NOTIFICATIONS' : 'ENABLE NOTIFICATIONS'}
            </button>
          )}
        </div>
      </div>
    );
  }

  var renderSubscriptionTab = function() {
    var tierOrder = ['free', 'creator', 'pro', 'studio'];
    var currentIdx = tierOrder.indexOf(currentTier);

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', letterSpacing: 1.2, marginBottom: 4 }}>
          YOUR PLATFORM PLAN
        </div>

        {PLATFORM_TIERS.map(function(tier) {
          var isActive = tier.id === currentTier;
          var tierIdx = tierOrder.indexOf(tier.id);
          var isUpgrade = tierIdx > currentIdx;

          return (
            <div key={tier.id} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (isActive ? tier.color : 'rgba(var(--ink-rgb),.07)'), borderRadius: 10, padding: '12px 14px', position: 'relative' }}>
              {isActive && (
                <div style={{ position: 'absolute', top: 10, right: 10, fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)', letterSpacing: 1 }}>
                  CURRENT PLAN
                </div>
              )}
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: tier.color, letterSpacing: 1.2, marginBottom: 2 }}>
                {tier.label}
              </div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)', marginBottom: 8 }}>
                {tier.priceCents === 0 ? 'FREE' : ('$' + (Math.floor(tier.priceCents) / 100).toFixed(2) + '/mo')}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 8 }}>
                {tier.perks.map(function(perk) {
                  return (
                    <div key={perk} style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ color: tier.color, fontSize: 10 }}>&#x2713;</span>
                      {perk}
                    </div>
                  );
                })}
              </div>
              {isUpgrade && (
                <button
                  onClick={function() {
                    var tok = '';
                    try { tok = localStorage.getItem('sw_token') || ''; } catch(e) {}
                    if (!tok) { addToast('Sign in to upgrade your plan', 'error'); return; }
                    addToast('Opening checkout for ' + tier.label + '…', 'info');
                    fetch('/api/payments/subscription-checkout', {
                      method: 'POST',
                      headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { 'Authorization': 'Bearer ' + tok } : {}),
                      body: JSON.stringify({ tier: tier.id }),
                    })
                      .then(function(r) { return r.json(); })
                      .then(function(d) {
                        if (d && d.url) { window.location.href = d.url; }
                        else { addToast((d && d.error) || 'Could not start checkout', 'error'); }
                      })
                      .catch(function() { addToast('Network error — try again', 'error'); });
                  }}
                  style={{ background: 'color-mix(in srgb,' + tier.color + ' 13%,transparent)', border: '1px solid ' + tier.color, borderRadius: 6, padding: '6px 14px', color: tier.color, fontFamily: "'Bebas Neue',sans-serif", fontSize: 12, letterSpacing: 1.2, cursor: 'pointer' }}>
                  UPGRADE
                </button>
              )}
            </div>
          );
        })}

        <div style={{ borderTop: '1px solid rgba(var(--ink-rgb),.07)', paddingTop: 10 }}>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', textAlign: 'center' }}>
            90% of all payments go directly to creators
          </div>
        </div>
      </div>
    );
  }

  var [deleteInFlight, setDeleteInFlight] = useState(false);
  var [showDeleteModal, setShowDeleteModal] = useState(false);

  var handleDeleteAccount = function() {
    setDeleteInFlight(true);
    fetch('/api/users/me', { method: 'DELETE', headers: _authHeaders() })
      .then(function(r) {
        return r.json().catch(function() { return null; }).then(function(d) {
          if (!r.ok) throw new Error((d && d.error) || ('Delete failed with status ' + r.status));
          return d;
        });
      })
      .then(function(data) {
        if (!data || data.success === false) throw new Error((data && data.error) || 'Delete failed');
        try { localStorage.clear(); } catch(e) {}
        if (addToast) addToast('Account deleted.', 'info');
        setTimeout(function() { window.location.href = '/'; }, 1200);
      })
      .catch(function(err) {
        setDeleteInFlight(false);
        if (addToast) addToast('Could not delete account \u2014 try again or contact support.', 'error');
      });
  }

  var renderPrivacyTab = function() {
    var toggleRows = [
      { label: 'Public Profile',   desc: 'Your profile is visible to everyone', value: publicProfile,   setter: setPublicProfile },
      { label: 'Show Earnings',    desc: 'Display earnings on your public page', value: showEarnings,    setter: setShowEarnings },
      { label: 'Allow DMs',        desc: 'Let other creators send you messages', value: allowDMs,        setter: setAllowDMs },
      { label: 'Two-Factor Auth',  desc: 'Add extra security to your account',  value: twoFactor,       setter: setTwoFactor },
    ];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {toggleRows.map(function(row, i) {
          return (
            <div key={i} style={Object.assign({}, cardStyle, { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10 })}>
              <div>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12, color: 'var(--text)', fontWeight: 600 }}>
                  {row.label}
                </div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', marginTop: 2 }}>
                  {row.desc}
                </div>
              </div>
              {renderToggle(row.value, row.setter)}
            </div>
          );
        })}

        <div style={{ borderTop: '1px solid rgba(255,26,60,.15)', paddingTop: 12, marginTop: 8 }}>
          <button
            onClick={function() {
              if (!localStorage.getItem('sw_token')) { if (addToast) addToast('You are not signed in, so there is no account to delete.', 'info'); return; }
              setDeleteConfirm(''); setShowDeleteModal(true);
            }}
            style={{ width: '100%', background: 'rgba(255,26,60,.07)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 8, padding: '10px 0', color: '#C0392B', fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, letterSpacing: 1.2, cursor: 'pointer' }}>
            &#x26A0; DELETE ACCOUNT
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 430 }}>

      <div>
        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>
          &#x2699; SETTINGS
        </div>
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)' }}>
          {'@' + (username || 'creator')}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 3, overflowX: 'auto', flexWrap: 'nowrap' }}>
        {SETTINGS_TABS.map(function(tab) {
          var isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={function() { setActiveTab(tab.id); }}
              style={{
                background: isActive ? 'var(--gold)' : 'transparent',
                border: isActive ? '1px solid var(--gold)' : '1px solid rgba(61,48,32,.3)',
                borderRadius: 999,
                padding: '4px 10px',
                color: isActive ? 'var(--bg)' : 'var(--muted)',
                fontFamily: "'DM Mono',monospace",
                fontSize: 8,
                letterSpacing: 1,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0
              }}>
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'profile'       && renderProfileTab()}
      {activeTab === 'appearance'    && <AppearancePanel />}
      {activeTab === 'payouts'       && <><PaymentModeBanner />{renderPayoutsTab()}</>}
      {activeTab === 'notifications' && renderNotificationsTab()}
      {activeTab === 'discord'       && <DiscordPanel addToast={addToast} />}
      {activeTab === 'messengers'    && <MessengersPanel addToast={addToast} />}
      {activeTab === 'aikeys'        && <><MyAiKeysCard /><LoanActivityCard /></>}
      {activeTab === 'subscription'  && renderSubscriptionTab()}
      {activeTab === 'privacy'       && renderPrivacyTab()}

      {showDeleteModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.88)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div role="dialog" aria-modal="true" aria-label="Delete account" style={{ background: 'var(--surf)', border: '1.5px solid rgba(255,26,60,.4)', borderRadius: 16, padding: 24, width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, color: '#C0392B', letterSpacing: 1.2 }}>&#x26A0; DELETE ACCOUNT</div>
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, color: 'var(--text)', lineHeight: 1.5 }}>
              Deleting your account is <strong>permanent</strong>. It can't be undone, and you'll be signed out on this device.
            </div>
            <ul style={{ fontFamily: "'Inter','DM Sans',system-ui,sans-serif", fontSize: 13, color: 'var(--muted)', paddingLeft: 18, margin: 0, lineHeight: 1.7 }}>
              <li>Your sign-in is removed, so this email can't log in to this account again.</li>
              <li>Your name, email, photo and bio are erased from your profile.</li>
              <li>Your profile stops showing up in search.</li>
              <li>Your saved show transcripts, what you made from them, and your support messages are deleted.</li>
              <li>Records we're required to keep, such as payments and tax records, stay on file without your name.</li>
              <li>If you have a paid subscription, cancel it first in the Subscription tab so you aren't charged again.</li>
            </ul>
            <div>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 6, letterSpacing: 1 }}>TYPE DELETE TO CONFIRM</div>
              <input
                value={deleteConfirm}
                onChange={function(e) { setDeleteConfirm(e.target.value); }}
                placeholder="DELETE"
                style={{ width: '100%', background: 'rgba(255,26,60,.05)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 8, padding: '9px 12px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 12, boxSizing: 'border-box', outline: 'none' }}
              />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={function() { setShowDeleteModal(false); setDeleteConfirm(''); }}
                style={{ flex: 1, background: 'transparent', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 8, padding: '10px 0', color: 'var(--muted)', fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, letterSpacing: 1.2, cursor: 'pointer' }}>
                CANCEL
              </button>
              <button
                onClick={function() { if (deleteConfirm === 'DELETE' && !deleteInFlight) handleDeleteAccount(); }}
                disabled={deleteConfirm !== 'DELETE' || deleteInFlight}
                style={{ flex: 1, background: deleteConfirm === 'DELETE' ? 'rgba(255,26,60,.2)' : 'rgba(255,26,60,.05)', border: '1px solid rgba(255,26,60,.4)', borderRadius: 8, padding: '10px 0', color: deleteConfirm === 'DELETE' ? '#C0392B' : '#6A5A52', fontFamily: "'Bebas Neue',sans-serif", fontSize: 14, letterSpacing: 1.2, cursor: (deleteConfirm === 'DELETE' && !deleteInFlight) ? 'pointer' : 'not-allowed' }}>
                {deleteInFlight ? 'DELETING...' : 'DELETE'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

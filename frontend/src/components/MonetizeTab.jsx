'use strict';
import PaymentModeBanner from './PaymentModeBanner.jsx';
import FanCodesCard from './FanCodesCard.jsx';
import GiftCardsCard from './GiftCardsCard.jsx';
import React, { useState, useEffect, useRef } from 'react';
import PayoutDashboard from './PayoutDashboard.jsx';
import { startSubscribeCheckout } from '../subscribeCheckout.js';

var BG    = 'var(--bg)';
var SURF  = 'var(--surf)';
var CARD  = 'var(--card)';
var CARD2 = 'var(--card2)';
var GOLD  = 'var(--gold)';
var BURG  = '#800020';
var AMBER = '#D97706';
var RED   = '#FF1A3C';
var TEXT  = 'var(--text)';
var MUTED = 'var(--muted)';
var BORDER = 'rgba(var(--gold-rgb),.12)';
var fD   = "'Bebas Neue',sans-serif";
var fU   = "'Barlow Condensed',sans-serif";
var fM   = "'DM Mono',monospace";

var CREATOR_SPLIT = 0.90;
var PLATFORM_FEE = 0.10;

var EARN_STREAMS = [
  { id: 'superchat',    label: 'Super Chat',     icon: '💬', desc: 'Highlighted messages · 6 tiers $1–$50',        color: 'var(--gold-ink)', action: 'SC in Quick Actions' },
  { id: 'subscription', label: 'Subscriptions',  icon: '⭐', desc: 'Monthly recurring · Fan/Supporter/RideOrDie',   color: GOLD,     action: 'Share your sub link' },
  { id: 'card',         label: 'Card Payments',   icon: '💳', desc: 'Every payment by card via Stripe · 90% to you', color: AMBER,    action: 'Connect Stripe in Settings → Payouts' },
  { id: 'tips',         label: 'Tips',            icon: '🎁', desc: 'One-tap micro-payments from viewers',           color: '#6B8F5E', action: 'Visible in Monetize tab' },
  { id: 'ppv',          label: 'Pay-Per-View',    icon: '🎲', desc: 'Charge entry to premium events',               color: BURG,     action: 'Set up in room access controls' },
];

var SAAS_TIERS = [
  { id: 'free',    label: 'FREE',    price: 0,    color: MUTED,  panels: 2,  streams: 1, features: ['2 panels', '1 revenue stream', 'Basic analytics', 'Chat + reactions'] },
  { id: 'creator', label: 'CREATOR', price: 1900, color: AMBER,  panels: 5,  streams: 3, features: ['5 panels', '3 revenue streams', 'Super Chat', 'Polls + VS', 'Download clips'] },
  { id: 'pro',     label: 'PRO',     price: 4900, color: 'var(--gold-ink)',   panels: 10, streams: 5, features: ['10 panels', 'All revenue streams', 'AURA AI', 'PPV rooms', 'SwanyBot', 'Priority support'] },
  { id: 'studio',  label: 'STUDIO',  price: 14900,color: 'var(--gold-ink)',panels: 20, streams: 99, features: ['20 panels', 'White-label', 'Custom AURA', 'Watch Party sync', 'Dedicated support', 'API access'] },
];

var SUB_TIERS = [
  { id: 'fan',         label: 'FAN',         cents: 499,  color: MUTED,  icon: '🥉', perks: ['Fan badge', 'Exclusive emotes', 'Ad-free chat'] },
  { id: 'supporter',   label: 'SUPPORTER',   cents: 999, color: AMBER,  icon: '🥈', perks: ['All Fan', 'Priority Q&A', 'Exclusive streams'] },
  { id: 'ride_or_die', label: 'RIDE OR DIE', cents: 2499, color: 'var(--gold-ink)',   icon: '👑', perks: ['All Supporter', 'Direct DMs', 'Monthly shoutout', 'RoD badge'] },
];

var LEADERBOARD_MOCK = [];

function fmtC(c) { return '$' + (Math.floor(c || 0) / 100).toFixed(2); }

var FLYWHEEL_STEPS = [
  { icon: '🎬', label: 'CREATE',      desc: 'Host live rooms, events, battles' },
  { icon: '👥', label: 'GROW',        desc: 'Viewers join, react, engage' },
  { icon: '💸', label: 'MONETIZE',    desc: 'Super Chat, Subs, Tips, PPV' },
  { icon: '💰', label: 'EARN',        desc: '90% straight to creator' },
  { icon: '⬆',  label: 'UPGRADE',     desc: 'Unlock more tools & panels' },
  { icon: '🔄', label: 'REINVEST',    desc: 'Better streams → more viewers' },
];

export default function MonetizeTab({ addToast, isLive, socket, roomId, username, streamGoal, setStreamGoal, sessionEarningsCents }) {
  // Open on the creator's own money; the explainer is last.
  var [tab,         setTab]       = useState('earn');
  var [showPayout,  setShowPayout] = useState(false);
  var [subTier,     setSubTier]   = useState(null);
  var [tipAmt,      setTipAmt]    = useState(null);
  var [tipMsg,      setTipMsg]    = useState('');
  var [currentPlan, setPlan]      = useState(function() { return localStorage.getItem('sw_saas_tier') || 'free'; });
  var [goalLabel,   setGoalLabel] = useState(streamGoal ? streamGoal.label : '');
  var [goalAmt,     setGoalAmt]   = useState(streamGoal ? String(Math.floor(streamGoal.goalCents / 100)) : '');
  var [projV,       setProjV]     = useState('500');
  var wheelRef = useRef(null);

  var [rewardTiers, setRewardTiers] = useState([]);
  var [myTier, setMyTier] = useState(null);
  var [passStatus,  setPassStatus]  = useState(null);
  var [passBuying,  setPassBuying]  = useState(false);
  var [liveLeaders, setLiveLeaders] = useState(null);

  useEffect(function() {
    if (tab !== 'leaderboard') return;
    var token = '';
    try { token = localStorage.getItem('sw_token') || ''; } catch(e) {}
    if (!token || !roomId) return;
    var mounted = true;
    fetch('/api/leaderboard?roomId=' + encodeURIComponent(roomId), { headers: { 'Authorization': 'Bearer ' + token } })
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(d) {
        if (!mounted || !d || !d.leaderboard) return;
        var badges = ['💎', '👑', '🔥', '⭐', '🎯'];
        var mapped = d.leaderboard.map(function(row, i) {
          return { rank: i + 1, name: row.username || 'Anonymous', cents: row.total_cents || 0, badge: badges[i] || '🎖', streak: 0 };
        });
        if (mapped.length > 0) setLiveLeaders(mapped);
      })
      .catch(function() {});
    return function() { mounted = false; };
  }, [tab, roomId]);

  useEffect(function() {
    if (tab !== 'pass') return;
    var token = localStorage.getItem('sw_token');
    if (!token) return;
    var mounted = true;
    fetch('/api/power-pass/status', { headers: { 'Authorization': 'Bearer ' + token } })
      .then(function(r) { return r.json(); })
      .then(function(d) { if (mounted) setPassStatus(d); })
      .catch(function() {});
    return function() { mounted = false; };
  }, [tab]);

  var buyPass = function() {
    var token = localStorage.getItem('sw_token');
    if (!token) { if (addToast) addToast('Please log in first', 'error'); return; }
    if (passBuying) return;
    setPassBuying(true);
    fetch('/api/power-pass/buy', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d.active) {
          setPassStatus(d);
          if (addToast) addToast('⚡ Power Pass activated! Unlimited Power Plays for 30 days.', 'success');
        } else {
          if (addToast) addToast(d.error || 'Could not buy Power Pass', 'error');
        }
      })
      .catch(function() { if (addToast) addToast('Network error', 'error'); })
      .finally(function() { setPassBuying(false); });
  };

  useEffect(function() {
    if (tab !== 'rewards') return;
    var token = localStorage.getItem('sw_token');
    if (!token) return;
    var mounted = true;
    fetch('/api/rewards/tiers', { headers: { 'Authorization': 'Bearer ' + token } })
      .then(function(r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function(d) { if (mounted && Array.isArray(d)) setRewardTiers(d); })
      .catch(function(e) { if (mounted && addToast) addToast('Could not load reward tiers', 'error'); });
    fetch('/api/rewards/my-tier', { headers: { 'Authorization': 'Bearer ' + token } })
      .then(function(r) { return r.json(); })
      .then(function(d) { if (mounted && d && d.tier) setMyTier(d.tier); })
      .catch(function() {});
    return function() { mounted = false; };
  }, [tab]);

  var selectRewardTier = function(tierId) {
    var token = localStorage.getItem('sw_token');
    if (!token) { if (addToast) addToast('Please log in first', 'error'); return; }
    fetch('/api/rewards/my-tier', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tierId: tierId })
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d && d.tier) {
          setMyTier(d.tier);
          if (addToast) addToast('Reward tier updated!', 'success');
        } else if (addToast) {
          addToast('Could not update tier', 'error');
        }
      })
      .catch(function() { if (addToast) addToast('Network error', 'error'); });
  }

  var sessionCents = Math.floor(sessionEarningsCents || 0);
  var creatorCents = Math.floor(sessionCents * CREATOR_SPLIT);
  var platformCents = sessionCents - creatorCents;

  var sendTip = function() {
    if (!tipAmt || !socket) return;
    var cents = Math.floor(tipAmt * 100);
    socket.emit('super-chat', { roomId: roomId, userId: username, username: username, message: tipMsg || '🎁 Tip!', amountCents: cents });
    setTipAmt(null); setTipMsg('');
    if (addToast) addToast('🎁 Opening payment for your tip…', 'info');
  }

  // Stripe Checkout for this room's host; nothing is "subscribed" until it's paid.
  var sendSub = function(tier) {
    setSubTier(tier.id);
    startSubscribeCheckout({ roomId: roomId, tier: tier.id }).then(function(r) {
      if (r.url) { window.location.href = r.url; return; }
      setSubTier(null);
      if (addToast) addToast(r.error, 'error');
    });
  }

  var setGoal = function() {
    if (!goalAmt || !goalLabel) { if (addToast) addToast('Enter a label and amount', 'error'); return; }
    var cents = Math.floor(parseFloat(goalAmt) * 100);
    if (cents <= 0) return;
    var goal = { label: goalLabel, goalCents: cents };
    localStorage.setItem('sw_stream_goal', JSON.stringify(goal));
    if (setStreamGoal) setStreamGoal(goal);
    if (socket) socket.emit('stream-goal-set', { roomId: roomId, type: 'revenue', label: goalLabel, target: cents });
    if (addToast) addToast('Stream goal set: ' + goalLabel, 'success');
  }

  var projGross = Math.floor(parseInt(projV || '0', 10) * 0.03 * 1000); // 3% convert at $10 avg
  var projCreator = Math.floor(projGross * CREATOR_SPLIT);

  var TABS = [
    { id: 'earn',        label: '💸 EARN' },
    { id: 'subs',        label: '⭐ SUBS' },
    { id: 'tiers',       label: '📈 TIERS' },
    { id: 'rewards', label: '🎁REWARDS' },
    { id: 'leaderboard', label: '🏆 TOP' },
    { id: 'pass',        label: '⚡ PASS' },
    { id: 'flywheel',    label: '🔄 HOW IT WORKS' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: BG }}>
      <style dangerouslySetInnerHTML={{ __html: '@keyframes wheelSpin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}} @keyframes earnPop{0%{transform:scale(.9);opacity:0}100%{transform:scale(1);opacity:1}}' }} />

      {/* Header */}
      <div style={{ padding: '12px 14px 0', flexShrink: 0 }}>
        <div style={{ fontFamily: fD, fontSize: 22, color: 'var(--gold-ink)', letterSpacing: 1.5, marginBottom: 2 }}>💰 MONETIZE</div>
        <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, marginBottom: 10 }}>
          90% creator · 10% platform · {isLive ? '🔴 LIVE · ' : ''}{fmtC(sessionCents)} session
        </div>
        <PaymentModeBanner />
        {/* Tab bar */}
        <div style={{ display: 'flex', gap: 4, overflowX: 'auto', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch', paddingBottom: 8 }}>
          {TABS.map(function(t) {
            var active = tab === t.id;
            return (
              <button key={t.id} onClick={function() { setTab(t.id); }}
                style={{ flexShrink: 0, background: active ? 'rgba(var(--gold-rgb),.14)' : SURF, border: '1px solid ' + (active ? 'rgba(var(--gold-rgb),.5)' : BORDER), borderRadius: 8, padding: '6px 12px', color: active ? GOLD : MUTED, fontFamily: fU, fontWeight: 700, fontSize: 10, cursor: 'pointer', letterSpacing: .5 }}>
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '0 14px 80px', WebkitOverflowScrolling: 'touch' }}>

        {/* ══════════════ FLYWHEEL TAB ══════════════ */}
        {tab === 'flywheel' && (
          <div style={{ paddingTop: 12 }}>
            {/* Flywheel visual */}
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
              <div style={{ fontFamily: fD, fontSize: 28, color: TEXT, letterSpacing: 1.2, marginBottom: 4 }}>THE SAAS FLYWHEEL</div>
              <div style={{ fontFamily: fM, fontSize: 8.5, color: MUTED, lineHeight: 1.6 }}>
                Every tool on SeeWhy LIVE feeds the cycle.<br />Better content → more viewers → more revenue → better tools.
              </div>
            </div>

            {/* Flywheel steps — vertical timeline */}
            <div style={{ position: 'relative', paddingLeft: 24, marginBottom: 24 }}>
              {/* Vertical line */}
              <div style={{ position: 'absolute', left: 19, top: 0, bottom: 0, width: 2, background: 'linear-gradient(to bottom,' + BURG + ',' + GOLD + ',' + BURG + ')' }} />
              {FLYWHEEL_STEPS.map(function(step, i) {
                return (
                  <div key={step.label} style={{ display: 'flex', gap: 14, marginBottom: 18, alignItems: 'flex-start', animation: 'earnPop .3s ease ' + (i * .06) + 's both' }}>
                    <div style={{ width: 36, height: 36, borderRadius: '50%', background: i % 2 === 0 ? 'rgba(128,0,32,.3)' : 'rgba(var(--gold-rgb),.2)', border: '2px solid ' + (i % 2 === 0 ? BURG : GOLD), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0, zIndex: 1 }}>
                      {step.icon}
                    </div>
                    <div style={{ paddingTop: 4 }}>
                      <div style={{ fontFamily: fD, fontSize: 16, color: i % 2 === 0 ? AMBER : GOLD, letterSpacing: 1.2, lineHeight: 1 }}>{step.label}</div>
                      <div style={{ fontFamily: fU, fontSize: 13, color: TEXT, marginTop: 2 }}>{step.desc}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Revenue projection */}
            <div style={{ background: SURF, border: '1px solid ' + BORDER, borderRadius: 12, padding: '14px 16px', marginBottom: 16 }}>
              <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, letterSpacing: 1.5, marginBottom: 10 }}>REVENUE PROJECTION CALCULATOR</div>
              <div style={{ fontFamily: fU, fontSize: 13, color: TEXT, marginBottom: 6 }}>Estimated viewers per stream</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {['100','250','500','1000','2500','5000'].map(function(v) {
                  var active = projV === v;
                  return (
                    <button key={v} onClick={function() { setProjV(v); }}
                      style={{ background: active ? 'rgba(var(--gold-rgb),.16)' : CARD, border: '1px solid ' + (active ? 'rgba(var(--gold-rgb),.5)' : BORDER), borderRadius: 7, padding: '5px 12px', color: active ? GOLD : MUTED, fontFamily: fD, fontSize: 14, cursor: 'pointer' }}>
                      {v}
                    </button>
                  );
                })}
              </div>
              <div style={{ background: CARD, borderRadius: 10, padding: '12px 14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontFamily: fM, fontSize: 8, color: MUTED }}>GROSS REVENUE (3% convert · $10 avg)</span>
                  <span style={{ fontFamily: fD, fontSize: 16, color: TEXT }}>{fmtC(projGross)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontFamily: fM, fontSize: 8, color: 'var(--gold-ink)' }}>YOUR TAKE (90%)</span>
                  <span style={{ fontFamily: fD, fontSize: 16, color: 'var(--gold-ink)' }}>{fmtC(projCreator)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontFamily: fM, fontSize: 8, color: MUTED }}>PLATFORM FEE (10%)</span>
                  <span style={{ fontFamily: fD, fontSize: 14, color: MUTED }}>{fmtC(projGross - projCreator)}</span>
                </div>
              </div>
            </div>

            {/* Session earnings live */}
            {sessionCents > 0 && (
              <div style={{ background: 'rgba(128,0,32,.12)', border: '1px solid rgba(128,0,32,.35)', borderRadius: 12, padding: '14px 16px' }}>
                <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, letterSpacing: 1.5, marginBottom: 8 }}>THIS SESSION</div>
                <div style={{ fontFamily: fD, fontSize: 40, color: 'var(--gold-ink)', letterSpacing: 1, lineHeight: 1 }}>{fmtC(sessionCents)}</div>
                <div style={{ display: 'flex', gap: 16, marginTop: 8 }}>
                  <div><div style={{ fontFamily: fM, fontSize: 7, color: MUTED }}>YOUR SHARE</div><div style={{ fontFamily: fD, fontSize: 18, color: 'var(--gold-ink)' }}>{fmtC(creatorCents)}</div></div>
                  <div><div style={{ fontFamily: fM, fontSize: 7, color: MUTED }}>PLATFORM</div><div style={{ fontFamily: fD, fontSize: 18, color: MUTED }}>{fmtC(platformCents)}</div></div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ══════════════ EARN TAB ══════════════ */}
        {tab === 'earn' && (
          <div style={{ paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontFamily: fD, fontSize: 20, color: TEXT, letterSpacing: 1.2 }}>REVENUE STREAMS</div>
            {EARN_STREAMS.map(function(es) {
              return (
                <div key={es.id} style={{ background: SURF, border: '1px solid ' + BORDER, borderRadius: 12, overflow: 'hidden' }}>
                  <div style={{ height: 3, background: 'linear-gradient(90deg,' + es.color + ',' + 'color-mix(in srgb,' + es.color + ' 53%,transparent))' }} />
                  <div style={{ padding: '12px 14px', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                    <div style={{ width: 42, height: 42, borderRadius: 10, background: 'color-mix(in srgb,' + es.color + ' 13%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + es.color + ' 27%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, flexShrink: 0 }}>{es.icon}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 15, color: TEXT }}>{es.label}</div>
                      <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, marginTop: 2, lineHeight: 1.5 }}>{es.desc}</div>
                      <div style={{ fontFamily: fM, fontSize: 8, color: es.color, marginTop: 4, letterSpacing: .5 }}>→ {es.action}</div>
                    </div>
                  </div>
                </div>
              );
            })}
            <FanCodesCard addToast={addToast} />
            <GiftCardsCard addToast={addToast} />

            {/* Tips widget */}
            <div style={{ background: SURF, border: '1px solid ' + BORDER, borderRadius: 12, padding: '14px 16px', marginTop: 4 }}>
              <div style={{ fontFamily: fM, fontSize: 8, color: 'var(--gold-ink)', letterSpacing: 1.5, marginBottom: 10 }}>SEND TIP · {isLive ? '🔴 LIVE' : 'OFFLINE'}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {[1,2,5,10,20,50].map(function(amt) {
                  var active = tipAmt === amt;
                  return (
                    <button key={amt} onClick={function() { setTipAmt(active ? null : amt); }}
                      style={{ background: active ? 'rgba(217,119,6,.2)' : CARD, border: '1px solid ' + (active ? AMBER : BORDER), borderRadius: 8, padding: '7px 14px', color: active ? AMBER : TEXT, fontFamily: fD, fontSize: 16, cursor: 'pointer' }}>
                      ${amt}
                    </button>
                  );
                })}
              </div>
              <input
                value={tipMsg}
                onChange={function(e) { setTipMsg(e.target.value.slice(0, 100)); }}
                placeholder="Optional message..."
                style={{ width: '100%', boxSizing: 'border-box', background: CARD, border: '1px solid ' + BORDER, borderRadius: 8, padding: '9px 12px', color: TEXT, fontFamily: fU, fontSize: 13, marginBottom: 10, outline: 'none' }}
              />
              <button
                onClick={sendTip}
                disabled={!tipAmt}
                style={{ width: '100%', background: tipAmt ? AMBER : CARD, border: '1px solid ' + (tipAmt ? AMBER : BORDER), borderRadius: 10, padding: '12px', color: tipAmt ? 'var(--bg)' : MUTED, fontFamily: fD, fontSize: 17, cursor: tipAmt ? 'pointer' : 'default', letterSpacing: 1.2 }}>
                {tipAmt ? 'SEND $' + tipAmt + ' TIP' : 'SELECT AN AMOUNT'}
              </button>
            </div>

            {/* Stream goal setter */}
            {isLive && (
              <div style={{ background: SURF, border: '1px solid ' + BORDER, borderRadius: 12, padding: '14px 16px' }}>
                <div style={{ fontFamily: fM, fontSize: 8, color: 'var(--gold-ink)', letterSpacing: 1.5, marginBottom: 10 }}>SET STREAM GOAL</div>
                <input value={goalLabel} onChange={function(e) { setGoalLabel(e.target.value); }} placeholder="Goal label (e.g. New Studio Setup)" style={{ width: '100%', boxSizing: 'border-box', background: CARD, border: '1px solid ' + BORDER, borderRadius: 8, padding: '9px 12px', color: TEXT, fontFamily: fU, fontSize: 13, marginBottom: 8, outline: 'none' }} />
                <input value={goalAmt} onChange={function(e) { setGoalAmt(e.target.value); }} placeholder="Target amount in $ (e.g. 100)" type="number" style={{ width: '100%', boxSizing: 'border-box', background: CARD, border: '1px solid ' + BORDER, borderRadius: 8, padding: '9px 12px', color: TEXT, fontFamily: fU, fontSize: 13, marginBottom: 10, outline: 'none' }} />
                <button onClick={setGoal} style={{ width: '100%', background: BURG, border: 'none', borderRadius: 10, padding: '12px', color: '#F3D27A', fontFamily: fD, fontSize: 17, cursor: 'pointer', letterSpacing: 1.2 }}>SET GOAL</button>
              </div>
            )}

            {/* Payout history toggle */}
            <button onClick={function() { setShowPayout(function(v) { return !v; }); }}
              style={{ width: '100%', background: showPayout ? 'rgba(var(--gold-rgb),.14)' : SURF, border: '1px solid ' + (showPayout ? 'rgba(var(--gold-rgb),.5)' : BORDER), borderRadius: 12, padding: '12px', color: showPayout ? GOLD : MUTED, fontFamily: fD, fontSize: 14, letterSpacing: 1.2, cursor: 'pointer' }}>
              {showPayout ? '▲ HIDE PAYOUT HISTORY' : '▼ PAYOUT HISTORY'}
            </button>
            {showPayout && (
              <PayoutDashboard addToast={addToast} roomId={roomId} />
            )}
          </div>
        )}

        {/* ══════════════ SUBS TAB ══════════════ */}
        {tab === 'subs' && (
          <div style={{ paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontFamily: fD, fontSize: 20, color: TEXT, letterSpacing: 1.2 }}>VIEWER SUBSCRIPTIONS</div>
            <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, lineHeight: 1.6, marginBottom: 4 }}>
              Subscribe to your favorite creator for exclusive perks.<br />
              Creator receives 90% · Platform 10%
            </div>
            {SUB_TIERS.map(function(tier) {
              var active = subTier === tier.id;
              return (
                <div key={tier.id} style={{ background: SURF, border: '1.5px solid ' + (active ? tier.color : BORDER), borderRadius: 14, overflow: 'hidden', transition: 'border .2s' }}>
                  <div style={{ height: 3, background: 'linear-gradient(90deg,' + tier.color + ',transparent)' }} />
                  <div style={{ padding: '14px 16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 28 }}>{tier.icon}</span>
                        <div>
                          <div style={{ fontFamily: fD, fontSize: 18, color: tier.color, letterSpacing: 1.2 }}>{tier.label}</div>
                          <div style={{ fontFamily: fD, fontSize: 22, color: TEXT, lineHeight: 1 }}>{fmtC(tier.cents)}<span style={{ fontFamily: fM, fontSize: 8, color: MUTED }}>/mo</span></div>
                        </div>
                      </div>
                      <button
                        onClick={function() { sendSub(tier); }}
                        style={{ background: active ? 'color-mix(in srgb,' + tier.color + ' 19%,transparent)' : CARD2, border: '1.5px solid ' + tier.color, borderRadius: 10, padding: '8px 16px', color: tier.color, fontFamily: fD, fontSize: 14, cursor: 'pointer', letterSpacing: 1 }}>
                        {active ? 'OPENING…' : 'SUBSCRIBE'}
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {tier.perks.map(function(perk) {
                        return (
                          <div key={perk} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div style={{ width: 5, height: 5, borderRadius: '50%', background: tier.color, flexShrink: 0 }} />
                            <span style={{ fontFamily: fU, fontSize: 13, color: TEXT }}>{perk}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ══════════════ TIERS TAB ══════════════ */}
        {tab === 'tiers' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontFamily: fD, fontSize: 20, color: TEXT, letterSpacing: 1.2, marginBottom: 4 }}>CREATOR PLAN TIERS</div>
            <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, marginBottom: 8 }}>Platform fee decreases as you upgrade. Billed monthly.</div>
            {SAAS_TIERS.map(function(plan) {
              var isCurrent = currentPlan === plan.id;
              var PLAN_FEE = { free: '10%', creator: '8%', pro: '6%', studio: '5%' };
              var PLAN_FEATURES = {
                free:    ['2 panels', '1 stream dest', 'Chat + reactions', 'Basic analytics'],
                creator: ['5 panels', '3 stream dests', 'Super Chat', 'Clip engine', 'PK Battle', 'Subscriptions'],
                pro:     ['10 panels', '7 stream dests', 'PPV rooms', 'Full analytics', 'AURA AI', 'SwanyBot'],
                studio:  ['20 panels', 'Unlimited dests', 'White-label', 'API access', 'Dedicated support', 'Custom AURA'],
              };
              var feats = PLAN_FEATURES[plan.id] || [];
              return (
                <div key={plan.id} style={{ background: isCurrent ? 'rgba(var(--gold-rgb),.08)' : SURF, border: '1.5px solid ' + (isCurrent ? plan.color : BORDER), borderRadius: 12, padding: '14px 16px', position: 'relative' }}>
                  {isCurrent && (
                    <div style={{ position: 'absolute', top: -10, right: 14, background: plan.color, borderRadius: 4, padding: '2px 10px', fontFamily: fM, fontSize: 7, color: 'var(--bg)', letterSpacing: 1.5, fontWeight: 700 }}>CURRENT PLAN</div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <div style={{ fontFamily: fD, fontSize: 18, color: plan.color, letterSpacing: 1.2 }}>{plan.label}</div>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                      <div style={{ fontFamily: fM, fontSize: 8, color: '#4CAF50' }}>{PLAN_FEE[plan.id]} fee</div>
                      <div style={{ fontFamily: fD, fontSize: 16, color: plan.color }}>{plan.price === 0 ? 'FREE' : '$' + Math.floor(plan.price / 100) + '/mo'}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
                    {feats.map(function(f) {
                      return <span key={f} style={{ background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.15)', borderRadius: 4, padding: '2px 7px', fontFamily: fU, fontSize: 10, color: MUTED }}>{f}</span>;
                    })}
                  </div>
                  <button
                    onClick={function() {
                      if (!isCurrent) {
                        if (addToast) addToast('Contact support to upgrade your plan', 'info');
                      }
                    }}
                    style={{ width: '100%', padding: '9px', background: isCurrent ? 'rgba(var(--gold-rgb),.1)' : 'linear-gradient(135deg,#800020,#C01838)', border: '1px solid ' + (isCurrent ? 'rgba(var(--gold-rgb),.3)' : 'transparent'), borderRadius: 8, color: isCurrent ? plan.color : 'var(--gold)', fontFamily: fD, fontSize: 13, letterSpacing: 1.2, cursor: isCurrent ? 'default' : 'pointer' }}>
                    {isCurrent ? '✓ CURRENT PLAN' : 'UPGRADE TO ' + plan.label}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* ════════════════ REWARDS TAB ════════════════ */}
        {tab === 'rewards' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontFamily: fD, fontSize: 20, color: TEXT, letterSpacing: 1.2, marginBottom: 4 }}>REWARDS TIER</div>
            <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, marginBottom: 8 }}>Pick your loyalty tier for perks and badges.</div>
            {rewardTiers.map(function(rt) {
              var isCurrent = myTier && myTier.tierId === rt.tierId;
              return (
                <div key={rt.tierId} style={{ background: isCurrent ? 'rgba(var(--gold-rgb),.08)' : SURF, border: '1.5px solid ' + (isCurrent ? GOLD : BORDER), borderRadius: 12, padding: '14px 16px', position: 'relative' }}>
                  {isCurrent && (
                    <div style={{ position: 'absolute', top: -10, right: 14, background: GOLD, borderRadius: 4, padding: '2px 10px', fontFamily: fM, fontSize: 7, color: 'var(--on-gold)', letterSpacing: 1.5, fontWeight: 700 }}>CURRENT TIER</div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <div style={{ fontFamily: fD, fontSize: 18, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>{rt.name}</div>
                    <div style={{ fontFamily: fD, fontSize: 16, color: 'var(--gold-ink)' }}>{rt.price === 0 ? 'FREE' : '$' + Math.floor(rt.price / 100)}</div>
                  </div>
                  <button
                    onClick={function() { selectRewardTier(rt.tierId); }}
                    disabled={isCurrent}
                    style={{ width: '100%', padding: '9px', background: isCurrent ? 'rgba(var(--gold-rgb),.1)' : 'linear-gradient(135deg,#800020,#C01838)', border: '1px solid ' + (isCurrent ? 'rgba(var(--gold-rgb),.3)' : 'transparent'), borderRadius: 8, color: isCurrent ? GOLD : 'var(--gold)', fontFamily: fD, fontSize: 13, letterSpacing: 1.2, cursor: isCurrent ? 'default' : 'pointer' }}
                  >
                    {isCurrent ? '✓ CURRENT TIER' : 'SELECT ' + rt.name}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* ══════════════ LEADERBOARD TAB ══════════════ */}
        {tab === 'pass' && (
          <div style={{ paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div style={{ fontFamily: fD, fontSize: 22, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>⚡ POWER PASS</div>
              <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, marginTop: 3, lineHeight: 1.6 }}>
                Unlimited Power Plays for 30 days · 500 Fuel · one-time charge
              </div>
            </div>

            {/* Status card */}
            {passStatus && passStatus.active ? (
              <div style={{ background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.35)', borderRadius: 14, padding: '18px 16px', textAlign: 'center' }}>
                <div style={{ fontFamily: fD, fontSize: 30, color: 'var(--gold-ink)', letterSpacing: 1.2, marginBottom: 4 }}>✓ ACTIVE</div>
                <div style={{ fontFamily: fM, fontSize: 9, color: MUTED }}>
                  Expires {new Date(passStatus.expires_at * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </div>
                <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, marginTop: 6 }}>
                  You have unlimited Power Plays on any stream until then.
                </div>
              </div>
            ) : (
              <div style={{ background: SURF, border: '1px solid ' + BORDER, borderRadius: 14, padding: '18px 16px' }}>
                <div style={{ fontFamily: fD, fontSize: 18, color: TEXT, letterSpacing: 1, marginBottom: 10 }}>WHAT YOU GET</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                  {[
                    ['⚡', 'Unlimited Power Plays', 'Spotlight, Storm, Freeze, Hype — all of them'],
                    ['🎯', 'Target any panel guest', 'Send effects to specific guests in real time'],
                    ['🔄', 'No per-play Fuel cost', 'Normal plays cost 50 Fuel each — Pass removes that'],
                    ['⏳', '30-day access', 'Rolls from purchase date, not calendar month'],
                  ].map(function(row) {
                    return (
                      <div key={row[0]} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                        <span style={{ fontSize: 16, flexShrink: 0 }}>{row[0]}</span>
                        <div>
                          <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 13, color: TEXT }}>{row[1]}</div>
                          <div style={{ fontFamily: fM, fontSize: 7.5, color: MUTED }}>{row[2]}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <button
                  onClick={buyPass}
                  disabled={passBuying}
                  style={{ width: '100%', padding: '12px', background: passBuying ? 'rgba(var(--gold-rgb),.08)' : 'rgba(var(--gold-rgb),.15)', border: '1px solid rgba(var(--gold-rgb),' + (passBuying ? '.2' : '.5') + ')', borderRadius: 10, color: 'var(--gold-ink)', fontFamily: fD, fontSize: 16, letterSpacing: 1.2, cursor: passBuying ? 'not-allowed' : 'pointer', opacity: passBuying ? 0.6 : 1 }}>
                  {passBuying ? 'PROCESSING…' : 'BUY POWER PASS · 500 FUEL'}
                </button>
                <div style={{ fontFamily: fM, fontSize: 7, color: MUTED, textAlign: 'center', marginTop: 8 }}>
                  500 Fuel deducted from your balance · requires active Fuel balance
                </div>
              </div>
            )}

            {/* Info card */}
            <div style={{ background: CARD, borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontFamily: fM, fontSize: 7.5, color: MUTED, lineHeight: 1.7 }}>
                💡 Power Plays without a Pass cost 50 Fuel each.<br />
                A Power Pass pays for itself after just 10 plays.<br />
                Fuel is earned by watching, gifting, and daily check-ins.
              </div>
            </div>
          </div>
        )}

        {tab === 'leaderboard' && (
          <div style={{ paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontFamily: fD, fontSize: 20, color: TEXT, letterSpacing: 1.2 }}>TOP SUPPORTERS</div>
            <div style={{ fontFamily: fM, fontSize: 8, color: MUTED, marginBottom: 4 }}>Live session leaderboard · resets each stream</div>
            {(liveLeaders || LEADERBOARD_MOCK).length === 0 && (
              <div style={{ color: MUTED, fontSize: 11, fontStyle: 'italic', textAlign: 'center', padding: '16px 0' }}>No supporters yet — be the first to tip!</div>
            )}
            {(liveLeaders || LEADERBOARD_MOCK).map(function(e, i) {
              var isTop = i < 3;
              var rankColors = ['var(--gold)', '#C0C0C0', '#cd7f32'];
              var rc = rankColors[i] || MUTED;
              return (
                <div key={e.name} style={{ background: SURF, border: '1px solid ' + (isTop ? 'color-mix(in srgb,' + rc + ' 27%,transparent)' : BORDER), borderRadius: 12, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 34, height: 34, borderRadius: '50%', background: isTop ? 'color-mix(in srgb,' + rc + ' 13%,transparent)' : CARD, border: '2px solid ' + (isTop ? rc : BORDER), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <span style={{ fontFamily: fD, fontSize: 16, color: isTop ? rc : MUTED }}>{e.rank}</span>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: fU, fontWeight: 700, fontSize: 15, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.name}</div>
                    <div style={{ fontFamily: fM, fontSize: 7.5, color: MUTED }}>{e.badge} · {e.streak} day streak</div>
                  </div>
                  <div style={{ fontFamily: fD, fontSize: 18, color: isTop ? rc : TEXT, flexShrink: 0 }}>{fmtC(e.cents)}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

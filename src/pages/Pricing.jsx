import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG     = '#080B18';
var GOLD   = '#C9A84C';
var CREAM  = '#F0E8D4';
var RED    = '#FF1A3C';
var GREEN  = '#6DBF7E';
var MUTED  = 'rgba(240,232,212,0.45)';
var BORDER = 'rgba(201,168,76,0.18)';
var T      = { fontFamily: 'Barlow Condensed, sans-serif' };
var MONO   = { fontFamily: 'DM Mono, monospace' };

var PLANS = [
  {
    id: 'starter',
    name: 'Starter',
    price: 29,
    period: '/mo',
    tagline: 'Perfect for solo creators',
    color: GREEN,
    features: [
      'Panel discussions (up to 6 guests)',
      'Live streaming via browser or OBS',
      'Chat, reactions & super chats',
      'Viewer analytics & replay',
      'Subscriber tiers & 90/10 revenue split',
      'Your own subdomain (you.seewhylive.online)',
    ],
    locked: ['PK Battle Arena', 'Watch Parties', 'Custom domain', 'White-label branding'],
    popular: false,
  },
  {
    id: 'pro',
    name: 'Creator Pro',
    price: 79,
    period: '/mo',
    tagline: 'Full toolkit for serious streamers',
    color: GOLD,
    features: [
      'Everything in Starter',
      'PK Battle Arena',
      'Watch Parties (up to 20 guests)',
      'AI-generated backgrounds & captions',
      'Scene builder + lower thirds',
      'Background music & sound pad',
      'Multi-platform RTMP simulcast',
      'Clip exports & VOD library',
      'Leaderboards, polls & loyalty rewards',
    ],
    locked: ['Custom domain', 'White-label branding'],
    popular: true,
  },
  {
    id: 'enterprise',
    name: 'Agency / White-Label',
    price: 249,
    period: '/mo',
    tagline: 'Your brand, your platform',
    color: '#C0392B',
    features: [
      'Everything in Creator Pro',
      'Custom domain (stream.yourbrand.com)',
      'Full white-label branding (logo, colors, name)',
      'Multi-creator team management',
      'Agency dashboard — manage all clients',
      'PDF / CSV sponsor media kits',
      'Priority support + onboarding call',
      'SLA uptime guarantee',
    ],
    locked: [],
    popular: false,
  },
];

var TESTIMONIALS = [
  {
    name: 'Pastor Darnell Williams',
    org: 'Grace Covenant Church, Atlanta',
    avatar: 'DW',
    color: '#5C6BC0',
    text: 'We moved our Sunday broadcast from YouTube to SeeWhy LIVE. Watch time is up 40%, and the super-chat tithes are running every service. White-label means it says "Grace TV" everywhere.',
  },
  {
    name: 'Keisha Monrow',
    org: 'BroadcastHer Agency',
    avatar: 'KM',
    color: '#C9A84C',
    text: 'I manage 14 creators. The agency dashboard is exactly what I needed — one place to see everyone\'s numbers. My clients pay me and I pass through the platform fee. Clean.',
  },
  {
    name: 'Marcus "Streakz" Coleman',
    org: 'Independent Creator · 48K followers',
    avatar: 'MC',
    color: '#6DBF7E',
    text: 'Switched from Kick. The PK Battle arena changed my income. I ran 6 battles last month and cleared $3,400. The 90/10 split actually works — I checked the receipts.',
  },
  {
    name: 'Elder Renee Faucett',
    org: 'Kingdom Harvest Ministries, Houston',
    avatar: 'RF',
    color: '#FF7043',
    text: 'Our congregation is spread across 4 states. SeeWhy LIVE gives us panels, real-time prayer chat, and a replay library — all under our own brand. Seminary recommended us.',
  },
];

function Check() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ flexShrink: 0 }}>
      <circle cx="7" cy="7" r="6.5" stroke={GREEN} strokeOpacity="0.4" />
      <path d="M4 7l2 2 4-4" stroke={GREEN} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Lock() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0, opacity: 0.35 }}>
      <rect x="2" y="5" width="8" height="6" rx="1" stroke={MUTED} strokeWidth="1.2" />
      <path d="M4 5V3.5a2 2 0 014 0V5" stroke={MUTED} strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

// Mini sparkline SVG
function Sparkline(props) {
  var values = props.values || [2, 5, 3, 8, 6, 9, 7, 11, 10, 14];
  var color = props.color || GOLD;
  var w = 80;
  var h = 28;
  var max = Math.max.apply(null, values);
  var min = Math.min.apply(null, values);
  var range = max - min || 1;
  var pts = values.map(function(v, i) {
    var x = (i / (values.length - 1)) * w;
    var y = h - ((v - min) / range) * (h - 4) - 2;
    return x + ',' + y;
  });
  return (
    <svg width={w} height={h} style={{ overflow: 'visible' }}>
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1].split(',')[0]} cy={pts[pts.length - 1].split(',')[1]} r="2.5" fill={color} />
    </svg>
  );
}

// Animated KPI demo card
function DemoKPICard(props) {
  var label = props.label;
  var value = props.value;
  var delta = props.delta;
  var color = props.color || GOLD;
  var sparkValues = props.sparkValues;
  return (
    <div style={{
      background: 'rgba(255,255,255,0.04)',
      border: '1px solid rgba(201,168,76,0.18)',
      borderRadius: 14,
      padding: '16px 20px',
      minWidth: 160,
      display: 'flex',
      flexDirection: 'column',
      gap: 6,
    }}>
      <p style={{ margin: 0, fontSize: 10, fontWeight: 900, letterSpacing: '0.14em', textTransform: 'uppercase', color: MUTED, ...T }}>{label}</p>
      <p style={{ margin: 0, fontSize: 28, fontWeight: 900, color: color, lineHeight: 1, ...MONO }}>{value}</p>
      {delta && <p style={{ margin: 0, fontSize: 10, color: GREEN, ...T }}>▲ {delta} vs last week</p>}
      <Sparkline values={sparkValues} color={color} />
    </div>
  );
}

// Watch-hours calculator
function WatchHoursCalculator() {
  var [streams, setStreams] = useState(4);
  var [avgViewers, setAvgViewers] = useState(85);
  var [avgDurationMin, setAvgDurationMin] = useState(60);

  var watchHours = Math.floor((streams * avgViewers * avgDurationMin) / 60);
  var estEarnings = Math.floor(watchHours * 0.42);

  return (
    <div style={{ background: 'rgba(201,168,76,0.05)', border: '1px solid ' + BORDER, borderRadius: 20, padding: '28px 32px', maxWidth: 540, margin: '0 auto' }}>
      <p style={{ margin: '0 0 20px', fontSize: 16, fontWeight: 900, color: CREAM, textAlign: 'center', ...T }}>Compare with your current numbers</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {[
          { label: 'Streams per week', value: streams, min: 1, max: 20, setter: setStreams },
          { label: 'Avg concurrent viewers', value: avgViewers, min: 5, max: 2000, setter: setAvgViewers },
          { label: 'Avg stream duration (min)', value: avgDurationMin, min: 15, max: 480, setter: setAvgDurationMin },
        ].map(function(row) {
          return (
            <div key={row.label}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 12, color: MUTED, ...T }}>{row.label}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: CREAM, ...MONO }}>{row.value.toLocaleString()}</span>
              </div>
              <input
                type="range"
                min={row.min}
                max={row.max}
                value={row.value}
                onChange={function(e) { row.setter(parseInt(e.target.value, 10)); }}
                style={{ width: '100%', accentColor: GOLD, cursor: 'pointer' }}
              />
            </div>
          );
        })}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 24 }}>
        <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 12, padding: '14px 16px', textAlign: 'center' }}>
          <p style={{ margin: '0 0 4px', fontSize: 10, fontWeight: 900, letterSpacing: '0.14em', textTransform: 'uppercase', color: MUTED, ...T }}>Watch Hours / Week</p>
          <p style={{ margin: 0, fontSize: 28, fontWeight: 900, color: GOLD, ...MONO }}>{watchHours.toLocaleString()}</p>
        </div>
        <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 12, padding: '14px 16px', textAlign: 'center' }}>
          <p style={{ margin: '0 0 4px', fontSize: 10, fontWeight: 900, letterSpacing: '0.14em', textTransform: 'uppercase', color: MUTED, ...T }}>Est. Weekly Revenue</p>
          <p style={{ margin: 0, fontSize: 28, fontWeight: 900, color: GREEN, ...MONO }}>${estEarnings}</p>
        </div>
      </div>
      <p style={{ margin: '12px 0 0', fontSize: 10, color: MUTED, textAlign: 'center', ...T }}>Estimates based on median super-chat + subscription conversion rates across SeeWhy LIVE creators.</p>
    </div>
  );
}

var SHIMMER_CSS = '@keyframes sw-shimmer { 0%{background-position:200% center} 100%{background-position:-200% center} }';

function PlanCard(props) {
  var plan = props.plan;
  var annual = props.annual;
  var currentPlan = props.currentPlan;
  var [loading, setLoading] = useState(false);
  var [confirming, setConfirming] = useState(false);
  var [subInput, setSubInput] = useState('');
  var [emailInput, setEmailInput] = useState('');
  var [step, setStep] = useState('cta');
  var [priceHover, setPriceHover] = useState(false);

  var isCurrent = currentPlan && currentPlan === plan.id;
  var annualPrice = Math.floor(plan.price * 10);
  var monthlyCost = plan.price * 12;
  var annualSaving = monthlyCost - annualPrice;
  var displayPrice = annual ? annualPrice : plan.price;
  var suffix = annual ? '/yr' : '/mo';

  function handleStart() {
    if (isCurrent) return;
    setStep('form');
  }

  function handleCheckout() {
    if (!subInput.trim() || !emailInput.trim()) return;
    setLoading(true);
    fetch(API_BASE + '/tenant-signup/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        planTier: plan.id,
        desiredSubdomain: subInput.trim().toLowerCase(),
        email: emailInput.trim(),
        annual: annual,
      }),
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        setLoading(false);
        if (d.checkoutUrl) {
          setConfirming(true);
          window.location.href = d.checkoutUrl;
        } else {
          alert(d.error || 'Something went wrong. Please try again.');
        }
      })
      .catch(function() {
        setLoading(false);
        alert('Network error. Please try again.');
      });
  }

  return (
    <div style={{
      flex: 1,
      minWidth: 260,
      maxWidth: 360,
      borderRadius: 20,
      border: isCurrent ? '2px solid ' + GREEN : plan.popular ? '2px solid ' + plan.color : '1px solid ' + BORDER,
      background: isCurrent ? 'rgba(109,191,126,0.06)' : plan.popular ? 'rgba(201,168,76,0.05)' : 'rgba(255,255,255,0.025)',
      display: 'flex',
      flexDirection: 'column',
      position: 'relative',
      overflow: 'hidden',
    }}>
      <style>{SHIMMER_CSS}</style>
      {/* Current plan ribbon with shimmer */}
      {isCurrent ? (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0,
          padding: '4px 0', textAlign: 'center',
          fontSize: 10, fontWeight: 900, color: BG,
          letterSpacing: '0.12em', textTransform: 'uppercase', ...T,
          background: 'linear-gradient(90deg,' + GREEN + ' 0%,#a8e6b8 40%,' + GREEN + ' 60%,' + GREEN + ' 100%)',
          backgroundSize: '200% auto',
          animation: 'sw-shimmer 2.4s linear infinite',
        }}>
          Your Current Plan
        </div>
      ) : plan.popular ? (
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, background: plan.color, padding: '4px 0', textAlign: 'center', fontSize: 10, fontWeight: 900, color: BG, letterSpacing: '0.12em', textTransform: 'uppercase', ...T }}>
          Most Popular
        </div>
      ) : null}

      <div style={{ padding: (isCurrent || plan.popular) ? '32px 24px 20px' : '24px 24px 20px' }}>
        <p style={{ margin: 0, fontSize: 11, fontWeight: 900, letterSpacing: '0.14em', textTransform: 'uppercase', color: plan.color, ...T }}>{plan.name}</p>
        <p style={{ margin: '4px 0 0', fontSize: 12, color: MUTED, ...T }}>{plan.tagline}</p>
        {/* Price with compare-cycles hover card */}
        <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'baseline', gap: 4, margin: '14px 0 0', cursor: 'default' }}
          onMouseEnter={function() { setPriceHover(true); }}
          onMouseLeave={function() { setPriceHover(false); }}>
          <span style={{ fontSize: 42, fontWeight: 900, color: CREAM, lineHeight: 1, ...MONO }}>${displayPrice}</span>
          <span style={{ fontSize: 13, color: MUTED, ...T }}>{suffix}</span>
          {priceHover && (
            <div style={{
              position: 'absolute', top: '100%', left: 0, zIndex: 50, marginTop: 8,
              background: '#16192e', border: '1px solid ' + BORDER, borderRadius: 12,
              padding: '12px 16px', minWidth: 200, boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
            }}>
              <p style={{ margin: '0 0 8px', fontSize: 10, fontWeight: 900, letterSpacing: '0.12em', textTransform: 'uppercase', color: MUTED, ...T }}>Compare Cycles</p>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 11, color: MUTED, ...T }}>Monthly</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: CREAM, ...MONO }}>${plan.price}/mo · ${monthlyCost}/yr</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 11, color: MUTED, ...T }}>Annual</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: GOLD, ...MONO }}>${annualPrice}/yr · save ${annualSaving}</span>
              </div>
              <div style={{ height: 1, background: BORDER, marginBottom: 8 }} />
              <p style={{ margin: 0, fontSize: 10, color: GREEN, fontWeight: 700, ...T }}>Annual saves you ${annualSaving} per year — 2 months free.</p>
            </div>
          )}
        </div>
        {annual && (
          <p style={{ margin: '4px 0 0', fontSize: 10, color: MUTED, ...T }}>
            (${plan.price}<span style={{ color: MUTED }}>/mo billed annually</span>)
          </p>
        )}
      </div>

      <div style={{ padding: '0 24px 20px', flex: 1 }}>
        <div style={{ height: 1, background: BORDER, marginBottom: 16 }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {plan.features.map(function(f) {
            return (
              <div key={f} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <div style={{ marginTop: 2 }}><Check /></div>
                <span style={{ fontSize: 12, color: CREAM, lineHeight: 1.4, ...T }}>{f}</span>
              </div>
            );
          })}
          {plan.locked.map(function(f) {
            return (
              <div key={f} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <div style={{ marginTop: 2 }}><Lock /></div>
                <span style={{ fontSize: 12, color: MUTED, lineHeight: 1.4, textDecoration: 'line-through', ...T }}>{f}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ padding: '0 24px 24px' }}>
        {confirming ? (
          <div style={{ padding: '12px', borderRadius: 10, background: 'rgba(201,168,76,0.08)', border: '1px solid ' + BORDER, textAlign: 'center' }}>
            <div style={{ fontSize: 18, marginBottom: 6 }}>⏳</div>
            <p style={{ margin: 0, fontSize: 11, color: GOLD, fontWeight: 700, ...T }}>Payment confirming…</p>
            <p style={{ margin: '4px 0 0', fontSize: 10, color: MUTED, ...T }}>You'll be redirected once verified.</p>
          </div>
        ) : isCurrent ? (
          <div style={{ padding: '12px 0', textAlign: 'center', fontSize: 11, color: GREEN, fontWeight: 700, ...T }}>
            ✓ Active
          </div>
        ) : step === 'cta' ? (
          <button onClick={handleStart} style={{
            width: '100%',
            padding: '13px 0',
            borderRadius: 10,
            border: 'none',
            background: plan.popular ? plan.color : 'rgba(255,255,255,0.08)',
            color: plan.popular ? BG : CREAM,
            fontWeight: 900,
            fontSize: 13,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            cursor: 'pointer',
            ...T,
          }}>
            Get Started
          </button>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {/* Show both prices in checkout */}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid ' + BORDER }}>
              <span style={{ fontSize: 11, color: MUTED, ...T }}>Monthly: <strong style={{ color: CREAM }}>${plan.price}/mo</strong></span>
              <span style={{ fontSize: 11, color: GREEN, ...T }}>Annual: <strong>${Math.floor(plan.price * 10)}/yr</strong></span>
            </div>
            <input
              type="text"
              placeholder="yourname (subdomain)"
              value={subInput}
              onChange={function(e) { setSubInput(e.target.value.replace(/[^a-z0-9-]/g, '')); }}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid ' + BORDER, background: 'rgba(255,255,255,0.05)', color: CREAM, fontSize: 12, outline: 'none', boxSizing: 'border-box', ...T }}
            />
            <input
              type="email"
              placeholder="your@email.com"
              value={emailInput}
              onChange={function(e) { setEmailInput(e.target.value); }}
              style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid ' + BORDER, background: 'rgba(255,255,255,0.05)', color: CREAM, fontSize: 12, outline: 'none', boxSizing: 'border-box', ...T }}
            />
            <p style={{ margin: 0, fontSize: 10, color: MUTED, ...T }}>
              Your stream will live at <span style={{ color: GOLD }}>{subInput || 'yourname'}.seewhylive.online</span>
            </p>
            <button
              onClick={handleCheckout}
              disabled={loading || !subInput.trim() || !emailInput.trim()}
              style={{
                width: '100%',
                padding: '12px 0',
                borderRadius: 10,
                border: 'none',
                background: (loading || !subInput.trim() || !emailInput.trim()) ? 'rgba(255,255,255,0.1)' : plan.color,
                color: plan.popular ? BG : CREAM,
                fontWeight: 900,
                fontSize: 13,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                cursor: (loading || !subInput.trim() || !emailInput.trim()) ? 'not-allowed' : 'pointer',
                ...T,
              }}
            >
              {loading ? 'Redirecting…' : (annual ? 'Start Annual Plan' : 'Continue to Checkout')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Pricing() {
  var [annual, setAnnual] = useState(false);

  // Detect Stripe redirect back — show confirming state if ?session_id= present
  var [paymentConfirming, setPaymentConfirming] = useState(function() {
    return /[?&]session_id=/.test(window.location.search);
  });

  // Fetch current plan if logged in
  var { data: tenantData } = useQuery({
    queryKey: ['pricing-tenant-me'],
    queryFn: function() {
      var token = getToken();
      if (!token) return null;
      return fetch(API_BASE + '/tenant/me', { headers: { 'Authorization': 'Bearer ' + token } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    staleTime: 60000,
  });

  var currentPlan = tenantData && tenantData.plan_tier;

  // Only offer yearly billing for plans that have a yearly Stripe price, so the
  // price shown is the price charged.
  var { data: billingData } = useQuery({
    queryKey: ['pricing-billing-options'],
    queryFn: function() {
      return fetch(API_BASE + '/tenant-signup/plans').then(function(r) { return r.ok ? r.json() : null; });
    },
    staleTime: 300000,
  });
  var billingPlans = (billingData && billingData.plans) || {};
  var annualOffered = Object.keys(billingPlans).some(function(k) { return billingPlans[k].annual; });
  var showAnnual = annual && annualOffered;

  return (
    <div style={{ minHeight: '100vh', background: BG, padding: '0 0 80px' }}>
      {/* Payment confirming banner */}
      {paymentConfirming && (
        <div style={{ background: 'rgba(201,168,76,0.12)', borderBottom: '1px solid ' + BORDER, padding: '12px 24px', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <div style={{ width: 10, height: 10, borderRadius: '50%', background: GOLD, animation: 'pulse 1s infinite' }} />
          <span style={{ fontSize: 12, fontWeight: 700, color: GOLD, ...T }}>Payment processing — your workspace will activate within a minute.</span>
          <button onClick={function() { setPaymentConfirming(false); }} style={{ background: 'none', border: 'none', color: MUTED, fontSize: 14, cursor: 'pointer' }}>×</button>
        </div>
      )}

      {/* Header */}
      <div style={{ padding: '56px 24px 0', textAlign: 'center', maxWidth: 760, margin: '0 auto' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 12px', borderRadius: 99, border: '1px solid ' + BORDER, marginBottom: 20 }}>
          <div style={{ width: 7, height: 7, borderRadius: '50%', background: RED, boxShadow: '0 0 6px ' + RED }} />
          <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: '0.14em', textTransform: 'uppercase', color: GOLD, ...T }}>SeeWhy LIVE</span>
        </div>
        <h1 style={{ margin: '0 0 12px', fontSize: 'clamp(28px, 5vw, 48px)', fontWeight: 900, color: CREAM, lineHeight: 1.1, ...T }}>
          Your Broadcast Empire.<br />
          <span style={{ color: GOLD }}>Starting at $29/mo.</span>
        </h1>
        <p style={{ margin: '0 auto 32px', maxWidth: 540, fontSize: 15, color: MUTED, lineHeight: 1.6, ...T }}>
          Stream live, build your audience, and earn — all from one platform. White-label it and sell it as your own.
        </p>

        {/* Annual toggle */}
        {annualOffered && <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, padding: '6px 14px', borderRadius: 99, border: '1px solid ' + BORDER, background: 'rgba(255,255,255,0.03)' }}>
          <span style={{ fontSize: 11, color: annual ? MUTED : CREAM, fontWeight: annual ? 400 : 700, ...T }}>Monthly</span>
          <button
            onClick={function() { setAnnual(function(a) { return !a; }); }}
            style={{
              width: 36, height: 20, borderRadius: 99, border: 'none', cursor: 'pointer',
              background: annual ? GOLD : 'rgba(255,255,255,0.15)',
              position: 'relative', transition: 'background 0.2s',
            }}
          >
            <div style={{
              position: 'absolute', top: 2, left: annual ? 18 : 2, width: 16, height: 16,
              borderRadius: '50%', background: '#fff', transition: 'left 0.2s',
            }} />
          </button>
          <span style={{ fontSize: 11, color: annual ? CREAM : MUTED, fontWeight: annual ? 700 : 400, ...T }}>
            Annual <span style={{ display: 'inline-block', background: annual ? GREEN : 'rgba(109,191,126,0.18)', color: annual ? BG : GREEN, padding: '1px 7px', borderRadius: 99, fontWeight: 900, fontSize: 10, marginLeft: 4 }}>2 months free</span>
          </span>
        </div>}
      </div>

      {/* Plan cards */}
      <div style={{ maxWidth: 1100, margin: '48px auto 0', padding: '0 24px', display: 'flex', gap: 20, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-start' }}>
        {PLANS.map(function(plan) {
          return <PlanCard key={plan.id} plan={plan} annual={showAnnual && !!(billingPlans[plan.id] && billingPlans[plan.id].annual)} currentPlan={currentPlan} />;
        })}
      </div>

      {/* Live Demo Strip */}
      <div style={{ maxWidth: 1000, margin: '64px auto 0', padding: '0 24px' }}>
        <p style={{ margin: '0 0 24px', fontSize: 14, fontWeight: 900, letterSpacing: '0.12em', textTransform: 'uppercase', color: MUTED, textAlign: 'center', ...T }}>Live Dashboard Preview</p>
        <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid ' + BORDER, borderRadius: 20, padding: '28px 32px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'center', marginBottom: 24 }}>
            <DemoKPICard label="Watch Hours" value="2,840" delta="12%" color={GOLD} sparkValues={[20, 32, 28, 45, 40, 58, 52, 70, 65, 84]} />
            <DemoKPICard label="Peak Viewers" value="348" delta="8%" color="#5C6BC0" sparkValues={[80, 110, 95, 150, 130, 200, 180, 240, 220, 290]} />
            <DemoKPICard label="Revenue" value="$1,920" delta="22%" color={GREEN} sparkValues={[400, 600, 550, 800, 750, 1000, 900, 1400, 1200, 1800]} />
            <DemoKPICard label="New Followers" value="412" delta="5%" color="#FF7043" sparkValues={[30, 40, 35, 55, 50, 70, 65, 90, 80, 110]} />
          </div>
          <p style={{ margin: 0, fontSize: 11, color: MUTED, textAlign: 'center', ...T }}>Sample data shown — your real numbers appear after sign-up.</p>
        </div>
      </div>

      {/* Watch-hours calculator */}
      <div style={{ maxWidth: 1000, margin: '56px auto 0', padding: '0 24px' }}>
        <p style={{ margin: '0 0 24px', fontSize: 14, fontWeight: 900, letterSpacing: '0.12em', textTransform: 'uppercase', color: MUTED, textAlign: 'center', ...T }}>Estimate Your Revenue</p>
        <WatchHoursCalculator />
      </div>

      {/* Testimonials */}
      <div style={{ maxWidth: 1100, margin: '64px auto 0', padding: '0 24px' }}>
        <p style={{ margin: '0 0 28px', fontSize: 14, fontWeight: 900, letterSpacing: '0.12em', textTransform: 'uppercase', color: MUTED, textAlign: 'center', ...T }}>Trusted by Creators & Churches</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 20 }}>
          {TESTIMONIALS.map(function(t) {
            return (
              <div key={t.name} style={{ padding: '20px 22px', borderRadius: 16, border: '1px solid ' + BORDER, background: 'rgba(255,255,255,0.025)', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 36, height: 36, borderRadius: '50%', background: t.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 900, color: BG, flexShrink: 0, ...T }}>
                    {t.avatar}
                  </div>
                  <div>
                    <p style={{ margin: 0, fontSize: 12, fontWeight: 900, color: CREAM, ...T }}>{t.name}</p>
                    <p style={{ margin: 0, fontSize: 10, color: MUTED, ...T }}>{t.org}</p>
                  </div>
                </div>
                <p style={{ margin: 0, fontSize: 12, color: MUTED, lineHeight: 1.6, fontStyle: 'italic', ...T }}>"{t.text}"</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* FAQ / trust strip */}
      <div style={{ maxWidth: 760, margin: '56px auto 0', padding: '0 24px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
          {[
            { q: 'No contracts', a: 'Cancel or downgrade anytime from your billing portal.' },
            { q: '90% revenue to you', a: 'We take 10% on tips, super chats, and merch — that\'s it.' },
            { q: 'White-label ready', a: 'Enterprise plan includes custom domain and full branding removal.' },
            { q: 'Free migration', a: 'Switching from another platform? We\'ll help you import your content.' },
          ].map(function(item) {
            return (
              <div key={item.q} style={{ padding: 16, borderRadius: 14, border: '1px solid ' + BORDER, background: 'rgba(255,255,255,0.02)' }}>
                <p style={{ margin: '0 0 4px', fontSize: 12, fontWeight: 900, color: GOLD, ...T }}>{item.q}</p>
                <p style={{ margin: 0, fontSize: 11, color: MUTED, lineHeight: 1.5, ...T }}>{item.a}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

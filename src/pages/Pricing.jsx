import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';

var BG     = '#080B18';
var GOLD   = '#C9A84C';
var CREAM  = '#F0E8D4';
var RED    = '#FF1A3C';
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
    color: '#6DBF7E',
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

function Check() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ flexShrink: 0 }}>
      <circle cx="7" cy="7" r="6.5" stroke="#6DBF7E" strokeOpacity="0.4" />
      <path d="M4 7l2 2 4-4" stroke="#6DBF7E" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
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

function PlanCard({ plan, annual }) {
  var navigate = useNavigate();
  var [loading, setLoading] = useState(false);
  var [subInput, setSubInput] = useState('');
  var [emailInput, setEmailInput] = useState('');
  var [step, setStep] = useState('cta');

  var displayPrice = annual ? Math.floor(plan.price * 10) : plan.price;
  var suffix = annual ? '/yr' : '/mo';

  function handleStart() {
    setStep('form');
  }

  function handleCheckout() {
    if (!subInput.trim() || !emailInput.trim()) return;
    setLoading(true);
    fetch(API_BASE + '/tenant-signup/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ planTier: plan.id, desiredSubdomain: subInput.trim().toLowerCase(), email: emailInput.trim() }),
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        setLoading(false);
        if (d.checkoutUrl) {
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
      border: plan.popular ? '2px solid ' + plan.color : '1px solid ' + BORDER,
      background: plan.popular ? 'rgba(201,168,76,0.05)' : 'rgba(255,255,255,0.025)',
      display: 'flex',
      flexDirection: 'column',
      position: 'relative',
      overflow: 'hidden',
    }}>
      {plan.popular ? (
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, background: plan.color, padding: '4px 0', textAlign: 'center', fontSize: 10, fontWeight: 900, color: BG, letterSpacing: '0.12em', textTransform: 'uppercase', ...T }}>
          Most Popular
        </div>
      ) : null}

      <div style={{ padding: plan.popular ? '32px 24px 20px' : '24px 24px 20px' }}>
        <p style={{ margin: 0, fontSize: 11, fontWeight: 900, letterSpacing: '0.14em', textTransform: 'uppercase', color: plan.color, ...T }}>{plan.name}</p>
        <p style={{ margin: '4px 0 0', fontSize: 12, color: MUTED, ...T }}>{plan.tagline}</p>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, margin: '14px 0 0' }}>
          <span style={{ fontSize: 42, fontWeight: 900, color: CREAM, lineHeight: 1, ...MONO }}>${displayPrice}</span>
          <span style={{ fontSize: 13, color: MUTED, ...T }}>{suffix}</span>
        </div>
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
        {step === 'cta' ? (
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
              {loading ? 'Redirecting…' : 'Continue to Checkout'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Pricing() {
  var [annual, setAnnual] = useState(false);

  return (
    <div style={{ minHeight: '100vh', background: BG, padding: '0 0 80px' }}>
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
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, padding: '6px 14px', borderRadius: 99, border: '1px solid ' + BORDER, background: 'rgba(255,255,255,0.03)' }}>
          <span style={{ fontSize: 11, color: annual ? MUTED : CREAM, fontWeight: annual ? 400 : 700, ...T }}>Monthly</span>
          <button
            onClick={function() { setAnnual(!annual); }}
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
            Annual <span style={{ color: '#6DBF7E' }}>2 months free</span>
          </span>
        </div>
      </div>

      {/* Plan cards */}
      <div style={{ maxWidth: 1100, margin: '48px auto 0', padding: '0 24px', display: 'flex', gap: 20, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-start' }}>
        {PLANS.map(function(plan) {
          return <PlanCard key={plan.id} plan={plan} annual={annual} />;
        })}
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

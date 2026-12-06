import React, { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import DirectPayments from '../components/live/DirectPayments';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import ShareToSocial from '../components/social/ShareToSocial';
import StripeConnectButton from '../components/monetization/StripeConnectButton';
import MonetizationDashboard from '../components/monetization/MonetizationDashboard';
import PaymentMethodSelector from '../components/monetization/PaymentMethodSelector';
import OnlineUsersGrid from '../components/presence/OnlineUsersGrid';
import ContentRecommendations from '../components/social/ContentRecommendations';
import EarningsBreakdown from '../components/dashboard/EarningsBreakdown';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import {
  DollarSign, CreditCard, Zap, Clock, CheckCircle, AlertCircle,
  ArrowDownToLine, Link as LinkIcon, Banknote, TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';

import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AlertConfig from '../components/live/AlertConfig';
import ShopDashboard from '../components/merch/ShopDashboard';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CreatorBridge from '../components/social/CreatorBridge';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG      = '#080B18';
var GOLD    = '#D4AF37';
var CRIMSON = '#800020';
var PINK    = '#C0392B';
var GREEN   = '#6DBF7E';
var T       = { fontFamily: 'Barlow Condensed, sans-serif' };

/* ─── tiny helpers ─────────────────────────────────────────────────────── */
var card = {
  background: 'rgba(13,6,24,0.9)',
  border: `1px solid rgba(212,175,55,0.1)`,
  borderRadius: 16,
  padding: '20px 20px',
};

var inputStyle = {
  ...T,
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(212,175,55,0.2)',
  borderRadius: 8,
  color: '#fff',
  fontSize: 14,
  padding: '9px 12px',
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
};

var labelStyle = {
  ...T,
  fontSize: 12,
  color: 'rgba(255,255,255,0.5)',
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  marginBottom: 6,
  display: 'block',
};

/* ─── custom recharts tooltip ──────────────────────────────────────────── */
function CustomTooltip({ active, payload, label }) {
  if (!active || !(payload && payload.length)) return null;
  return (
    <div style={{
      ...T,
      background: '#0d0618',
      border: `1px solid ${GOLD}44`,
      borderRadius: 8,
      padding: '8px 14px',
      fontSize: 13,
      color: '#fff',
    }}>
      <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11, marginBottom: 2 }}>{label}</div>
      <div style={{ color: GREEN, fontWeight: 700 }}>${(payload[0].value || 0).toFixed(2)}</div>
    </div>
  );
}

export default function PayoutsPage() {
  var qc = useQueryClient();
  var [stripeId, setStripeId]     = useState('');
  var [bank4, setBank4]           = useState('');
  var [connecting, setConnecting] = useState(false);
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, null);

  var [directPayOpen, setDirectPayOpen] = useState(false);

  /* ─── queries ──────────────────────────────────────────────────────── */
  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn:  function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
  });

  var { data: payoutRecord, isLoading } = useQuery({
    queryKey: ['payout-record', (user && user.id)],
    queryFn:  function() {
      return fetch(API_BASE + '/creator/analytics', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled:  !!user,
  });

  var { data: transactions = [] } = useQuery({
    queryKey: ['payout-transactions', (user && user.id)],
    queryFn:  function() {
      return fetch(API_BASE + '/creator/analytics', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return (d && d.recentEarnings) ? d.recentEarnings : []; });
    },
    enabled:  !!user,
  });

  /* ─── derived ──────────────────────────────────────────────────────── */
  var pendingTips = transactions
    .filter(function(t) { return t.transaction_type === 'tip' && t.status !== 'paid_out'; })
    .reduce(function(sum, t) { return sum + (t.creator_payout || 0); }, 0);

  var balance     = (payoutRecord && payoutRecord.pending_balance) || pendingTips;
  var isConnected = (payoutRecord && payoutRecord.stripe_connected);

  /* ─── 30-day revenue chart data ────────────────────────────────────── */
  var chartData = useMemo(function() {
    var days   = 30;
    var result = [];
    var now    = Date.now();
    for (var i = days - 1; i >= 0; i--) {
      var dayStart = now - i * 86400000;
      var dayEnd   = dayStart + 86400000;
      var label    = new Date(dayStart).toLocaleDateString('en', { month: 'short', day: 'numeric' });
      var earned   = transactions
        .filter(function(t) {
          var d = new Date(t.created_date).getTime();
          return d >= dayStart && d < dayEnd;
        })
        .reduce(function(sum, t) { return sum + (t.creator_payout || 0); }, 0);
      result.push({ label, earned });
    }
    return result;
  }, [transactions]);

  /* ─── mutations ────────────────────────────────────────────────────── */
  var connectMutation = useMutation({
    mutationFn: async function() {
      setConnecting(true);
      if (payoutRecord) {
        return { ok: true };
      } else {
        return await fetch(API_BASE + '/connect/onboard', { method: 'POST', headers: { 'Authorization': 'Bearer ' + getToken() } })
          .then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('Connect failed')); });
      }
    },
    onSuccess: function() {
      toast.success('Stripe account connected!');
      qc.invalidateQueries({ queryKey: ['payout-record', (user && user.id)] });
      setConnecting(false);
      setStripeId('');
      setBank4('');
    },
    onError: function() { setConnecting(false); toast.error('Failed to connect Stripe account.'); },
  });

  var disconnectMutation = useMutation({
    mutationFn: async function() {
      return fetch(API_BASE + '/payments/stripe/disconnect', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : { ok: true }; });
    },
    onSuccess: function() {
      toast.success('Stripe account disconnected');
      qc.invalidateQueries({ queryKey: ['payout-record', (user && user.id)] });
    },
    onError: function() { return toast.error('Failed to disconnect Stripe account.'); },
  });

  var payoutMutation = useMutation({
    mutationFn: async function() {
      var amount = (payoutRecord && payoutRecord.pending_balance) || pendingTips;
      if (amount <= 0) throw new Error('No balance to pay out');
      await fetch(API_BASE + '/payments/payout', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ amountCents: Math.floor(amount * 100) }) })
        .then(function(r) { return r.ok ? r.json() : Promise.reject(new Error(r.status === 400 ? 'Minimum payout is $10.00' : 'Payout failed')); });
      return amount;
    },
    onSuccess: function(amount) {
      toast.success(`$${amount.toFixed(2)} payout initiated! Arrives in 2-5 business days.`);
      qc.invalidateQueries({ queryKey: ['payout-record', (user && user.id)] });
    },
    onError: function(e) { return toast.error((e && e.message) === 'No balance to pay out' ? 'No balance to pay out.' : 'Payout request failed. Please try again.'); },
  });

  /* ─── loading ──────────────────────────────────────────────────────── */
  if (isLoading) {
    return (
      <div style={{
        minHeight: '100vh', background: BG,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <div style={{
          width: 32, height: 32,
          border: `3px solid rgba(212,175,55,0.2)`,
          borderTopColor: GOLD,
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  /* ─── render ────────────────────────────────────────────────────────── */
  return (
    <div style={{ minHeight: '100vh', background: BG, ...T }}>
      <div style={{ maxWidth: 672, margin: '0 auto', padding: '20px 16px 32px' }}>

        {/* ── Sticky Header ─────────────────────────────────────────── */}
        <div style={{
          position: 'sticky', top: 0, zIndex: 20,
          background: BG,
          borderBottom: '1px solid rgba(212,175,55,0.08)',
          paddingBottom: 14, marginBottom: 20,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <DollarSign size={22} color={GOLD} />
            <span style={{ fontSize: 20, fontWeight: 700, color: '#fff', letterSpacing: '0.04em' }}>
              Payouts
            </span>
          </div>
          <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', marginTop: 2, paddingLeft: 32 }}>
            Creator Revenue &amp; Payout Management
          </div>
        </div>

        {/* ── Balance Summary Cards ─────────────────────────────────── */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 12,
          marginBottom: 16,
        }}>
          {/* Pending Balance */}
          <div style={{ ...card, padding: '16px' }}>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>
              Pending
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: balance > 0 ? GREEN : GOLD, lineHeight: 1 }}>
              ${balance.toFixed(2)}
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', marginTop: 4 }}>available</div>
          </div>

          {/* Total Paid Out */}
          <div style={{ ...card, padding: '16px' }}>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>
              Total Paid
            </div>
            <div style={{ fontSize: 24, fontWeight: 800, color: GOLD, lineHeight: 1 }}>
              ${((payoutRecord && payoutRecord.total_paid_out) || 0).toFixed(2)}
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', marginTop: 4 }}>all time</div>
          </div>

          {/* Stripe Status */}
          <div style={{ ...card, padding: '16px' }}>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>
              Stripe
            </div>
            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: 5,
              fontSize: 13, fontWeight: 700,
              color: isConnected ? GREEN : '#D4854A',
              background: isConnected ? 'rgba(109,191,126,0.1)' : 'rgba(212,133,74,0.1)',
              border: `1px solid ${isConnected ? 'rgba(109,191,126,0.25)' : 'rgba(212,133,74,0.25)'}`,
              borderRadius: 20, padding: '3px 10px',
            }}>
              {isConnected
                ? <><CheckCircle size={12} /> Connected</>
                : <><AlertCircle size={12} /> Not Connected</>}
            </div>
          </div>
        </div>

        {/* ── Revenue Chart ─────────────────────────────────────────── */}
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <TrendingUp size={16} color={GOLD} />
            <span style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>30-Day Revenue</span>
          </div>

          {transactions.length === 0 ? (
            <div style={{
              height: 180, display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'rgba(255,255,255,0.25)', fontSize: 13,
            }}>
              No transaction data yet
            </div>
          ) : (
            <>
              <defs>
                <linearGradient id="goldGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={GOLD} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={GOLD} stopOpacity={0} />
                </linearGradient>
              </defs>
              <ResponsiveContainer width="100%" height={180}>
                <AreaChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
                  <defs>
                    <linearGradient id="goldGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={GOLD} stopOpacity={0.3} />
                      <stop offset="100%" stopColor={GOLD} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 10, fontFamily: 'Barlow Condensed, sans-serif' }}
                    axisLine={false} tickLine={false}
                    interval={6}
                  />
                  <YAxis
                    tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 10, fontFamily: 'Barlow Condensed, sans-serif' }}
                    axisLine={false} tickLine={false}
                    tickFormatter={function(v) { return `$${v}`; }}
                  />
                  <Tooltip content={<CustomTooltip />} cursor={{ stroke: 'rgba(212,175,55,0.2)', strokeWidth: 1 }} />
                  <Area
                    type="monotone"
                    dataKey="earned"
                    stroke={GOLD}
                    strokeWidth={2}
                    fill="url(#goldGrad)"
                    dot={false}
                    activeDot={{ r: 4, fill: GOLD, stroke: BG, strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </>
          )}
        </div>

        {/* ── Stripe Connection Card ────────────────────────────────── */}
        <div style={{ ...card, marginBottom: 16 }}>
          {/* header row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 34, height: 34, borderRadius: 8,
                background: 'rgba(212,175,55,0.1)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <CreditCard size={16} color={GOLD} />
              </div>
              <span style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>Payment Account</span>
            </div>

            {/* status badge */}
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 5,
              fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
              color: isConnected ? GREEN : '#D4854A',
              background: isConnected ? 'rgba(109,191,126,0.1)' : 'rgba(212,133,74,0.08)',
              border: `1px solid ${isConnected ? 'rgba(109,191,126,0.3)' : 'rgba(212,133,74,0.3)'}`,
              borderRadius: 20, padding: '3px 10px',
            }}>
              {isConnected ? <><CheckCircle size={10} /> Connected</> : <><AlertCircle size={10} /> Not Connected</>}
            </span>
          </div>

          {isConnected ? (
            /* connected state */
            <div>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 12,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.07)',
                borderRadius: 10, padding: '12px 14px',
                marginBottom: 12,
              }}>
                <Banknote size={18} color={GOLD} />
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#fff' }}>
                    Bank account ending in {payoutRecord.bank_last4 || '****'}
                  </div>
                  <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)', marginTop: 2 }}>
                    Stripe ID: {payoutRecord.stripe_account_id}
                  </div>
                </div>
              </div>
              <button
                onClick={function() { return disconnectMutation.mutate(); }}
                disabled={disconnectMutation.isPending}
                style={{
                  ...T,
                  background: 'transparent',
                  border: '1px solid rgba(255,60,60,0.4)',
                  borderRadius: 8,
                  color: '#ff6060',
                  fontSize: 13, fontWeight: 600,
                  padding: '7px 14px',
                  cursor: 'pointer',
                  opacity: disconnectMutation.isPending ? 0.5 : 1,
                }}
              >
                {disconnectMutation.isPending ? 'Disconnecting…' : 'Disconnect Account'}
              </button>
            </div>
          ) : (
            /* not connected state */
            <div>
              <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', marginBottom: 16, lineHeight: 1.5 }}>
                Enter your Stripe Connect account ID to link your bank account. Find it in your{' '}
                <a
                  href="https://dashboard.stripe.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: GOLD, textDecoration: 'underline' }}
                >
                  Stripe Dashboard
                </a>.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                <div>
                  <label style={labelStyle}>Stripe Account ID</label>
                  <input
                    style={inputStyle}
                    placeholder="acct_1..."
                    value={stripeId}
                    onChange={function(e) { return setStripeId(e.target.value); }}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Bank Last 4</label>
                  <input
                    style={inputStyle}
                    placeholder="1234"
                    maxLength={4}
                    value={bank4}
                    onChange={function(e) { return setBank4(e.target.value.replace(/\D/g, '')); }}
                  />
                </div>
              </div>

              <button
                onClick={function() { return connectMutation.mutate(); }}
                disabled={!stripeId || connectMutation.isPending || connecting}
                style={{
                  ...T,
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                  background: CRIMSON,
                  border: 'none',
                  borderRadius: 8,
                  color: GOLD,
                  fontSize: 14, fontWeight: 900,
                  letterSpacing: '0.06em', textTransform: 'uppercase',
                  padding: '10px 20px',
                  cursor: (!stripeId || connectMutation.isPending || connecting) ? 'not-allowed' : 'pointer',
                  opacity: (!stripeId || connectMutation.isPending || connecting) ? 0.5 : 1,
                }}
              >
                <LinkIcon size={15} />
                {connectMutation.isPending ? 'Connecting…' : 'Connect Stripe Account'}
              </button>
            </div>
          )}
        </div>

        {/* ── Payout Request Card ───────────────────────────────────── */}
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <ArrowDownToLine size={16} color={GREEN} />
            <span style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>Request Payout</span>
          </div>

          {!isConnected ? (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10,
              background: 'rgba(212,133,74,0.08)',
              border: '1px solid rgba(212,133,74,0.25)',
              borderRadius: 10, padding: '12px 14px',
              fontSize: 13, color: '#D4854A',
            }}>
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              Connect Stripe account first before requesting a payout.
            </div>
          ) : balance <= 0 ? (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.07)',
              borderRadius: 10, padding: '12px 14px',
              fontSize: 13, color: 'rgba(255,255,255,0.4)',
            }}>
              <Zap size={16} style={{ flexShrink: 0 }} />
              No pending balance. Keep streaming!
            </div>
          ) : (
            <div>
              <div style={{
                background: 'rgba(109,191,126,0.05)',
                border: '1px solid rgba(109,191,126,0.2)',
                borderRadius: 10, padding: '14px 16px',
                marginBottom: 14,
              }}>
                <div style={{ fontSize: 12, color: 'rgba(109,191,126,0.7)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4 }}>
                  Available to Pay Out
                </div>
                <div style={{ fontSize: 32, fontWeight: 800, color: GREEN, lineHeight: 1 }}>
                  ${balance.toFixed(2)}
                </div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)', marginTop: 6 }}>
                  Arrives in 2–5 business days
                  {(payoutRecord && payoutRecord.bank_last4) ? ` · bank ending in ${payoutRecord.bank_last4}` : ''}
                </div>
              </div>

              <button
                onClick={function() { return payoutMutation.mutate(); }}
                disabled={payoutMutation.isPending}
                style={{
                  ...T,
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                  background: GREEN,
                  border: 'none',
                  borderRadius: 8,
                  color: '#000',
                  fontSize: 14, fontWeight: 800,
                  letterSpacing: '0.04em', textTransform: 'uppercase',
                  padding: '11px 22px',
                  cursor: payoutMutation.isPending ? 'not-allowed' : 'pointer',
                  opacity: payoutMutation.isPending ? 0.6 : 1,
                }}
              >
                <ArrowDownToLine size={15} />
                {payoutMutation.isPending ? 'Processing…' : `Pay Out $${balance.toFixed(2)}`}
              </button>
            </div>
          )}
        </div>

        {/* ── Recent Transactions Card ──────────────────────────────── */}
        {transactions.length > 0 && (
          <div style={card}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <Clock size={16} color={GOLD} />
              <span style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>Recent Tips</span>
            </div>

            <div>
              {transactions.slice(0, 10).map(function(t, i) { return (
                <div
                  key={t.id}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 0',
                    borderBottom: i < Math.min(transactions.length, 10) - 1
                      ? '1px solid rgba(255,255,255,0.04)' : 'none',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#fff' }}>
                      {t.sender_name || 'Anonymous'}
                    </div>
                    <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)', marginTop: 2 }}>
                      {new Date(t.created_date).toLocaleDateString()}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: GREEN, marginBottom: 4 }}>
                      +${(t.creator_payout || 0).toFixed(2)}
                    </div>
                    <span style={{
                      display: 'inline-block',
                      fontSize: 10, fontWeight: 700,
                      letterSpacing: '0.06em', textTransform: 'uppercase',
                      borderRadius: 20, padding: '2px 8px',
                      color: t.status === 'paid_out' ? GREEN : GOLD,
                      background: t.status === 'paid_out' ? 'rgba(109,191,126,0.1)' : 'rgba(212,175,55,0.1)',
                      border: `1px solid ${t.status === 'paid_out' ? 'rgba(109,191,126,0.3)' : 'rgba(212,175,55,0.3)'}`,
                    }}>
                      {t.status || 'pending'}
                    </span>
                  </div>
                </div>
              ); })}
            </div>
          </div>
        )}

        {(user && user.id) && (
          <div style={{ marginBottom: 16 }}>
            <button onClick={function() { return setDirectPayOpen(true); }}
              style={{ padding: '10px 20px', borderRadius: 12, background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.3)', color: GOLD, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 13, cursor: 'pointer', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              💳 Manage Direct Payment Links
            </button>
            <DirectPayments isOpen={directPayOpen} onClose={function() { return setDirectPayOpen(false); }} creatorName={user.full_name || 'Creator'} />
          </div>
        )}

        <div style={{ marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={0} />
          <ShareToSocial content={{ url: window.location.href, title: 'Creator Payouts — SeeWhy LIVE' }} />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '16px 0 28px' }}>
          {[
            { label: '💰 Monetization',      href: 'Monetization'  },
            { label: '📊 Analytics',         href: 'Analytics'     },
            { label: '📤 Export Data',       href: 'DataExport'    },
            { label: '📈 Adv. Analytics',   href: 'AdvancedAnalytics' },
            { label: '🎬 Micro Drama',       href: 'EpisodeCreatorStudio' },
            { label: '🎵 AI Music',          href: 'AIMusic'       },
          ].map(function(item) { return (
            <Link key={item.href} to={createPageUrl(item.href)} style={{ textDecoration: 'none' }}>
              <span style={{ display: 'block', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', padding: '5px 12px', borderRadius: 99, background: 'rgba(212,175,55,0.07)', border: '1px solid rgba(212,175,55,0.2)', color: '#D4AF37', cursor: 'pointer' }}>{item.label}</span>
            </Link>
          ); })}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 24 }}>
          <StripeConnectButton userId={(user && user.id)} accountId={null} />
          <MonetizationDashboard userId={(user && user.id)} />
          <PaymentMethodSelector onSelect={function() {}} selectedMethod={null} />
          <OnlineUsersGrid compact maxVisible={8} />
          <ContentRecommendations />
          <EarningsBreakdown userId={(user && user.id)} />
          <CollaborationMatcher />
        </div>
      </div>
      <SwanAIRecommendations roomId={null} currentLayout="default" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={null} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={0} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id) || null} roomId={null} currentUser={user || null} />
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
    </div>
  );
}

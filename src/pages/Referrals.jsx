import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { Copy, Users, Gift, TrendingUp, CheckCircle, Clock } from 'lucide-react';
import { toast } from 'sonner';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG    = '#0E0C09';
var GOLD  = '#C9A84C';
var CREAM = '#F0E8D4';
var MUTED = 'rgba(240,232,212,0.45)';
var CARD  = 'rgba(255,255,255,0.04)';
var BDR   = 'rgba(201,168,76,0.18)';
var T     = { fontFamily: 'Barlow Condensed, sans-serif' };
var MONO  = { fontFamily: 'monospace' };

function fmt(cents) {
  return '$' + (Math.floor(cents) / 100).toFixed(2);
}

export default function Referrals() {
  var qc = useQueryClient();
  var [inviteCode, setInviteCode] = useState('');
  var [redeemResult, setRedeemResult] = useState(null);

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() {
      return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
  });

  var { data: codeData, isLoading: codeLoading } = useQuery({
    queryKey: ['referralCode'],
    queryFn: function() {
      return fetch(API_BASE + '/referral/code', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
  });

  var { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['referralStats'],
    queryFn: function() {
      return fetch(API_BASE + '/referral/stats', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
  });

  var redeemMut = useMutation({
    mutationFn: function(code) {
      return fetch(API_BASE + '/referral/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ code: code }),
      }).then(function(r) { return r.json(); });
    },
    onSuccess: function(data) {
      if (data.success) {
        setRedeemResult(data.message || 'Referral code applied!');
        toast.success(data.message || 'Referral code applied!');
        qc.invalidateQueries({ queryKey: ['referralStats'] });
        qc.invalidateQueries({ queryKey: ['referralCode'] });
      } else {
        toast.error(data.error || 'Could not apply code.');
      }
    },
    onError: function() { toast.error('Failed to apply referral code.'); },
  });

  function copyCode() {
    var code = codeData && codeData.code;
    if (!code) return;
    navigator.clipboard.writeText(code).catch(function() {});
    toast.success('Referral code copied!');
  }

  function copyLink() {
    var code = codeData && codeData.code;
    if (!code) return;
    var link = window.location.origin + '/Register?ref=' + code;
    navigator.clipboard.writeText(link).catch(function() {});
    toast.success('Invite link copied!');
  }

  function handleRedeem(e) {
    e.preventDefault();
    var c = inviteCode.trim().toUpperCase();
    if (!c) return;
    redeemMut.mutate(c);
  }

  var referralList = (stats && stats.referrals) || [];
  var totalBonus = (stats && stats.totalBonusCents) || 0;
  var unlockedCount = referralList.filter(function(r) { return r.status === 'unlocked'; }).length;
  var pendingCount  = referralList.filter(function(r) { return r.status === 'pending' || r.status === 'registered'; }).length;

  return (
    <div style={{ minHeight: '100vh', background: BG, padding: '20px 16px 60px', color: CREAM, ...T }}>
      <div style={{ maxWidth: 800, margin: '0 auto' }}>

        {/* Header */}
        <div style={{ marginBottom: 28 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <Gift size={22} color={GOLD} />
            <h1 style={{ fontSize: 26, fontWeight: 900, letterSpacing: '0.08em', color: GOLD, margin: 0, textTransform: 'uppercase' }}>
              Referrals
            </h1>
          </div>
          <p style={{ fontSize: 13, color: MUTED, margin: 0 }}>
            Invite creators to SeeWhy LIVE. They get 30 days Pro + 500 Fuel. You earn a bonus when they go live 3 times.
          </p>
        </div>

        {/* Stats Row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 20 }}>
          {[
            { label: 'Total Referred', value: referralList.length, icon: <Users size={16} color={GOLD} /> },
            { label: 'Unlocked Bonuses', value: unlockedCount, icon: <CheckCircle size={16} color='#4CAF50' /> },
            { label: 'Bonus Earned', value: fmt(totalBonus), icon: <TrendingUp size={16} color={GOLD} /> },
          ].map(function(s) {
            return (
              <div key={s.label} style={{ background: CARD, border: '1px solid ' + BDR, borderRadius: 10, padding: '14px 16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>{s.icon}<span style={{ fontSize: 11, color: MUTED, letterSpacing: '0.06em' }}>{s.label.toUpperCase()}</span></div>
                <div style={{ fontSize: 22, fontWeight: 800, color: CREAM, ...MONO }}>{s.value}</div>
              </div>
            );
          })}
        </div>

        {/* Your Referral Code */}
        <div style={{ background: CARD, border: '1px solid ' + BDR, borderRadius: 12, padding: '20px 20px', marginBottom: 16 }}>
          <h2 style={{ fontSize: 14, fontWeight: 700, color: GOLD, letterSpacing: '0.08em', textTransform: 'uppercase', margin: '0 0 14px' }}>
            Your Invite Code
          </h2>
          {codeLoading ? (
            <div style={{ fontSize: 13, color: MUTED }}>Loading…</div>
          ) : codeData && codeData.code ? (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <span style={{ fontSize: 28, fontWeight: 900, letterSpacing: '0.15em', color: CREAM, background: 'rgba(201,168,76,0.08)', padding: '8px 16px', borderRadius: 8, ...MONO }}>
                  {codeData.code}
                </span>
                <button onClick={copyCode} title="Copy code" style={{ background: 'rgba(201,168,76,0.12)', border: '1px solid ' + BDR, borderRadius: 8, padding: '8px 12px', cursor: 'pointer', color: GOLD, display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
                  <Copy size={14} />Copy Code
                </button>
                <button onClick={copyLink} title="Copy invite link" style={{ background: 'rgba(201,168,76,0.12)', border: '1px solid ' + BDR, borderRadius: 8, padding: '8px 12px', cursor: 'pointer', color: GOLD, display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
                  <Copy size={14} />Copy Link
                </button>
              </div>
              <p style={{ fontSize: 11, color: MUTED, margin: 0 }}>
                Share your code or link. When an invited creator registers and goes live 3 times in 30 days, your bonus unlocks.
              </p>
            </div>
          ) : (
            <p style={{ fontSize: 13, color: MUTED }}>Sign in to get your referral code.</p>
          )}
        </div>

        {/* Enter Someone Else's Code */}
        <div style={{ background: CARD, border: '1px solid ' + BDR, borderRadius: 12, padding: '20px 20px', marginBottom: 16 }}>
          <h2 style={{ fontSize: 14, fontWeight: 700, color: GOLD, letterSpacing: '0.08em', textTransform: 'uppercase', margin: '0 0 14px' }}>
            Have a Referral Code?
          </h2>
          {redeemResult ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#4CAF50' }}>
              <CheckCircle size={16} />{redeemResult}
            </div>
          ) : (
            <form onSubmit={handleRedeem} style={{ display: 'flex', gap: 10, alignItems: 'stretch' }}>
              <input
                type="text"
                value={inviteCode}
                onChange={function(e) { setInviteCode(e.target.value.toUpperCase()); }}
                placeholder="Enter code e.g. A1B2C3"
                maxLength={20}
                style={{ flex: 1, padding: '10px 12px', borderRadius: 8, border: '1px solid ' + BDR, background: 'rgba(255,255,255,0.05)', color: CREAM, fontSize: 13, outline: 'none', ...MONO }}
              />
              <button
                type="submit"
                disabled={redeemMut.isPending || !inviteCode.trim()}
                style={{ padding: '10px 18px', borderRadius: 8, border: 'none', background: GOLD, color: '#0E0C09', fontWeight: 700, fontSize: 13, cursor: redeemMut.isPending ? 'not-allowed' : 'pointer', opacity: redeemMut.isPending ? 0.6 : 1 }}>
                {redeemMut.isPending ? 'Applying…' : 'Apply Code'}
              </button>
            </form>
          )}
        </div>

        {/* Referral List */}
        <div style={{ background: CARD, border: '1px solid ' + BDR, borderRadius: 12, padding: '20px 20px' }}>
          <h2 style={{ fontSize: 14, fontWeight: 700, color: GOLD, letterSpacing: '0.08em', textTransform: 'uppercase', margin: '0 0 16px' }}>
            Referred Creators ({referralList.length})
          </h2>
          {statsLoading ? (
            <div style={{ fontSize: 13, color: MUTED }}>Loading…</div>
          ) : referralList.length === 0 ? (
            <p style={{ fontSize: 13, color: MUTED, margin: 0 }}>No referrals yet. Share your code to get started!</p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {referralList.map(function(r, i) {
                var unlocked = r.status === 'unlocked';
                return (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', background: 'rgba(255,255,255,0.03)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: CREAM }}>{r.referred_username || 'Pending…'}</div>
                      <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>{r.lives_count || 0}/3 streams live {r.unlocked_at ? '· Unlocked' : ''}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      {unlocked ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#4CAF50', background: 'rgba(76,175,80,0.1)', padding: '3px 8px', borderRadius: 20 }}>
                          <CheckCircle size={11} />Bonus Unlocked
                        </span>
                      ) : (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: MUTED, background: 'rgba(255,255,255,0.05)', padding: '3px 8px', borderRadius: 20 }}>
                          <Clock size={11} />Pending
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

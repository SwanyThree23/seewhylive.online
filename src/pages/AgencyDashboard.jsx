import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Users, Radio, Crown, Plus, Eye, DollarSign, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { sparkPath, watchingLabel, lastLiveLabel, accessMessage } from '@/lib/agencyBoard';
import { duration, num } from '@/lib/broadcastReport';
import AppSelect from '@/components/ui/AppSelect';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() { return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || ''; }

var BG    = '#080B18';
var GOLD  = '#C9A84C';
var CREAM = '#F0E8D4';
var RED   = '#FF1A3C';
var GREEN = '#6DBF7E';
var MUTED = 'rgba(240,232,212,0.45)';
var BDR   = 'rgba(201,168,76,0.18)';
var T     = { fontFamily: 'Barlow Condensed, sans-serif' };
var MONO  = { fontFamily: 'DM Mono, monospace' };

function StatCard({ icon, label, value, sub, color }) {
  return (
    <div style={{ padding: '16px 18px', borderRadius: 16, border: '1px solid ' + BDR, background: 'rgba(255,255,255,0.025)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <span style={{ color: color || GOLD }}>{icon}</span>
        <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: '0.12em', textTransform: 'uppercase', color: MUTED, ...T }}>{label}</span>
      </div>
      <p style={{ margin: 0, fontSize: 28, fontWeight: 900, color: CREAM, lineHeight: 1, ...MONO }}>{value}</p>
      {sub ? <p style={{ margin: '4px 0 0', fontSize: 10, color: MUTED, ...T }}>{sub}</p> : null}
    </div>
  );
}

function StatusDot({ live }) {
  return (
    <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: live ? RED : 'rgba(255,255,255,0.2)', boxShadow: live ? '0 0 6px ' + RED : 'none', flexShrink: 0 }} />
  );
}

function CreatorRow({ creator, onInvite }) {
  var isLive = creator.is_live;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderRadius: 12, background: 'rgba(255,255,255,0.02)', border: '1px solid ' + (isLive ? 'rgba(255,26,60,0.25)' : BDR) }}>
      <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'rgba(201,168,76,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>
        {creator.avatar_emoji || creator.username.charAt(0).toUpperCase()}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <StatusDot live={isLive} />
          <span style={{ fontSize: 13, fontWeight: 900, color: CREAM, ...T }}>{creator.display_name || creator.username}</span>
          {isLive ? <span style={{ fontSize: 9, fontWeight: 900, letterSpacing: '0.12em', color: RED, background: 'rgba(255,26,60,0.12)', padding: '2px 6px', borderRadius: 4, ...T }}>LIVE</span> : null}
        </div>
        <p style={{ margin: '1px 0 0', fontSize: 10, color: MUTED, ...T }}>
          {creator.role} · {isLive ? watchingLabel(creator.watching_now) : lastLiveLabel(creator.last_live_at)}
        </p>
      </div>
      <div style={{ display: 'flex', gap: 16, flexShrink: 0 }}>
        <div style={{ textAlign: 'right' }}>
          <p style={{ margin: 0, fontSize: 11, fontWeight: 900, color: CREAM, ...MONO }}>{(creator.total_viewers || 0).toLocaleString()}</p>
          <p style={{ margin: 0, fontSize: 9, color: MUTED, ...T }}>viewers</p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <p style={{ margin: 0, fontSize: 11, fontWeight: 900, color: CREAM, ...MONO }}>{(creator.watch_hours || 0).toLocaleString()}</p>
          <p style={{ margin: 0, fontSize: 9, color: MUTED, ...T }}>watch hrs</p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <p style={{ margin: 0, fontSize: 11, fontWeight: 900, color: GREEN, ...MONO }}>${Math.floor((creator.revenue_cents || 0) / 100).toLocaleString()}</p>
          <p style={{ margin: 0, fontSize: 9, color: MUTED, ...T }}>earned</p>
        </div>
      </div>
    </div>
  );
}

function Spark({ samples }) {
  var d = sparkPath(samples, 120, 28);
  if (!d) return <div style={{ height: 28 }} />;
  return (
    <svg width="100%" height="28" viewBox="0 0 120 28" preserveAspectRatio="none" aria-hidden="true" style={{ display: 'block' }}>
      <path d={d} fill="none" stroke={GOLD} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function LiveCard({ ch }) {
  var last = ch.samples && ch.samples.length ? ch.samples[ch.samples.length - 1] : null;
  return (
    <div data-testid="live-card" style={{ position: 'relative', padding: 14, borderRadius: 14, border: '1px solid rgba(255,26,60,0.28)', background: 'rgba(255,26,60,0.04)', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <StatusDot live />
        <span style={{ fontSize: 9, fontWeight: 900, letterSpacing: '0.12em', color: RED, ...T }}>LIVE</span>
        <span style={{ fontSize: 13, fontWeight: 900, color: CREAM, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...T }}>{ch.display_name}</span>
        <span style={{ marginLeft: 'auto', fontSize: 10, color: MUTED, flexShrink: 0, ...MONO }}>{duration(ch.duration_sec)}</span>
      </div>
      {ch.title ? <p style={{ margin: 0, fontSize: 11, color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...T }}>{ch.title}</p> : null}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <span style={{ fontSize: 26, fontWeight: 900, color: CREAM, lineHeight: 1, ...MONO }}>{num(ch.watching_now)}</span>
        <span style={{ fontSize: 10, color: MUTED, ...T }}>watching now</span>
      </div>
      <Spark samples={ch.samples} />
      <div style={{ display: 'flex', gap: 14, fontSize: 10, color: MUTED, ...T }}>
        <span>Peak <strong style={{ color: CREAM, ...MONO }}>{num(ch.peak_viewers)}</strong></span>
        <span>Unique <strong style={{ color: CREAM, ...MONO }}>{num(ch.unique_viewers)}</strong></span>
        <span>Chat <strong style={{ color: CREAM, ...MONO }}>{num(ch.chat_messages)}</strong></span>
      </div>
      {ch.samples && ch.samples.length > 1 ? <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{'Viewers over the last ' + ch.samples.length + ' minutes, now ' + num(last)}</span> : null}
    </div>
  );
}

function InviteModal({ onClose, onSend }) {
  var [email, setEmail] = useState('');
  var [role, setRole] = useState('host');
  var [sending, setSending] = useState(false);

  function send() {
    if (!email.trim()) return;
    setSending(true);
    onSend(email.trim(), role, function(err) {
      setSending(false);
      if (!err) onClose();
    });
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ width: '100%', maxWidth: 400, borderRadius: 20, border: '1px solid ' + BDR, background: BG, padding: 28 }}>
        <h2 style={{ margin: '0 0 20px', fontSize: 18, fontWeight: 900, color: CREAM, ...T }}>Invite Creator</h2>
        <div style={{ marginBottom: 14 }}>
          <label style={{ display: 'block', fontSize: 10, fontWeight: 900, letterSpacing: '0.1em', textTransform: 'uppercase', color: GOLD, marginBottom: 6, ...T }}>Email</label>
          <input type="email" value={email} onChange={function(e) { setEmail(e.target.value); }} placeholder="creator@example.com" style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid ' + BDR, background: 'rgba(255,255,255,0.04)', color: CREAM, fontSize: 12, outline: 'none', boxSizing: 'border-box', ...T }} />
        </div>
        <div style={{ marginBottom: 20 }}>
          <label style={{ display: 'block', fontSize: 10, fontWeight: 900, letterSpacing: '0.1em', textTransform: 'uppercase', color: GOLD, marginBottom: 6, ...T }}>Role</label>
          <AppSelect value={role} onChange={function(e) { setRole(e.target.value); }} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid ' + BDR, background: BG, color: CREAM, fontSize: 12, outline: 'none', boxSizing: 'border-box', ...T }}>
            <option value="host">Host — can go live</option>
            <option value="cohost">Co-Host — joins rooms, can moderate</option>
            <option value="viewer">Viewer — read-only analytics</option>
          </AppSelect>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={onClose} style={{ flex: 1, padding: '11px 0', borderRadius: 10, border: '1px solid ' + BDR, background: 'transparent', color: CREAM, fontSize: 12, cursor: 'pointer', ...T }}>Cancel</button>
          <button onClick={send} disabled={sending || !email.trim()} style={{ flex: 2, padding: '11px 0', borderRadius: 10, border: 'none', background: !email.trim() ? 'rgba(255,255,255,0.08)' : GOLD, color: !email.trim() ? MUTED : BG, fontSize: 12, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', cursor: !email.trim() ? 'not-allowed' : 'pointer', ...T }}>
            {sending ? 'Sending…' : 'Send Invite'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AgencyDashboard() {
  var [inviteOpen, setInviteOpen] = useState(false);
  var qc = useQueryClient();

  var tenantQ = useQuery({
    queryKey: ['agency-tenant'],
    queryFn: function() {
      return fetch(API_BASE + '/tenant/me', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
  });

  var [denied, setDenied] = useState(0);
  function agencyGet(path, empty) {
    return fetch(API_BASE + path, { headers: { 'Authorization': 'Bearer ' + getToken() } })
      .then(function(r) {
        if (r.status === 401 || r.status === 403 || r.status === 503) { setDenied(r.status); return empty; }
        if (r.ok) setDenied(0);
        return r.ok ? r.json() : empty;
      });
  }

  var creatorsQ = useQuery({
    queryKey: ['agency-creators'],
    queryFn: function() { return agencyGet('/agency/creators', []); },
    refetchInterval: 30000,
  });

  var liveQ = useQuery({
    queryKey: ['agency-live'],
    queryFn: function() { return agencyGet('/agency/live', { channels: [] }); },
    refetchInterval: 15000,
  });

  var analyticsQ = useQuery({
    queryKey: ['agency-analytics'],
    queryFn: function() { return agencyGet('/agency/analytics', {}); },
  });

  var inviteMutation = useMutation({
    mutationFn: function(payload) {
      return fetch(API_BASE + '/agency/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify(payload),
      }).then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('invite failed')); });
    },
    onSuccess: function() {
      toast.success('Invite sent');
      qc.invalidateQueries({ queryKey: ['agency-creators'] });
    },
    onError: function() { toast.error('Could not send invite'); },
  });

  function handleInvite(email, role, done) {
    inviteMutation.mutate({ email: email, role: role }, {
      onSuccess: function() { done(null); },
      onError: function(err) { done(err); },
    });
  }

  var tenant = tenantQ.data || {};
  var plan = tenant.plan_tier || 'starter';
  var isEnterprise = plan === 'enterprise';
  var creators = creatorsQ.data || [];
  var analytics = analyticsQ.data || {};
  var channels = (liveQ.data && liveQ.data.channels) || [];
  var liveNow = Math.max(channels.length, creators.filter(function(c) { return c.is_live; }).length);
  var deniedMsg = accessMessage(denied);

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '24px 16px 80px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: CREAM, ...T }}>Agency Dashboard</h1>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: MUTED, ...T }}>
            {tenant.name || 'Your Agency'} · manage all your creators in one place
          </p>
        </div>
        {isEnterprise ? (
          <button
            onClick={function() { setInviteOpen(true); }}
            style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '10px 18px', borderRadius: 10, border: 'none', background: GOLD, color: BG, fontSize: 12, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', cursor: 'pointer', ...T }}
          >
            <Plus size={14} />
            Invite Creator
          </button>
        ) : null}
      </div>

      {!isEnterprise ? (
        <div style={{ padding: '14px 18px', borderRadius: 12, background: 'rgba(201,168,76,0.07)', border: '1px solid rgba(201,168,76,0.22)', marginBottom: 24, display: 'flex', alignItems: 'center', gap: 10 }}>
          <Crown size={16} color={GOLD} />
          <span style={{ fontSize: 12, color: CREAM, ...T }}>
            Multi-creator team management requires the <strong style={{ color: GOLD }}>Agency / White-Label</strong> plan.{' '}
            <a href="/Pricing" style={{ color: GOLD, textDecoration: 'underline' }}>Upgrade</a>
          </span>
        </div>
      ) : null}

      {deniedMsg ? (
        <div role="alert" data-testid="agency-denied" style={{ padding: '14px 18px', borderRadius: 12, background: 'rgba(255,26,60,0.06)', border: '1px solid rgba(255,26,60,0.3)', marginBottom: 24, fontSize: 12, color: CREAM, ...T }}>
          {deniedMsg}
        </div>
      ) : null}

      {/* KPI row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 28 }}>
        <StatCard icon={<Users size={14} />} label="Creators" value={creators.length} sub={liveNow + ' live right now'} />
        <StatCard icon={<Radio size={14} />} label="Live Streams" value={liveNow} color={liveNow > 0 ? RED : MUTED} sub="active broadcasts" />
        <StatCard icon={<Eye size={14} />} label="Viewers" value={(analytics.total_viewers || 0).toLocaleString()} sub="last 30 days, all creators" />
        <StatCard icon={<DollarSign size={14} />} label="Agency Revenue" value={'$' + Math.floor((analytics.total_revenue_cents || 0) / 100).toLocaleString()} sub="all creators this month" color={GREEN} />
        <StatCard icon={<Clock size={14} />} label="Watch Hours" value={(analytics.total_watch_hours || 0).toLocaleString()} sub="last 30 days" />
      </div>

      {/* Live wall */}
      {channels.length ? (
        <div style={{ marginBottom: 28 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 900, letterSpacing: '0.12em', textTransform: 'uppercase', color: CREAM, ...T }}>Live now</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
            {channels.map(function(ch) { return <LiveCard key={ch.id} ch={ch} />; })}
          </div>
        </div>
      ) : null}

      {/* Creator list */}
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 13, fontWeight: 900, letterSpacing: '0.12em', textTransform: 'uppercase', color: CREAM, ...T }}>Creators</h2>
          {liveNow > 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 99, background: 'rgba(255,26,60,0.1)', border: '1px solid rgba(255,26,60,0.3)' }}>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: RED, boxShadow: '0 0 6px ' + RED }} />
              <span style={{ fontSize: 10, fontWeight: 900, color: RED, letterSpacing: '0.1em', ...T }}>{liveNow} LIVE</span>
            </div>
          ) : null}
        </div>

        {creatorsQ.isLoading ? (
          <p style={{ fontSize: 12, color: MUTED, ...T }}>Loading creators…</p>
        ) : creators.length === 0 ? (
          <div style={{ padding: 32, borderRadius: 16, border: '2px dashed ' + BDR, textAlign: 'center' }}>
            <Users size={28} color={MUTED} style={{ marginBottom: 10 }} />
            <p style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 900, color: CREAM, ...T }}>No creators yet</p>
            <p style={{ margin: '0 0 16px', fontSize: 12, color: MUTED, ...T }}>
              {isEnterprise ? 'Invite creators to manage their streams from your agency dashboard.' : 'Upgrade to Enterprise to manage a team of creators.'}
            </p>
            {isEnterprise ? (
              <button onClick={function() { setInviteOpen(true); }} style={{ padding: '10px 20px', borderRadius: 10, border: 'none', background: GOLD, color: BG, fontSize: 12, fontWeight: 900, cursor: 'pointer', ...T }}>
                Invite First Creator
              </button>
            ) : (
              <a href="/Pricing" style={{ display: 'inline-block', padding: '10px 20px', borderRadius: 10, background: GOLD, color: BG, fontSize: 12, fontWeight: 900, textDecoration: 'none', ...T }}>
                Upgrade to Enterprise
              </a>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {creators.map(function(c) {
              return <CreatorRow key={c.id} creator={c} onInvite={function() { setInviteOpen(true); }} />;
            })}
          </div>
        )}
      </div>

      {inviteOpen ? <InviteModal onClose={function() { setInviteOpen(false); }} onSend={handleInvite} /> : null}
    </div>
  );
}

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Film, Eye, Heart, Share2, Sparkles, DollarSign } from 'lucide-react';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var GOLD = '#D4AF37';
var CREAM = '#F0E8D4';
var CRIMSON = '#800020';
var MUTED = 'rgba(240,232,212,0.42)';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var MONO = { fontFamily: 'DM Mono, monospace' };

function money(n) {
  return '$' + Math.round(n || 0).toLocaleString();
}

function count(n) {
  var v = n || 0;
  if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M';
  if (v >= 1000) return (v / 1000).toFixed(1) + 'K';
  return String(v);
}

function Stat({ icon, label, value, sub }) {
  return (
    <div style={{ padding: 12, borderRadius: 14, border: '1px solid rgba(212,175,55,0.18)', background: 'rgba(255,255,255,0.02)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: GOLD }}>
        {icon}
        <span style={{ fontSize: 9.5, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', ...T }}>{label}</span>
      </div>
      <p style={{ margin: '6px 0 0', fontSize: 20, fontWeight: 900, color: CREAM, ...MONO }}>{value}</p>
      {sub ? <p style={{ margin: '2px 0 0', fontSize: 10, color: MUTED, ...T }}>{sub}</p> : null}
    </div>
  );
}

function SplitRow({ label, tally, creator, platform }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '5px 8px', borderRadius: 8, background: 'rgba(255,255,255,0.03)' }}>
      <span style={{ fontSize: 10, color: MUTED, ...T }}>{label} · {tally}</span>
      <span style={{ fontSize: 10, color: CREAM, ...MONO }}>
        <span style={{ color: GOLD }}>{money(creator)}</span> / {money(platform)}
      </span>
    </div>
  );
}

function Metric({ icon, value }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 3, color: MUTED }}>
      {icon}
      <span style={{ fontSize: 10.5, color: CREAM, ...MONO }}>{value}</span>
    </div>
  );
}

export default function ClipRevenue() {
  var userQ = useQuery({ queryKey: ['clip-revenue-user'], queryFn: function () { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var userId = userQ.data && userQ.data.id;

  var clipsQ = useQuery({
    queryKey: ['clip-revenue-clips', userId],
    enabled: !!userId,
    queryFn: function () {
      return fetch(API_BASE + '/vod/mine', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.vods ? d.vods : []); });
    },
  });

  var clips = clipsQ.data || [];
  var roomIds = [];
  clips.forEach(function (clip) {
    if (clip.room_id && roomIds.indexOf(clip.room_id) < 0) roomIds.push(clip.room_id);
  });

  var reactionsQ = useQuery({
    queryKey: ['clip-revenue-reactions', userId, roomIds.join('|')],
    enabled: !!userId && roomIds.length > 0,
    queryFn: function () {
      return fetch(API_BASE + '/streams/reactions?creator_id=' + encodeURIComponent(userId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; });
    },
  });

  var tipsQ = useQuery({
    queryKey: ['clip-revenue-tips', userId],
    enabled: !!userId,
    queryFn: function () {
      return fetch(API_BASE + '/creator/analytics', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : {}; })
        .then(function(d) { return d && d.recentEarnings ? d.recentEarnings : []; });
    },
  });

  var ordersQ = useQuery({
    queryKey: ['clip-revenue-orders', userId],
    enabled: !!userId,
    queryFn: function () {
      return fetch(API_BASE + '/merch/orders?creator_id=' + encodeURIComponent(userId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; });
    },
  });

  var reactions = reactionsQ.data || [];
  var tips = (tipsQ.data || []).filter(function (t) { return t.status !== 'failed'; });
  var orders = (ordersQ.data || []).filter(function (o) {
    return o.status !== 'cancelled' && o.status !== 'refunded';
  });

  var totalViews = clips.reduce(function (s, c) { return s + (c.view_count || 0); }, 0);
  var totalLikes = clips.reduce(function (s, c) { return s + (c.like_count || 0); }, 0);
  var reactionTotal = reactions.reduce(function (s, r) { return s + (r.count || 0); }, 0);

  var tipsGross = 0;
  var tipsCreator = 0;
  var tipsPlatform = 0;
  tips.forEach(function (t) {
    var g = t.amount || 0;
    tipsGross += g;
    tipsCreator += t.creator_payout != null ? t.creator_payout : g * 0.9;
    tipsPlatform += t.platform_cut != null ? t.platform_cut : g * 0.1;
  });

  var storeGross = 0;
  var storeCreator = 0;
  var storePlatform = 0;
  orders.forEach(function (o) {
    var g = o.total_usd || 0;
    storeGross += g;
    storeCreator += o.creator_payout != null ? o.creator_payout : g * 0.9;
    storePlatform += o.platform_cut != null ? o.platform_cut : g * 0.1;
  });

  var gross = tipsGross + storeGross;
  var creatorTotal = tipsCreator + storeCreator;
  var platformTotal = tipsPlatform + storePlatform;
  var maxViews = clips.reduce(function (m, c) { return Math.max(m, c.view_count || 0); }, 0);
  var loading = userQ.isLoading || clipsQ.isLoading;

  return (
    <div style={{ maxWidth: 960, margin: '0 auto', padding: '18px 16px 96px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Film style={{ width: 16, height: 16, color: GOLD }} />
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: CREAM, letterSpacing: '0.01em', ...T }}>Clip Revenue</h1>
      </div>
      <p style={{ margin: '0 0 18px', fontSize: 12, color: MUTED, ...T }}>
        Views and reactions per clip, with the 90 / 10 split from your tips ledger and store orders.
      </p>

      {loading ? <p style={{ fontSize: 12, color: MUTED, ...T }}>Loading analytics…</p> : null}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" style={{ marginBottom: 20 }}>
        <Stat icon={<Eye size={12} />} label="Clip views" value={count(totalViews)} sub={clips.length + ' clips'} />
        <Stat icon={<Sparkles size={12} />} label="Reactions" value={count(reactionTotal)} sub={count(totalLikes) + ' likes'} />
        <Stat icon={<DollarSign size={12} />} label="Tips 90%" value={money(tipsCreator)} sub={money(tipsGross) + ' gross'} />
        <Stat icon={<DollarSign size={12} />} label="Store 90%" value={money(storeCreator)} sub={orders.length + ' orders'} />
      </div>

      <section style={{ marginBottom: 22 }}>
        <p style={{ margin: '0 0 10px', fontSize: 11, fontWeight: 900, color: GOLD, textTransform: 'uppercase', letterSpacing: '0.14em', ...T }}>
          90 / 10 revenue split
        </p>
        <div style={{ padding: 14, borderRadius: 16, background: 'rgba(8,11,24,0.6)', border: '1px solid rgba(212,175,55,0.16)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
            <span style={{ fontSize: 10, color: MUTED, ...T }}>Gross</span>
            <span style={{ fontSize: 22, fontWeight: 900, color: GOLD, ...MONO }}>{money(gross)}</span>
          </div>
          <div style={{ display: 'flex', height: 10, borderRadius: 99, overflow: 'hidden', background: 'rgba(255,255,255,0.06)', marginBottom: 10 }}>
            <div style={{ width: '90%', background: 'linear-gradient(90deg,' + GOLD + ', #B8860B)' }} />
            <div style={{ width: '10%', background: CRIMSON }} />
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <div style={{ flex: 1, padding: '8px 10px', borderRadius: 10, background: 'rgba(212,175,55,0.12)', border: '1px solid rgba(212,175,55,0.3)' }}>
              <p style={{ margin: 0, fontSize: 9, color: GOLD, letterSpacing: '0.1em', textTransform: 'uppercase', ...T }}>Creator 90%</p>
              <p style={{ margin: '2px 0 0', fontSize: 16, fontWeight: 900, color: CREAM, ...MONO }}>{money(creatorTotal)}</p>
            </div>
            <div style={{ flex: 1, padding: '8px 10px', borderRadius: 10, background: 'rgba(128,0,32,0.22)', border: '1px solid rgba(128,0,32,0.45)' }}>
              <p style={{ margin: 0, fontSize: 9, color: '#E7A9B8', textTransform: 'uppercase', letterSpacing: '0.1em', ...T }}>Platform 10%</p>
              <p style={{ margin: '2px 0 0', fontSize: 16, fontWeight: 900, color: CREAM, ...MONO }}>{money(platformTotal)}</p>
            </div>
          </div>
          <div style={{ display: 'grid', gap: 4 }}>
            <SplitRow label="Tips ledger" tally={tips.length} creator={tipsCreator} platform={tipsPlatform} />
            <SplitRow label="Store orders" tally={orders.length} creator={storeCreator} platform={storePlatform} />
          </div>
        </div>
      </section>

      <section style={{ marginBottom: 22 }}>
        <p style={{ margin: '0 0 10px', fontSize: 11, fontWeight: 900, color: GOLD, textTransform: 'uppercase', letterSpacing: '0.14em', ...T }}>
          Per clip
        </p>
        {clips.length === 0 ? (
          <p style={{ margin: 0, fontSize: 12, color: MUTED, ...T }}>
            {clipsQ.isLoading ? 'Loading clips…' : 'No clips yet. Clips you capture during a show appear here with their views.'}
          </p>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {clips.map(function (clip) {
              var views = clip.view_count || 0;
              var pct = maxViews > 0 ? Math.round((views / maxViews) * 100) : 0;
              return (
                <div key={clip.id} style={{ display: 'flex', gap: 10, padding: 10, borderRadius: 14, background: 'rgba(8,11,24,0.6)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div style={{ width: 54, height: 72, borderRadius: 10, overflow: 'hidden', flexShrink: 0, background: '#07050A' }}>
                    {clip.thumbnail_url ? (
                      <img src={clip.thumbnail_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: GOLD, fontWeight: 900, ...MONO }}>
                        {String(clip.title || '?').charAt(0)}
                      </div>
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 12, fontWeight: 900, color: CREAM, textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...T }}>
                      {clip.title || 'Untitled clip'}
                    </p>
                    <p style={{ margin: '2px 0 6px', fontSize: 10, color: MUTED, ...T }}>
                      {clip.duration_seconds ? Math.round(clip.duration_seconds) + 's' : '—'} · {clip.approval_status || 'pending'}
                    </p>
                    <div style={{ height: 4, borderRadius: 99, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                      <div style={{ width: pct + '%', height: '100%', background: GOLD }} />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexShrink: 0, alignItems: 'center' }}>
                    <Metric icon={<Eye size={11} />} value={count(views)} />
                    <Metric icon={<Heart size={11} />} value={count(clip.like_count)} />
                    <Metric icon={<Share2 size={11} />} value={count(clip.share_count)} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <p style={{ margin: '0 0 10px', fontSize: 11, fontWeight: 900, color: GOLD, textTransform: 'uppercase', letterSpacing: '0.14em', ...T }}>
          Reaction breakdown
        </p>
        {reactions.length === 0 ? (
          <p style={{ margin: 0, fontSize: 12, color: MUTED, ...T }}>
            {reactionsQ.isLoading ? 'Loading reactions…' : 'No reactions yet — they show up here once viewers react in your rooms.'}
          </p>
        ) : (
          <div style={{ display: 'grid', gap: 6 }}>
            {reactions.map(function (row) {
              var pct = reactionTotal > 0 ? Math.round(((row.count || 0) / reactionTotal) * 100) : 0;
              return (
                <div key={row.emoji} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 24, fontSize: 15 }}>{row.emoji}</span>
                  <div style={{ flex: 1, height: 8, borderRadius: 99, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                    <div style={{ width: pct + '%', height: '100%', background: 'linear-gradient(90deg,' + GOLD + ', #B8860B)' }} />
                  </div>
                  <span style={{ fontSize: 11, color: CREAM, minWidth: 58, textAlign: 'right', ...MONO }}>{count(row.count)} · {pct}%</span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
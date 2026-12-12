import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Share2, TrendingUp, Users, Eye, DollarSign, Star, Calendar, ChevronLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { toast } from 'sonner';
import jsPDF from 'jspdf';
import { audienceTiles, audienceShares, shareLine } from '../lib/mediaKit';
import SponsorLinks from '../components/sponsor/SponsorLinks';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var GOLD    = '#C9A84C';
var BG      = '#0E0C09';
var CREAM   = '#F0E8D4';
var CARD    = 'rgba(255,255,255,0.05)';
var BORDER  = 'rgba(255,255,255,0.1)';
var T       = { fontFamily: 'Barlow Condensed, sans-serif' };

function fmt$(cents) {
  return '$' + (cents / 100).toFixed(2);
}

function fmtDate(ts) {
  if (!ts) return 'N/A';
  return new Date(ts).toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
}

function StatCard(props) {
  var icon = props.icon;
  var label = props.label;
  var value = props.value;
  var sub = props.sub;
  var accent = props.accent || GOLD;
  return (
    <div className="mk-card" style={{ background: CARD, border: '1px solid ' + BORDER, borderRadius: 12, padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: accent, fontSize: 13, ...T, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
        {icon}
        <span>{label}</span>
      </div>
      <div style={{ fontSize: 36, fontWeight: 700, color: CREAM, ...T, lineHeight: 1 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: 'rgba(240,232,212,0.5)', ...T }}>{sub}</div>}
    </div>
  );
}

function EngagementBar(props) {
  var label = props.label;
  var value = props.value;
  var max = props.max || 100;
  var pct = max > 0 ? Math.min(100, Math.floor((value / max) * 100)) : 0;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: CREAM, ...T, marginBottom: 4 }}>
        <span style={{ opacity: 0.7 }}>{label}</span>
        <span style={{ color: GOLD }}>{value.toLocaleString()}</span>
      </div>
      <div className="mk-track" style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 4, height: 6, overflow: 'hidden' }}>
        <div className="mk-bar" style={{ width: pct + '%', height: '100%', background: 'linear-gradient(90deg, ' + GOLD + ', #e8c86d)', borderRadius: 4, transition: 'width 0.6s ease' }} />
      </div>
    </div>
  );
}

export default function SponsorMediaKit() {
  var generatingState = useState(false); var generating = generatingState[0]; var setGenerating = generatingState[1];

  var kitQuery = useQuery({
    queryKey: ['sponsor-kit'],
    queryFn: function() {
      return fetch(API_BASE + '/sponsor-kit/me', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('fetch_failed')); });
    },
    retry: 1,
  });

  var kit = kitQuery.data;
  var creator = (kit && kit.creator) || {};
  var stats = (kit && kit.stats) || {};
  var topStreams = (kit && kit.topStreams) || [];
  var byType = (stats && stats.revenueByType) || {};
  var audience = (kit && kit.audience) || null;
  var audienceDays = (kit && kit.audienceDays) || 30;
  var tiles = audienceTiles(audience);
  var split = audienceShares(audience);

  var maxPeak = 0;
  for (var i = 0; i < topStreams.length; i++) {
    if (topStreams[i].peakViewers > maxPeak) maxPeak = topStreams[i].peakViewers;
  }

  function handleDownload() {
    setGenerating(true);
    var doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    var W = doc.internal.pageSize.getWidth();
    var y = 40;
    var H = doc.internal.pageSize.getHeight();
    // Whole page dark first: the kit's light text is unreadable on white.
    doc.setFillColor(14, 12, 9);
    doc.rect(0, 0, W, H, 'F');

    // Header
    doc.setFillColor(14, 12, 9);
    doc.rect(0, 0, W, 90, 'F');
    doc.setFontSize(28);
    doc.setTextColor(201, 168, 76);
    doc.setFont('helvetica', 'bold');
    doc.text('SPONSOR MEDIA KIT', W / 2, y + 10, { align: 'center' });
    doc.setFontSize(14);
    doc.setTextColor(240, 232, 212);
    doc.setFont('helvetica', 'normal');
    doc.text(creator.displayName || 'Creator', W / 2, y + 36, { align: 'center' });
    doc.setFontSize(10);
    doc.setTextColor(150, 140, 120);
    doc.text('seewhylive.online  ·  Generated ' + new Date().toLocaleDateString(), W / 2, y + 54, { align: 'center' });

    y = 110;
    // Stats grid
    doc.setFillColor(30, 28, 25);
    doc.setFillColor(30, 28, 25); // text drawing changes the fill colour
    doc.roundedRect(40, y, (W - 80) / 2 - 8, 70, 6, 6, 'F');
    doc.roundedRect(40 + (W - 80) / 2 + 8, y, (W - 80) / 2 - 8, 70, 6, 6, 'F');

    doc.setFontSize(10); doc.setTextColor(201, 168, 76); doc.setFont('helvetica', 'bold');
    doc.text('TOTAL STREAMS', 56, y + 20);
    doc.setFontSize(24); doc.setTextColor(240, 232, 212);
    doc.text(String(stats.totalStreams || 0), 56, y + 50);

    doc.setFontSize(10); doc.setTextColor(201, 168, 76); doc.setFont('helvetica', 'bold');
    doc.text('AVG PEAK VIEWERS', 56 + (W - 80) / 2 + 8, y + 20);
    doc.setFontSize(24); doc.setTextColor(240, 232, 212);
    doc.text(String(stats.avgPeakViewers || 0), 56 + (W - 80) / 2 + 8, y + 50);

    y += 90;
    doc.setFillColor(30, 28, 25); // text drawing changes the fill colour
    doc.roundedRect(40, y, (W - 80) / 2 - 8, 70, 6, 6, 'F');
    doc.roundedRect(40 + (W - 80) / 2 + 8, y, (W - 80) / 2 - 8, 70, 6, 6, 'F');

    doc.setFontSize(10); doc.setTextColor(201, 168, 76); doc.setFont('helvetica', 'bold');
    doc.text('ALL-TIME PEAK', 56, y + 20);
    doc.setFontSize(24); doc.setTextColor(240, 232, 212);
    doc.text(String(stats.allTimePeakViewers || 0), 56, y + 50);

    doc.setFontSize(10); doc.setTextColor(201, 168, 76); doc.setFont('helvetica', 'bold');
    doc.text('AVG / PEAK VIEWERS', 56 + (W - 80) / 2 + 8, y + 20);
    doc.setFontSize(24); doc.setTextColor(240, 232, 212);
    doc.text((stats.engagementRate || 0) + '%', 56 + (W - 80) / 2 + 8, y + 50);

    y += 100;
    // Last 30 days (per-broadcast stats)
    if (tiles.length) {
      doc.setFontSize(13); doc.setTextColor(201, 168, 76); doc.setFont('helvetica', 'bold');
      doc.text('LAST ' + audienceDays + ' DAYS', 40, y);
      y += 12;
      var cw = (W - 80 - 3 * 8) / 4;
      for (var ai = 0; ai < tiles.length; ai++) {
        var col = ai % 4, row = Math.floor(ai / 4);
        var bx = 40 + col * (cw + 8), by = y + row * 62;
        doc.setFillColor(30, 28, 25);
        doc.roundedRect(bx, by, cw, 54, 5, 5, 'F');
        doc.setFontSize(7.5); doc.setTextColor(201, 168, 76); doc.setFont('helvetica', 'bold');
        doc.text(tiles[ai].label.toUpperCase(), bx + 10, by + 15);
        doc.setFontSize(17); doc.setTextColor(240, 232, 212);
        doc.text(tiles[ai].value, bx + 10, by + 36);
        doc.setFontSize(7); doc.setTextColor(150, 140, 120); doc.setFont('helvetica', 'normal');
        doc.text(doc.splitTextToSize(tiles[ai].sub, cw - 16)[0], bx + 10, by + 48);
      }
      y += Math.ceil(tiles.length / 4) * 62 + 8;
      doc.setFontSize(9); doc.setFont('helvetica', 'normal');
      if (split.sources.length) { doc.setTextColor(201, 168, 76); doc.text('Viewers come from', 40, y); doc.setTextColor(240, 232, 212); doc.text(doc.splitTextToSize(shareLine(split.sources), W - 160)[0], 140, y); y += 14; }
      if (split.devices.length) { doc.setTextColor(201, 168, 76); doc.text('Devices', 40, y); doc.setTextColor(240, 232, 212); doc.text(shareLine(split.devices), 140, y); y += 14; }
      y += 16;
    }
    // Top streams
    doc.setFontSize(13); doc.setTextColor(201, 168, 76); doc.setFont('helvetica', 'bold');
    doc.text('TOP STREAMS', 40, y);
    y += 16;
    doc.setFontSize(9); doc.setTextColor(150, 140, 120);
    doc.setFont('helvetica', 'normal');
    doc.text('Title', 40, y);
    doc.text('Category', W / 2, y);
    doc.text('Peak Viewers', W - 40, y, { align: 'right' });
    y += 10;
    doc.setDrawColor(80, 70, 50);
    doc.line(40, y, W - 40, y);
    y += 14;

    for (var ti = 0; ti < topStreams.length && ti < 5; ti++) {
      var s = topStreams[ti];
      doc.setFontSize(10); doc.setTextColor(240, 232, 212); doc.setFont('helvetica', 'normal');
      var title = (s.title || 'Untitled').slice(0, 38);
      doc.text(title, 40, y);
      doc.text(s.category || 'General', W / 2, y);
      doc.text(String(s.peakViewers || 0), W - 40, y, { align: 'right' });
      y += 20;
    }

    // Footer
    doc.setFillColor(14, 12, 9);
    doc.rect(0, doc.internal.pageSize.getHeight() - 36, W, 36, 'F');
    doc.setFontSize(9); doc.setTextColor(100, 90, 70);
    doc.text('Powered by SeeWhy LIVE  ·  ' + window.location.origin, W / 2, doc.internal.pageSize.getHeight() - 14, { align: 'center' });

    doc.save((creator.displayName || 'creator').replace(/[^a-z0-9]/gi, '_') + '_media_kit.pdf');
    setGenerating(false);
    toast.success('Media kit downloaded!');
  }

  function handleCopyLink() {
    var url = window.location.origin + createPageUrl('SponsorMediaKit') + '?user=' + encodeURIComponent(creator.id || '');
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function() { toast.success('Shareable link copied!'); });
    } else {
      toast.info('Link: ' + url);
    }
  }

  if (kitQuery.isLoading) {
    return (
      <div style={{ minHeight: '100vh', background: BG, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: GOLD, fontSize: 18, ...T }}>Loading media kit…</div>
      </div>
    );
  }

  if (kitQuery.isError) {
    return (
      <div style={{ minHeight: '100vh', background: BG, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 40 }}>
        <Star size={48} color={GOLD} />
        <div style={{ color: CREAM, fontSize: 20, ...T }}>Unable to load media kit</div>
        <div style={{ color: 'rgba(240,232,212,0.5)', fontSize: 14, ...T }}>Please sign in to view your sponsor media kit.</div>
        <Link to={createPageUrl('Login')} style={{ color: GOLD, fontSize: 14, ...T }}>Sign In</Link>
      </div>
    );
  }

  return (
    <div className="mk-root" style={{ minHeight: '100vh', background: BG, color: CREAM, ...T }}>
      <style>{`
        @media print {
          @page { size: A4; margin: 14mm; }
          body { background: #fff !important; }
          .print-hide { display: none !important; }
          .mk-root { min-height: 0 !important; }
          .mk-root, .mk-root * { background: transparent !important; color: #1a1712 !important; border-color: #d8d0c0 !important; box-shadow: none !important; }
          .mk-root svg { color: #8b6914 !important; }
          .mk-page { max-width: 100% !important; padding: 0 !important; }
          .mk-card, .mk-page div[style*="border-radius: 12px"] { break-inside: avoid; }
          .mk-heading { break-after: avoid; }
          .mk-track { background: #e8e2d6 !important; }
          .mk-bar { background: #8b6914 !important; }
          .mk-track, .mk-bar { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .mk-avatar { background: #8b6914 !important; color: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .mk-root a { color: #8b6914 !important; }
        }
      `}</style>
      {/* Nav bar */}
      <div className="print-hide" style={{ background: 'rgba(14,12,9,0.95)', borderBottom: '1px solid ' + BORDER, padding: '12px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'sticky', top: 0, zIndex: 10 }}>
        <Link to={createPageUrl('Dashboard')} style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'rgba(240,232,212,0.6)', textDecoration: 'none', fontSize: 13 }}>
          <ChevronLeft size={16} />
          Dashboard
        </Link>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={handleCopyLink} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', background: 'rgba(255,255,255,0.08)', border: '1px solid ' + BORDER, borderRadius: 8, color: CREAM, cursor: 'pointer', fontSize: 13, ...T }}>
            <Share2 size={14} />
            Share
          </button>
          <button onClick={handleDownload} disabled={generating} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 20px', background: GOLD, border: 'none', borderRadius: 8, color: '#000', cursor: generating ? 'wait' : 'pointer', fontSize: 13, fontWeight: 700, ...T }}>
            <Download size={14} />
            {generating ? 'Generating…' : 'Download PDF'}
          </button>
        </div>
      </div>

      <div className="mk-page" style={{ maxWidth: 900, margin: '0 auto', padding: '40px 24px 80px' }}>
        {/* Creator header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginBottom: 48 }}>
          <div className="mk-avatar" style={{ width: 80, height: 80, borderRadius: '50%', background: 'linear-gradient(135deg, ' + GOLD + ', #8b6914)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32, fontWeight: 700, color: '#000', flexShrink: 0, overflow: 'hidden' }}>
            {creator.avatarUrl
              ? <img src={creator.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : (creator.displayName || '?').charAt(0).toUpperCase()
            }
          </div>
          <div>
            <div style={{ fontSize: 36, fontWeight: 700, color: CREAM, lineHeight: 1.1 }}>{creator.displayName || 'Creator'}</div>
            {creator.bio && <div style={{ fontSize: 15, color: 'rgba(240,232,212,0.6)', marginTop: 6, maxWidth: 500 }}>{creator.bio}</div>}
            <div style={{ display: 'flex', gap: 16, marginTop: 10 }}>
              <span style={{ fontSize: 13, color: GOLD }}>{(creator.followerCount || 0).toLocaleString()} followers</span>
              <span style={{ fontSize: 13, color: 'rgba(240,232,212,0.4)' }}>Member since {fmtDate(creator.memberSince)}</span>
            </div>
          </div>
        </div>

        {/* Key stats */}
        <div className="mk-heading" style={{ marginBottom: 12, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(240,232,212,0.4)' }}>Audience Overview</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 36 }}>
          <StatCard icon={<TrendingUp size={14} />} label="Total Streams" value={(stats.totalStreams || 0).toLocaleString()} />
          <StatCard icon={<Eye size={14} />} label="Avg Peak Viewers" value={(stats.avgPeakViewers || 0).toLocaleString()} sub="per stream" />
          <StatCard icon={<Users size={14} />} label="All-Time Peak" value={(stats.allTimePeakViewers || 0).toLocaleString()} sub="concurrent viewers" />
          <StatCard icon={<Star size={14} />} label="Avg ÷ Peak Viewers" value={(stats.engagementRate || 0) + '%'} sub="how many of the peak stay on average" />
        </div>

        {/* Last 30 days, from per-broadcast stats */}
        <div className="mk-heading" style={{ marginBottom: 12, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(240,232,212,0.4)' }}>Last {audienceDays} days</div>
        {tiles.length ? (
          <div className="mk-section" style={{ marginBottom: 36 }} data-testid="mk-audience">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 16 }}>
              {tiles.map(function(t) { return <StatCard key={t.key} label={t.label} value={t.value} sub={t.sub} />; })}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
              {[['Where viewers come from', split.sources], ['Devices', split.devices]].map(function(g) {
                return (
                  <div key={g[0]} style={{ background: CARD, border: '1px solid ' + BORDER, borderRadius: 12, padding: '20px 24px' }}>
                    <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(240,232,212,0.5)', marginBottom: 14 }}>{g[0]}</div>
                    {g[1].length ? g[1].map(function(r) {
                      return (
                        <div key={r.name} style={{ marginBottom: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: CREAM, marginBottom: 4 }}><span>{r.name}</span><span>{r.pct}%</span></div>
                          <div className="mk-track" style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 4, height: 6 }}><div className="mk-bar" style={{ width: Math.max(2, r.pct) + '%', height: '100%', background: GOLD, borderRadius: 4 }} /></div>
                        </div>
                      );
                    }) : <div style={{ color: 'rgba(240,232,212,0.4)', fontSize: 13 }}>Not enough visits yet.</div>}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div style={{ background: CARD, border: '1px dashed ' + BORDER, borderRadius: 12, padding: '18px 24px', marginBottom: 36, fontSize: 13, color: 'rgba(240,232,212,0.6)' }}>
            Go live to add watch hours, viewers reached, chat and where your audience comes from. Your next broadcast shows up here.
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 36 }}>
          {/* Revenue summary: for the creator only, never printed for sponsors (the PDF leaves it out too) */}
          <div className="print-hide" style={{ background: CARD, border: '1px solid ' + BORDER, borderRadius: 12, padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
              <DollarSign size={16} color={GOLD} />
              <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(240,232,212,0.5)' }}>Revenue Breakdown (30d)</span>
            </div>
            {stats.totalRevenueCents > 0
              ? (
                <div>
                  <div style={{ fontSize: 32, fontWeight: 700, color: GOLD, marginBottom: 16 }}>{fmt$(stats.totalRevenueCents)}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {byType.tip > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><span style={{ opacity: 0.6 }}>Tips</span><span>{fmt$(byType.tip)}</span></div>}
                    {byType.subscription > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><span style={{ opacity: 0.6 }}>Subscriptions</span><span>{fmt$(byType.subscription)}</span></div>}
                    {byType.paywall > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><span style={{ opacity: 0.6 }}>Pay-per-view</span><span>{fmt$(byType.paywall)}</span></div>}
                    {byType.gift > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><span style={{ opacity: 0.6 }}>Gifts</span><span>{fmt$(byType.gift)}</span></div>}
                  </div>
                </div>
              )
              : <div style={{ color: 'rgba(240,232,212,0.3)', fontSize: 13 }}>No revenue data yet — keep streaming!</div>
            }
          </div>

          {/* Top streams */}
          <div style={{ background: CARD, border: '1px solid ' + BORDER, borderRadius: 12, padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
              <Calendar size={16} color={GOLD} />
              <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(240,232,212,0.5)' }}>Top Streams by Viewership</span>
            </div>
            {topStreams.length === 0
              ? <div style={{ color: 'rgba(240,232,212,0.3)', fontSize: 13 }}>No streams yet.</div>
              : topStreams.map(function(s, idx) {
                return (
                  <EngagementBar key={idx} label={s.title} value={s.peakViewers} max={maxPeak} />
                );
              })
            }
          </div>
        </div>

        <SponsorLinks />

        {/* Sponsorship tiers */}
        <div className="mk-heading" style={{ marginBottom: 12, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(240,232,212,0.4)' }}>Sponsorship Opportunities</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 48 }}>
          {[
            { tier: 'Bronze', price: '$250/mo', perks: ['Logo on stream overlay', 'Shoutout each stream', 'Social mention'] },
            { tier: 'Silver', price: '$750/mo', perks: ['Branded panel slot', 'All Bronze perks', 'Dedicated sponsor segment', 'Email newsletter mention'] },
            { tier: 'Gold', price: '$2,000/mo', perks: ['Exclusive category sponsor', 'All Silver perks', 'Co-branded events', 'VOD roll credits', 'Direct outreach to audience'] },
          ].map(function(sp) {
            var isGold = sp.tier === 'Gold';
            return (
              <div key={sp.tier} style={{ background: isGold ? 'rgba(201,168,76,0.1)' : CARD, border: '1px solid ' + (isGold ? GOLD : BORDER), borderRadius: 12, padding: '24px' }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: isGold ? GOLD : CREAM, marginBottom: 4 }}>{sp.tier}</div>
                <div style={{ fontSize: 24, fontWeight: 700, color: CREAM, marginBottom: 16 }}>{sp.price}</div>
                {sp.perks.map(function(perk) {
                  return (
                    <div key={perk} style={{ display: 'flex', gap: 8, fontSize: 13, color: 'rgba(240,232,212,0.7)', marginBottom: 8 }}>
                      <span style={{ color: isGold ? GOLD : '#4ade80', flexShrink: 0 }}>✓</span>
                      {perk}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Contact CTA */}
        <div style={{ background: 'linear-gradient(135deg, rgba(201,168,76,0.12), rgba(201,168,76,0.04))', border: '1px solid rgba(201,168,76,0.3)', borderRadius: 16, padding: '32px', textAlign: 'center' }}>
          <div style={{ fontSize: 24, fontWeight: 700, color: GOLD, marginBottom: 8 }}>Ready to Partner?</div>
          <div style={{ fontSize: 15, color: 'rgba(240,232,212,0.6)', marginBottom: 20 }}>Reach a highly engaged live audience. Contact us to discuss custom sponsorship packages.</div>
          <div className="print-hide" style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button onClick={handleDownload} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 28px', background: GOLD, border: 'none', borderRadius: 10, color: '#000', fontSize: 15, fontWeight: 700, cursor: 'pointer', ...T }}>
              <Download size={16} />
              Download Full Kit (PDF)
            </button>
            <button onClick={handleCopyLink} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 28px', background: 'transparent', border: '1px solid rgba(201,168,76,0.4)', borderRadius: 10, color: GOLD, fontSize: 15, cursor: 'pointer', ...T }}>
              <Share2 size={16} />
              Copy Shareable Link
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { dropWithdrawn } from '@/lib/stripeTip';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { TrendingUp, DollarSign } from 'lucide-react';

var GOLD = '#FFB800';
var CYAN = '#00F5FF';
var GREEN = '#00FF88';
var WARN = '#FF8C00';
var COND = { fontFamily: 'Barlow Condensed, sans-serif' };
var MONO = { fontFamily: 'DM Mono, monospace' };

var DAYS = { '7d': 7, '30d': 30, '1y': 365 };
var SERIES = [
  { key: 'tips', label: 'Tips', color: GOLD },
  { key: 'subs', label: 'Subs', color: CYAN },
  { key: 'paywalls', label: 'Paywalls', color: GREEN },
  { key: 'gifts', label: 'Gifts', color: WARN },
];

var TYPE_MAP = { tip: 'tips', subscription: 'subs', sub: 'subs', ppv: 'paywalls', paywall: 'paywalls', gift: 'gifts' };

function dayKey(d) { return new Date(d).toISOString().slice(0, 10); }

function buildBuckets(timeRange, txRows, giftRows) {
  var days = DAYS[timeRange] || 30;
  var monthly = days > 90;
  var buckets = [];
  var index = new Map();
  var now = new Date();

  var count = monthly ? 12 : days;
  for (var i = count - 1; i >= 0; i--) {
    var d = new Date(now);
    if (monthly) {
      d.setDate(1);
      d.setMonth(d.getMonth() - i);
      var key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      index.set(key, buckets.length);
      buckets.push({ key, label: d.toLocaleDateString(undefined, { month: 'short' }), tips: 0, subs: 0, paywalls: 0, gifts: 0 });
    } else {
      d.setDate(d.getDate() - i);
      var key = dayKey(d);
      index.set(key, buckets.length);
      buckets.push({ key, label: `${d.getMonth() + 1}/${d.getDate()}`, tips: 0, subs: 0, paywalls: 0, gifts: 0 });
    }
  }

  var add = function(dateValue, type, amount) {
    if (!dateValue || !amount) return;
    var d = new Date(dateValue);
    var key = monthly
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      : dayKey(d);
    var i = index.get(key);
    if (i === undefined) return;
    buckets[i][type] += amount;
  };

  txRows.forEach(function(t) {
    add(t.processed_at || t.created_date, TYPE_MAP[t.transaction_type] || null, (t.creator_payout || t.amount || 0));
  });
  giftRows.forEach(function(g) { add(g.created_date, 'gifts', g.creator_cut || g.usd_value || 0); });

  return buckets.map(function(b) { return ({
    tips: Math.round(b.tips * 100) / 100,
    subs: Math.round(b.subs * 100) / 100,
    paywalls: Math.round(b.paywalls * 100) / 100,
    gifts: Math.round(b.gifts * 100) / 100,
    key: b.key,
    label: b.label,
  }); });
}

function ChartTip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  var total = payload.reduce(function(s, p) { return s + (p.value || 0); }, 0);
  return (
    <div className="px-2.5 py-2 rounded-lg" style={{ background: 'var(--cd)', border: '1px solid var(--bd)' }}>
      <p style={{ ...MONO, fontSize: 11, color: 'var(--mu)' }}>{label}</p>
      {payload.filter(function(p) { return p.value > 0; }).map(function(p) { return (
        <p key={p.dataKey} style={{ ...COND, fontSize: 12, color: p.fill, fontWeight: 700 }}>
          {p.name}: ${p.value.toFixed(2)}
        </p>
      ); })}
      <p style={{ ...COND, fontSize: 12, color: 'var(--tx)', fontWeight: 900 }}>Total: ${total.toFixed(2)}</p>
    </div>
  );
}

export default function CreatorRevenueChart({ creatorId, timeRange = '30d' }) {
  var { data: txRows = [], isLoading: txLoading } = useQuery({
    queryKey: ['rev-transactions', creatorId, timeRange],
    queryFn: async function() {
      var res = await base44.entities.Transaction.filter(
        { recipient_id: creatorId },
        { sort: '-created_date', limit: 400 }
      );
      return dropWithdrawn(res.items || []);   // refunded or disputed card payments are not revenue
    },
    enabled: !!creatorId,
  });

  var { data: giftRows = [], isLoading: giftLoading } = useQuery({
    queryKey: ['rev-gifts', creatorId, timeRange],
    queryFn: async function() {
      var res = await base44.entities.GemTransaction.filter(
        { recipient_id: creatorId },
        { sort: '-created_date', limit: 300 }
      );
      return res.items || [];
    },
    enabled: !!creatorId,
  });

  var buckets = React.useMemo(
    function() { return buildBuckets(timeRange, txRows, giftRows); },
    [timeRange, txRows, giftRows]
  );

  var totals = SERIES.reduce(function(acc, s) {
    acc[s.key] = buckets.reduce(function(sum, b) { return sum + b[s.key]; }, 0);
    return acc;
  }, {});
  var grand = Object.values(totals).reduce(function(a, b) { return a + b; }, 0);
  var isLoading = txLoading || giftLoading;

  return (
    <div className="rounded-2xl overflow-hidden"
      style={{ background: 'rgba(7,7,15,0.9)', border: '1px solid var(--bd)' }}>
      <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid var(--bd)' }}>
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4" style={{ color: GOLD }} />
          <p className="font-black uppercase" style={{ ...COND, fontSize: 11, letterSpacing: '0.14em', color: 'rgba(255,255,255,0.45)' }}>
            Revenue Over Time
          </p>
        </div>
        <div className="flex items-center gap-1">
          <DollarSign className="w-3.5 h-3.5" style={{ color: GOLD }} />
          <span style={{ ...COND, fontSize: 15, fontWeight: 900, color: GOLD }}>
            ${grand.toFixed(2)}
          </span>
        </div>
      </div>

      <div className="px-2 pt-3 pb-1" style={{ height: 190 }}>
        {isLoading ? (
          <div className="h-full flex items-center justify-center">
            <p style={{ ...COND, fontSize: 13, color: 'var(--mu)' }}>Loading revenue…</p>
          </div>
        ) : grand === 0 ? (
          <div className="h-full flex items-center justify-center px-6 text-center">
            <p style={{ ...COND, fontSize: 13, color: 'var(--mu)' }}>
              No earnings recorded in this period yet.
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={buckets} margin={{ top: 4, right: 8, left: -22, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.04)" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: '#5A5A7A', fontSize: 9 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
              <YAxis tick={{ fill: '#5A5A7A', fontSize: 9 }} axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
              {SERIES.map(function(s) { return (
                <Bar key={s.key} dataKey={s.key} name={s.label} stackId="rev" fill={s.color} radius={[2, 2, 0, 0]} />
              ); })}
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3" style={{ borderTop: '1px solid var(--bd)' }}>
        {SERIES.map(function(s) { return (
          <div key={s.key} className="flex items-center gap-1.5">
            <span className="rounded-full" style={{ width: 7, height: 7, background: s.color }} />
            <span style={{ ...COND, fontSize: 11, color: 'var(--mu)' }}>
              {s.label} <span style={{ color: 'var(--tx)', fontWeight: 700 }}>${totals[s.key].toFixed(2)}</span>
            </span>
          </div>
        ); })}
      </div>
    </div>
  );
}
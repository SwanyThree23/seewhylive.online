import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, AreaChart, Area, ReferenceLine } from 'recharts';
import SafeResponsiveContainer from '@/components/shared/SafeChart';
import { TrendingUp, TrendingDown, Users, MessageSquare, Heart, Eye, Download, RefreshCw, DollarSign } from 'lucide-react';
var G = '#FFB800';
var BG = '#03030A';
var PANEL = '#0D1022';
var BORDER = 'rgba(255,184,0,0.18)';
function exportCSV(chartData, latestAnalytics) {
  var rows = [['Time', 'Viewers', 'Engagement%', 'Tips$', 'Messages'], ...chartData.map(function (r) {
    return [r.time, r.viewers, r.engagement, r.tips, r.messages];
  })];
  if (latestAnalytics) {
    rows.push([]);
    rows.push(['Summary', '', '', '', '']);
    rows.push(['Total Unique', latestAnalytics.total_viewers || 0]);
    rows.push(['Avg Watch (min)', Math.round(latestAnalytics.average_watch_time || 0)]);
    rows.push(['New Followers', latestAnalytics.new_followers || 0]);
    rows.push(['Engagement%', Math.round(latestAnalytics.engagement_rate || 0)]);
  }
  var csv = rows.map(function (r) {
    return r.join(',');
  }).join('\n');
  var blob = new Blob([csv], {
    type: 'text/csv'
  });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = `stream-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
function Trend({
  current,
  previous,
  unit = ''
}) {
  if (previous == null || previous === 0) return null;
  var delta = (current - previous) / previous * 100;
  var up = delta >= 0;
  var Icon = up ? TrendingUp : TrendingDown;
  var color = up ? '#00FF88' : '#FF2040';
  return <span className="flex items-center gap-0.5 text-[9px] font-bold" style={{
    color
  }}>
      <Icon className="w-3 h-3" />
      {Math.abs(delta).toFixed(0)}%{unit}
    </span>;
}
function StatCard({
  icon: Icon,
  label,
  value,
  unit,
  color,
  previous
}) {
  return <motion.div initial={{
    opacity: 0,
    y: 20
  }} animate={{
    opacity: 1,
    y: 0
  }} className="p-3 rounded-lg" style={{
    background: `${color}15`,
    border: `1px solid ${color}30`
  }}>
      <div className="flex items-center gap-2 mb-1.5">
        <Icon className="w-4 h-4" style={{
        color
      }} />
        <p className="text-[10px] text-white/60 uppercase font-bold flex-1" style={{
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
          {label}
        </p>
        <Trend current={value} previous={previous} />
      </div>
      <p className="text-lg font-black" style={{
      color
    }}>
        {unit === '$' && unit}{typeof value === 'number' ? value.toLocaleString() : '—'}{unit !== '$' && unit}
      </p>
    </motion.div>;
}
var CREATOR_SPLIT = 0.90;
var PLATFORM_FEE = 0.10;
var CHART_TABS = ['viewers', 'chat', 'revenue', 'engagement'];
export default function StreamAnalyticsDashboard({
  roomId
}) {
  var [chartTab, setChartTab] = useState(function () {
    try {
      return localStorage.getItem('analytics_tab') || 'viewers';
    } catch {
      return 'viewers';
    }
  });
  var [lastRefresh, setLastRefresh] = useState(null);
  var {
    data: analytics,
    refetch: refetchAnalytics
  } = useQuery({
    queryKey: ['roomAnalytics', roomId],
    queryFn: function () {
      return base44.entities.RoomAnalytics.filter({
        room_id: roomId
      }, '-timestamp', 24);
    },
    enabled: !!roomId,
    refetchInterval: 30000,
    onSuccess: function () {
      return setLastRefresh(new Date());
    }
  });
  var {
    data: metrics
  } = useQuery({
    queryKey: ['performanceMetrics', roomId],
    queryFn: function () {
      return base44.entities.PerformanceMetric.filter({
        entity_id: roomId
      }, '-timestamp', 50);
    },
    enabled: !!roomId
  });
  useEffect(function () {
    if (analytics) setLastRefresh(new Date());
  }, [analytics]);
  var sorted = [...(analytics || [])].reverse();
  var latestAnalytics = sorted[sorted.length - 1];
  var prevAnalytics = sorted[sorted.length - 2];
  var chartData = sorted.map(function (a) {
    return {
      time: new Date(a.timestamp).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit'
      }),
      viewers: a.viewer_count || 0,
      engagement: a.engagement_rate || 0,
      tips: a.tips_received || 0,
      messages: a.chat_messages || 0
    };
  });
  var totalTips = sorted.reduce(function (s, a) {
    return s + (a.tips_received || 0);
  }, 0);
  var avgWatch = sorted.length ? Math.round(sorted.reduce(function (s, a) {
    return s + (a.average_watch_time || 0);
  }, 0) / sorted.length) : 0;
  var totalMessages = sorted.reduce(function (s, a) {
    return s + (a.chat_messages || 0);
  }, 0);
  var durationMinutes = sorted.length;
  var chatRatePerMin = durationMinutes > 0 ? (totalMessages / durationMinutes).toFixed(1) : 0;
  var creatorPayout = Math.floor(totalTips * CREATOR_SPLIT * 100) / 100;
  var platformCut = Math.floor(totalTips * PLATFORM_FEE * 100) / 100;
  var retentionRate = latestAnalytics && latestAnalytics.peak_viewers ? Math.round((latestAnalytics.viewer_count || 0) / latestAnalytics.peak_viewers * 100) : null;
  var tooltipStyle = {
    contentStyle: {
      background: PANEL,
      border: `1px solid ${BORDER}`,
      borderRadius: 8
    },
    labelStyle: {
      color: 'rgba(255,255,255,0.5)',
      fontSize: 10
    }
  };
  return <div className="space-y-4">
      {/* Header toolbar */}
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-black uppercase tracking-widest" style={{
        color: G,
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
          📊 Stream Analytics
        </h2>
        <div className="flex items-center gap-2">
          {lastRefresh && <span className="text-[10px] text-white/30">
              {lastRefresh.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit'
          })}
            </span>}
          <button onClick={function () {
          return refetchAnalytics();
        }} className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition-all hover:bg-white/10" style={{
          color: G,
          border: `1px solid ${BORDER}`
        }}>
            <RefreshCw className="w-3 h-3" /> Refresh
          </button>
          <button onClick={function () {
          return exportCSV(chartData, latestAnalytics);
        }} className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition-all hover:bg-white/10" style={{
          color: '#00FF88',
          border: '1px solid rgba(0,255,136,0.3)'
        }}>
            <Download className="w-3 h-3" /> CSV
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        <StatCard icon={Eye} label="Viewers" value={latestAnalytics && latestAnalytics.viewer_count || 0} unit="" color={G} previous={prevAnalytics && prevAnalytics.viewer_count} />
        <StatCard icon={Users} label="Peak" value={latestAnalytics && latestAnalytics.peak_viewers || 0} unit="" color="#FFB800" previous={prevAnalytics && prevAnalytics.peak_viewers} />
        <StatCard icon={MessageSquare} label="Chat" value={latestAnalytics && latestAnalytics.chat_messages || 0} unit="" color="#FFB800" previous={prevAnalytics && prevAnalytics.chat_messages} />
        <StatCard icon={DollarSign} label="Tips" value={totalTips} unit="$" color="#FF8C00" previous={null} />
        <StatCard icon={Heart} label="Engagement" value={latestAnalytics && latestAnalytics.engagement_rate || 0} unit="%" color="#00FF88" previous={prevAnalytics && prevAnalytics.engagement_rate} />
      </div>

      {/* Chart tab switcher */}
      <div className="flex gap-1.5">
        {CHART_TABS.map(function (tab) {
        return <button key={tab} onClick={function () {
          setChartTab(tab);
          try {
            localStorage.setItem('analytics_tab', tab);
          } catch {}
        }} className="px-3 py-1 rounded-lg text-[11px] font-bold uppercase transition-all" style={chartTab === tab ? {
          background: `${G}20`,
          color: G,
          border: `1px solid ${G}40`
        } : {
          background: 'rgba(255,255,255,0.03)',
          color: 'rgba(255,255,255,0.35)',
          border: '1px solid rgba(255,255,255,0.08)'
        }}>
            {tab}
          </button>;
      })}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4">
        {chartTab === 'viewers' && <motion.div key="viewers" initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} className="rounded-lg p-4" style={{
        background: BG,
        border: `1px solid ${BORDER}`
      }}>
            <h3 className="text-xs font-bold mb-3" style={{
          color: G,
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>
              📈 Viewer Trend
            </h3>
            <SafeResponsiveContainer width="100%" height={200}>
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="viewerGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={G} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={G} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,184,0,0.08)" />
                <XAxis dataKey="time" tick={{
              fontSize: 9,
              fill: 'rgba(255,255,255,0.3)'
            }} axisLine={false} tickLine={false} />
                <YAxis tick={{
              fontSize: 9,
              fill: 'rgba(255,255,255,0.3)'
            }} axisLine={false} tickLine={false} width={30} />
                <Tooltip {...tooltipStyle} formatter={function (v) {
              return [v.toLocaleString(), 'Viewers'];
            }} />
                <Area type="monotone" dataKey="viewers" stroke={G} strokeWidth={2} fill="url(#viewerGrad)" dot={false} />
              </AreaChart>
            </SafeResponsiveContainer>
          </motion.div>}

        {chartTab === 'chat' && <motion.div key="chat" initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} className="rounded-lg p-4" style={{
        background: BG,
        border: `1px solid ${BORDER}`
      }}>
            <h3 className="text-xs font-bold mb-3" style={{
          color: G,
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>
              💬 Chat Activity
            </h3>
            <SafeResponsiveContainer width="100%" height={200}>
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,184,0,0.08)" />
                <XAxis dataKey="time" tick={{
              fontSize: 9,
              fill: 'rgba(255,255,255,0.3)'
            }} axisLine={false} tickLine={false} />
                <YAxis tick={{
              fontSize: 9,
              fill: 'rgba(255,255,255,0.3)'
            }} axisLine={false} tickLine={false} width={30} />
                <Tooltip {...tooltipStyle} formatter={function (v) {
              return [v, 'Messages'];
            }} />
                <Bar dataKey="messages" fill="#FFB800" radius={[3, 3, 0, 0]} />
              </BarChart>
            </SafeResponsiveContainer>
          </motion.div>}

        {chartTab === 'engagement' && <motion.div key="engagement" initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} className="rounded-lg p-4" style={{
        background: BG,
        border: `1px solid ${BORDER}`
      }}>
            <h3 className="text-xs font-bold mb-3" style={{
          color: '#00FF88',
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>
              ❤️ Engagement Rate
            </h3>
            <SafeResponsiveContainer width="100%" height={200}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,255,136,0.08)" />
                <XAxis dataKey="time" tick={{
              fontSize: 9,
              fill: 'rgba(255,255,255,0.3)'
            }} axisLine={false} tickLine={false} />
                <YAxis tick={{
              fontSize: 9,
              fill: 'rgba(255,255,255,0.3)'
            }} axisLine={false} tickLine={false} width={30} tickFormatter={function (v) {
              return `${v}%`;
            }} />
                <Tooltip {...tooltipStyle} formatter={function (v) {
              return [`${v}%`, 'Engagement'];
            }} />
                <ReferenceLine y={50} stroke="rgba(255,184,0,0.3)" strokeDasharray="4 4" />
                <Line type="monotone" dataKey="engagement" stroke="#00FF88" strokeWidth={2} dot={false} />
              </LineChart>
            </SafeResponsiveContainer>
          </motion.div>}

        {chartTab === 'revenue' && <motion.div key="revenue" initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} className="rounded-lg p-4" style={{
        background: BG,
        border: `1px solid ${BORDER}`
      }}>
            <h3 className="text-xs font-bold mb-3" style={{
          color: '#FF8C00',
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>
              💸 Tips &amp; Revenue
            </h3>
            <SafeResponsiveContainer width="100%" height={200}>
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="tipGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FF8C00" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#FF8C00" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,140,0,0.08)" />
                <XAxis dataKey="time" tick={{
              fontSize: 9,
              fill: 'rgba(255,255,255,0.3)'
            }} axisLine={false} tickLine={false} />
                <YAxis tick={{
              fontSize: 9,
              fill: 'rgba(255,255,255,0.3)'
            }} axisLine={false} tickLine={false} width={30} tickFormatter={function (v) {
              return `$${v}`;
            }} />
                <Tooltip {...tooltipStyle} formatter={function (v) {
              return [`$${v}`, 'Tips'];
            }} />
                <Area type="monotone" dataKey="tips" stroke="#FF8C00" strokeWidth={2} fill="url(#tipGrad)" dot={false} />
              </AreaChart>
            </SafeResponsiveContainer>
          </motion.div>}
      </div>

      {/* Session Summary */}
      <motion.div initial={{
      opacity: 0
    }} animate={{
      opacity: 1
    }} transition={{
      delay: 0.1
    }} className="p-4 rounded-lg" style={{
      background: BG,
      border: `1px solid ${BORDER}`
    }}>
        <h3 className="text-xs font-bold mb-3" style={{
        color: G,
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
          📋 Session Summary
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-[10px]">
          {[{
          label: 'Total Unique',
          value: (latestAnalytics && latestAnalytics.total_viewers || 0).toLocaleString(),
          color: G
        }, {
          label: 'Avg Watch',
          value: `${avgWatch}m`,
          color: '#FFB800'
        }, {
          label: 'New Followers',
          value: (latestAnalytics && latestAnalytics.new_followers || 0).toLocaleString(),
          color: '#00FF88'
        }, {
          label: 'Engagement',
          value: `${Math.round(latestAnalytics && latestAnalytics.engagement_rate || 0)}%`,
          color: '#FF8C00'
        }, {
          label: 'Retention',
          value: retentionRate != null ? `${retentionRate}%` : '—',
          color: retentionRate >= 60 ? '#00FF88' : retentionRate >= 30 ? '#FFB800' : '#FF2040'
        }, {
          label: 'Chat/min',
          value: chatRatePerMin,
          color: '#8B5CF6'
        }, {
          label: 'Your Payout',
          value: `$${creatorPayout.toFixed(2)}`,
          color: '#00FF88'
        }, {
          label: 'Platform (10%)',
          value: `$${platformCut.toFixed(2)}`,
          color: 'rgba(255,255,255,0.3)'
        }].map(function ({
          label,
          value,
          color
        }) {
          return <div key={label} style={{
            background: 'rgba(255,255,255,0.03)',
            border: `1px solid ${BORDER}`
          }} className="p-2.5 rounded">
              <p className="text-white/50 mb-1">{label}</p>
              <p className="font-bold" style={{
              color
            }}>{value}</p>
            </div>;
        })}
        </div>
      </motion.div>
    </div>;
}
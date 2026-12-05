import React, { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus, ChevronLeft, ChevronRight, Calendar, Bell, Share2, Pencil, Trash2, X, Check, RefreshCw, CalendarPlus, ExternalLink, Download
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { toast } from 'sonner';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import ShopDashboard from '../components/merch/ShopDashboard';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import CreatorBridge from '../components/social/CreatorBridge';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import HostAlertCenter from '../components/live/HostAlertCenter';
import ViewerCount from '../components/live/ViewerCount';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var CATEGORIES = [
  { id: 'gaming', label: '🎮 Gaming' }, { id: 'music', label: '🎵 Music' },
  { id: 'education', label: '📚 Education' }, { id: 'talk', label: '🎙 Talk' },
  { id: 'fitness', label: '💪 Fitness' }, { id: 'cooking', label: '🍳 Cooking' },
  { id: 'art', label: '🎨 Art' }, { id: 'tech', label: '💻 Tech' },
  { id: 'irl', label: '📍 IRL' }, { id: 'other', label: '🌟 Other' },
];
var DURATIONS = [
  { label: '30 min', value: 30 }, { label: '1 hr', value: 60 },
  { label: '2 hr', value: 120 }, { label: '3 hr', value: 180 }, { label: '4 hr+', value: 240 },
];
var CAT_COLORS = {
  gaming: '#7B5DA6', music: '#D4854A', education: '#60a5fa', talk: '#34d399',
  fitness: '#fb923c', cooking: '#fbbf24', art: '#C0392B', tech: '#4A8A7A',
  irl: '#6DBF7E', other: '#d4af37',
};

function getDaysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}
function getFirstDayOfMonth(year, month) {
  return new Date(year, month, 1).getDay();
}

// ── Calendar Invite helpers ──────────────────────────────────────────────────

function toICSDate(d) {
  return d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

function generateICS(s) {
  var start = new Date(s.scheduled_start);
  var end = new Date(start.getTime() + (s.estimated_duration_minutes || 60) * 60000);
  var url = window.location.origin + '/' + (s.room_id ? 'Room/' + s.room_id : 'Discover');
  var desc = [
    s.description,
    'Join on SeeWhy LIVE: ' + url,
    'Category: ' + (s.category || 'General'),
  ].filter(Boolean).join('\\n');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SeeWhy LIVE//Stream Scheduler//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + s.id + '@seewhylive.online',
    'DTSTAMP:' + toICSDate(new Date()),
    'DTSTART:' + toICSDate(start),
    'DTEND:' + toICSDate(end),
    'SUMMARY:🔴 ' + s.title,
    'DESCRIPTION:' + desc,
    'URL:' + url,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

function downloadICS(s) {
  var blob = new Blob([generateICS(s)], { type: 'text/calendar;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = s.title.replace(/[^a-z0-9]/gi, '_') + '.ics';
  a.click();
  URL.revokeObjectURL(a.href);
}

function getGoogleCalUrl(s) {
  var start = new Date(s.scheduled_start);
  var end = new Date(start.getTime() + (s.estimated_duration_minutes || 60) * 60000);
  var fmt = function(d) { return d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'; };
  var url = window.location.origin + '/Discover';
  var params = new URLSearchParams({
    action: 'TEMPLATE',
    text: '🔴 ' + s.title,
    dates: fmt(start) + '/' + fmt(end),
    details: (s.description || '') + '\n\nJoin: ' + url,
    location: url,
  });
  return 'https://calendar.google.com/calendar/render?' + params;
}

function getOutlookUrl(s) {
  var start = new Date(s.scheduled_start);
  var end = new Date(start.getTime() + (s.estimated_duration_minutes || 60) * 60000);
  var url = window.location.origin + '/Discover';
  var params = new URLSearchParams({
    rru: 'addevent',
    summary: '🔴 ' + s.title,
    dtstart: start.toISOString(),
    dtend: end.toISOString(),
    description: (s.description || '') + ' | Join: ' + url,
    location: url,
  });
  return 'https://outlook.live.com/calendar/0/action/compose?' + params;
}

function CalendarInviteMenu({ stream }) {
  var [open, setOpen] = React.useState(false);
  return (
    <div className="relative">
      <button
        onClick={function() { setOpen(function(o) { return !o; }); }}
        className="w-8 h-8 rounded-lg bg-white/5 hover:bg-[#7B5DA6]/20 flex items-center justify-center text-white/40 hover:text-[#7B5DA6] transition-all"
        title="Add to Calendar"
      >
        <CalendarPlus className="w-4 h-4" />
      </button>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={function() { setOpen(false); }} />
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: -4 }}
              transition={{ duration: 0.15 }}
              className="absolute right-0 top-10 z-50 rounded-xl overflow-hidden shadow-xl"
              style={{ background: '#0D1022', border: '1px solid rgba(212,175,55,0.25)', minWidth: 180 }}
            >
              <div className="px-3 py-2 border-b border-white/5">
                <p className="text-[10px] uppercase tracking-widest text-white/30 font-bold">Add to Calendar</p>
              </div>
              <button
                onClick={function() { downloadICS(stream); setOpen(false); }}
                className="flex items-center gap-2.5 w-full px-3 py-2.5 text-left hover:bg-white/5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#d4af37]" />
                <span className="text-sm text-white/80">Download .ics</span>
              </button>
              <a
                href={getGoogleCalUrl(stream)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={function() { setOpen(false); }}
                className="flex items-center gap-2.5 w-full px-3 py-2.5 hover:bg-white/5 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#4A8A7A]" />
                <span className="text-sm text-white/80">Google Calendar</span>
              </a>
              <a
                href={getOutlookUrl(stream)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={function() { setOpen(false); }}
                className="flex items-center gap-2.5 w-full px-3 py-2.5 hover:bg-white/5 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#60a5fa]" />
                <span className="text-sm text-white/80">Outlook / Office 365</span>
              </a>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────

function Toggle({ checked, onChange }) {
  return (
    <div onClick={function() { onChange(!checked); }} style={{ width: 40, height: 22, borderRadius: 99, background: checked ? '#800020' : 'rgba(255,255,255,0.1)', position: 'relative', cursor: 'pointer', transition: 'background 0.2s', flexShrink: 0 }}>
      <div style={{ position: 'absolute', top: 3, left: checked ? 21 : 3, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left 0.2s' }} />
    </div>
  );
}

export default function StreamScheduler() {
  var qc = useQueryClient();
  var [viewMode, setViewMode] = useState('month');
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);

  var [calendarDate, setCalendarDate] = useState(new Date());
  var [showForm, setShowForm] = useState(false);
  var [editingStream, setEditingStream] = useState(null);
  var [selectedDay, setSelectedDay] = useState(null);

  var blankForm = {
    title: '', description: '', category: 'gaming',
    scheduled_start: '', estimated_duration_minutes: 60,
    is_recurring: false, recurrence: 'weekly',
    is_public: true,
  };
  var [form, setForm] = useState(blankForm);

  var { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); } });
  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var { data: streams = [] } = useQuery({
    queryKey: ['scheduled-streams', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/schedule', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : { events: [] }; })
        .then(function(d) {
          return ((d && d.events) || []).map(function(ev) {
            return {
              id: ev.id,
              title: ev.title || '',
              description: ev.desc || '',
              category: ev.category || 'gaming',
              scheduled_start: new Date(ev.scheduled_at * 1000).toISOString(),
              status: 'scheduled',
              is_recurring: ev.recurring !== 'none',
              recurrence: ev.recurring || 'none',
              is_public: true,
            };
          });
        });
    },
    enabled: !!user,
  });

  var createMutation = useMutation({
    mutationFn: function(data) {
      return fetch(API_BASE + '/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({
          title: data.title,
          category: data.category,
          desc: data.description,
          scheduled_at: Math.floor(new Date(data.scheduled_start).getTime() / 1000),
          recurring: data.recurrence || 'none',
        }),
      }).then(function(r) { return r.ok ? r.json() : r.json().then(function(e) { throw new Error((e && e.error) || 'Failed'); }); });
    },
    onSuccess: function() {
      qc.invalidateQueries({ queryKey: ['scheduled-streams'] });
      setShowForm(false);
      setForm(blankForm);
      toast.success('Stream scheduled!');
    },
    onError: function(e) { toast.error((e && e.message) || 'Action failed.'); },
  });
  var updateMutation = useMutation({
    mutationFn: function(opts) {
      return fetch(API_BASE + '/schedule/' + opts.id, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({
          title: opts.data.title,
          category: opts.data.category,
          desc: opts.data.description,
          scheduled_at: Math.floor(new Date(opts.data.scheduled_start).getTime() / 1000),
          recurring: opts.data.recurrence || 'none',
        }),
      }).then(function(r) { return r.ok ? r.json() : r.json().then(function(e) { throw new Error((e && e.error) || 'Failed'); }); });
    },
    onSuccess: function() { qc.invalidateQueries({ queryKey: ['scheduled-streams'] }); setShowForm(false); setEditingStream(null); toast.success('Stream updated'); },
    onError: function(e) { toast.error((e && e.message) || 'Action failed.'); },
  });
  var deleteMutation = useMutation({
    mutationFn: function(id) {
      return fetch(API_BASE + '/schedule/' + id, {
        method: 'DELETE',
        headers: { 'Authorization': 'Bearer ' + getToken() },
      }).then(function(r) { return r.ok ? r.json() : r.json().then(function(e) { throw new Error((e && e.error) || 'Failed'); }); });
    },
    onSuccess: function() { qc.invalidateQueries({ queryKey: ['scheduled-streams'] }); toast.success('Stream cancelled'); },
    onError: function(e) { toast.error((e && e.message) || 'Action failed.'); },
  });

  var year = calendarDate.getFullYear();
  var month = calendarDate.getMonth();
  var daysInMonth = getDaysInMonth(year, month);
  var firstDay = getFirstDayOfMonth(year, month);
  var monthName = calendarDate.toLocaleString('default', { month: 'long', year: 'numeric' });

  var streamsByDay = useMemo(function() {
    var map = {};
    streams.forEach(function(s) {
      var d = new Date(s.scheduled_start);
      if (d.getFullYear() === year && d.getMonth() === month) {
        var day = d.getDate();
        if (!map[day]) map[day] = [];
        map[day].push(s);
      }
    });
    return map;
  }, [streams, year, month]);

  var upcomingStreams = streams
    .filter(function(s) { return new Date(s.scheduled_start) > new Date() && s.status === 'scheduled'; })
    .sort(function(a, b) { return new Date(a.scheduled_start) - new Date(b.scheduled_start); });

  var openEdit = function(stream) {
    setEditingStream(stream);
    setForm({
      title: stream.title, description: stream.description || '',
      category: stream.category || 'gaming',
      scheduled_start: (stream.scheduled_start && stream.scheduled_start.slice(0, 16)) || '',
      estimated_duration_minutes: stream.estimated_duration_minutes || 60,
      is_recurring: stream.is_recurring || false,
      recurrence: stream.recurrence || 'weekly',
      is_public: stream.is_public !== false,
    });
    setShowForm(true);
  };

  var handleSave = function() {
    if (!form.title.trim() || !form.scheduled_start) return toast.error('Title and start time required');
    if (new Date(form.scheduled_start) <= new Date()) return toast.error('Scheduled time must be in the future');
    var data = Object.assign({}, form, { creator_id: (user && user.id), scheduled_start: new Date(form.scheduled_start).toISOString() });
    if (editingStream) updateMutation.mutate({ id: editingStream.id, data: data });
    else createMutation.mutate(data);
  };

  var shareStream = function(s) {
    var text = '🔴 I\'m going LIVE: "' + s.title + '" — ' + new Date(s.scheduled_start).toLocaleString() + '\nJoin me at: ' + window.location.origin;
    navigator.clipboard.writeText(text).then(function() { toast.success('Announcement copied!'); }).catch(function() { toast.error('Copy failed.'); });
  };

  var getCountdown = function(dateStr) {
    var diff = new Date(dateStr) - new Date();
    if (diff <= 0) return 'Starting now!';
    var d = Math.floor(diff / 86400000);
    var h = Math.floor((diff % 86400000) / 3600000);
    var m = Math.floor((diff % 3600000) / 60000);
    if (d > 0) return d + 'd ' + h + 'h';
    if (h > 0) return h + 'h ' + m + 'm';
    return m + 'm';
  };

  return (
    <div className="min-h-screen bg-[#080B18] text-white p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-6">

        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#d4af37]">Stream Scheduler</h1>
            <p className="text-sm text-white/50">{upcomingStreams.length} upcoming streams</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex bg-white/5 border border-white/10 rounded-lg overflow-hidden">
              {['month', 'week', 'day'].map(function(v) {
                return (
                  <button key={v} onClick={function() { setViewMode(v); }}
                    className={'px-3 py-1.5 text-xs capitalize transition-all ' + (viewMode === v ? 'bg-[#d4af37] text-black font-bold' : 'text-white/50 hover:text-white')}>
                    {v}
                  </button>
                );
              })}
            </div>
            <button
              onClick={function() { setEditingStream(null); setForm(blankForm); setShowForm(true); }}
              style={{ background: '#D4AF37', color: '#000', fontWeight: 900, padding: '8px 16px', borderRadius: 12, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, textTransform: 'uppercase' }}>
              <Plus className="w-4 h-4" /> Schedule Stream
            </button>
          </div>
        </div>

        {/* Calendar */}
        <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(212,175,55,0.12)', borderRadius: 16 }}>
          <div style={{ padding: '16px 16px 8px' }}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">{monthName}</h2>
              <div className="flex gap-1">
                <button onClick={function() { setCalendarDate(new Date(year, month - 1, 1)); }}
                  className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/60">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button onClick={function() { setCalendarDate(new Date()); }}
                  className="px-3 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-white/60">Today</button>
                <button onClick={function() { setCalendarDate(new Date(year, month + 1, 1)); }}
                  className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/60">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
          <div style={{ padding: 16 }}>
            <div className="grid grid-cols-7 mb-2">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(function(d) {
                return <div key={d} className="text-center text-[10px] text-white/30 uppercase py-1">{d}</div>;
              })}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: firstDay }).map(function(_, i) { return <div key={'empty-' + i} />; })}
              {Array.from({ length: daysInMonth }).map(function(_, i) {
                var day = i + 1;
                var isToday = new Date().getDate() === day && new Date().getMonth() === month && new Date().getFullYear() === year;
                var dayStreams = streamsByDay[day] || [];
                return (
                  <motion.div
                    key={day}
                    whileHover={{ scale: 1.05 }}
                    onClick={function() { setSelectedDay(selectedDay === day ? null : day); }}
                    className={'min-h-[60px] rounded-lg p-1.5 cursor-pointer transition-all border ' + (isToday ? 'border-[#d4af37]/60 bg-[#d4af37]/5' : selectedDay === day ? 'border-white/30 bg-white/5' : 'border-transparent hover:border-white/10 hover:bg-white/3')}
                  >
                    <p className={'text-xs font-semibold mb-1 ' + (isToday ? 'text-[#d4af37]' : 'text-white/60')}>{day}</p>
                    <div className="space-y-0.5">
                      {dayStreams.slice(0, 2).map(function(s) {
                        return (
                          <div key={s.id} className="text-[11px] px-1 py-0.5 rounded truncate font-medium"
                            style={{ background: (CAT_COLORS[s.category] || '#d4af37') + '25', color: CAT_COLORS[s.category] || '#d4af37' }}>
                            {s.title}
                          </div>
                        );
                      })}
                      {dayStreams.length > 2 && (
                        <p className="text-[11px] text-white/30">+{dayStreams.length - 2} more</p>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>

            {/* Day detail */}
            <AnimatePresence>
              {selectedDay && streamsByDay[selectedDay] && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden mt-3 border-t border-white/10 pt-3 space-y-2"
                >
                  <p className="text-xs text-white/40">{monthName.split(' ')[0]} {selectedDay}</p>
                  {streamsByDay[selectedDay].map(function(s) {
                    return (
                      <div key={s.id} className="flex items-center gap-3 p-3 bg-white/5 rounded-xl border border-white/5">
                        <div className="w-2 h-8 rounded-full shrink-0" style={{ background: CAT_COLORS[s.category] || '#d4af37' }} />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm text-white truncate">{s.title}</p>
                          <p className="text-xs text-white/40">{new Date(s.scheduled_start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {s.estimated_duration_minutes}min</p>
                        </div>
                        <div className="flex gap-1.5">
                          <button onClick={function() { openEdit(s); }} className="w-7 h-7 rounded-lg bg-white/5 hover:bg-[#d4af37]/10 flex items-center justify-center text-white/40 hover:text-[#d4af37]">
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button onClick={function() { shareStream(s); }} className="w-7 h-7 rounded-lg bg-white/5 hover:bg-[#4A8A7A]/10 flex items-center justify-center text-white/40 hover:text-[#4A8A7A]">
                            <Share2 className="w-3 h-3" />
                          </button>
                          <CalendarInviteMenu stream={s} />
                        </div>
                      </div>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Upcoming streams list */}
        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-white">Upcoming Streams</h2>
          {upcomingStreams.length === 0 ? (
            <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(212,175,55,0.12)', borderRadius: 16 }}>
              <div style={{ padding: 16 }}>
                <div style={{ padding: '48px 16px', textAlign: 'center' }}>
                  <Calendar className="w-12 h-12 mx-auto text-white/20 mb-3" />
                  <p className="text-white/40">No upcoming streams — schedule your first one!</p>
                </div>
              </div>
            </div>
          ) : (
            upcomingStreams.map(function(s) {
              return (
                <motion.div key={s.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                  <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(212,175,55,0.12)', borderRadius: 16 }}>
                    <div style={{ padding: 16 }}>
                      <div className="flex items-center gap-4">
                        <div className="w-14 h-14 rounded-xl flex items-center justify-center text-2xl shrink-0"
                          style={{ background: (CAT_COLORS[s.category] || '#d4af37') + '20', border: '1px solid ' + (CAT_COLORS[s.category] || '#d4af37') + '40' }}>
                          {(function() { var _cat = CATEGORIES.find(function(c) { return c.id === s.category; }); return (_cat && _cat.label && _cat.label.charAt(0)) || '🎬'; })()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-white truncate">{s.title}</p>
                            {s.is_recurring && (
                              <span style={{ fontSize: 11, padding: '2px 6px', borderRadius: 99, background: 'rgba(212,175,55,0.2)', color: '#7B5DA6', border: '1px solid rgba(212,175,55,0.3)' }}>
                                <RefreshCw className="w-2.5 h-2.5 mr-1 inline" />{s.recurrence}
                              </span>
                            )}
                            {!s.is_public && (
                              <span style={{ fontSize: 11, padding: '2px 6px', borderRadius: 99, background: 'rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.4)', border: '1px solid rgba(255,255,255,0.1)' }}>
                                Private
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-white/50 mt-0.5">{new Date(s.scheduled_start).toLocaleString()} · {s.estimated_duration_minutes}min</p>
                          <div className="flex items-center gap-3 mt-1">
                            <span className="text-xs font-semibold text-[#4A8A7A]">⏱ {getCountdown(s.scheduled_start)}</span>
                            <span className="text-[10px] text-white/30 flex items-center gap-1"><Bell className="w-2.5 h-2.5" />{s.reminder_count || 0} reminders</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button onClick={function() { shareStream(s); }} className="w-8 h-8 rounded-lg bg-white/5 hover:bg-[#4A8A7A]/10 flex items-center justify-center text-white/40 hover:text-[#4A8A7A]">
                            <Share2 className="w-4 h-4" />
                          </button>
                          <CalendarInviteMenu stream={s} />
                          <button onClick={function() { openEdit(s); }} className="w-8 h-8 rounded-lg bg-white/5 hover:bg-[#d4af37]/10 flex items-center justify-center text-white/40 hover:text-[#d4af37]">
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button onClick={function() { if (window.confirm('Cancel this stream?')) deleteMutation.mutate(s.id); }}
                            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-red-900/20 flex items-center justify-center text-white/40 hover:text-[#C0392B]">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })
          )}
        </div>

        {/* Studio Series Scheduling */}
        <div style={{ marginTop: 24, borderRadius: 14, padding: '14px', background: 'rgba(8,11,24,0.95)', border: '1px solid rgba(123,45,139,0.22)' }}>
          <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(176,102,204,0.7)', marginBottom: 10 }}>🎬 Schedule Studio Content</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {[
              { emoji: '🎬', label: 'Micro Drama', sub: 'Episode drops', color: '#7B2D8B', href: 'EpisodeCreatorStudio' },
              { emoji: '🎵', label: 'AI Music', sub: 'Live sessions', color: '#D4AF37', href: 'AIMusic' },
              { emoji: '🎙', label: 'Podcast', sub: 'Episode record', color: '#00A8E8', href: 'PodcastStudio' },
            ].map(function(item) {
              return (
                <Link key={item.href} to={createPageUrl(item.href)} style={{ textDecoration: 'none' }}>
                  <div style={{ borderRadius: 10, padding: '10px 8px', textAlign: 'center', background: item.color + '0D', border: '1px solid ' + item.color + '28', cursor: 'pointer' }}>
                    <div style={{ fontSize: 20, marginBottom: 4 }}>{item.emoji}</div>
                    <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 11, fontWeight: 900, color: item.color }}>{item.label}</p>
                    <p style={{ fontFamily: 'Barlow Condensed, sans-serif', fontSize: 9, color: 'rgba(255,255,255,0.35)', marginTop: 2 }}>{item.sub}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Create/Edit Sheet */}
      <AnimatePresence>
        {showForm && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/70 z-40" onClick={function() { setShowForm(false); setEditingStream(null); }} />
            <motion.div
              initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 20 }}
              className="fixed right-0 top-0 h-full w-full max-w-md bg-[#080B18] border-l border-[rgba(212,175,55,0.2)] z-50 overflow-y-auto"
            >
              <div className="p-6 space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-[#d4af37]">{editingStream ? 'Edit Stream' : 'Schedule New Stream'}</h2>
                  <button onClick={function() { setShowForm(false); setEditingStream(null); }} className="text-white/40 hover:text-white">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Title */}
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <label className="text-xs text-white/50">Stream Title *</label>
                    <span className="text-[10px] text-white/30">{form.title.length}/80</span>
                  </div>
                  <input
                    value={form.title}
                    onChange={function(e) { setForm(function(f) { return Object.assign({}, f, { title: e.target.value.slice(0, 80) }); }); }}
                    placeholder="What are you streaming?"
                    style={{ width: '100%', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 12, padding: '8px 12px', color: 'white', fontSize: 14, outline: 'none' }}
                  />
                </div>

                {/* Description */}
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <label className="text-xs text-white/50">Description</label>
                    <span className="text-[10px] text-white/30">{form.description.length}/500</span>
                  </div>
                  <textarea
                    value={form.description}
                    onChange={function(e) { setForm(function(f) { return Object.assign({}, f, { description: e.target.value.slice(0, 500) }); }); }}
                    rows={3} placeholder="Tell viewers what to expect..."
                    className="w-full bg-white/5 border border-white/20 text-white text-sm rounded-lg px-3 py-2 outline-none focus:border-[#d4af37]/40 placeholder:text-white/25 resize-none"
                  />
                </div>

                {/* Category */}
                <div className="space-y-1.5">
                  <label className="text-xs text-white/50">Category</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CATEGORIES.map(function(c) {
                      return (
                        <button key={c.id} onClick={function() { setForm(function(f) { return Object.assign({}, f, { category: c.id }); }); }}
                          className={'text-left px-3 py-2 rounded-lg border text-xs transition-all ' + (form.category === c.id ? 'border-[#d4af37] bg-[#d4af37]/10 text-white' : 'border-white/10 text-white/50 hover:border-white/20')}>
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Date/Time */}
                <div className="space-y-1.5">
                  <label className="text-xs text-white/50">Date & Time *</label>
                  <input type="datetime-local" value={form.scheduled_start}
                    onChange={function(e) { setForm(function(f) { return Object.assign({}, f, { scheduled_start: e.target.value }); }); }}
                    className="w-full bg-white/5 border border-white/20 text-white text-sm rounded-lg px-3 py-2 outline-none focus:border-[#d4af37]/40 [color-scheme:dark]" />
                </div>

                {/* Duration */}
                <div className="space-y-1.5">
                  <label className="text-xs text-white/50">Estimated Duration</label>
                  <div className="flex gap-1.5 flex-wrap">
                    {DURATIONS.map(function(d) {
                      return (
                        <button key={d.value} onClick={function() { setForm(function(f) { return Object.assign({}, f, { estimated_duration_minutes: d.value }); }); }}
                          className={'px-3 py-1.5 rounded-lg border text-xs transition-all ' + (form.estimated_duration_minutes === d.value ? 'border-[#d4af37] bg-[#d4af37]/10 text-[#d4af37]' : 'border-white/10 text-white/50 hover:border-white/20')}>
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Toggles */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-white">Recurring Stream</p>
                      <p className="text-[10px] text-white/40">Repeat on a schedule</p>
                    </div>
                    <Toggle checked={form.is_recurring} onChange={function(v) { setForm(function(f) { return Object.assign({}, f, { is_recurring: v }); }); }} />
                  </div>
                  {form.is_recurring && (
                    <div style={{ display: 'flex', gap: 8 }}>
                      {[{ v: 'daily', l: 'Daily' }, { v: 'weekly', l: 'Weekly' }, { v: 'biweekly', l: 'Every 2 weeks' }].map(function(opt) {
                        return (
                          <button key={opt.v} onClick={function() { setForm(function(f) { return Object.assign({}, f, { recurrence: opt.v }); }); }}
                            style={{ padding: '6px 14px', borderRadius: 99, fontSize: 11, border: '1px solid ' + (form.recurrence === opt.v ? '#D4AF37' : 'rgba(255,255,255,0.1)'), background: form.recurrence === opt.v ? 'rgba(212,175,55,0.15)' : 'transparent', color: form.recurrence === opt.v ? '#D4AF37' : 'rgba(255,255,255,0.5)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
                            {opt.l}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-white">Public Stream</p>
                      <p className="text-[10px] text-white/40">Visible on discover page</p>
                    </div>
                    <Toggle checked={form.is_public} onChange={function(v) { setForm(function(f) { return Object.assign({}, f, { is_public: v }); }); }} />
                  </div>
                </div>

                {/* Preview Card */}
                <div className="rounded-xl border border-[#d4af37]/20 bg-white/5 p-3">
                  <p className="text-[10px] text-white/30 uppercase mb-2">Preview</p>
                  <div className="flex gap-2">
                    <div className="w-10 h-10 rounded-lg flex items-center justify-center text-lg"
                      style={{ background: (CAT_COLORS[form.category] || '#d4af37') + '20' }}>
                      {(function() { var _cat2 = CATEGORIES.find(function(c) { return c.id === form.category; }); return (_cat2 && _cat2.label && _cat2.label.charAt(0)) || '🎬'; })()}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-white truncate">{form.title || 'Stream Title'}</p>
                      <p className="text-[10px] text-white/40">{form.scheduled_start ? new Date(form.scheduled_start).toLocaleString() : 'Date not set'}</p>
                    </div>
                  </div>
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    onClick={handleSave}
                    disabled={createMutation.isPending || updateMutation.isPending}
                    style={{ background: '#D4AF37', color: '#000', fontWeight: 900, padding: '8px 16px', borderRadius: 12, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontFamily: 'Barlow Condensed, sans-serif', fontSize: 12, textTransform: 'uppercase', flex: 1, justifyContent: 'center' }}>
                    <Check className="w-4 h-4" />
                    {editingStream ? 'Save Changes' : 'Schedule Stream'}
                  </button>
                  <button
                    onClick={function() { setShowForm(false); setEditingStream(null); }}
                    style={{ background: 'transparent', color: 'rgba(255,255,255,0.5)', padding: '8px 16px', borderRadius: 12, border: 'none', cursor: 'pointer' }}>
                    Cancel
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
      <SwanAIRecommendations roomId={null} currentLayout="schedule" viewerCount={0} />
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

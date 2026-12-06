import React, { useState, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Plus, Radio, Bell, Users, Mail, Trophy, Filter, X, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { format, addDays, isSameDay, isToday, startOfMonth, endOfMonth } from 'date-fns';
import { toast } from 'sonner';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';
import StreamAnalyticsDashboard from '../components/streaming/StreamAnalyticsDashboard';
import PreStreamCountdown from '../components/live/PreStreamCountdown';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG   = '#080B18';
var GOLD = '#D4AF37';
var CRIM = '#800020';
var T    = { fontFamily: 'Barlow Condensed, sans-serif' };
var inp  = { width: '100%', padding: '10px 14px', background: 'rgba(8,11,24,0.85)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: '#fff', fontSize: 13, outline: 'none', boxSizing: 'border-box', fontFamily: 'Barlow Condensed, sans-serif' };
var lbl  = { display: 'block', fontSize: 11, fontFamily: 'Barlow Condensed, sans-serif', color: 'rgba(255,255,255,0.4)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6, marginTop: 14 };

var CONTENT_TYPES = ['room', 'event', 'announcement', 'newsletter', 'challenge'];
var RECURRENCES   = ['none', 'daily', 'weekly', 'monthly'];
var FILTERS       = ['all', 'today', 'week', 'month'];

function getTypeIcon(type) {
  switch (type) {
    case 'room':         return <Radio className="w-4 h-4" />;
    case 'event':        return <Users className="w-4 h-4" />;
    case 'announcement': return <Bell className="w-4 h-4" />;
    case 'newsletter':   return <Mail className="w-4 h-4" />;
    case 'challenge':    return <Trophy className="w-4 h-4" />;
    default:             return <Calendar className="w-4 h-4" />;
  }
}

function localDatetimeValue(isoOrMs) {
  var d = new Date(isoOrMs);
  if (isNaN(d.getTime())) return '';
  var pad = function(n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

export default function ContentCalendarPage() {
  var [dateFilter, setDateFilter] = useState('all');
  var [showCreate, setShowCreate]  = useState(false);
  var [saving,     setSaving]      = useState(false);
  var [deleting,   setDeleting]    = useState({});
  var [formData,   setFormData]    = useState({
    content_type: 'room',
    title:        '',
    description:  '',
    scheduled_for: new Date().toISOString(),
    recurrence:   'none',
  });
  var queryClient = useQueryClient();

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
  });

  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var goalMetrics  = useStreamGoalMetrics((user && user.id) || null, activeRoomId);

  var { data: rawEvents = [] } = useQuery({
    queryKey: ['scheduled-content', (user && user.id)],
    queryFn: function() {
      return fetch('/api/schedule', { credentials: 'include' })
        .then(function(r) { return r.ok ? r.json() : { events: [] }; })
        .then(function(d) { return (d && d.events) || []; })
        .catch(function() { return []; });
    },
    enabled: !!(user && user.id),
  });

  var scheduledContent = rawEvents.map(function(ev) {
    return {
      id:           ev.id,
      title:        ev.title || '',
      description:  ev.desc  || '',
      content_type: ev.category || 'room',
      scheduled_for: new Date(ev.scheduled_at * 1000).toISOString(),
      recurrence:   ev.recurring || 'none',
    };
  });

  var filteredContent = scheduledContent.filter(function(item) {
    var now   = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var d     = new Date(item.scheduled_for);
    if (dateFilter === 'today') return isSameDay(d, today);
    if (dateFilter === 'week')  return d >= today && d <= addDays(today, 7);
    if (dateFilter === 'month') return d >= startOfMonth(now) && d <= endOfMonth(now);
    return true;
  });

  var setField = function(k, v) {
    setFormData(function(f) {
      var n = Object.assign({}, f);
      n[k] = v;
      return n;
    });
  };

  var handleCreate = function() {
    if (saving || !formData.title) return;
    setSaving(true);
    var scheduledAtSec = Math.floor(new Date(formData.scheduled_for).getTime() / 1000);
    fetch('/api/schedule', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title:        formData.title,
        category:     formData.content_type,
        desc:         formData.description,
        scheduled_at: scheduledAtSec,
        recurring:    formData.recurrence,
      }),
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d && d.saved) {
          queryClient.invalidateQueries({ queryKey: ['scheduled-content'] });
          setShowCreate(false);
          setFormData({ content_type: 'room', title: '', description: '', scheduled_for: new Date().toISOString(), recurrence: 'none' });
          toast.success('Event scheduled!');
          if (user && user.id) {
            fetch(API_BASE + '/notifications/broadcast', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ message: 'Content event scheduled' }) });
          }
        } else {
          toast.error((d && d.error) || 'Failed to schedule event');
        }
      })
      .catch(function() { toast.error('Network error'); })
      .finally(function() { setSaving(false); });
  };

  var handleDelete = function(id) {
    if (deleting[id]) return;
    if (!window.confirm('Remove this scheduled event?')) return;
    setDeleting(function(prev) {
      var n = Object.assign({}, prev);
      n[id] = true;
      return n;
    });
    fetch('/api/schedule/' + encodeURIComponent(id), {
      method: 'DELETE',
      credentials: 'include',
    })
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d && d.deleted) {
          queryClient.invalidateQueries({ queryKey: ['scheduled-content'] });
          toast.success('Event removed');
        } else {
          toast.error((d && d.error) || 'Failed to remove event');
        }
      })
      .catch(function() { toast.error('Network error'); })
      .finally(function() {
        setDeleting(function(prev) {
          var n = Object.assign({}, prev);
          delete n[id];
          return n;
        });
      });
  };

  return (
    <div className="min-h-screen pb-10" style={{ background: BG }}>
      {/* Header */}
      <div className="sticky top-0 z-20 px-4 py-4 md:px-8 flex items-center justify-between gap-3 border-b"
        style={{ borderColor: 'rgba(212,175,55,0.12)', background: 'rgba(8,11,24,0.97)', backdropFilter: 'blur(12px)' }}>
        <div className="flex items-center gap-3">
          <Calendar className="w-5 h-5" style={{ color: GOLD }} />
          <div>
            <h1 className="text-xl font-black text-white leading-none" style={T}>Content Calendar</h1>
            <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>Schedule and manage your content</p>
          </div>
        </div>
        <button onClick={function() { setShowCreate(true); }}
          className="flex items-center gap-2 px-4 py-2 rounded-xl font-black uppercase text-xs"
          style={{ background: 'linear-gradient(90deg, ' + CRIM + ', ' + GOLD + ')', border: 'none', color: '#000', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
          <Plus className="w-3.5 h-3.5" /> Schedule
        </button>
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-6 pt-6 space-y-5">
        {/* Filter pills */}
        <div className="flex items-center gap-2 flex-wrap">
          <Filter className="w-4 h-4" style={{ color: 'rgba(255,255,255,0.3)' }} />
          {FILTERS.map(function(f) {
            return (
              <button key={f} onClick={function() { setDateFilter(f); }}
                className="px-3 py-1.5 rounded-lg font-black uppercase text-[10px] transition-all capitalize"
                style={Object.assign({}, T, { background: dateFilter === f ? 'rgba(212,175,55,0.12)' : 'rgba(255,255,255,0.04)', border: '1px solid ' + (dateFilter === f ? 'rgba(212,175,55,0.35)' : 'rgba(255,255,255,0.08)'), color: dateFilter === f ? GOLD : 'rgba(255,255,255,0.4)' })}>
                {f === 'all' ? 'All' : f === 'today' ? 'Today' : f === 'week' ? 'This Week' : 'This Month'}
              </button>
            );
          })}
        </div>

        {/* Grid */}
        {filteredContent.length === 0 ? (
          <div className="text-center py-16" style={{ color: 'rgba(255,255,255,0.25)' }}>
            <Calendar className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="font-black uppercase text-sm mb-4" style={T}>No content scheduled for this period</p>
            <button onClick={function() { setShowCreate(true); }}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-black uppercase text-xs mx-auto"
              style={{ background: 'linear-gradient(90deg, ' + CRIM + ', ' + GOLD + ')', border: 'none', color: '#000', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
              <Plus className="w-3.5 h-3.5" /> Schedule Your First Event
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredContent.map(function(item) {
              var scheduledDate  = new Date(item.scheduled_for);
              var isUpcoming     = scheduledDate > new Date();
              var todayHighlight = isToday(scheduledDate);
              var isDel          = !!deleting[item.id];
              return (
                <div key={item.id} className="rounded-2xl p-4 space-y-3"
                  style={{ background: 'rgba(8,11,24,0.9)', border: '1px solid ' + (todayHighlight ? 'rgba(212,175,55,0.35)' : 'rgba(212,175,55,0.08)') }}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2" style={{ color: 'rgba(255,255,255,0.5)' }}>
                      {getTypeIcon(item.content_type)}
                      <span className="text-[10px] font-black uppercase" style={T}>{item.content_type}</span>
                    </div>
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full uppercase"
                      style={Object.assign({}, T, { background: isUpcoming ? 'rgba(74,138,122,0.1)' : 'rgba(255,255,255,0.06)', border: '1px solid ' + (isUpcoming ? 'rgba(74,138,122,0.3)' : 'rgba(255,255,255,0.12)'), color: isUpcoming ? '#4A8A7A' : 'rgba(255,255,255,0.45)' })}>
                      {isUpcoming ? 'upcoming' : 'past'}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-black text-sm text-white" style={T}>{item.title}</h3>
                    {item.description ? <p className="text-xs mt-1 line-clamp-2" style={{ color: 'rgba(255,255,255,0.4)' }}>{item.description}</p> : null}
                  </div>

                  <div className="flex items-center gap-1.5 text-[10px]" style={{ color: 'rgba(255,255,255,0.35)' }}>
                    <Calendar className="w-3 h-3" />
                    <span>{format(scheduledDate, 'MMM d, yyyy')}</span>
                    <span>·</span>
                    <span>{format(scheduledDate, 'h:mm a')}</span>
                  </div>

                  {item.recurrence !== 'none' ? (
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full uppercase"
                      style={Object.assign({}, T, { background: 'rgba(212,175,55,0.08)', border: '1px solid rgba(212,175,55,0.2)', color: GOLD })}>
                      Repeats {item.recurrence}
                    </span>
                  ) : null}

                  <button onClick={function() { handleDelete(item.id); }} disabled={isDel}
                    style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'rgba(192,57,43,0.08)', border: '1px solid rgba(192,57,43,0.2)', borderRadius: 8, padding: '5px 10px', color: '#C0392B', cursor: isDel ? 'not-allowed' : 'pointer', opacity: isDel ? 0.5 : 1, fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    <Trash2 style={{ width: 11, height: 11 }} />
                    {isDel ? 'Removing…' : 'Remove'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Modal */}
      {showCreate ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)' }}
          onClick={function(e) { if (e.target === e.currentTarget) setShowCreate(false); }}>
          <div className="w-full max-w-md rounded-2xl overflow-hidden" style={{ background: 'rgba(8,11,24,0.98)', border: '1px solid rgba(212,175,55,0.2)' }}>
            <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.07)' }}>
              <span className="font-black text-sm text-white" style={T}>Schedule Event</span>
              <button onClick={function() { setShowCreate(false); }} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer' }}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-1">
              <label style={lbl}>Content Type</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {CONTENT_TYPES.map(function(t) {
                  return (
                    <button key={t} onClick={function() { setField('content_type', t); }}
                      style={{ padding: '6px 12px', borderRadius: 99, fontSize: 11, border: '1px solid ' + (formData.content_type === t ? '#D4AF37' : 'rgba(255,255,255,0.1)'), background: formData.content_type === t ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.04)', color: formData.content_type === t ? '#D4AF37' : 'rgba(255,255,255,0.5)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700 }}>
                      {t.charAt(0).toUpperCase() + t.slice(1)}
                    </button>
                  );
                })}
              </div>

              <label style={lbl}>Title</label>
              <input style={inp} value={formData.title}
                onChange={function(e) { setField('title', e.target.value); }}
                placeholder="Enter title" maxLength={100} />

              <label style={lbl}>Description</label>
              <textarea style={Object.assign({}, inp, { height: 72, resize: 'none' })}
                value={formData.description}
                onChange={function(e) { setField('description', e.target.value); }}
                placeholder="Enter description" maxLength={400} />

              <label style={lbl}>Schedule For</label>
              <input type="datetime-local" style={inp}
                value={localDatetimeValue(formData.scheduled_for)}
                onChange={function(e) { setField('scheduled_for', new Date(e.target.value).toISOString()); }} />

              <label style={lbl}>Recurrence</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {RECURRENCES.map(function(r) {
                  return (
                    <button key={r} onClick={function() { setField('recurrence', r); }}
                      style={{ padding: '6px 12px', borderRadius: 99, fontSize: 11, border: '1px solid ' + (formData.recurrence === r ? '#D4AF37' : 'rgba(255,255,255,0.1)'), background: formData.recurrence === r ? 'rgba(212,175,55,0.15)' : 'rgba(255,255,255,0.04)', color: formData.recurrence === r ? '#D4AF37' : 'rgba(255,255,255,0.5)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700 }}>
                      {r.charAt(0).toUpperCase() + r.slice(1)}
                    </button>
                  );
                })}
              </div>

              <button onClick={handleCreate} disabled={saving || !formData.title}
                className="w-full py-3 rounded-xl font-black uppercase text-sm mt-4"
                style={{ background: !formData.title || saving ? 'rgba(128,0,32,0.3)' : 'linear-gradient(90deg, ' + CRIM + ', ' + GOLD + ')', border: 'none', color: !formData.title || saving ? 'rgba(255,255,255,0.3)' : '#000', cursor: !formData.title || saving ? 'default' : 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, letterSpacing: '0.06em' }}>
                {saving ? 'Scheduling…' : 'Schedule Event'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {(user && user.id) ? (
        <div style={{ padding: '12px 16px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={(activeRoom && activeRoom.viewer_count) || 0} />
        </div>
      ) : null}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '12px 16px 24px' }}>
        <StreamAnalyticsDashboard roomId={activeRoomId} isHost={true} isLive={!!activeRoomId} />
        {user ? <PreStreamCountdown room={activeRoom || null} currentUser={user} onGoLive={function() {}} /> : null}
        <SwanAIRecommendations roomId={activeRoomId} currentLayout="default" viewerCount={0} />
      </div>

      {/* Quick links */}
      <div style={{ padding: '0 16px 8px' }}>
        <div style={{ borderRadius: 14, border: '1px solid rgba(201,168,76,0.18)', background: 'rgba(8,11,24,0.95)', padding: '12px 14px' }}>
          <p style={{ fontSize: 10, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'rgba(212,175,75,0.6)', marginBottom: 10 }}>📽 Studio Content</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8, paddingBottom: 12 }}>
            {[
              { emoji: '🎬', label: 'Micro Drama', sub: 'Episode planner',    color: '#7B2D8B', page: 'EpisodeCreatorStudio' },
              { emoji: '🎵', label: 'AI Music',    sub: 'Generate & schedule', color: '#C9A84C', page: 'AIMusic' },
              { emoji: '🎙', label: 'Podcast',     sub: 'Record & release',    color: '#00A8E8', page: 'PodcastStudio' },
            ].map(function(s) {
              return (
                <Link key={s.page} to={createPageUrl(s.page)} style={{ textDecoration: 'none' }}>
                  <div style={{ borderRadius: 10, padding: '10px 8px', background: s.color + '0f', border: '1px solid ' + s.color + '28', textAlign: 'center', cursor: 'pointer' }}>
                    <div style={{ fontSize: 20, marginBottom: 4 }}>{s.emoji}</div>
                    <p style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: '#fff', lineHeight: 1.1 }}>{s.label}</p>
                    <p style={{ fontSize: 9, color: 'rgba(255,255,255,0.35)', marginTop: 2, fontFamily: 'Barlow Condensed, sans-serif' }}>{s.sub}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '8px 16px 28px' }}>
        {[
          { label: '📅 Stream Scheduler', href: 'StreamScheduler'      },
          { label: '📰 Newsletter Hub',   href: 'NewsletterHub'         },
          { label: '📊 Analytics',        href: 'Analytics'             },
          { label: '🎬 Micro Drama',      href: 'EpisodeCreatorStudio'  },
          { label: '🔴 Go Live',          href: 'GoLive'                },
        ].map(function(item) {
          return (
            <Link key={item.href} to={createPageUrl(item.href)} style={{ textDecoration: 'none' }}>
              <span style={{ display: 'block', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', padding: '5px 12px', borderRadius: 99, background: 'rgba(212,175,55,0.07)', border: '1px solid rgba(212,175,55,0.2)', color: GOLD, cursor: 'pointer' }}>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

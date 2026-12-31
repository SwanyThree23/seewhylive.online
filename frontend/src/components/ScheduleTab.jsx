import React, { useState, useEffect } from 'react';
import TemplatePicker from './TemplatePicker.jsx';
import VoiceTypeButton, { appendText } from './VoiceTypeButton.jsx';
import { takeTemplate } from '../templates.js';
import SelectSheet from './SelectSheet.jsx';

var NOW = Date.now();

var INIT_SCHEDULE = [];

var CATS = ['Domino', 'Tournament', 'Podcast', 'Music', 'Education', 'Sports', 'Tech', 'Gaming'];

var CAT_COLORS = {
  Domino: 'var(--gold)', Tournament: '#FF1A3C', Podcast: '#800020',
  Music: 'var(--gold)', Education: 'var(--gold)', Sports: '#12897C',
  Tech: 'var(--gold)', Gaming: 'var(--gold)',
};

var STATUS_COLORS = { LIVE: '#FF1A3C', NEXT: 'var(--gold)', SCHED: 'var(--muted)', ENDED: '#444050' };

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function formatDt(isoStr) {
  var d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  var days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  var dow = days[d.getDay()];
  var h = d.getHours();
  var m = d.getMinutes();
  var ampm = h >= 12 ? 'PM' : 'AM';
  var h12 = h % 12;
  if (h12 === 0) h12 = 12;
  var mStr = m === 0 ? '' : ':' + pad2(m);
  return dow + ' \xB7 ' + h12 + mStr + ' ' + ampm;
}

function diffBadge(isoStr) {
  var diff = new Date(isoStr).getTime() - Date.now();
  if (diff <= 0) return null;
  var totalSec = Math.floor(diff / 1000);
  var days = Math.floor(totalSec / 86400);
  var hours = Math.floor((totalSec % 86400) / 3600);
  var mins = Math.floor((totalSec % 3600) / 60);
  var secs = totalSec % 60;
  if (days >= 1) {
    return 'in ' + days + 'd ' + hours + 'h';
  }
  if (hours >= 1) {
    return 'in ' + hours + 'h ' + mins + 'm';
  }
  if (mins >= 1) {
    return 'in ' + mins + 'm ' + secs + 's';
  }
  return 'in ' + secs + 's';
}

function countdownHeader(isoStr) {
  if (!isoStr) return '--:--:--';
  var diff = new Date(isoStr).getTime() - Date.now();
  if (diff <= 0) return '00:00:00';
  var totalSec = Math.floor(diff / 1000);
  var h = Math.floor(totalSec / 3600);
  var m = Math.floor((totalSec % 3600) / 60);
  var s = totalSec % 60;
  return h + ':' + pad2(m) + ':' + pad2(s);
}

function nextUpcomingTime(schedule) {
  var upcoming = schedule.filter(function(ev) {
    return ev.status !== 'ENDED' && ev.status !== 'LIVE' && new Date(ev.time).getTime() > Date.now();
  });
  if (upcoming.length === 0) return null;
  upcoming.sort(function(a, b) { return new Date(a.time).getTime() - new Date(b.time).getTime(); });
  return upcoming[0].time;
}

function formatLiveDuration(secs) {
  var h = Math.floor(secs / 3600);
  var m = Math.floor((secs % 3600) / 60);
  var s = secs % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

var RECUR_LABELS = { none: 'One-time', weekly: 'Weekly', biweekly: 'Bi-weekly' };
var RECUR_COLORS = { none: 'var(--muted)', weekly: 'var(--gold)', biweekly: 'var(--gold)' };

// Pre-filled X post for an upcoming live. Uses X's public compose link, so the
// creator posts from their own account; no X API key or Premium needed.
export function xAnnounceUrl(ev, origin) {
  var when = new Date(ev.time);
  var whenStr = when.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  var title = String(ev.title || 'my live').slice(0, 120);
  var text = '\uD83D\uDD34 Going live on SeeWhyLIVE: ' + title + ' \u2014 ' + whenStr + '. Come hang out!';
  return 'https://x.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(origin || 'https://seewhylive.online');
}

function rowToEvent(row) {
  return {
    id:        row.id,
    title:     row.title,
    desc:      row.desc || '',
    time:      new Date(row.scheduled_at * 1000).toISOString(),
    status:    'SCHED',
    category:  row.category || 'Domino',
    viewers:   null,
    recurring: row.recurring || 'none',
    fromApi:   true,
  };
}

export default function ScheduleTab({ addToast, isLive, streamInfo }) {
  var [schedule,     setSchedule]     = useState([]);
  var [apiLoaded,    setApiLoaded]    = useState(false);
  var [saving,       setSaving]       = useState(false);
  var [newTitle,     setNewTitle]     = useState('');
  var [newDesc,      setNewDesc]      = useState('');
  var [newTime,      setNewTime]      = useState('');
  var [newCat,       setNewCat]       = useState('Domino');
  var [newRecur,     setNewRecur]     = useState('none');
  // A show handed over from Templates.
  useEffect(function() {
    var t = takeTemplate('schedule');
    if (!t) return;
    if (t.title) setNewTitle(String(t.title).slice(0, 120));
    if (t.desc) setNewDesc(String(t.desc).slice(0, 500));
    if (t.cat && CATS.indexOf(t.cat) !== -1) setNewCat(t.cat);
    if (t.recur === 'weekly' || t.recur === 'none') setNewRecur(t.recur);
    if (addToast) addToast('Template filled in. Change the [brackets], pick a time and save.', 'success');
  }, []);
  var [filterCat,    setFilterCat]    = useState('all');
  var [tick,         setTick]         = useState(0);
  var [countdown,    setCountdown]    = useState(0);
  var [simNextEvent, setSimNextEvent] = useState(0);
  var [reminders,    setReminders]    = useState(function() { try { return JSON.parse(localStorage.getItem('sw_reminders') || '[]'); } catch(e) { return []; } });

  // Load from API on mount
  useEffect(function() {
    var mounted = true;
    var tok = localStorage.getItem('sw_token') || '';
    fetch('/api/schedule', tok ? { headers: { 'Authorization': 'Bearer ' + tok } } : {})
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (!mounted) return;
        var rows = data && Array.isArray(data.events) ? data.events : [];
        setSchedule(rows.map(rowToEvent));
        setApiLoaded(true);
      })
      .catch(function() {
        if (mounted) setApiLoaded(true);
      });
    return function() { mounted = false; };
  }, []);

  // 1-second tick for next-event countdown display
  useEffect(function() {
    var id = setInterval(function() {
      setTick(function(t) { return t + 1; });
    }, 1000);
    return function() { clearInterval(id); };
  }, []);

  // Live duration counter — runs only while isLive
  useEffect(function() {
    if (!isLive) {
      setCountdown(0);
      return;
    }
    var id = setInterval(function() {
      setCountdown(function(c) { return c + 1; });
    }, 1000);
    return function() { clearInterval(id); };
  }, [isLive]);

  // Auto-rotate simNextEvent every 45 seconds while isLive
  useEffect(function() {
    if (!isLive) {
      setSimNextEvent(0);
      return;
    }
    var upcomingList = schedule.filter(function(ev) {
      return ev.status !== 'ENDED' && ev.status !== 'LIVE' && new Date(ev.time).getTime() > Date.now();
    });
    upcomingList.sort(function(a, b) { return new Date(a.time).getTime() - new Date(b.time).getTime(); });
    var maxIdx = upcomingList.length > 0 ? upcomingList.length - 1 : 0;
    var id = setInterval(function() {
      setSimNextEvent(function(prev) { return prev >= maxIdx ? maxIdx : prev + 1; });
    }, 45000);
    return function() { clearInterval(id); };
  }, [isLive, schedule]);

  // 📅 The next 7 days of shows as one calendar file (server: lib/icsCal.js).
  var downloadWeek = function() {
    var tok = localStorage.getItem('sw_token') || '';
    if (!tok) { if (addToast) addToast('Sign in first', 'error'); return; }
    fetch('/api/schedule/week.ics?days=7', { headers: { 'Authorization': 'Bearer ' + tok } })
      .then(function(r) { if (!r.ok) throw new Error('bad'); return r.text(); })
      .then(function(text) {
        var n = (text.match(/BEGIN:VEVENT/g) || []).length;
        if (!n) { if (addToast) addToast('No shows in the next 7 days yet. Add one below first.', 'info'); return; }
        var url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
        var a = document.createElement('a'); a.href = url; a.download = 'my-shows.ics';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function() { URL.revokeObjectURL(url); }, 4000);
        if (addToast) addToast(n + (n === 1 ? ' show' : ' shows') + ' ready: open the file to add ' + (n === 1 ? 'it' : 'them') + ' to your calendar', 'success');
      })
      .catch(function() { if (addToast) addToast('Couldn\'t make the calendar file. Try again.', 'error'); });
  };

  var addEvent = function() {
    if (!newTitle.trim() || !newTime.trim() || saving) return;
    var baseDate = new Date(newTime);
    var occurrences = [{ date: baseDate, suffix: '' }];
    if (newRecur === 'weekly') {
      for (var w = 1; w <= 3; w++) {
        var wt = new Date(newTime);
        wt.setDate(wt.getDate() + w * 7);
        occurrences.push({ date: wt, suffix: ' (Wk ' + (w + 1) + ')' });
      }
    } else if (newRecur === 'biweekly') {
      var bt = new Date(newTime);
      bt.setDate(bt.getDate() + 14);
      occurrences.push({ date: bt, suffix: ' (Wk 3)' });
    }
    setSaving(true);
    var _tok = localStorage.getItem('sw_token') || '';
    var promises = occurrences.map(function(occ) {
      return fetch('/api/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + _tok },
        body: JSON.stringify({
          title:        newTitle + occ.suffix,
          desc:         newDesc.trim() || '',
          category:     newCat,
          scheduled_at: Math.floor(occ.date.getTime() / 1000),
          recurring:    newRecur,
        })
      }).then(function(r) {
        if (!r.ok) return r.json().then(function(d) { throw new Error((d && d.error) || 'Save failed'); });
        return r.json();
      });
    });
    Promise.all(promises).then(function(results) {
      var newEvents = results.map(function(data, i) {
        return {
          id:        data.id || ('s' + Date.now() + i),
          title:     newTitle + occurrences[i].suffix,
          desc:      newDesc.trim(),
          time:      occurrences[i].date.toISOString(),
          status:    'SCHED',
          category:  newCat,
          viewers:   null,
          recurring: newRecur,
          fromApi:   true,
        };
      });
      setSchedule(function(p) { return p.concat(newEvents); });
      setNewTitle('');
      setNewDesc('');
      setNewTime('');
      setNewRecur('none');
      setSaving(false);
      if (addToast) addToast('"' + newTitle + '" scheduled' + (newRecur !== 'none' ? ' (' + newEvents.length + ' dates)' : ''), 'success');
    }).catch(function(e) {
      setSaving(false);
      if (addToast) addToast('Save failed: ' + e.message, 'error');
    });
  }

  var removeEvent = function(id) {
    var ev = schedule.find(function(s) { return s.id === id; });
    var origIdx = schedule.indexOf(ev);
    if (ev && ev.fromApi) {
      var _delTok = localStorage.getItem('sw_token') || '';
      fetch('/api/schedule/' + id, { method: 'DELETE', headers: { 'Authorization': 'Bearer ' + _delTok } })
        .then(function(r) {
          if (!r.ok) {
            if (addToast) addToast('Failed to delete event from server (' + r.status + ')', 'error');
            setSchedule(function(p) {
              var next = p.slice();
              next.splice(Math.min(origIdx, next.length), 0, ev);
              return next;
            });
          }
        })
        .catch(function() { if (addToast) addToast('Failed to delete event from server', 'error'); });
    }
    setSchedule(function(p) { return p.filter(function(s) { return s.id !== id; }); });
  }

  var toggleReminder = function(eventId) {
    var idx = reminders.indexOf(eventId);
    var updated;
    if (idx >= 0) {
      updated = reminders.filter(function(id) { return id !== eventId; });
      if (addToast) addToast('Reminder removed', 'info');
    } else {
      updated = reminders.concat([eventId]);
      if (addToast) addToast('Reminder set!', 'success');
    }
    setReminders(updated);
    localStorage.setItem('sw_reminders', JSON.stringify(updated));
  }

  var setStatus = function(id, status) {
    setSchedule(function(p) {
      return p.map(function(ev) {
        if (ev.id !== id) return ev;
        var next = Object.assign({}, ev, { status: status });
        if (status === 'LIVE') {
          next.viewers = next.viewers || null;
        }
        if (status === 'SCHED' || status === 'ENDED') {
          if (status === 'SCHED') next.viewers = null;
        }
        return next;
      });
    });
  }

  var liveCount = schedule.filter(function(s) { return s.status === 'LIVE'; }).length;
  var nextTime = nextUpcomingTime(schedule);
  var countdownDisplay = countdownHeader(nextTime);
  var recurCount = schedule.filter(function(s) { return s.recurring && s.recurring !== 'none'; }).length;
  var visibleSchedule = filterCat === 'all' ? schedule : schedule.filter(function(s) { return s.category === filterCat; });

  // Determine the first upcoming event index for the LIVE NOW pill
  var upcomingSorted = schedule.filter(function(ev) {
    return ev.status !== 'ENDED' && ev.status !== 'LIVE' && new Date(ev.time).getTime() > Date.now();
  });
  upcomingSorted.sort(function(a, b) { return new Date(a.time).getTime() - new Date(b.time).getTime(); });
  var firstUpcomingId = upcomingSorted.length > 0 ? upcomingSorted[simNextEvent < upcomingSorted.length ? simNextEvent : 0].id : null;

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 430 }}>

      {/* LIVE NOW banner */}
      {isLive && (
        <div style={{ background: 'rgba(255,26,60,.12)', border: '1px solid rgba(255,26,60,.35)', borderRadius: 10, padding: '12px', textAlign: 'center' }}>
          <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 20, color: '#FF1A3C', letterSpacing: 1.5, marginBottom: 4 }}>
            &#x1F534; LIVE NOW
          </div>
          {streamInfo && streamInfo.title ? (
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, color: 'var(--text)', marginBottom: 3, letterSpacing: 0.5 }}>{streamInfo.title}</div>
          ) : null}
          {streamInfo && streamInfo.category ? (
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)', letterSpacing: 1.2, marginBottom: 4 }}>{streamInfo.category.toUpperCase()}</div>
          ) : null}
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 13, color: 'var(--gold-ink)', letterSpacing: 2 }}>
            {formatLiveDuration(countdown)}
          </div>
          <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginTop: 4 }}>STREAM DURATION</div>
        </div>
      )}

      {/* Countdown banner */}
      <div style={{ background: 'linear-gradient(135deg,rgba(var(--gold-rgb),.1),rgba(128,0,32,.1))', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 10, padding: '12px 16px', textAlign: 'center' }}>
        <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1.5, marginBottom: 4 }}>NEXT EVENT IN</div>
        <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 32, color: nextTime ? 'var(--gold)' : '#444050', letterSpacing: 2, lineHeight: 1 }}>
          {nextTime ? countdownDisplay : '--:--:--'}
        </div>
        {nextTime && (
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', marginTop: 4 }}>
            {formatDt(nextTime)}
          </div>
        )}
      </div>

      {/* Header */}
      <div style={{ background: 'rgba(128,0,32,.08)', border: '1px solid rgba(128,0,32,.25)', borderRadius: 10, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 13, color: 'var(--gold-ink)', letterSpacing: 1.5 }}>SCHEDULE MANAGER</div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>{schedule.length} events \xB7 {liveCount} live \xB7 {recurCount} recurring</div>
          <button type="button" onClick={downloadWeek} data-testid="sched-week-ics"
            style={{ marginTop: 6, minHeight: 34, border: '1px solid rgba(var(--gold-rgb),.4)', background: 'rgba(var(--gold-rgb),.1)', borderRadius: 8, padding: '6px 10px', color: 'var(--gold-ink)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            📅 Add my week to calendar
          </button>
        </div>
        {liveCount > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'rgba(255,26,60,.12)', border: '1px solid rgba(255,26,60,.3)', borderRadius: 999, padding: '3px 10px' }}>
            <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#FF1A3C', boxShadow: '0 0 6px #FF1A3C' }} />
            <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 10, color: '#FF6B81' }}>LIVE</span>
          </div>
        )}
      </div>

      {/* Category filter */}
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
        {['all'].concat(CATS).map(function(c) {
          var isActive = filterCat === c;
          var cc = c === 'all' ? 'var(--text)' : (CAT_COLORS[c] || 'var(--gold)');
          return (
            <button key={c} onClick={function() { setFilterCat(c); }}
              style={{ background: isActive ? 'color-mix(in srgb,' + cc + ' 13%,transparent)' : 'rgba(var(--surf-rgb),.6)', border: '1px solid ' + (isActive ? 'color-mix(in srgb,' + cc + ' 33%,transparent)' : 'var(--dim)'), borderRadius: 999, padding: '3px 10px', color: isActive ? cc : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, cursor: 'pointer', letterSpacing: 1 }}>
              {c === 'all' ? 'ALL' : c.toUpperCase()}
            </button>
          );
        })}
      </div>

      {/* Event list */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {apiLoaded && visibleSchedule.length === 0 && (
          <div style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px dashed rgba(var(--gold-rgb),.15)', borderRadius: 10, padding: '24px 16px', textAlign: 'center' }}>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: 'var(--muted)' }}>No events scheduled — add one below</div>
          </div>
        )}
        {visibleSchedule.map(function(ev) {
          var sc = STATUS_COLORS[ev.status] || 'var(--muted)';
          var cc = CAT_COLORS[ev.category] || 'var(--gold)';
          var isUpcoming = ev.status !== 'LIVE' && ev.status !== 'ENDED' && new Date(ev.time).getTime() > Date.now();
          var badge = isUpcoming ? diffBadge(ev.time) : null;
          var isLiveNowEvent = isLive && isUpcoming && ev.id === firstUpcomingId;
          return (
            <div key={ev.id} style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid ' + (ev.status === 'LIVE' || isLiveNowEvent ? 'rgba(255,26,60,.4)' : 'var(--dim)'), borderRadius: 10, padding: '10px 12px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <div style={{ width: 7, height: 7, borderRadius: '50%', background: sc, flexShrink: 0, marginTop: 4, boxShadow: ev.status === 'LIVE' ? '0 0 6px ' + sc : 'none' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: ev.status === 'LIVE' ? 'var(--gold)' : ev.status === 'ENDED' ? '#555060' : 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {ev.title}
                    </div>
                    {isLiveNowEvent && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'rgba(255,26,60,.18)', border: '1px solid rgba(255,26,60,.45)', borderRadius: 999, padding: '2px 8px', flexShrink: 0 }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#FF1A3C', display: 'inline-block', boxShadow: '0 0 5px #FF1A3C' }} />
                        <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, color: '#FF6B81', letterSpacing: 1 }}>LIVE NOW</span>
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span style={{ background: 'color-mix(in srgb,' + cc + ' 9%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + cc + ' 27%,transparent)', borderRadius: 999, padding: '1px 7px', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 9, color: cc }}>
                      {ev.category}
                    </span>
                    <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>
                      {formatDt(ev.time)}
                    </span>
                    {badge && (
                      <span style={{ background: 'rgba(200,255,0,.1)', border: '1px solid rgba(200,255,0,.25)', borderRadius: 999, padding: '1px 7px', fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold)' }}>
                        {badge}
                      </span>
                    )}
                    {ev.recurring && ev.recurring !== 'none' && (
                      <span style={{ background: 'color-mix(in srgb,' + RECUR_COLORS[ev.recurring] + ' 9%,transparent)', border: '1px solid ' + 'color-mix(in srgb,' + RECUR_COLORS[ev.recurring] + ' 27%,transparent)', borderRadius: 999, padding: '1px 7px', fontFamily: "'DM Mono',monospace", fontSize: 7, color: RECUR_COLORS[ev.recurring] }}>
                        &#x1F501; {RECUR_LABELS[ev.recurring].toUpperCase()}
                      </span>
                    )}
                    {ev.status === 'LIVE' && ev.viewers && (
                      <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)' }}>
                        👁 {ev.viewers.toLocaleString()}
                      </span>
                    )}
                  </div>

                  {ev.desc ? (
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11, color: 'var(--muted)', marginTop: 4, lineHeight: 1.4 }}>{ev.desc}</div>
                  ) : null}

                  {/* Reminder button */}
                  {ev.status !== 'LIVE' && ev.status !== 'ENDED' && (
                    <button
                      onClick={function() { toggleReminder(ev.id); }}
                      style={{ background: reminders.indexOf(ev.id) >= 0 ? 'rgba(var(--gold-rgb),.2)' : 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),' + (reminders.indexOf(ev.id) >= 0 ? '.5' : '.2') + ')', borderRadius: 6, padding: '4px 10px', color: reminders.indexOf(ev.id) >= 0 ? 'var(--gold)' : 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer', letterSpacing: 1, marginTop: 4 }}>
                      {reminders.indexOf(ev.id) >= 0 ? 'REMIND SET' : 'REMIND ME'}
                    </button>
                  )}
                  {ev.status === 'SCHED' && new Date(ev.time).getTime() > Date.now() && (
                    <a
                      data-testid="announce-x"
                      href={xAnnounceUrl(ev, window.location.origin)}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ display: 'inline-block', marginLeft: 6, marginTop: 4, background: 'rgba(var(--ink-rgb),.06)', border: '1px solid rgba(var(--ink-rgb),.25)', borderRadius: 6, padding: '4px 10px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 8, letterSpacing: 1, textDecoration: 'none' }}>
                      ANNOUNCE ON X
                    </a>
                  )}

                  {/* Status buttons */}
                  <div style={{ display: 'flex', gap: 5, marginTop: 6, flexWrap: 'wrap' }}>
                    <button
                      onClick={function() { setStatus(ev.id, 'LIVE'); }}
                      disabled={ev.status === 'LIVE'}
                      style={{ background: ev.status === 'LIVE' ? 'rgba(255,26,60,.25)' : 'rgba(255,26,60,.08)', border: '1px solid rgba(255,26,60,' + (ev.status === 'LIVE' ? '.6' : '.25') + ')', borderRadius: 5, padding: '2px 8px', color: '#FF1A3C', fontFamily: "'DM Mono',monospace", fontSize: 7, cursor: ev.status === 'LIVE' ? 'default' : 'pointer', letterSpacing: 1, opacity: ev.status === 'LIVE' ? 1 : 0.75 }}>
                      LIVE
                    </button>
                    <button
                      onClick={function() { setStatus(ev.id, 'ENDED'); }}
                      disabled={ev.status === 'ENDED'}
                      style={{ background: ev.status === 'ENDED' ? 'rgba(68,64,80,.4)' : 'rgba(68,64,80,.1)', border: '1px solid rgba(68,64,80,' + (ev.status === 'ENDED' ? '.8' : '.3') + ')', borderRadius: 5, padding: '2px 8px', color: '#888', fontFamily: "'DM Mono',monospace", fontSize: 7, cursor: ev.status === 'ENDED' ? 'default' : 'pointer', letterSpacing: 1, opacity: ev.status === 'ENDED' ? 1 : 0.75 }}>
                      ENDED
                    </button>
                    <button
                      onClick={function() { setStatus(ev.id, 'SCHED'); }}
                      disabled={ev.status === 'SCHED'}
                      style={{ background: ev.status === 'SCHED' ? 'rgba(61,48,32,.2)' : 'rgba(61,48,32,.06)', border: '1px solid rgba(61,48,32,' + (ev.status === 'SCHED' ? '.5' : '.2') + ')', borderRadius: 5, padding: '2px 8px', color: 'var(--muted)', fontFamily: "'DM Mono',monospace", fontSize: 7, cursor: ev.status === 'SCHED' ? 'default' : 'pointer', letterSpacing: 1, opacity: ev.status === 'SCHED' ? 1 : 0.75 }}>
                      SCHED
                    </button>
                  </div>
                </div>

                <button
                  onClick={function() { removeEvent(ev.id); }}
                  style={{ background: 'none', border: '1px solid var(--dim)', borderRadius: 5, padding: '2px 6px', color: 'var(--muted)', fontSize: 10, cursor: 'pointer', flexShrink: 0 }}>
                  &#x2715;
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add new */}
      <div style={{ background: 'rgba(var(--surf-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 10, padding: '12px 14px' }}>
        <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--gold-ink)', letterSpacing: 1.2, marginBottom: 10 }}>ADD STREAM</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <TemplatePicker use="schedule" testid="schedule-template" hasText={!!(newTitle.trim() || newDesc.trim())}
            onPick={function(t) { if (t.title) setNewTitle(String(t.title).slice(0, 120)); if (t.desc) setNewDesc(String(t.desc).slice(0, 400)); if (t.cat && CATS.indexOf(t.cat) !== -1) setNewCat(t.cat); if (t.recur === 'weekly' || t.recur === 'none') setNewRecur(t.recur); }}
            style={{ alignSelf: 'flex-start', marginBottom: 6 }} />
          <input
            value={newTitle}
            onChange={function(e) { setNewTitle(e.target.value); }}
            placeholder="Stream title..."
            style={{ background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: '8px 12px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12 }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <VoiceTypeButton testid="schedule-voice" addToast={addToast} onText={function(t) { setNewDesc(function(d) { return appendText(d, t).slice(0, 400); }); }} style={{ minHeight: 32, minWidth: 32 }} />
          </div>
          <textarea
            value={newDesc}
            onChange={function(e) { setNewDesc(e.target.value); }}
            placeholder="Description (optional) — shown on the UPCOMING tab so viewers know what to expect…"
            rows={2}
            maxLength={400}
            style={{ background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: '8px 12px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 11, resize: 'vertical' }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="datetime-local"
              value={newTime}
              onChange={function(e) { setNewTime(e.target.value); }}
              style={{ flex: 1, background: 'rgba(var(--bg-rgb),.8)', border: '1px solid var(--dim)', borderRadius: 8, padding: '8px 12px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12, colorScheme: 'dark' }}
            />
            <SelectSheet
              label="Category"
              value={newCat}
              options={CATS}
              onChange={function(v) { setNewCat(v); }}
              style={{ flexShrink: 0 }}
            />
          </div>
          <SelectSheet
            label="Recurrence"
            value={newRecur}
            options={[
              { value: 'none',     label: 'One-time event' },
              { value: 'weekly',   label: 'Weekly recurring (\xD74)' },
              { value: 'biweekly', label: 'Bi-weekly recurring (\xD72)' },
            ]}
            onChange={function(v) { setNewRecur(v); }}
          />
          <button
            onClick={addEvent}
            disabled={!newTitle.trim() || !newTime.trim()}
            style={{ padding: '10px', background: 'rgba(128,0,32,.2)', border: '1px solid rgba(128,0,32,.4)', borderRadius: 8, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: !newTitle.trim() || !newTime.trim() ? 'not-allowed' : 'pointer', opacity: !newTitle.trim() || !newTime.trim() ? 0.5 : 1 }}>
            + SCHEDULE STREAM
          </button>
        </div>
      </div>
    </div>
  );
}

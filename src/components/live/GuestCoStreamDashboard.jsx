/**
 * GuestCoStreamDashboard — Unified host/co-host control center for all 20 panel members.
 * Shows every guest's RTMP destination count, connection quality, stream status, and
 * provides bulk ops + per-guest controls in a single scrollable panel.
 */
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { startStripeTip } from '@/lib/stripeTip';
import NativeSelect from '@/components/shared/NativeSelect';
import {
  Shield, ShieldOff, Mic, MicOff, Video, VideoOff, Radio, Pin, Users, Zap, Crown, Lock, Unlock,
  BarChart2, X, Eye, Hand,
  Copy,
  Timer, DollarSign, Tv,
} from 'lucide-react';
import GuestRTMPPanel from '../streaming/GuestRTMPPanel';

var G       = '#FFB800';
var CRIMSON = '#FF1564';
var PINK    = '#FF2040';
var T       = { fontFamily: 'Barlow Condensed, sans-serif' };

var QUALITY = {
  excellent: { label: 'Excellent', color: '#00FF88', bg: 'rgba(34,197,94,0.1)' },
  good:      { label: 'Good',      color: G,         bg: `rgba(255,184,0,0.1)` },
  warning:   { label: 'Weak',      color: '#FFB800', bg: 'rgba(245,158,11,0.1)' },
  critical:  { label: 'Critical',  color: '#FF2040', bg: 'rgba(239,68,68,0.1)'  },
  offline:   { label: 'Offline',   color: '#555',    bg: 'rgba(80,80,80,0.1)'   },
};

var PLATFORM_COLORS = { YT: '#FF0000', TW: '#9147FF', FB: '#1877F2', TK: '#010101' };

function useNetworkHealth(_id, streaming) {
  // Real network stats require WebRTC getStats() integration — zeroed until wired up
  return streaming
    ? { bitrate: 0, latency: 0, fps: 0, quality: 'good', destinations: 0 }
    : { bitrate: 0, latency: 0, fps: 0, quality: 'offline', destinations: 0 };
}

function useStageTimer(joinedAt) {
  var [secs, setSecs] = useState(0);
  useEffect(function() {
    var start = joinedAt ? new Date(joinedAt).getTime() : Date.now();
    var tick = function() { setSecs(Math.floor((Date.now() - start) / 1000)); };
    tick();
    var id = setInterval(tick, 1000);
    return function() { clearInterval(id); };
  }, [joinedAt]);
  var m = Math.floor(secs / 60), s = secs % 60;
  var color = secs > 600 ? '#FF2040' : secs > 300 ? '#FFB800' : 'rgba(255,255,255,0.3)';
  return { label: `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`, color };
}

function GuestCard({ participant, isHost, roomId, onSpotlight, spotlitId, raisedHands, index }) {
  var [muted, setMuted]     = useState(participant.is_muted || false);
  var [vidOff, setVidOff]   = useState(false);
  var [showRTMP, setShowRTMP] = useState(false);
  var [showTip, setShowTip] = useState(false);
  var [tipAmount, setTipAmount] = useState(5);
  var health     = useNetworkHealth(participant.id, participant.is_streaming);
  var stageTimer = useStageTimer(participant.joined_at);
  var q       = QUALITY[health.quality] || QUALITY.offline;
  var isCoHost  = participant.role === 'co-host';
  var isHostP   = participant.role === 'host';
  var isSpotlit = spotlitId === participant.id;
  var isRaised  = raisedHands.has(participant.user_id);
  var qc = useQueryClient();

  var platforms = useMemo(function() {
    var all = ['YT','TW','FB','TK'];
    return all.slice(0, Math.min(health.destinations, 3));
  }, [health.destinations]);

  var viewerCountRef = useRef(0);

  var promote = useMutation({
    mutationFn: function() { return base44.entities.Participant.update(participant.id, {
      role: isCoHost ? 'guest' : 'co-host',
    }); },
    onSuccess: function() { toast.success(participant.user_name + ' role updated'); qc.invalidateQueries(['participants', roomId]); },
  });

  var muteToggle = useMutation({
    mutationFn: function() { return base44.entities.Participant.update(participant.id, { is_muted: !muted }); },
    onSuccess: function() { setMuted(function(m) { return !m; }); },
  });

  var kick = useMutation({
    mutationFn: function() { return base44.entities.Participant.update(participant.id, { status: 'removed' }); },
    onSuccess: function() { toast.info(participant.user_name + ' removed'); qc.invalidateQueries(['participants', roomId]); },
  });

  // A real card tip to the guest through Stripe Checkout (90% to the guest).
  var [tipOpening, setTipOpening] = useState(false);
  var sendTip = function() {
    if (tipOpening) return;
    setTipOpening(true);
    base44.auth.me().then(function(me) {
      return startStripeTip({
        creatorId: participant.user_id,
        creatorName: participant.user_name,
        roomId: roomId,
        amountUsd: Number(tipAmount),
        kind: 'tip',
        label: 'Tip for ' + (participant.user_name || 'guest'),
        sender: me,
      });
    }).catch(function(err) { setTipOpening(false); toast.error((err && err.message) || 'Tip failed'); });
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 12 }}
      transition={{ delay: index * 0.03 }}
      style={{
        background: isSpotlit ? `${G}08` : 'rgba(255,255,255,0.025)',
        border: `1px solid ${isSpotlit ? G + '30' : 'rgba(255,255,255,0.05)'}`,
        borderRadius: 8, overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px' }}>
        <span style={{ ...T, color: 'rgba(255,255,255,0.2)', fontSize: 9, fontWeight: 900, width: 14, flexShrink: 0, textAlign: 'center' }}>
          {index + 1}
        </span>

        <div style={{ position: 'relative', flexShrink: 0 }}>
          <div style={{
            width: 28, height: 28, borderRadius: '50%',
            background: `linear-gradient(135deg, ${isHostP ? '#4a3000' : isCoHost ? '#003040' : CRIMSON}, #03030A)`,
            border: `1.5px solid ${isHostP ? G : isCoHost ? '#FFB800' : 'rgba(255,255,255,0.1)'}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 10, fontWeight: 900, color: isHostP ? G : isCoHost ? '#FFB800' : '#fff', ...T,
          }}>
            {participant.user_avatar
              ? <img src={participant.user_avatar} style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
              : (participant.user_name || '?')[0].toUpperCase()}
          </div>
          <div style={{
            position: 'absolute', bottom: -1, right: -1,
            width: 8, height: 8, borderRadius: '50%',
            background: q.color, border: '1.5px solid #03030A',
          }} />
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            {isHostP && <Crown style={{ width: 9, height: 9, color: G }} />}
            {isCoHost && <Shield style={{ width: 9, height: 9, color: '#FFB800' }} />}
            <span style={{ ...T, color: '#fff', fontSize: 11, fontWeight: 900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {participant.user_name || 'Guest'}
            </span>
            {isRaised && <span style={{ fontSize: 10 }}>✋</span>}
            <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
              <Timer style={{ width: 8, height: 8, color: stageTimer.color }} />
              <span style={{ ...T, fontSize: 9, color: stageTimer.color, fontWeight: 700 }}>{stageTimer.label}</span>
            </div>
            {participant.is_streaming && (
              <>
                <span style={{ ...T, color: '#dc2626', fontSize: 9, fontWeight: 900, flexShrink: 0 }}>LIVE</span>
                <span style={{ ...T, color: 'rgba(255,255,255,0.3)', fontSize: 9, flexShrink: 0 }}>
                  👁 {viewerCountRef.current}
                </span>
              </>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            {participant.is_streaming ? (
              <>
                <span style={{ ...T, color: q.color, fontSize: 9 }}>{health.bitrate} kbps</span>
                <span style={{ ...T, color: 'rgba(255,255,255,0.3)', fontSize: 9 }}>{health.latency}ms</span>
              </>
            ) : (
              <span style={{ ...T, color: 'rgba(255,255,255,0.25)', fontSize: 9 }}>{isHostP ? 'host' : isCoHost ? 'co-host' : 'guest'}</span>
            )}
          </div>
        </div>

        {participant.is_streaming && health.destinations > 0 && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 3,
            background: `${G}15`, border: `1px solid ${G}30`,
            borderRadius: 5, padding: '2px 6px', flexShrink: 0,
          }}>
            <Radio style={{ width: 8, height: 8, color: G }} />
            <span style={{ ...T, color: G, fontSize: 9, fontWeight: 900 }}>{health.destinations}</span>
          </div>
        )}

        {participant.is_streaming && health.destinations > 0 && (
          <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
            {platforms.map(function(pl) { return (
              <div key={pl} style={{
                width: 16, height: 16, borderRadius: '50%',
                background: PLATFORM_COLORS[pl],
                border: '1.5px solid rgba(255,255,255,0.3)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 7, fontWeight: 900, color: '#fff', ...T,
              }}>
                {pl[0]}
              </div>
            ); })}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
          <CBtn icon={muted ? MicOff : Mic} color={muted ? '#FF2040' : 'rgba(255,255,255,0.4)'}
            active={muted} onClick={function() { muteToggle.mutate(); }} />
          <CBtn icon={vidOff ? VideoOff : Video} color={vidOff ? '#FF2040' : 'rgba(255,255,255,0.4)'}
            active={vidOff} onClick={function() { setVidOff(function(v) { return !v; }); }} />
          <CBtn icon={Pin} color={isSpotlit ? G : 'rgba(255,255,255,0.35)'} active={isSpotlit}
            onClick={function() { if (onSpotlight) onSpotlight(isSpotlit ? null : participant.id); }} />
          {!isHostP && isHost && (
            <CBtn icon={Zap} color={PINK} title="Give Floor"
              onClick={function() {
                if (onSpotlight) onSpotlight(participant.id);
                base44.entities.Participant.update(participant.id, { is_muted: false }).catch(function() {});
                toast.success(`🎙️ Floor given to ${participant.user_name}`);
              }} />
          )}
          {isHost && (
            <CBtn icon={DollarSign} color={showTip ? G : 'rgba(255,255,255,0.35)'} active={showTip}
              onClick={function() { setShowTip(function(v) { return !v; }); }} title="Tip Guest" />
          )}
          {!isHostP && isHost && (
            <CBtn icon={isCoHost ? ShieldOff : Shield} color={isCoHost ? '#FFB800' : 'rgba(255,255,255,0.35)'}
              active={isCoHost} onClick={function() { promote.mutate(); }} />
          )}
          {!isHostP && isHost && (
            <CBtn icon={X} color="#FF2040" onClick={function() { kick.mutate(); }} />
          )}
          {isHost && !isHostP && (
            <CBtn icon={Tv} color={showRTMP ? G : 'rgba(255,255,255,0.35)'} active={showRTMP}
              onClick={function() { setShowRTMP(function(v) { return !v; }); }} title="Guest Destinations" />
          )}
        </div>
      </div>

      <AnimatePresence>
        {showRTMP && !isHostP && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            style={{ overflow: 'hidden' }}
          >
            <div style={{
              padding: '8px 10px 10px',
              borderTop: '1px solid rgba(255,255,255,0.05)',
              background: 'rgba(0,0,0,0.3)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 6 }}>
                <Tv style={{ width: 10, height: 10, color: G }} />
                <span style={{ ...T, color: G, fontSize: 9, fontWeight: 900, letterSpacing: 0.5 }}>
                  {participant.user_name}'s STREAM DESTINATIONS
                </span>
              </div>
              <GuestRTMPPanel userId={participant.user_id} participantId={participant.id} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showTip && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            style={{ overflow: 'hidden' }}
          >
            <div style={{
              display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap',
              padding: '6px 10px 8px 52px',
              borderTop: '1px solid rgba(255,255,255,0.05)',
              background: 'rgba(0,0,0,0.2)',
            }}>
              {[1, 5, 10, 25].map(function(amt) { return (
                <button key={amt} onClick={function() { setTipAmount(amt); }} style={{
                  ...T, padding: '3px 9px', borderRadius: 99, fontSize: 10, fontWeight: 900, cursor: 'pointer',
                  background: tipAmount === amt ? `${G}25` : 'rgba(255,255,255,0.05)',
                  color: tipAmount === amt ? G : 'rgba(255,255,255,0.5)',
                  border: tipAmount === amt ? `1px solid ${G}50` : '1px solid rgba(255,255,255,0.1)',
                }}>
                  ${amt}
                </button>
              ); })}
              <button onClick={sendTip} disabled={tipOpening} style={{
                ...T, padding: '3px 12px', borderRadius: 99, fontSize: 10, fontWeight: 900, cursor: tipOpening ? 'not-allowed' : 'pointer', opacity: tipOpening ? 0.7 : 1,
                background: `linear-gradient(90deg, ${CRIMSON}, ${G})`, color: '#fff', border: 'none',
              }}>
                {tipOpening ? 'Opening checkout…' : 'Send Tip'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {participant.is_streaming && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 6,
          padding: '4px 10px 6px 52px',
          borderTop: '1px solid rgba(255,255,255,0.04)',
        }}>
          <div style={{
            flex: 1, height: 4, borderRadius: 2, overflow: 'hidden',
            background: 'rgba(255,255,255,0.06)',
          }}>
            <div style={{
              height: '100%', borderRadius: 2,
              width: `${Math.min(100, (health.latency / 300) * 100)}%`,
              background: q.color, transition: 'width 0.6s',
            }} />
          </div>
          <span style={{ ...T, color: q.color, fontSize: 9, fontWeight: 700, whiteSpace: 'nowrap' }}>
            {q.label}
          </span>
          <span style={{ ...T, color: 'rgba(255,255,255,0.25)', fontSize: 9 }}>
            {health.fps} fps
          </span>
        </div>
      )}
    </motion.div>
  );
}

function CBtn({ icon: Icon, color, active, onClick, title }) {
  return (
    <button onClick={onClick} title={title} style={{
      width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: active ? `${color}18` : 'rgba(255,255,255,0.04)',
      border: `1px solid ${active ? color + '35' : 'rgba(255,255,255,0.06)'}`,
      borderRadius: 4, cursor: 'pointer', color,
    }}>
      <Icon style={{ width: 10, height: 10 }} />
    </button>
  );
}

function StatCard({ icon: Icon, label, value, color = G }) {
  return (
    <div style={{
      flex: 1, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)',
      borderRadius: 8, padding: '8px 10px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 3 }}>
        <Icon style={{ width: 11, height: 11, color }} />
        <span style={{ ...T, color: 'rgba(255,255,255,0.35)', fontSize: 10 }}>{label}</span>
      </div>
      <p style={{ ...T, color, fontSize: 16, fontWeight: 900, lineHeight: 1 }}>{value}</p>
    </div>
  );
}

function ScenesTab({ guests, roomId }) {
  var [sceneSlots, setSceneSlots] = useState(function() { return Array(20).fill(null); });
  var [presetName, setPresetName] = useState('');

  var assignSlot = function(slotIdx, guestId) {
    var guest = guests.find(function(g) { return g.id === guestId; }) || null;
    setSceneSlots(function(prev) {
      var next = prev.slice();
      next[slotIdx] = guest;
      return next;
    });
  };

  var unassignSlot = function(slotIdx) {
    setSceneSlots(function(prev) {
      var next = prev.slice();
      next[slotIdx] = null;
      return next;
    });
  };

  var assignedIds = new Set(sceneSlots.filter(Boolean).map(function(p) { return p.id; }));
  var unassigned  = guests.filter(function(g) { return !assignedIds.has(g.id); });

  var savePreset = function() {
    if (!presetName.trim()) { toast.error('Enter a preset name'); return; }
    var key = 'seewhy_scenes_' + roomId;
    var saved = JSON.parse(localStorage.getItem(key) || '{}');
    saved[presetName.trim()] = sceneSlots.map(function(s) { return s ? s.id : null; });
    localStorage.setItem(key, JSON.stringify(saved));
    toast.success('Scene preset "' + presetName + '" saved');
  };

  var loadPreset = function() {
    var key = 'seewhy_scenes_' + roomId;
    var saved = JSON.parse(localStorage.getItem(key) || '{}');
    var names = Object.keys(saved);
    if (!names.length) { toast.info('No saved presets'); return; }
    var name = names[names.length - 1];
    var ids = saved[name];
    setSceneSlots(ids.map(function(id) { return guests.find(function(g) { return g.id === id; }) || null; }));
    toast.success('Loaded preset "' + name + '"');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
        {sceneSlots.map(function(slot, idx) { return (
          <div key={idx} style={{
            background: 'rgba(255,255,255,0.03)',
            border: slot ? `1px solid ${G}30` : '1px dashed rgba(255,255,255,0.1)',
            borderRadius: 8, position: 'relative', display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', gap: 4, overflow: 'hidden',
            minHeight: 70, padding: 4,
          }}>
            {slot ? (
              <>
                <div style={{
                  width: 32, height: 32, borderRadius: '50%',
                  background: `linear-gradient(135deg, ${CRIMSON}, #3a0015)`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 12, fontWeight: 900, color: G, ...T,
                }}>
                  {(slot.user_name || '?')[0].toUpperCase()}
                </div>
                <p style={{ ...T, color: '#fff', fontSize: 9, fontWeight: 700, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>
                  {(slot.user_name || 'Guest').split(' ')[0]}
                </p>
                <button onClick={function() { unassignSlot(idx); }} style={{
                  position: 'absolute', top: 3, right: 3,
                  width: 14, height: 14, borderRadius: '50%', background: 'rgba(239,68,68,0.7)',
                  border: 'none', cursor: 'pointer', color: '#fff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 8,
                }}>
                  x
                </button>
              </>
            ) : (
              <>
                <span style={{ ...T, color: 'rgba(255,255,255,0.15)', fontSize: 9, fontWeight: 900 }}>
                  #{idx + 1}
                </span>
                {unassigned.length > 0 ? (
                  <NativeSelect
                    value=""
                    onChange={function(val) { if (val) assignSlot(idx, val); }}
                    style={{
                      background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 4, color: '#fff', fontSize: 8, cursor: 'pointer', outline: 'none',
                      padding: '2px 4px', maxWidth: '90%', ...T,
                    }}
                    options={[{value:'',label:'+ Assign'}].concat(unassigned.map(function(g) { return {value: g.id, label: g.user_name || 'Guest'}; }))}
                  />
                ) : (
                  <span style={{ ...T, color: 'rgba(255,255,255,0.15)', fontSize: 8 }}>+ Assign</span>
                )}
              </>
            )}
          </div>
        ); })}
      </div>

      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input
          value={presetName}
          onChange={function(e) { setPresetName(e.target.value); }}
          placeholder="Preset name..."
          style={{
            flex: 1, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 6, padding: '5px 10px', color: '#fff', fontSize: 11, outline: 'none', ...T,
          }}
        />
        <button onClick={savePreset} style={{
          ...T, background: `${G}15`, border: `1px solid ${G}30`, color: G,
          borderRadius: 6, padding: '5px 10px', fontSize: 10, fontWeight: 900, cursor: 'pointer',
        }}>
          Save Preset
        </button>
        <button onClick={loadPreset} style={{
          ...T, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)',
          borderRadius: 6, padding: '5px 10px', fontSize: 10, fontWeight: 900, cursor: 'pointer',
        }}>
          Load Preset
        </button>
      </div>
    </div>
  );
}

export default function GuestCoStreamDashboard({
  participants = [], roomId, isHost, onSpotlight, spotlitId,
  raisedHands = new Set(), onLockRoom,
}) {
  var [locked, setLocked]         = useState(false);
  var [search, setSearch]         = useState('');
  var [filter, setFilter]         = useState(function() { try { return localStorage.getItem('gcsd_filter') || 'all'; } catch(e) { return 'all'; } });
  var [sortBy, setSortBy]         = useState(function() { try { return localStorage.getItem('gcsd_sort_by') || 'role'; } catch(e) { return 'role'; } });
  var [showHealth, setShowHealth] = useState(true);
  var [dashTab, setDashTab]       = useState(function() { try { return localStorage.getItem('gcsd_dash_tab') || 'guests'; } catch(e) { return 'guests'; } });
  var qc = useQueryClient();

  var guests = participants.filter(function(p) { return ['host','co-host','speaker','guest'].indexOf(p.role) !== -1; });

  var filtered = guests
    .filter(function(p) {
      var matchSearch = !search || (p.user_name || '').toLowerCase().includes(search.toLowerCase());
      var matchFilter =
        filter === 'all'    ? true :
        filter === 'live'   ? p.is_streaming :
        filter === 'cohost' ? (p.role === 'co-host' || p.role === 'host') :
        filter === 'hands'  ? raisedHands.has(p.user_id) : true;
      return matchSearch && matchFilter;
    })
    .sort(function(a, b) {
      if (sortBy === 'role') {
        var order = { host: 0, 'co-host': 1, speaker: 2, guest: 3 };
        return (order[a.role] != null ? order[a.role] : 9) - (order[b.role] != null ? order[b.role] : 9);
      }
      return (a.user_name || '').localeCompare(b.user_name || '');
    });

  var liveCount   = guests.filter(function(p) { return p.is_streaming; }).length;
  var coHostCount = guests.filter(function(p) { return p.role === 'co-host'; }).length;
  var raisedCount = raisedHands.size;

  var totalReach = liveCount * 150;

  var muteAll = function() {
    guests.forEach(function(p) { base44.entities.Participant.update(p.id, { is_muted: true }).catch(function() {}); });
    toast.info('All guests muted');
  };

  var removeAllGuests = async function() {
    var toRemove = guests.filter(function(p) { return p.role === 'guest'; });
    await Promise.all(toRemove.map(function(p) { return base44.entities.Participant.update(p.id, { status: 'removed' }); }));
    toast.info(toRemove.length + ' guests removed');
    qc.invalidateQueries(['participants', roomId]);
  };

  var toggleLock = function() {
    setLocked(function(v) { return !v; });
    if (onLockRoom) onLockRoom(!locked);
    toast.info(locked ? 'Room unlocked — new guests can join' : 'Room locked — no new admissions');
  };

  var copyGuestLink = function() {
    var url = window.location.origin + '/GuestJoin?room=' + roomId;
    navigator.clipboard.writeText(url).then(function() { toast.success('Guest link copied!'); });
  };

  return (
    <div style={{
      background: 'rgba(3,3,10,0.98)', border: `1px solid ${G}18`,
      borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column',
    }}>
      <div style={{ padding: '12px 14px', borderBottom: '1px solid rgba(255,255,255,0.05)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 30, height: 30, borderRadius: 8, background: `linear-gradient(135deg, ${CRIMSON}, ${G}40)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Zap style={{ width: 14, height: 14, color: G }} />
            </div>
            <div>
              <p style={{ ...T, color: G, fontSize: 13, fontWeight: 900, letterSpacing: '0.05em', textTransform: 'uppercase', lineHeight: 1 }}>
                Co-Stream Dashboard
              </p>
              <p style={{ ...T, color: 'rgba(255,255,255,0.35)', fontSize: 10, marginTop: 1 }}>
                {guests.length}/{20} panel · {liveCount} streaming
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 5 }}>
            <button onClick={copyGuestLink} style={{
              ...T, display: 'flex', alignItems: 'center', gap: 4,
              background: `${G}15`, border: `1px solid ${G}35`, color: G,
              borderRadius: 6, padding: '5px 10px', fontSize: 10, fontWeight: 900, cursor: 'pointer',
            }}>
              <Copy style={{ width: 9, height: 9 }} /> Invite Link
            </button>
            <button onClick={toggleLock} style={{
              ...T, display: 'flex', alignItems: 'center', gap: 4,
              background: locked ? 'rgba(239,68,68,0.12)' : 'rgba(255,255,255,0.05)',
              border: `1px solid ${locked ? 'rgba(239,68,68,0.3)' : 'rgba(255,255,255,0.1)'}`,
              color: locked ? '#FF2040' : 'rgba(255,255,255,0.5)',
              borderRadius: 6, padding: '5px 10px', fontSize: 10, fontWeight: 900, cursor: 'pointer',
            }}>
              {locked ? <Lock style={{ width: 9, height: 9 }} /> : <Unlock style={{ width: 9, height: 9 }} />}
              {locked ? 'Locked' : 'Lock'}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <StatCard icon={Radio} label="Live" value={liveCount} color="#dc2626" />
          <StatCard icon={Shield} label="Co-hosts" value={coHostCount} color="#FFB800" />
          <StatCard icon={Users} label="Panel" value={guests.length} />
          <StatCard icon={Eye} label="Reach" value={totalReach.toLocaleString()} color={PINK} />
          {raisedCount > 0 && <StatCard icon={Hand} label="Raised" value={raisedCount} color={PINK} />}
        </div>
      </div>

      {isHost && guests.length > 0 && (
        <div style={{ display: 'flex', gap: 5, padding: '8px 12px', borderBottom: '1px solid rgba(255,255,255,0.04)', flexShrink: 0 }}>
          <BulkBtn icon={MicOff} label="Mute All" color="#FF2040" onClick={muteAll} />
          <BulkBtn icon={Mic} label="Unmute All" color="#00FF88"
            onClick={function() { guests.forEach(function(p) { base44.entities.Participant.update(p.id, { is_muted: false }).catch(function() {}); }); toast.success('All unmuted'); }} />
          <BulkBtn icon={X} label="Remove Guests" color="#FF2040"
            onClick={removeAllGuests} confirm="Remove all guests?" />
          <BulkBtn icon={BarChart2} label={showHealth ? 'Hide Stats' : 'Show Stats'} color={G}
            onClick={function() { setShowHealth(function(v) { return !v; }); }} />
        </div>
      )}

      <div style={{ display: 'flex', gap: 4, padding: '8px 12px 0', flexShrink: 0 }}>
        {[
          { id: 'guests', label: 'Guests' },
          { id: 'scenes', label: 'Scenes' },
        ].map(function(t) { return (
          <button key={t.id} onClick={function() { setDashTab(t.id); try { localStorage.setItem('gcsd_dash_tab', t.id); } catch(e) {}; }} style={{
            ...T, fontSize: 10, padding: '4px 12px', borderRadius: 6,
            background: dashTab === t.id ? `${G}15` : 'transparent',
            color: dashTab === t.id ? G : 'rgba(255,255,255,0.35)',
            border: dashTab === t.id ? `1px solid ${G}35` : '1px solid rgba(255,255,255,0.08)',
            cursor: 'pointer', fontWeight: 900,
          }}>
            {t.id === 'scenes' ? 'Scenes' : t.label}
          </button>
        ); })}
      </div>

      {dashTab === 'scenes' ? (
        <div style={{ flex: 1, overflowY: 'auto', padding: 10 }}>
          <ScenesTab guests={guests} roomId={roomId} />
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 6, padding: '8px 12px', borderBottom: '1px solid rgba(255,255,255,0.04)', flexShrink: 0 }}>
            <button onClick={function() { var n = sortBy === 'role' ? 'name' : 'role'; setSortBy(n); try { localStorage.setItem('gcsd_sort_by', n); } catch(e) {}; }} style={{
              ...T, fontSize: 9, padding: '4px 8px', borderRadius: 5, cursor: 'pointer',
              background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
              color: 'rgba(255,255,255,0.4)', fontWeight: 900, whiteSpace: 'nowrap', flexShrink: 0,
            }}>
              {sortBy === 'role' ? '⬍ Role' : '⬍ Name'}
            </button>
            <input
              value={search} onChange={function(e) { setSearch(e.target.value); }}
              placeholder="Search guests..."
              style={{
                flex: 1, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 6, padding: '5px 10px', color: '#fff', fontSize: 11, outline: 'none', ...T,
              }}
            />
            {[
              { id: 'all', label: 'All' },
              { id: 'live', label: 'Live' },
              { id: 'cohost', label: 'Co-hosts' },
              ...(raisedCount > 0 ? [{ id: 'hands', label: 'Raised ' + raisedCount }] : []),
            ].map(function(f) { return (
              <button key={f.id} onClick={function() { setFilter(f.id); try { localStorage.setItem('gcsd_filter', f.id); } catch(e) {}; }} style={{
                ...T, fontSize: 9, padding: '4px 8px', borderRadius: 5, cursor: 'pointer',
                background: filter === f.id ? `${G}18` : 'rgba(255,255,255,0.04)',
                color: filter === f.id ? G : 'rgba(255,255,255,0.35)',
                border: filter === f.id ? `1px solid ${G}35` : '1px solid rgba(255,255,255,0.07)',
                fontWeight: 900, whiteSpace: 'nowrap',
              }}>
                {f.label}
              </button>
            ); })}
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 5 }}>
            <AnimatePresence>
              {filtered.length === 0 ? (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ textAlign: 'center', padding: '32px 16px', color: 'rgba(255,255,255,0.2)', ...T, fontSize: 11 }}>
                  {guests.length === 0 ? 'No panel members yet — share your guest join link' : 'No guests match your filter'}
                </motion.div>
              ) : (
                filtered.map(function(p, idx) { return (
                  <GuestCard
                    key={p.id}
                    participant={p}
                    index={idx}
                    isHost={isHost}
                    roomId={roomId}
                    onSpotlight={onSpotlight}
                    spotlitId={spotlitId}
                    raisedHands={raisedHands}
                  />
                ); })
              )}
            </AnimatePresence>

            {guests.length < 20 && (
              <div style={{
                border: '1px dashed rgba(255,255,255,0.08)', borderRadius: 8, padding: '10px',
                textAlign: 'center', marginTop: 4,
              }}>
                <p style={{ ...T, color: 'rgba(255,255,255,0.2)', fontSize: 10 }}>
                  {20 - guests.length} open slot{20 - guests.length !== 1 ? 's' : ''} remaining
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function BulkBtn({ icon: Icon, label, color, onClick, confirm: confirmMsg }) {
  var handleClick = function() {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    if (onClick) onClick();
  };
  return (
    <button onClick={handleClick} style={{
      ...T, display: 'flex', alignItems: 'center', gap: 4,
      background: `${color}10`, border: `1px solid ${color}25`,
      color, borderRadius: 5, padding: '4px 8px', fontSize: 9, fontWeight: 900, cursor: 'pointer',
    }}>
      <Icon style={{ width: 9, height: 9 }} />
      {label}
    </button>
  );
}
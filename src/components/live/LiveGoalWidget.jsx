import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Target, Check, Edit2 } from 'lucide-react';
import { MobileSelect } from '@/components/ui/MobileSelect';
var F = {
  fontFamily: 'Barlow Condensed, sans-serif'
};
var PRESETS = [{
  label: '50 viewers',
  type: 'viewers',
  target: 50
}, {
  label: '100 viewers',
  type: 'viewers',
  target: 100
}, {
  label: '$25 in tips',
  type: 'tips',
  target: 25
}, {
  label: '$50 in tips',
  type: 'tips',
  target: 50
}, {
  label: '10 subs',
  type: 'subs',
  target: 10
}];
export default function LiveGoalWidget({
  memberCount = 0,
  tipTotal = 0,
  subCount = 0,
  triggerEdit
}) {
  var [goal, setGoal] = useState(function () {
    try {
      var s = localStorage.getItem('stream_goal');
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  });
  var [editing, setEditing] = useState(false);
  var prevTriggerEdit = React.useRef(triggerEdit);
  useEffect(function () {
    if (triggerEdit !== prevTriggerEdit.current) {
      setEditing(true);
      prevTriggerEdit.current = triggerEdit;
    }
  }, [triggerEdit]);
  var [customLabel, setCustomLabel] = useState('');
  var [customTarget, setCustomTarget] = useState('');
  var [customType, setCustomType] = useState('viewers');
  var [celebrated, setCelebrated] = useState(false);
  var current = goal ? goal.type === 'viewers' ? memberCount : goal.type === 'tips' ? tipTotal : subCount : 0;
  var pct = goal ? Math.min(100, current / goal.target * 100) : 0;
  var done = goal && current >= goal.target;
  var [milestone, setMilestone] = useState(null);
  var prevPct = useRef(0);
  useEffect(function () {
    if (done && !celebrated) setCelebrated(true);
  }, [done, celebrated]);
  useEffect(function () {
    if (!goal) return;
    var milestones = [25, 50, 75];
    var crossed = milestones.find(function (m) {
      return prevPct.current < m && pct >= m && !done;
    });
    if (crossed) {
      setMilestone(crossed);
      setTimeout(function () {
        return setMilestone(null);
      }, 2000);
    }
    prevPct.current = pct;
  }, [pct, goal, done]);
  var setPreset = function (p) {
    setGoal({
      ...p
    });
    try {
      localStorage.setItem('stream_goal', JSON.stringify(p));
    } catch {}
    setEditing(false);
    setCelebrated(false);
  };
  var setCustom = function () {
    var t = parseInt(customTarget);
    if (!customLabel.trim() || isNaN(t) || t <= 0) return;
    var g = {
      label: customLabel.trim(),
      type: customType,
      target: t
    };
    setGoal(g);
    try {
      localStorage.setItem('stream_goal', JSON.stringify(g));
    } catch {}
    setEditing(false);
    setCelebrated(false);
  };
  if (editing) {
    return <div style={{
      borderRadius: 12,
      background: 'rgba(255,184,0,0.06)',
      border: '1px solid rgba(255,184,0,0.2)',
      padding: 12
    }}>
        <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        marginBottom: 10
      }}>
          <Target style={{
          width: 14,
          height: 14,
          color: '#FFB800'
        }} />
          <span style={{
          fontSize: 11,
          fontWeight: 900,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: '#FFB800',
          ...F
        }}>Set Stream Goal</span>
        </div>

        {/* Presets */}
        <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 4,
        marginBottom: 10
      }}>
          {PRESETS.map(function (p) {
          return <button key={p.label} onClick={function () {
            return setPreset(p);
          }} style={{
            padding: '4px 10px',
            borderRadius: 99,
            fontSize: 10,
            fontWeight: 700,
            cursor: 'pointer',
            background: 'rgba(255,184,0,0.08)',
            border: '1px solid rgba(255,184,0,0.25)',
            color: '#FFB800',
            ...F
          }}>
              {p.label}
            </button>;
        })}
        </div>

        {/* Custom */}
        <div style={{
        fontSize: 11,
        fontWeight: 900,
        textTransform: 'uppercase',
        color: 'rgba(255,255,255,0.25)',
        ...F,
        marginBottom: 5
      }}>Custom Goal</div>
        <div style={{
        display: 'flex',
        gap: 5,
        flexDirection: 'column'
      }}>
          <input value={customLabel} onChange={function (e) {
          return setCustomLabel(e.target.value);
        }} placeholder="Goal name (e.g. 200 viewers)" style={{
          width: '100%',
          height: 28,
          padding: '0 8px',
          fontSize: 11,
          background: 'rgba(255,255,255,0.05)',
          border: '1px solid rgba(255,255,255,0.1)',
          color: '#fff',
          borderRadius: 6,
          outline: 'none',
          boxSizing: 'border-box',
          ...F
        }} />
          <div style={{
          display: 'flex',
          gap: 5
        }}>
            <MobileSelect value={customType} onChange={function (v) {
            return setCustomType(v);
          }} options={[{
            value: 'viewers',
            label: 'Viewers'
          }, {
            value: 'tips',
            label: 'Tips ($)'
          }, {
            value: 'subs',
            label: 'Subs'
          }]} placeholder="Type" />
            <input type="number" value={customTarget} onChange={function (e) {
            return setCustomTarget(e.target.value);
          }} placeholder="Target" style={{
            flex: 1,
            height: 28,
            padding: '0 8px',
            fontSize: 11,
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)',
            color: '#fff',
            borderRadius: 6,
            outline: 'none',
            ...F
          }} />
          </div>
          <div style={{
          display: 'flex',
          gap: 5
        }}>
            <button onClick={setCustom} style={{
            flex: 1,
            height: 28,
            fontSize: 11,
            fontWeight: 900,
            background: '#FFB800',
            color: '#000',
            border: 'none',
            borderRadius: 6,
            cursor: 'pointer',
            ...F
          }}>
              Set Goal
            </button>
            <button onClick={function () {
            return setEditing(false);
          }} style={{
            height: 28,
            padding: '0 10px',
            fontSize: 11,
            background: 'transparent',
            border: '1px solid rgba(255,255,255,0.1)',
            color: 'rgba(255,255,255,0.4)',
            borderRadius: 6,
            cursor: 'pointer',
            ...F
          }}>
              Cancel
            </button>
          </div>
        </div>
      </div>;
  }
  if (!goal) {
    return <button onClick={function () {
      return setEditing(true);
    }} style={{
      width: '100%',
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      padding: '10px 14px',
      borderRadius: 12,
      background: 'rgba(255,184,0,0.04)',
      border: '1px dashed rgba(255,184,0,0.2)',
      cursor: 'pointer',
      color: 'rgba(255,255,255,0.3)'
    }}>
        <Target style={{
        width: 14,
        height: 14,
        color: '#FFB800'
      }} />
        <span style={{
        fontSize: 11,
        fontWeight: 700,
        ...F
      }}>Set a stream goal...</span>
      </button>;
  }
  return <div style={{
    borderRadius: 12,
    background: done ? 'rgba(0,255,136,0.07)' : 'rgba(255,184,0,0.06)',
    border: `1px solid ${done ? 'rgba(0,255,136,0.3)' : 'rgba(255,184,0,0.2)'}`,
    padding: '10px 12px'
  }}>
      <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      marginBottom: 6
    }}>
        {done ? <Check style={{
        width: 13,
        height: 13,
        color: '#00FF88'
      }} /> : <Target style={{
        width: 13,
        height: 13,
        color: '#FFB800'
      }} />}
        <span style={{
        flex: 1,
        fontSize: 11,
        fontWeight: 900,
        color: done ? '#00FF88' : '#FFB800',
        ...F
      }}>
          {goal.label}
        </span>
        <span style={{
        fontSize: 11,
        fontWeight: 900,
        color: done ? '#00FF88' : 'rgba(255,255,255,0.5)',
        ...F
      }}>
          {goal.type === 'tips' ? `$${current.toFixed(2)}` : current} / {goal.type === 'tips' ? `$${goal.target}` : goal.target}
        </span>
        <button onClick={function () {
        return setEditing(true);
      }} style={{
        background: 'none',
        border: 'none',
        cursor: 'pointer',
        padding: 2
      }}>
          <Edit2 style={{
          width: 10,
          height: 10,
          color: 'rgba(255,255,255,0.2)'
        }} />
        </button>
      </div>

      {/* Progress bar */}
      <div style={{
      position: 'relative',
      height: 6,
      borderRadius: 99,
      background: 'rgba(255,255,255,0.08)',
      overflow: 'hidden',
      marginBottom: 2
    }}>
        <motion.div animate={{
        width: `${pct}%`
      }} transition={{
        duration: 0.5,
        ease: 'easeOut'
      }} style={{
        height: '100%',
        borderRadius: 99,
        background: done ? '#00FF88' : 'linear-gradient(90deg, #FFB800, #FF2040)'
      }} />
      </div>
      <div style={{
      textAlign: 'right',
      fontSize: 9,
      color: 'rgba(255,255,255,0.25)',
      ...F
    }}>{Math.round(pct)}%</div>

      {/* Milestone flash */}
      <AnimatePresence>
        {milestone && <motion.div initial={{
        opacity: 0,
        y: -4
      }} animate={{
        opacity: 1,
        y: 0
      }} exit={{
        opacity: 0
      }} style={{
        marginTop: 4,
        fontSize: 10,
        color: '#FFB800',
        fontWeight: 900,
        textAlign: 'center',
        ...F
      }}>
            🔥 {milestone}% reached!
          </motion.div>}
      </AnimatePresence>

      {done && <motion.div initial={{
      scale: 0.8,
      opacity: 0
    }} animate={{
      scale: 1,
      opacity: 1
    }} style={{
      marginTop: 6,
      fontSize: 10,
      color: '#00FF88',
      fontWeight: 900,
      textAlign: 'center',
      ...F
    }}>
          🎉 Goal reached! Set a new one!
        </motion.div>}
    </div>;
}
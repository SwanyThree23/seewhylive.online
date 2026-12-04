import React from 'react';
import { Link } from 'react-router-dom';
import { Bot, Radio, Power, CreditCard, Sparkles } from 'lucide-react';
import { createPageUrl } from '@/utils';

var GOLD = '#FFB800';
var CRIMSON = '#FF1564';
var MUTED = 'rgba(255,255,255,0.45)';

var GLASS = {
  background: 'rgba(10,10,18,0.94)',
  border: '1px solid rgba(255,184,0,0.22)',
  backdropFilter: 'blur(18px)',
  WebkitBackdropFilter: 'blur(18px)',
  boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
};

export default function AIHostConsole(props) {
  var creditsLeft = props.creditsLeft || 0;
  var allotment = props.allotment || 100;
  var used = props.creditsUsed || 0;
  var low = creditsLeft <= 15;
  var pct = Math.max(0, Math.min(100, allotment ? (creditsLeft / allotment) * 100 : 0));

  return (
    <div className="aihost-console" style={GLASS}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <div style={{
          width: 30, height: 30, borderRadius: 10, display: 'flex', alignItems: 'center',
          justifyContent: 'center', background: 'linear-gradient(135deg,' + CRIMSON + ',' + GOLD + ')',
        }}>
          <Bot style={{ width: 16, height: 16, color: '#0B0708' }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{
            margin: 0, fontSize: 13, fontWeight: 900, letterSpacing: '0.08em',
            textTransform: 'uppercase', color: '#F4ECE4', fontFamily: 'Barlow Condensed, sans-serif',
          }}>
            {props.personaName} · AI Host Studio
          </p>
          <p style={{ margin: 0, fontSize: 11, color: MUTED, fontFamily: 'DM Mono, monospace' }}>
            {statusLabel(props)}
          </p>
        </div>
        <button
          onClick={props.onClose}
          aria-label="Close AI host studio"
          style={{ width: 28, height: 28, borderRadius: 9, border: 'none', background: 'rgba(255,255,255,0.06)', color: MUTED, cursor: 'pointer' }}
        >
          ✕
        </button>
      </div>

      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
          <span style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: MUTED, fontFamily: 'DM Mono, monospace' }}>
            AI host credits
          </span>
          <span style={{
            fontSize: 11, fontFamily: 'DM Mono, monospace',
            color: low ? CRIMSON : GOLD, fontWeight: 700,
          }}>
            {creditsLeft} / {allotment}
          </span>
        </div>
        <div style={{ height: 6, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
          <div style={{
            height: '100%', width: pct + '%', borderRadius: 99,
            background: low ? CRIMSON : 'linear-gradient(90deg,' + GOLD + ',' + CRIMSON + ')',
            transition: 'width 300ms ease',
          }} />
        </div>
        {low && (
          <Link
            to={createPageUrl('Monetization')}
            style={{
              marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '6px 12px', borderRadius: 10, textDecoration: 'none',
              background: 'rgba(255,21,100,0.16)', border: '1px solid rgba(255,21,100,0.4)',
              color: '#FFD7E1', fontSize: 11, fontWeight: 700,
              fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.06em',
            }}
          >
            <CreditCard style={{ width: 13, height: 13 }} />
            Top up credits
          </Link>
        )}
      </div>

      {props.lastLine && (
        <p style={{
          margin: '0 0 10px', padding: '8px 10px', borderRadius: 10,
          background: 'rgba(255,184,0,0.07)', border: '1px solid rgba(255,184,0,0.14)',
          fontSize: 11, color: 'rgba(255,255,255,0.66)', fontFamily: 'Barlow Condensed, sans-serif',
        }}>
          “{props.lastLine}”
        </p>
      )}

      <div style={{ display: 'flex', gap: 6 }}>
        <button
          onClick={props.onToggleTakeover}
          disabled={!props.armed}
          style={{
            flex: 1, height: 40, borderRadius: 12, border: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            background: props.takeover ? 'rgba(255,21,100,0.22)' : CRIMSON,
            color: props.takeover ? '#FFD7E1' : '#fff',
            fontWeight: 700, fontSize: 12, letterSpacing: '0.06em',
            fontFamily: 'Barlow Condensed, sans-serif',
            opacity: props.armed ? 1 : 0.4, cursor: props.armed ? 'pointer' : 'not-allowed',
          }}
        >
          <Radio style={{ width: 14, height: 14 }} />
          {props.takeover ? 'End AI Takeover' : 'Go Live as AI Host'}
        </button>
        <button
          onClick={props.onToggleArmed}
          style={{
            height: 40, padding: '0 12px', borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.05)',
            color: props.armed ? '#FFB3C1' : GOLD, fontWeight: 700, fontSize: 12,
            fontFamily: 'Barlow Condensed, sans-serif',
            display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer',
          }}
        >
          {props.armed ? <Power style={{ width: 14, height: 14 }} /> : <Radio style={{ width: 14, height: 14 }} />}
          {props.armed ? 'Stop' : 'Start'}
        </button>
      </div>

      <p style={{
        margin: '10px 0 0', fontSize: 10, color: MUTED, fontFamily: 'DM Mono, monospace',
        display: 'flex', alignItems: 'center', gap: 5,
      }}>
        <Sparkles style={{ width: 11, height: 11, color: GOLD }} />
        {props.replies || 0} replies · {used} credits used
      </p>
    </div>
  );
}

function statusLabel(props) {
  if (!props.armed) return 'Standby';
  if (props.speaking) return 'Speaking now';
  if (props.thinking) return 'Reading chat…';
  return 'Listening to live chat';
}
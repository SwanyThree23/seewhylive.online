import React, { useState } from 'react';
import { Bot, Radio, X, Mic } from 'lucide-react';
import AIHostConsole from './AIHostConsole';
import AIHostAvatarTile from './AIHostAvatarTile';
import useAIHost from '@/hooks/useAIHost';

var GOLD = '#FFB800';
var CRIMSON = '#FF1564';

var CSS = [
  '.aihost-pill { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 9px; border-radius: 12px; cursor: pointer; font-family: Barlow Condensed, sans-serif; font-weight: 900; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; transition: all 160ms ease; }',
  '.aihost-pill-label { display: none; }',
  '.aihost-sheet { position: fixed; left: 12px; right: 12px; bottom: calc(88px + env(safe-area-inset-bottom)); z-index: 40; }',
  '.aihost-take { position: fixed; inset: 0; z-index: 70; background: radial-gradient(circle at 50% 40%, #1b0d13 0%, #07070F 72%); }',
  '@keyframes aihostPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }',
  '@media (min-width: 640px) {',
  '  .aihost-pill-label { display: inline; }',
  '  .aihost-sheet { left: auto; right: 16px; bottom: 16px; width: 340px; }',
  '}',
].join('\n');

/**
 * AI Host control, mounted in the live room header: one click arms the AI
 * co-host, the console carries the credit meter and the camera takeover, and
 * the avatar tile renders the AI host's face on the live stage.
 */
export default function AIHostSuite({ roomId, hostId, personaName, personaStyle, streamTitle }) {
  var host = useAIHost({
    roomId: roomId,
    hostId: hostId,
    personaName: personaName,
    personaStyle: personaStyle,
    streamTitle: streamTitle,
  });

  var openState = useState(false);
  var open = openState[0];
  var setOpen = openState[1];

  if (!roomId || !hostId) return null;

  function handlePill() {
    if (!host.armed) host.arm();
    else setOpen(!open);
  }

  return (
    <React.Fragment>
      <style>{CSS.join('\n')}</style>

      <button
        onClick={handlePill}
        className="aihost-pill"
        aria-label={host.armed ? 'AI host is live — open AI host studio' : 'Start AI host'}
        title={host.armed ? host.personaName + ' is live — open AI Host Studio' : 'Start AI Host'}
        style={{
          background: host.armed ? 'rgba(255,21,100,0.18)' : 'rgba(255,184,0,0.1)',
          border: '1px solid ' + (host.armed ? 'rgba(255,21,100,0.5)' : 'rgba(255,184,0,0.3)'),
          color: host.armed ? '#FFD7E1' : GOLD,
        }}
      >
        {host.armed
          ? <Radio style={{ width: 14, height: 14, color: CRIMSON }} />
          : <Bot style={{ width: 14, height: 14, color: GOLD }} />}
        <span className="aihost-pill-label">
          {host.armed ? host.personaName + ' LIVE' : 'AI Host'}
        </span>
      </button>

      {open && (
        <div className="aihost-sheet">
          <AIHostConsole
            personaName={host.personaName}
            armed={host.armed}
            speaking={host.speaking}
            thinking={host.thinking}
            creditsUsed={host.creditsUsed}
            creditsLeft={host.creditsLeft}
            allotment={host.allotment}
            replies={host.replies}
            lastLine={host.lastLine}
            onToggleTakeover={function() { host.setTakeover(!host.takeover); }}
            onClose={function() { setOpen(false); }}
          />
        </div>
      )}

      {host.takeover && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 70,
          background: 'radial-gradient(circle at 50% 38%, #1B0D12 0%, #07070F 72%)',
        }}>
          <div style={{ position: 'absolute', inset: 0 }}>
            <AIHostAvatarTile
              mouthRef={host.mouthRef}
              speaking={host.speaking}
              thinking={host.thinking}
            />
          </div>

          <div style={{
            position: 'absolute', top: 'calc(14px + env(safe-area-inset-top))', left: 14, right: 14,
            display: 'flex', alignItems: 'center', gap: 8,
          }}>
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, height: 30, padding: '0 12px',
              borderRadius: 99, background: 'rgba(255,21,100,0.18)',
              border: '1px solid rgba(255,21,100,0.45)',
            }}>
              <span style={{
                width: 7, height: 7, borderRadius: '50%', background: CRIMSON,
                animation: 'aihostPulse 1.6s ease-in-out infinite',
              }} />
              <span style={{
                fontSize: 10, fontWeight: 900, letterSpacing: '.14em', textTransform: 'uppercase',
                color: '#FFD7E1', fontFamily: 'DM Mono, monospace',
              }}>
                AI Host Live · {host.personaName}
              </span>
            </span>
            <span style={{ flex: 1 }} />
            <button
              onClick={function() { host.setTakeover(false); }}
              aria-label="End AI host takeover"
              style={{
                width: 36, height: 36, borderRadius: 12, border: '1px solid rgba(255,255,255,0.14)',
                background: 'rgba(10,10,18,0.7)', color: '#F4ECE4', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <X style={{ width: 16, height: 16 }} />
            </button>
          </div>

          <div style={{
            position: 'absolute', left: 14, right: 14, bottom: 'calc(20px + env(safe-area-inset-bottom))',
            padding: '12px 14px', borderRadius: 16,
            background: 'rgba(10,10,18,0.72)', border: '1px solid rgba(255,184,0,0.2)',
            backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
          }}>
            <p style={{
              margin: '0 0 4px', fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase',
              color: GOLD, fontFamily: 'DM Mono, monospace',
              display: 'flex', alignItems: 'center', gap: 5,
            }}>
              <Mic style={{ width: 11, height: 11 }} />
              {host.speaking ? 'Speaking' : host.thinking ? 'Reading chat' : 'Listening'}
            </p>
            <p style={{
              margin: 0, fontSize: 13, color: 'rgba(255,255,255,0.82)',
              fontFamily: 'Barlow Condensed, sans-serif',
            }}>
              {host.lastLine || 'The AI host is warming up…'}
            </p>
          </div>
        </div>
      )}
    </React.Fragment>
  );
}
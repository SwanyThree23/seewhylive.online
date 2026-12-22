import React, { useState, useEffect, useRef } from 'react';
import { useRoomState, usePresence } from '../roomSync.js';
import { fmtMs, rttColor } from '../netStats.js';
import PresenceBar from './PresenceBar.jsx';
import PresenceTimeline from './PresenceTimeline.jsx';

// ?view=control — phone remote for the host/cohost. No video decode: it drives
// the room over the socket while the studio (laptop) and stage display (TV)
// render. Every edit is optimistic and rolls back if the server refuses it.

var BG = 'var(--bg)';
var CARD = 'rgba(var(--surf-rgb),.85)';
var BORDER = 'rgba(var(--gold-rgb),.18)';
var GOLD = 'var(--gold)';
var TEXT = 'var(--text)';
var MUTED = 'var(--muted)';
var RED = '#FF1A3C';
var GREEN = '#6DBF7E';
var HOST_ROLES = { host: 1, cohost: 1, owner: 1, admin: 1 };
var LAYOUTS = [{ id: 'grid', label: 'GRID' }, { id: 'featured', label: 'FEATURED' }, { id: 'split', label: 'SPLIT' }];
var KEY_LABEL = { chyron: 'lower third', ticker: 'ticker', brb: 'BRB', layout: 'layout', pinned: 'pin', stageLocked: 'stage lock', goal: 'goal', coStream: 'co-streaming' };

var label = { fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED, letterSpacing: 1.5 };
var card = { background: CARD, border: '1px solid ' + BORDER, borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 };
var input = { flex: 1, minWidth: 0, minHeight: 44, boxSizing: 'border-box', background: 'rgba(var(--bg-rgb),.9)', border: '1px solid ' + BORDER, borderRadius: 8, padding: '0 12px', color: TEXT, fontFamily: "'Barlow Condensed',sans-serif", fontSize: 16, outline: 'none' };

function btn(kind, active) {
  var bg = kind === 'primary' ? GOLD : kind === 'danger' ? 'rgba(255,26,60,.14)' : active ? 'rgba(var(--gold-rgb),.22)' : 'rgba(var(--gold-rgb),.08)';
  var color = kind === 'primary' ? BG : kind === 'danger' ? '#FF6B81' : active ? GOLD : TEXT;
  var border = kind === 'danger' ? 'rgba(255,26,60,.4)' : active || kind === 'primary' ? GOLD : BORDER;
  return { minHeight: 44, minWidth: 44, padding: '0 14px', background: bg, color: color, border: '1px solid ' + border, borderRadius: 8, fontFamily: "'Bebas Neue',sans-serif", fontSize: 15, letterSpacing: 1.5, cursor: 'pointer', whiteSpace: 'nowrap', touchAction: 'manipulation' };
}

function Section({ title, right, children }) {
  return (
    <section style={card}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <h2 style={Object.assign({}, label, { margin: 0, fontWeight: 400 })}>{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export default function ControlPanel({ socket, role, userId, username, isLive, viewerCount, guests, addToast, onClaimHost }) {
  var rs = useRoomState(socket);
  var pres = usePresence(socket, 'control');
  var canControl = !!HOST_ROLES[role];

  var [hands, setHands] = useState([]);       // [{guestId, username, ts, kind}]
  var [net, setNet] = useState({});
  var [chyronText, setChyronText] = useState('');
  var [chyronSub, setChyronSub] = useState('');
  var [tickerText, setTickerText] = useState('');
  var [pair, setPair] = useState(null);       // { code, expiresAt }
  var [nowSec, setNowSec] = useState(Math.floor(Date.now() / 1000));
  var toast = addToast || function() {};

  var origin = typeof window !== 'undefined' ? window.location.origin : '';

  // Stage queue: snapshot (for a remote that connects late) + live events.
  useEffect(function() {
    if (!socket || !canControl) return;
    var dead = false;
    var tries = 0;
    var load = function() {
      socket.timeout(5000).emit('stage:queue-get', null, function(err, res) {
        if (dead) return;
        if (err || !res || !res.ok) { if (tries++ < 8) setTimeout(load, 800); return; }
        var list = [];
        (res.requests || []).forEach(function(r) { list.push(Object.assign({ kind: 'request' }, r)); });
        (res.hands || []).forEach(function(h) {
          if (!list.some(function(x) { return x.guestId === h.guestId; })) list.push(Object.assign({ kind: 'hand' }, h));
        });
        setHands(list);
      });
    };
    var upsert = function(kind) {
      return function(d) {
        if (!d || !d.guestId || d.guestId === userId) return;
        setHands(function(prev) {
          if (prev.some(function(x) { return x.guestId === d.guestId; })) return prev;
          return prev.concat([{ guestId: d.guestId, username: d.username || 'Guest', ts: d.ts || Math.floor(Date.now() / 1000), kind: kind }]);
        });
      };
    };
    var onHand = upsert('hand');
    var onReq = upsert('request');
    var drop = function(d) {
      var gid = d && (d.guestId || d.userId);
      if (!gid) return;
      setHands(function(prev) { return prev.filter(function(x) { return x.guestId !== gid; }); });
    };
    var onNet = function(d) { if (d && d.stats) setNet(d.stats); };
    load();
    socket.on('hand-raise', onHand);
    socket.on('stage-join-requested', onReq);
    socket.on('hand-lower', drop);
    socket.on('stage-join-approved', drop);
    socket.on('stage-join-denied', drop);
    socket.on('net-stats', onNet);
    socket.on('connect', load);
    return function() {
      dead = true;
      socket.off('hand-raise', onHand);
      socket.off('stage-join-requested', onReq);
      socket.off('hand-lower', drop);
      socket.off('stage-join-approved', drop);
      socket.off('stage-join-denied', drop);
      socket.off('net-stats', onNet);
      socket.off('connect', load);
    };
  }, [socket, canControl, userId]);

  // Seed the editors from the room's current values once they arrive.
  var seeded = useRef(false);
  useEffect(function() {
    if (!rs.ready || seeded.current) return;
    seeded.current = true;
    var c = rs.keys.chyron && rs.keys.chyron.value;
    if (c) { setChyronText(c.text || ''); setChyronSub(c.subtitle || ''); }
    var t = rs.keys.ticker && rs.keys.ticker.value;
    if (t) setTickerText(t.text || '');
  }, [rs.ready, rs.keys]);

  useEffect(function() {
    if (!pair) return;
    var iv = setInterval(function() { setNowSec(Math.floor(Date.now() / 1000)); }, 1000);
    return function() { clearInterval(iv); };
  }, [pair]);

  var val = function(k) { return rs.keys[k] ? rs.keys[k].value : null; };

  var apply = function(key, value, okMsg) {
    rs.patch(key, value).then(function(r) {
      if (r.ok) { if (okMsg) toast(okMsg, 'success'); return; }
      if (r.error === 'conflict') toast('Someone else just changed the ' + (KEY_LABEL[key] || key) + ' — showing their version', 'info');
      else if (r.error === 'forbidden') toast('Host controls needed for that', 'error');
      else if (r.error === 'rate') toast('Slow down a little', 'info');
      else toast('Could not update the ' + (KEY_LABEL[key] || key) + ' (' + r.error + ')', 'error');
    });
  };

  var bringOn = function(h) {
    if (!socket) return;
    socket.emit('stage-join-approve', { guestId: h.guestId });
    setHands(function(prev) { return prev.filter(function(x) { return x.guestId !== h.guestId; }); });
    toast((h.username || 'Guest') + ' is coming on stage', 'success');
  };
  var deny = function(h) {
    if (!socket) return;
    if (h.kind === 'request') socket.emit('stage-join-deny', { guestId: h.guestId });
    else socket.emit('hand-lower', { guestId: h.guestId });
    setHands(function(prev) { return prev.filter(function(x) { return x.guestId !== h.guestId; }); });
  };

  var makePair = function() {
    if (!socket) return;
    socket.timeout(5000).emit('display:pair-create', { view: 'stage' }, function(err, res) {
      if (err || !res || !res.ok) { toast('Could not create a TV code' + (res && res.error ? ' (' + res.error + ')' : ''), 'error'); return; }
      setPair({ code: res.code, expiresAt: res.expiresAt });
      setNowSec(Math.floor(Date.now() / 1000));
    });
  };

  var focus = function(act) { return function() { pres.setActivity(act); }; };
  var blur = function() { pres.setActivity(null); };

  var chyronLive = val('chyron');
  var tickerLive = val('ticker');
  var brbOn = !!val('brb');
  var locked = val('stageLocked') === true;
  var coStreamOn = val('coStream') !== false;
  var layout = val('layout') || 'grid';
  var pinned = val('pinned');
  var onStage = (guests || []).filter(function(g) { var gid = g.guestId || g.userId; return gid && g.role !== 'viewer'; });
  var pairLeft = pair ? Math.max(0, pair.expiresAt - nowSec) : 0;

  return (
    <div data-testid="control-panel" style={{ minHeight: '100dvh', background: BG, color: TEXT, padding: '12px 12px calc(env(safe-area-inset-bottom, 0px) + 24px)', paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 560, margin: '0 auto', width: '100%' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: 'var(--gold-ink)', letterSpacing: 1.2 }}>📱 REMOTE</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: isLive ? RED : 'rgba(93,99,112,.25)', borderRadius: 999, padding: '3px 9px', fontFamily: "'Bebas Neue',sans-serif", fontSize: 12, letterSpacing: 1.2, color: '#fff' }}>
            {isLive ? 'LIVE' : 'OFF AIR'}
          </span>
          <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: MUTED }}>👁 {viewerCount || 0}</span>
        </div>
        <a href={origin + '/'} style={Object.assign(btn(), { display: 'inline-flex', alignItems: 'center', textDecoration: 'none', fontSize: 13 })}>STUDIO ↗</a>
      </header>

      <PresenceBar users={pres.users} myUserId={userId} myActivity={pres.myActivity}
        myRole={role} myKey={pres.myKey} onMuteDevice={pres.muteDevice} />
      {canControl && <PresenceTimeline socket={socket} />}

      {!canControl && (
        <Section title="HOST CONTROLS">
          <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 15, color: TEXT, lineHeight: 1.35 }}>
            This remote drives the room for its host or co-host. Signed in as <b>{username || 'guest'}</b> ({role}).
          </div>
          {onClaimHost && <button type="button" style={btn('primary')} onClick={onClaimHost}>I'M THE HOST ON THIS PHONE</button>}
        </Section>
      )}

      {canControl && (
        <>
          <Section title={'STAGE QUEUE · ' + hands.length}
            right={hands.length > 1 ? <button type="button" style={btn('primary')} onClick={function() { bringOn(hands[0]); }}>NEXT ▶</button> : null}>
            {hands.length === 0 && <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, color: MUTED }}>No raised hands. They'll show up here the moment someone asks.</div>}
            {hands.map(function(h) {
              var st = net[h.guestId];
              return (
                <div key={h.guestId} data-testid="remote-queue-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 18 }}>{h.kind === 'request' ? '📩' : '✋'}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.username}</div>
                    {st && (
                      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: MUTED, display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: rttColor(st.rttMs) }} />
                        {fmtMs(st.rttMs)}{st.joinMs ? ' · join ' + fmtMs(st.joinMs) : ''}
                      </div>
                    )}
                  </div>
                  <button type="button" aria-label={'Bring ' + h.username + ' on stage'} style={btn('primary')} onClick={function() { bringOn(h); }}>BRING ON</button>
                  <button type="button" aria-label={'Dismiss ' + h.username} style={btn('danger')} onClick={function() { deny(h); }}>✕</button>
                </div>
              );
            })}
          </Section>

          {onStage.length > 0 && (
            <Section title={'ON STAGE · ' + onStage.length}>
              {onStage.map(function(g) {
                var gid = g.guestId || g.userId;
                var isPinned = pinned === gid;
                return (
                  <div key={gid} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 120px', minWidth: 0, fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {g.username || 'Guest'}{gid === userId ? ' (you)' : ''}
                    </div>
                    <button type="button" style={btn(null, isPinned)} onClick={function() { apply('pinned', isPinned ? null : gid); }}>{isPinned ? '📌 PINNED' : '📌 PIN'}</button>
                    <button type="button" style={btn()} onClick={function() { if (socket) socket.emit('mute-guest', { guestId: gid }); }}>🔇</button>
                    <button type="button" style={btn()} onClick={function() { if (socket) socket.emit('unmute-guest', { guestId: gid }); }}>🔊</button>
                    {gid !== userId && <button type="button" style={btn('danger')} onClick={function() { if (socket) socket.emit('stage-remove', { guestId: gid }); }}>OFF</button>}
                  </div>
                );
              })}
            </Section>
          )}

          <Section title="LOWER THIRD" right={rs.pending.chyron ? <span style={label}>SENDING…</span> : chyronLive ? <span style={Object.assign({}, label, { color: GREEN })}>● ON AIR</span> : null}>
            {chyronLive && <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, color: 'var(--gold-ink)' }}>Now: {chyronLive.text}{chyronLive.subtitle ? ' — ' + chyronLive.subtitle : ''}</div>}
            <input aria-label="Lower third title" style={input} value={chyronText} maxLength={120} placeholder="Name / headline" onFocus={focus('editing:chyron')} onBlur={blur} onChange={function(e) { setChyronText(e.target.value); }} />
            <input aria-label="Lower third subtitle" style={input} value={chyronSub} maxLength={120} placeholder="Subtitle (optional)" onFocus={focus('editing:chyron')} onBlur={blur} onChange={function(e) { setChyronSub(e.target.value); }} />
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" data-testid="chyron-show" style={Object.assign(btn('primary'), { flex: 1 })} disabled={!chyronText.trim()} onClick={function() { apply('chyron', { text: chyronText, subtitle: chyronSub }, 'Lower third is on air'); }}>SHOW</button>
              <button type="button" style={btn('danger')} disabled={!chyronLive} onClick={function() { apply('chyron', null); }}>CLEAR</button>
            </div>
          </Section>

          <Section title="TICKER" right={tickerLive ? <span style={Object.assign({}, label, { color: GREEN })}>● SCROLLING</span> : null}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input aria-label="Ticker text" style={input} value={tickerText} maxLength={200} placeholder="Scrolling message" onFocus={focus('editing:ticker')} onBlur={blur} onChange={function(e) { setTickerText(e.target.value); }} />
              {tickerLive
                ? <button type="button" style={btn('danger')} onClick={function() { apply('ticker', null); }}>STOP</button>
                : <button type="button" style={btn('primary')} disabled={!tickerText.trim()} onClick={function() { apply('ticker', { text: tickerText }); }}>START</button>}
            </div>
          </Section>

          <Section title="SCENE">
            <div role="radiogroup" aria-label="Stage layout" style={{ display: 'flex', gap: 6 }}>
              {LAYOUTS.map(function(l) {
                return <button key={l.id} type="button" role="radio" aria-checked={layout === l.id} style={Object.assign(btn(null, layout === l.id), { flex: 1 })} onClick={function() { apply('layout', l.id); }}>{l.label}</button>;
              })}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 6 }}>
              <button type="button" aria-pressed={brbOn} style={btn(null, brbOn)} onClick={function() { apply('brb', brbOn ? null : { msg: 'Be right back' }); }}>{brbOn ? '⏸ END BRB' : '⏸ BRB'}</button>
              <button type="button" aria-pressed={locked} style={btn(null, locked)} onClick={function() { apply('stageLocked', !locked); }}>{locked ? '🔒 LOCKED' : '🔓 OPEN STAGE'}</button>
              <button type="button" data-testid="control-costream" aria-pressed={coStreamOn} style={btn(null, coStreamOn)} onClick={function() { apply('coStream', !coStreamOn); }}>{coStreamOn ? '📡 CO-STREAM ON' : '📡 CO-STREAM OFF'}</button>
              <button type="button" style={btn()} onClick={function() { if (socket) socket.emit('mute-all'); }}>🔇 MUTE ALL</button>
              <button type="button" style={btn()} onClick={function() { if (socket) socket.emit('unmute-all'); }}>🔊 UNMUTE ALL</button>
            </div>
          </Section>

          <Section title="BIG SCREEN">
            {!pair || pairLeft === 0 ? (
              <>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 14, color: MUTED, lineHeight: 1.35 }}>
                  Put the stage on a TV or projector. No sign-in on the TV: open <b style={{ color: TEXT }}>{origin.replace(/^https?:\/\//, '')}/?pair</b> and type the code.
                </div>
                <button type="button" data-testid="pair-tv" style={btn('primary')} onClick={makePair}>📺 PAIR A TV</button>
              </>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                <div data-testid="pair-code" style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 54, letterSpacing: 10, color: 'var(--gold-ink)', lineHeight: 1 }}>{pair.code.slice(0, 3)} {pair.code.slice(3)}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: MUTED }}>on the TV: {origin.replace(/^https?:\/\//, '')}/?pair · expires in {Math.floor(pairLeft / 60)}:{String(pairLeft % 60).padStart(2, '0')}</div>
              </div>
            )}
          </Section>
        </>
      )}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import BottomSheet from '../BottomSheet.jsx';

// The host's view of 🤖 Autopilot during a show: is it running, what it did, pause.
function ack(socket, ev, data) {
  return new Promise(function (resolve) {
    if (!socket) return resolve({ ok: false });
    var t = setTimeout(function () { resolve({ ok: false }); }, 6000);
    socket.emit(ev, data || {}, function (r) { clearTimeout(t); resolve(r || { ok: false }); });
  });
}

export default function AutopilotRoomSheet(props) {
  var [st, setSt] = useState(null);
  useEffect(function () {
    var on = true;
    function get() { ack(props.socket, 'autopilot:state').then(function (r) { if (on && r.ok) setSt(r.state); }); }
    get(); var t = setInterval(get, 10000);
    return function () { on = false; clearInterval(t); };
  }, [props.socket]);
  var pause = function (p) { ack(props.socket, 'autopilot:pause', { paused: p }).then(function (r) { if (r.ok) setSt(r.state); }); };
  var btn = { background: 'var(--gold)', color: 'var(--on-gold)', border: 'none', borderRadius: 10, padding: '10px 14px', fontWeight: 800, fontSize: 14, cursor: 'pointer', minHeight: 44 };
  return (
    <BottomSheet open={true} onClose={props.onClose} title="🤖 Autopilot">
      <div data-testid="ap-room" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '4px 2px 12px' }}>
        {!st ? <div style={{ color: 'var(--muted)' }}>Loading…</div> : !st.on ? (
          <div style={{ fontSize: 14, lineHeight: 1.5 }}>Autopilot isn’t running in this show. It starts when you go live, if you have rules and a Pro or Studio plan.
            <div style={{ marginTop: 8 }}><a href="/?tab=autopilot">Set up Autopilot →</a></div></div>
        ) : (
          <>
            <div data-testid="ap-room-status" style={{ fontWeight: 700 }}>{st.paused ? '⏸ Paused for this show' : '● Running: ' + st.rules + ' rule' + (st.rules === 1 ? '' : 's')}</div>
            <button type="button" data-testid="ap-room-pause" style={st.paused ? btn : Object.assign({}, btn, { background: 'transparent', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.2)' })} onClick={function () { pause(!st.paused); }}>
              {st.paused ? 'Resume Autopilot' : 'Pause for this show'}</button>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}>LATEST</div>
            {!st.recent.length ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>Nothing yet.</div> : st.recent.map(function (x, i) {
              return <div key={i} style={{ fontSize: 13 }}>{x.ok ? '✓' : '⚠'} {x.said}</div>;
            })}
          </>
        )}
      </div>
    </BottomSheet>
  );
}

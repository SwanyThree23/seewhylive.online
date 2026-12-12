import React, { useEffect, useRef, useState } from 'react';
import { SNAPS, PHONE_QUERY, snapFor, clampFrac } from '../sheetSnap';

// Phone-width pieces of the live room's chat panel: is this a phone, the
// drag grip with snap heights, the Chat | Support tabs, the support list.

export function usePhone() {
  var get = function() { try { return window.matchMedia(PHONE_QUERY).matches; } catch (e) { return false; } };
  var [phone, setPhone] = useState(get);
  useEffect(function() {
    var mq;
    try { mq = window.matchMedia(PHONE_QUERY); } catch (e) { return undefined; }
    var on = function() { setPhone(mq.matches); };
    if (mq.addEventListener) mq.addEventListener('change', on); else mq.addListener(on);
    return function() { if (mq.removeEventListener) mq.removeEventListener('change', on); else mq.removeListener(on); };
  }, []);
  return phone;
}

// Height state + drag handling for the sheet container.
export function useSheet(onClose) {
  var [frac, setFrac] = useState(SNAPS[1]);
  var [dragging, setDragging] = useState(false);
  var drag = useRef(null);
  function onPointerDown(e) {
    var parent = e.currentTarget.closest('[data-sheet]');
    var room = parent && parent.parentElement;
    if (!room) return;
    drag.current = { y: e.clientY, frac: frac, roomH: room.getBoundingClientRect().height || 1, t: performance.now(), lastY: e.clientY, lastT: performance.now(), v: 0 };
    setDragging(true);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function onPointerMove(e) {
    var d = drag.current;
    if (!d) return;
    var now = performance.now();
    var dt = Math.max(1, now - d.lastT);
    d.v = ((d.lastY - e.clientY) / d.roomH) / (dt / 1000);
    d.lastY = e.clientY; d.lastT = now;
    setFrac(clampFrac(d.frac + (d.y - e.clientY) / d.roomH));
  }
  function onPointerUp(e) {
    var d = drag.current;
    drag.current = null;
    setDragging(false);
    if (!d) return;
    var moved = Math.abs(e.clientY - d.y);
    if (moved < 6) { // a tap on the grip: step up, or back down from full
      setFrac(function(f) { return f >= SNAPS[2] - 0.01 ? SNAPS[1] : (SNAPS.find(function(s) { return s > f + 0.01; }) || SNAPS[2]); });
      return;
    }
    var target = snapFor(clampFrac(d.frac + (d.y - e.clientY) / d.roomH), d.v);
    if (!target) { setFrac(SNAPS[1]); onClose(); } else setFrac(target);
  }
  var gripProps = { onPointerDown: onPointerDown, onPointerMove: onPointerMove, onPointerUp: onPointerUp, onPointerCancel: onPointerUp };
  return { frac: frac, dragging: dragging, gripProps: gripProps };
}

export function SheetGrip(props) {
  return (
    <div {...props.gripProps} role="separator" aria-orientation="horizontal" aria-label="Drag to resize, tap to grow" data-testid="sheet-grip"
      style={{ flexShrink: 0, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'none', cursor: 'ns-resize' }}>
      <div style={{ width: 40, height: 4, borderRadius: 2, background: 'rgba(var(--ink-rgb),.28)' }} />
    </div>
  );
}

export function SheetTabs(props) {
  var tabs = [{ id: 'chat', label: 'Chat' }, { id: 'support', label: 'Support' }];
  return (
    <div role="tablist" style={{ display: 'flex', gap: 4, padding: '0 12px 6px', flexShrink: 0 }}>
      {tabs.map(function(t) {
        var on = props.tab === t.id;
        return (
          <button key={t.id} type="button" role="tab" aria-selected={on} onClick={function() { props.onTab(t.id); }} data-testid={'sheet-tab-' + t.id}
            style={{ flex: 1, padding: '7px 0', borderRadius: 8, border: 'none', background: on ? 'rgba(var(--gold-rgb),.16)' : 'rgba(var(--ink-rgb),.05)', color: on ? 'var(--gold)' : 'rgba(var(--ink-rgb),.6)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 15, letterSpacing: '.06em', cursor: 'pointer' }}>
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

// Ways to support the creator from the sheet. Each opens the room's own flow.
export function SupportPane(props) {
  var items = (props.items || []).filter(Boolean);
  return (
    <div data-testid="sheet-support" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '4px 12px 12px', display: 'grid', gap: 8, alignContent: 'start' }}>
      <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, color: 'rgba(var(--ink-rgb),.6)' }}>90% of everything here goes to {props.creatorName || 'the creator'}.</div>
      {items.map(function(it) {
        return (
          <button key={it.id} type="button" onClick={it.onTap} data-testid={'support-' + it.id}
            style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '12px 14px', borderRadius: 12, border: '1px solid rgba(var(--ink-rgb),.1)', background: 'rgba(var(--ink-rgb),.04)', color: 'var(--text, #fff)', cursor: 'pointer' }}>
            <span style={{ fontSize: 24, lineHeight: 1 }}>{it.icon}</span>
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 17 }}>{it.label}</span>
              <span style={{ display: 'block', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13, opacity: 0.6 }}>{it.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

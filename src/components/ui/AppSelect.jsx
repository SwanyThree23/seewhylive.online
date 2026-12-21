// Second app copy of the main site's SwSelect: plain <select> on the web,
// bottom-sheet list only inside the store app (see src/utils/storeApp.js).
import React, { useEffect, useRef, useState } from 'react';
import { isStoreApp } from '@/utils/storeApp';

// Drop-in for <select>. On the website it IS a plain <select> (same props,
// same children, same onChange). In the store app it shows a button that
// opens a bottom-sheet list, and calls onChange with { target: { value } }
// like the native control, so callers don't change.
export default function AppSelect(props) {
  return isStoreApp() ? <SheetSelect {...props} /> : <select {...props} />;
}

function textOf(node) {
  var out = '';
  React.Children.forEach(node, function(c) {
    if (c == null || c === false || c === true) return;
    if (typeof c === 'string' || typeof c === 'number') out += c;
    else if (c.props) out += textOf(c.props.children);
  });
  return out;
}

// <option>/<optgroup> children → [{ value, label, disabled } | { group }]
export function optionsOf(children) {
  var list = [];
  React.Children.forEach(children, function(c) {
    if (!c || !c.type) return;
    if (c.type === React.Fragment) { list = list.concat(optionsOf(c.props.children)); return; }
    if (c.type === 'optgroup') {
      list.push({ group: c.props.label });
      list = list.concat(optionsOf(c.props.children));
      return;
    }
    if (c.type === 'option') {
      var label = textOf(c.props.children);
      var value = c.props.value !== undefined ? String(c.props.value) : label;
      list.push({ value: value, label: label, disabled: !!c.props.disabled });
    }
  });
  return list;
}

function SheetSelect(props) {
  var opts = optionsOf(props.children);
  var controlled = props.value !== undefined;
  var [inner, setInner] = useState(function() {
    if (props.defaultValue !== undefined) return String(props.defaultValue);
    var first = opts.find(function(o) { return !o.group; });
    return first ? first.value : '';
  });
  var value = controlled ? String(props.value == null ? '' : props.value) : inner;
  var [open, setOpen] = useState(false);
  var btnRef = useRef(null);
  var current = opts.find(function(o) { return !o.group && o.value === value; });

  useEffect(function() {
    if (!open) return;
    var onKey = function(e) { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return function() { window.removeEventListener('keydown', onKey); };
  }, [open]);

  function close() { setOpen(false); if (btnRef.current) btnRef.current.focus(); }
  function pick(v) {
    if (!controlled) setInner(v);
    close();
    if (v !== value && props.onChange) {
      var t = { value: v, name: props.name, id: props.id };
      props.onChange({ target: t, currentTarget: t, preventDefault: function() {}, stopPropagation: function() {} });
    }
  }

  var label = props['aria-label'] || props.title || '';
  var btnStyle = Object.assign({}, props.style || {}, {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, textAlign: 'left',
    minHeight: 44, cursor: props.disabled ? 'not-allowed' : 'pointer',
  });
  if (!btnStyle.background && !btnStyle.backgroundColor) btnStyle.background = 'rgba(255,255,255,0.05)';
  if (!btnStyle.border) btnStyle.border = '1px solid rgba(128,0,32,.4)';
  if (!btnStyle.color) btnStyle.color = '#F5E6D3';
  if (!btnStyle.borderRadius) btnStyle.borderRadius = 10;
  if (!btnStyle.padding) btnStyle.padding = '8px 12px';

  return (
    <>
      <button type="button" ref={btnRef} id={props.id} className={props.className} disabled={props.disabled}
        data-testid={props['data-testid']} aria-haspopup="listbox" aria-expanded={open}
        aria-label={label ? label + ': ' + (current ? current.label : '') : undefined}
        aria-labelledby={props['aria-labelledby']} style={btnStyle}
        onClick={function() { if (!props.disabled) setOpen(true); }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{current ? current.label : '—'}</span>
        <span aria-hidden="true" style={{ opacity: .6, flexShrink: 0 }}>▾</span>
      </button>
      {props.name && <input type="hidden" name={props.name} value={value} />}
      {open && (
        <div onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'flex-end' }}>
          <div role="listbox" aria-label={label || 'Choose an option'} onClick={function(e) { e.stopPropagation(); }}
            style={{ width: '100%', maxHeight: '70vh', overflowY: 'auto', overscrollBehavior: 'contain', background: '#1a0f0f',
              borderRadius: '18px 18px 0 0', padding: '8px 0 calc(8px + env(safe-area-inset-bottom, 0px))', animation: 'swSheetIn .22s ease',
              boxShadow: '0 -8px 32px rgba(0,0,0,.3)' }}>
            <div aria-hidden="true" style={{ width: 36, height: 4, borderRadius: 2, background: 'rgba(245,230,211,.25)', margin: '4px auto 8px' }} />
            {label && <div style={{ padding: '4px 20px 10px', fontFamily: "'Inter','DM Sans',system-ui,sans-serif", fontWeight: 700, fontSize: 16, color: '#F5E6D3' }}>{label}</div>}
            {opts.map(function(o, i) {
              if (o.group) return <div key={'g' + i} style={{ padding: '12px 20px 4px', fontSize: 12, fontWeight: 700, letterSpacing: .5, textTransform: 'uppercase', color: 'rgba(245,230,211,.6)' }}>{o.group}</div>;
              var sel = o.value === value;
              return (
                <button key={o.value + '_' + i} type="button" role="option" aria-selected={sel} disabled={o.disabled}
                  onClick={function() { pick(o.value); }}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', minHeight: 48, padding: '0 20px',
                    background: sel ? 'rgba(212,175,55,.14)' : 'transparent', border: 'none', borderBottom: '1px solid rgba(245,230,211,.08)',
                    color: o.disabled ? 'rgba(245,230,211,.35)' : '#F5E6D3', fontFamily: "'Inter','DM Sans',system-ui,sans-serif", fontSize: 16,
                    textAlign: 'left', cursor: o.disabled ? 'default' : 'pointer' }}>
                  <span>{o.label}</span>
                  {sel && <span aria-hidden="true" style={{ color: '#D4AF37', fontWeight: 700 }}>✓</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

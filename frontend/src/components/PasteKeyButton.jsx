// A big PASTE button for key boxes, made for phones: one tap puts the copied
// key in, cleaned of spaces and line breaks. Where the browser won't share the
// clipboard, it focuses the box and says to long-press and tap Paste.
// props: onPaste(cleanText), inputRef (optional, focused on fallback), label
import React, { useState } from 'react';
import { readText, cleanKey } from '../clipboard';

export default function PasteKeyButton(props) {
  var [hint, setHint] = useState('');
  function go() {
    readText().then(function(t) {
      var k = cleanKey(t);
      if (k) {
        props.onPaste(k);
        setHint('Pasted');
        setTimeout(function() { setHint(''); }, 1500);
        return;
      }
      if (props.inputRef && props.inputRef.current) { try { props.inputRef.current.focus(); } catch (e) {} }
      setHint(t === null ? 'Long-press the box, then tap Paste' : 'Nothing copied yet');
      setTimeout(function() { setHint(''); }, 4000);
    });
  }
  return (
    <span style={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}>
      <button type="button" onClick={go} data-testid={props.testid || 'paste-key'} aria-label={props.label || 'Paste stream key'}
        style={{ minHeight: 36, minWidth: 64, padding: '6px 12px', borderRadius: 8, cursor: 'pointer',
          background: 'rgba(201,168,76,.14)', border: '1px solid rgba(201,168,76,.55)', color: '#C9A84C',
          fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, letterSpacing: 1 }}>
        {hint === 'Pasted' ? '✓ PASTED' : 'PASTE'}
      </button>
      {hint && hint !== 'Pasted' && (
        <span role="status" style={{ position: 'absolute', top: '100%', right: 0, marginTop: 4, zIndex: 5, whiteSpace: 'nowrap',
          background: 'rgba(14,12,9,.95)', border: '1px solid rgba(201,168,76,.4)', borderRadius: 6, padding: '4px 8px',
          color: '#F0E8D4', fontFamily: "'DM Mono',monospace", fontSize: 10 }}>{hint}</span>
      )}
    </span>
  );
}

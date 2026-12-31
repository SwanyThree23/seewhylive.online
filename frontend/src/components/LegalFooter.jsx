import React from 'react';

// Small strip of policy links at the bottom of app pages (public/legal.html).
var LINKS = [['Terms', '/legal.html#terms'], ['Privacy', '/legal.html#privacy'], ['Refunds', '/legal.html#refunds'], ['Rules', '/legal.html#guidelines'], ['Copyright', '/legal.html#copyright']];

export default function LegalFooter(props) {
  var link = { color: 'var(--muted)', textDecoration: 'none', fontSize: 12, padding: '6px 4px', display: 'inline-block' };
  return (
    <footer data-testid="legal-footer" aria-label="Policies and support"
      style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '0 10px', padding: '18px 12px 14px', borderTop: '1px solid rgba(var(--ink-rgb),.07)', marginTop: 24 }}>
      {LINKS.map(function (l) { return <a key={l[0]} href={l[1]} target="_blank" rel="noopener" style={link}>{l[0]}</a>; })}
      <button type="button" onClick={props.onSupport} style={Object.assign({}, link, { background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' })}>Support</button>
      <span style={{ fontSize: 12, color: 'var(--muted)', width: '100%', textAlign: 'center' }}>© {new Date().getFullYear()} SeeWhy LIVE</span>
    </footer>
  );
}

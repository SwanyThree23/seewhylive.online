import React, { useEffect, useState } from 'react';

// Small strip of policy links at the bottom of app pages (public/legal.html).
var LINKS = [['Terms', '/legal.html#terms'], ['Privacy', '/legal.html#privacy'], ['Refunds', '/legal.html#refunds'], ['Rules', '/legal.html#guidelines'], ['Copyright', '/legal.html#copyright']];

export default function LegalFooter(props) {
  // A dot on Support when the team has replied (server: /api/support/unread).
  var [unread, setUnread] = useState(0);
  useEffect(function () {
    var tok = ''; try { tok = localStorage.getItem('sw_token') || ''; } catch (e) {}
    if (!tok) return;
    fetch('/api/support/unread', { headers: { Authorization: 'Bearer ' + tok } }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && j.unread > 0) setUnread(j.unread); }).catch(function () {});
  }, [props.tab]);
  var link = { color: 'var(--muted)', textDecoration: 'none', fontSize: 12, padding: '6px 4px', display: 'inline-block' };
  return (
    <footer data-testid="legal-footer" aria-label="Policies and support"
      style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '0 10px', padding: '18px 12px 14px', borderTop: '1px solid rgba(var(--ink-rgb),.07)', marginTop: 24 }}>
      {LINKS.map(function (l) { return <a key={l[0]} href={l[1]} target="_blank" rel="noopener" style={link}>{l[0]}</a>; })}
      <button type="button" data-testid="footer-support" onClick={props.onSupport} aria-label={unread ? 'Support: ' + unread + ' new repl' + (unread === 1 ? 'y' : 'ies') : 'Support'}
        style={Object.assign({}, link, { background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }, unread ? { color: 'var(--gold-ink)', fontWeight: 700 } : {})}>
        Support{unread ? <span data-testid="footer-support-badge" style={{ marginLeft: 4, background: 'var(--gold)', color: '#1a1206', borderRadius: 999, padding: '0 6px', fontSize: 11 }}>{unread}</span> : null}
      </button>
      {props.adminInbox > 0 && (
        <button type="button" data-testid="footer-inbox" onClick={props.onInbox} aria-label={'Support inbox: ' + props.adminInbox + ' new'}
          style={Object.assign({}, link, { background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--gold-ink)', fontWeight: 700 })}>
          📮 Inbox<span style={{ marginLeft: 4, background: '#FF1A3C', color: '#fff', borderRadius: 999, padding: '0 6px', fontSize: 11 }}>{props.adminInbox}</span>
        </button>
      )}
      <button type="button" data-testid="footer-cookies" onClick={function () { window.dispatchEvent(new Event('sw-cookies')); }} style={Object.assign({}, link, { background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' })}>Cookies</button>
      <span style={{ fontSize: 12, color: 'var(--muted)', width: '100%', textAlign: 'center' }}>© {new Date().getFullYear()} SeeWhy LIVE</span>
    </footer>
  );
}

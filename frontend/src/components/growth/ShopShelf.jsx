import React, { useEffect, useState } from 'react';
import { api } from './api.js';

/* The creator's own product / affiliate links for this room, as a horizontal shelf. */
export default function ShopShelf(props) {
  var [links, setLinks] = useState([]);
  useEffect(function () {
    if (!props.roomId) return;
    api('/content-links?roomId=' + encodeURIComponent(props.roomId)).then(function (r) { setLinks(r.links || []); }).catch(function () {});
  }, [props.roomId]);
  if (!links.length) return null;
  return (
    <div data-testid="shop-shelf" style={{ padding: '8px 12px', fontFamily: "'Inter','DM Sans',system-ui,sans-serif" }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', marginBottom: 6 }}>🛍 SHOP THE SHOW <span style={{ fontWeight: 500 }}>· affiliate links, the creator may earn a commission</span></div>
      <div className="sw-scroll-x" style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
        {links.map(function (l) {
          return (
            <a key={l.id} href={'/api/content-links/' + encodeURIComponent(l.id) + '/go'} target="_blank" rel="sponsored noopener noreferrer"
              style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 12, textDecoration: 'none', color: 'var(--text)',
                background: 'var(--card)', border: '1px solid ' + (l.pinned ? 'var(--gold)' : 'rgba(var(--ink-rgb),.12)'), maxWidth: 260 }}>
              {l.imageUrl && <img src={l.imageUrl} alt="" style={{ width: 32, height: 32, borderRadius: 8, objectFit: 'cover' }} />}
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 700, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.title}</span>
                <span style={{ display: 'block', fontSize: 11, color: 'var(--muted)' }}>{[l.merchant, l.priceText].filter(Boolean).join(' · ')}</span>
              </span>
            </a>
          );
        })}
      </div>
    </div>
  );
}

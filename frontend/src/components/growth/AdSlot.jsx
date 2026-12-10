import React, { useEffect, useState } from 'react';
import { api } from './api.js';

/* A clearly labelled sponsored card. Nothing renders when there is no ad or the room is ad-free. */
export default function AdSlot(props) {
  var [ad, setAd] = useState(null);
  useEffect(function () {
    var q = '/ads/slot?placement=' + encodeURIComponent(props.placement) + (props.roomId ? '&roomId=' + encodeURIComponent(props.roomId) : '');
    api(q).then(function (r) { setAd(r.ad); }).catch(function () {});
  }, [props.placement, props.roomId]);
  if (!ad) return null;
  var compact = props.compact;
  return (
    <a href={'/api/ads/' + encodeURIComponent(ad.id) + '/click'} target="_blank" rel="sponsored noopener noreferrer" data-testid={'ad-' + props.placement}
      style={{ display: 'flex', gap: 12, alignItems: 'center', textDecoration: 'none', color: 'var(--text)', background: 'var(--card)',
        border: '1px solid rgba(var(--ink-rgb),.1)', borderRadius: 14, padding: compact ? '8px 12px' : 14, boxShadow: 'var(--shadow)', fontFamily: "'Inter','DM Sans',system-ui,sans-serif" }}>
      {ad.imageUrl && <img src={ad.imageUrl} alt="" style={{ width: compact ? 40 : 64, height: compact ? 40 : 64, objectFit: 'cover', borderRadius: 10, flexShrink: 0 }} />}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: .6, color: 'var(--muted)' }}>SPONSORED{ad.advertiser ? ' · ' + ad.advertiser.toUpperCase() : ''}</span>
        <span style={{ display: 'block', fontWeight: 700, fontSize: compact ? 13 : 15 }}>{ad.title}</span>
        {!compact && ad.body && <span style={{ display: 'block', fontSize: 13, color: 'var(--muted)' }}>{ad.body}</span>}
      </span>
      <span style={{ flexShrink: 0, background: 'var(--gold)', color: 'var(--on-gold)', borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 700 }}>{ad.cta}</span>
    </a>
  );
}

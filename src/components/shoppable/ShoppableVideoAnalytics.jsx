import React from 'react';
import { Film, Image as ImageIcon } from 'lucide-react';

var GOLD = '#D4AF37';
var CREAM = '#F0E8D4';
var CRIMSON = '#800020';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

function money(value) {
  return '$' + Math.round(value || 0).toLocaleString();
}

/**
 * Per-shoppable-video analytics cards, each carrying that clip's 90% creator /
 * 10% platform revenue split.
 */
export default function ShoppableVideoAnalytics({ items, orders }) {
  var list = (items || []).filter(function(item) {
    return item && (item.video_url || item.video_thumbnail_url || item.image_url);
  });
  if (list.length === 0) return null;

  var paid = (orders || []).filter(function(order) {
    return order && order.status !== 'cancelled' && order.status !== 'refunded';
  });

  return (
    <div style={{ marginBottom: 22 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 900, color: GOLD, textTransform: 'uppercase', letterSpacing: '0.12em', ...T }}>
          <Film style={{ width: 14, height: 14 }} />
          Shoppable video revenue
        </p>
        <span style={{ fontSize: 10, color: 'rgba(240,232,212,0.4)', ...T }}>90 / 10 per clip</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {list.map(function(item) {
          var mine = paid.filter(function(order) { return order.item_id === item.id; });
          var gross = mine.reduce(function(sum, order) { return sum + (order.total_usd || 0); }, 0);
          var creator = mine.reduce(function(sum, order) { return sum + (order.creator_payout || 0); }, 0);
          var platform = mine.reduce(function(sum, order) { return sum + (order.platform_cut || 0); }, 0);
          if (gross === 0 && (item.times_sold || 0) > 0) {
            gross = (item.times_sold || 0) * (item.price_usd || 0);
            creator = gross * 0.9;
            platform = gross * 0.1;
          }

          var poster = item.video_thumbnail_url || item.image_url || '';

          return (
            <div key={item.id} style={{ borderRadius: 14, overflow: 'hidden', background: 'rgba(8,11,24,0.6)', border: '1px solid rgba(212,175,55,0.16)' }}>
              <div style={{ position: 'relative', height: 84, background: '#07050A', overflow: 'hidden' }}>
                {poster ? (
                  <img src={poster} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: GOLD, fontWeight: 900, fontSize: 26, fontFamily: 'Orbitron, monospace' }}>
                    {String(item.name || '?').charAt(0)}
                  </div>
                )}
                <span style={{ position: 'absolute', top: 6, left: 6, display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 7px', borderRadius: 999, background: 'rgba(8,11,24,0.72)', border: '1px solid rgba(212,175,55,0.3)', color: GOLD, fontSize: 9, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.08em', ...T }}>
                  {item.video_url ? <Film style={{ width: 9, height: 9 }} /> : <ImageIcon style={{ width: 9, height: 9 }} />}
                  {item.video_url ? 'Shoppable clip' : 'Photo'}
                </span>
              </div>

              <div style={{ padding: 10 }}>
                <p style={{ margin: 0, fontSize: 12, fontWeight: 900, color: CREAM, textTransform: 'uppercase', letterSpacing: '0.03em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...T }}>
                  {item.name}
                </p>
                <p style={{ margin: '2px 0 8px', fontSize: 10, color: 'rgba(240,232,212,0.45)', ...T }}>
                  {(item.times_sold || 0)} sold · {money(item.price_usd)} each
                </p>

                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 10, color: 'rgba(240,232,212,0.45)', ...T }}>Gross</span>
                  <span style={{ fontSize: 14, fontWeight: 900, color: GOLD, fontFamily: 'Orbitron, monospace' }}>{money(gross)}</span>
                </div>

                <div style={{ display: 'flex', height: 6, borderRadius: 99, overflow: 'hidden', marginBottom: 7, background: 'rgba(255,255,255,0.06)' }}>
                  <div style={{ width: '90%', background: 'linear-gradient(90deg,' + GOLD + ', #B8860B)' }} />
                  <div style={{ width: '10%', background: CRIMSON }} />
                </div>

                <div style={{ display: 'flex', gap: 5 }}>
                  <span style={{ flex: 1, padding: '5px 7px', borderRadius: 8, background: 'rgba(212,175,55,0.12)', border: '1px solid rgba(212,175,55,0.3)', color: GOLD, fontSize: 9.5, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em', ...T }}>
                    Creator {Math.round((gross ? (creator / gross) * 100 : 90))}% · {money(creator)}
                  </span>
                  <span style={{ flex: 1, padding: '5px 7px', borderRadius: 8, background: 'rgba(128,0,32,0.24)', border: '1px solid rgba(128,0,32,0.5)', color: '#E7A9B8', fontSize: 9.5, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em', ...T }}>
                    Platform {Math.round((gross ? (platform / gross) * 100 : 10))}% · {money(platform)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
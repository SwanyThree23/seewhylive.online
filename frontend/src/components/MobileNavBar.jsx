import React, { useState, useEffect, useRef } from 'react';
import { injectMotion } from '../design/theme.js';
import { NAV_GROUPS, visibleTabs } from '../design/navGroups.js';
import Icon from './Icon.jsx';
import { isStoreApp } from '../storeApp.js';

var BG     = 'rgba(var(--bg-rgb),.97)';
var GOLD   = 'var(--gold)';
var BURG   = '#800020';
var RED    = '#FF1A3C';
var TEXT   = 'var(--text)';
var MUTED  = 'var(--muted)';
var DIM    = 'var(--dim)';
var CARD   = 'var(--card)';

injectMotion();

var ANIM = '@keyframes navPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}} @keyframes drawerIn{from{transform:translateY(100%);opacity:0}to{transform:translateY(0);opacity:1}} html[data-sw-drawer] [data-fab]{opacity:0;visibility:hidden;pointer-events:none!important;transition:opacity .15s} @keyframes goLivePulse{0%,100%{box-shadow:0 -4px 20px rgba(128,0,32,.7),0 0 0 0 rgba(255,26,60,.4)}50%{box-shadow:0 -4px 28px rgba(128,0,32,.9),0 0 0 6px rgba(255,26,60,0)}}';

// Primary nav: 5 items — hidden when room is active (room has its own bottom bar)
var PRIMARY = [
  { id: 'room',      icon: '🎙', glyph: 'mic',     label: 'LIVE'      },
  { id: 'discover',  icon: '🔭', glyph: 'compass', label: 'DISCOVER'  },
  { id: 'money',     icon: '💰', glyph: 'wallet',  label: 'EARN'      },
  { id: 'profile',   icon: '👤', glyph: 'user',    label: 'PROFILE'   },
  { id: '__more__',  icon: '⊞',  glyph: 'grid',    label: 'MORE'      },
];

// All tool tabs that go in the "More" drawer

export default function MobileNavBar(props) {
  var activeTab    = props.activeTab;
  var setActiveTab = props.setActiveTab;
  var isLive       = props.isLive;
  var onGoLive     = props.onGoLive;
  var auraUnread   = props.auraUnread || 0;
  var dmUnread     = props.dmUnread   || 0;
  var adminInbox   = props.adminInbox || 0;   // support messages the team hasn't opened
  var onAuraClick  = props.onAuraClick;
  var onResetTab   = props.onResetTab;
  var onSelectRoot = props.onSelectRoot;   // store app: per-tab stacks (App.jsx)
  var store = isStoreApp();

  var [showMore, setShowMore] = useState(false);
  var showMoreRef = useRef(false);
  useEffect(function() { showMoreRef.current = showMore; }, [showMore]);
  // While the drawer is open, the floating heart and help buttons step aside
  // so they don't cover its last tiles (CSS in ANIM keys off this flag).
  useEffect(function() {
    var root = document.documentElement;
    if (showMore) root.setAttribute('data-sw-drawer', '1'); else root.removeAttribute('data-sw-drawer');
    return function() { root.removeAttribute('data-sw-drawer'); };
  }, [showMore]);

  // Push to history when More drawer opens — Android back button dismisses it
  useEffect(function() {
    var onPop = function() {
      if (showMoreRef.current) setShowMore(false);
    }
    window.addEventListener('popstate', onPop);
    return function() { window.removeEventListener('popstate', onPop); };
  }, []);

  var openMore = function() {
    setShowMore(true);
    window.history.pushState({ swOverlay: 'more' }, '');
  }
  var closeMore = function() {
    if (showMoreRef.current) window.history.back();
    else setShowMore(false);
  }

  // Always show, including in room

  var goTo = function(id) {
    if (id === '__more__') {
      if (showMore) closeMore(); else openMore();
      return;
    }
    if (store && onSelectRoot && (id === 'room' || id === 'discover' || id === 'money' || id === 'profile')) {
      onSelectRoot(id);
      setShowMore(false);
      return;
    }
    if (id === activeTab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (onResetTab) onResetTab(id);
      setShowMore(false);
      return;
    }
    setActiveTab(id);
    if (id === 'aura' && onAuraClick) onAuraClick();
    setShowMore(false);
  }

  return (
    <div className={'sw-mobile-only' + (store ? ' sw-tabbar' : '')} style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
      <style>{ANIM}</style>

      {/* ── More drawer ── */}
      {showMore && (
        <div style={{
          position: 'fixed', bottom: store ? 'calc(74px + max(0px, env(safe-area-inset-bottom, 0px) - 8px))' : 60, left: store ? 12 : 0, right: store ? 12 : 0, zIndex: 490,
          background: 'rgba(var(--bg-rgb),.98)', borderTop: '1px solid rgba(var(--gold-rgb),.15)',
          padding: store ? '16px' : '16px 16px calc(8px + env(safe-area-inset-bottom, 16px))',
          borderRadius: store ? 20 : 0, border: store ? '1px solid rgba(var(--gold-rgb),.18)' : undefined,
          boxShadow: store ? '0 8px 32px rgba(0,0,0,.28)' : undefined,
          animation: 'drawerIn .22s ease',
          maxHeight: '60vh', overflowY: 'auto',
          overscrollBehavior: 'contain',
        }}>
          {/* Drawer handle */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 16, color: TEXT, letterSpacing: .5 }}>All tools</span>
            <button onClick={closeMore} aria-label="Close all tools" style={{ background: 'none', border: 'none', color: MUTED, fontSize: 18, cursor: 'pointer', minWidth: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px', lineHeight: 1, userSelect: 'none', WebkitUserSelect: 'none' }}>✕</button>
          </div>
          {/* Tools, grouped the same way as the desktop section bar */}
          {NAV_GROUPS.map(function(g) {
            var tabs = visibleTabs(g, props.role).filter(function(t) { return t.id !== 'room'; });
            if (!tabs.length) return null;
            return (
              <div key={g.id} style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '0 2px 8px' }}>
                  <span style={{ fontFamily: "'Inter','DM Sans',system-ui,sans-serif", fontWeight: 700, fontSize: 15, color: TEXT, display: 'inline-flex', alignItems: 'center', gap: 8 }}><Icon name={g.glyph} size={18} />{g.label}</span>
                  <span style={{ fontSize: 12, color: MUTED }}>{g.blurb}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(76px,1fr))', gap: 8 }}>
                  {tabs.map(function(t) {
                    var isActive = activeTab === t.id;
                    var badge = t.id === 'aura' ? auraUnread : t.id === 'dms' ? dmUnread : t.id === 'admin-dash' ? adminInbox : 0;
                    return (
                      <button key={t.id} type="button" data-help={'nav-' + t.id} data-testid={'more-' + t.id} onClick={function() { goTo(t.id); }} style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, minHeight: 68,
                        padding: '10px 4px', borderRadius: 14, cursor: 'pointer', position: 'relative',
                        background: isActive ? 'rgba(var(--gold-rgb),.16)' : CARD,
                        border: '1px solid ' + (isActive ? 'rgba(var(--gold-rgb),.5)' : 'rgba(var(--ink-rgb),.08)'),
                        color: TEXT, userSelect: 'none', WebkitUserSelect: 'none',
                      }}>
                        <span style={{ display: 'flex', color: 'var(--gold-ink)' }}><Icon name={t.glyph} size={22} /></span>
                        <span style={{ fontFamily: "'Inter','DM Sans',system-ui,sans-serif", fontSize: 11, lineHeight: 1.2, color: isActive ? 'var(--gold-ink)' : TEXT, fontWeight: isActive ? 700 : 500, textAlign: 'center' }}>{t.label}</span>
                        {badge > 0 && <span style={{ position: 'absolute', top: 4, right: 6, background: RED, color: '#fff', borderRadius: 999, minWidth: 16, height: 16, fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{badge > 9 ? '9+' : badge}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Bottom nav bar ──
          Store app: a rounded bar floating 12px in from each side and exactly
          8px above the bottom edge. The 8px gap is not added to the safe
          area; whatever safe area is left after it goes inside the bar. */}
      <div role={store ? 'tablist' : undefined} aria-label={store ? 'Main' : undefined} style={store ? {
        position: 'fixed', bottom: 8, left: 12, right: 12, zIndex: 500,
        background: BG, border: '1px solid rgba(var(--gold-rgb),.18)', borderRadius: 22,
        boxShadow: '0 8px 28px rgba(0,0,0,.28)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
        display: 'flex', height: 58,
        paddingBottom: 'max(0px, calc(env(safe-area-inset-bottom, 0px) - 8px))',
        boxSizing: 'content-box',
      } : {
        position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 500,
        background: BG,
        borderTop: '1px solid rgba(var(--gold-rgb),.15)',
        display: 'flex', height: 58,
        paddingBottom: 'env(safe-area-inset-bottom,16px)',
        boxSizing: 'content-box',
      }}>
        {PRIMARY.map(function(item, idx) {
          var isCenter  = idx === 0;   // LIVE button is center-elevated
          var isActive  = activeTab === item.id;
          var isMoreBtn = item.id === '__more__';
          var isMoreActive = showMore;

          if (isCenter) {
            var handleCenterTap = function() {
              if (isLive) { goTo(item.id); return; }
              if (onGoLive) { onGoLive(); return; }
              goTo(item.id);
            };
            return (
              <div key={item.id} data-help={'nav-' + item.id} onClick={handleCenterTap}
                role={store ? 'tab' : undefined} aria-selected={store ? isActive : undefined} aria-label={store ? (isLive ? 'Live room' : 'Go live') : undefined} tabIndex={store ? 0 : undefined}
                onKeyDown={store ? function(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCenterTap(); } } : undefined}
                style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, cursor: 'pointer', position: 'relative', userSelect: 'none', WebkitUserSelect: 'none' }}>
                <div style={{ position: 'relative' }}>
                  {isLive && (
                    <div style={{ position: 'absolute', inset: -5, borderRadius: '50%', border: '2px solid rgba(255,30,30,.6)', animation: 'navPulse 1.5s ease infinite', pointerEvents: 'none' }} />
                  )}
                  <div style={{
                    width: 50, height: 50, borderRadius: '50%',
                    background: isLive
                      ? 'linear-gradient(135deg,#800020,#C01838)'
                      : 'linear-gradient(135deg,#800020,#FF1A3C)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    marginTop: -18,
                    boxShadow: isLive
                      ? '0 -4px 20px rgba(128,0,32,.7)'
                      : '0 -4px 20px rgba(255,26,60,.5), 0 -2px 8px rgba(0,0,0,.5)',
                    fontSize: 22, border: '2px solid ' + (isLive ? BURG : RED),
                    animation: !isLive ? 'goLivePulse 2.5s ease infinite' : 'none',
                    transition: 'transform .15s',
                  }}>
                    <Icon name={isLive ? 'radio' : 'mic'} size={24} style={{ color: '#FFFFFF' }} />
                  </div>
                </div>
                <span style={{ fontFamily: "'Inter','DM Sans',system-ui,sans-serif", fontSize: 10, letterSpacing: .3, color: isLive ? RED : 'var(--gold-ink)', display: 'flex', alignItems: 'center', gap: 2, fontWeight: 700 }}>
                  {isLive ? <><span style={{ color: RED, fontSize: 8 }}>●</span> LIVE</> : 'GO LIVE'}
                </span>
              </div>
            );
          }

          return (
            <div key={item.id + idx} data-help={'nav-' + item.id} onClick={function() { goTo(item.id); }}
              role={store ? 'tab' : undefined} aria-selected={store ? (isActive || (isMoreBtn && isMoreActive)) : undefined} aria-label={store ? item.label.charAt(0) + item.label.slice(1).toLowerCase() : undefined} tabIndex={store ? 0 : undefined}
              onKeyDown={store ? function(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goTo(item.id); } } : undefined}
              style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, cursor: 'pointer', padding: '8px 0', position: 'relative', userSelect: 'none', WebkitUserSelect: 'none' }}>
              {/* Active indicator line */}
              {(isActive || (isMoreBtn && isMoreActive)) && (
                <div style={{ position: 'absolute', top: 0, left: '30%', right: '30%', height: 2, background: GOLD, borderRadius: 999 }} />
              )}
              <span style={{ display: 'flex', color: (isActive || (isMoreBtn && isMoreActive)) ? GOLD : MUTED, transition: 'color .2s' }}>
                <Icon name={item.glyph} size={22} strokeWidth={(isActive || (isMoreBtn && isMoreActive)) ? 2.25 : 1.75} />
              </span>
              <span style={{ fontFamily: "'Inter','DM Sans',system-ui,sans-serif", fontSize: 10, fontWeight: 600, letterSpacing: .3, color: (isActive || (isMoreBtn && isMoreActive)) ? GOLD : MUTED }}>
                {item.label}
                {item.id === 'aura' && auraUnread > 0 && !showMore && (
                  <span style={{ color: RED }}>  {auraUnread > 9 ? '9+' : auraUnread}</span>
                )}
                {isMoreBtn && adminInbox > 0 && !showMore && (
                  <span data-testid="more-inbox-dot" aria-label={adminInbox + ' new support messages'} style={{ color: RED }}>  {adminInbox > 9 ? '9+' : adminInbox}</span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
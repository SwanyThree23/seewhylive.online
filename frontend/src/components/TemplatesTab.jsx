import React, { useEffect, useState } from 'react';
import { POLLS, forKit, KITS, TEXT, handTemplate, splitSubject, fillName, getFocus, setFocus } from '../templates.js';
import { NAV_GROUPS } from '../design/navGroups.js';
import { savedName } from '../displayName.js';

// Templates: pick a kind of show and get its tools, a show to schedule, a
// newsletter issue and a go-live post, ready to edit. Plus text templates.

var FONT = "Inter,'DM Sans',system-ui,sans-serif";
var TAB_INFO = {};
NAV_GROUPS.forEach(function (g) { g.tabs.forEach(function (t) { TAB_INFO[t.id] = t; }); });

var card = { background: 'var(--card)', border: '1px solid rgba(var(--gold-rgb),.22)', borderRadius: 14, padding: 14 };
var btn = function (primary) {
  return { minHeight: 36, padding: '0 14px', borderRadius: 10, cursor: 'pointer', fontFamily: FONT, fontSize: 13, fontWeight: 600,
    background: primary ? 'var(--gold)' : 'transparent', color: primary ? 'var(--on-gold)' : 'var(--text)', border: primary ? 'none' : '1px solid rgba(var(--gold-rgb),.35)' };
};

function copy(text, addToast) {
  var done = function () { addToast && addToast('Copied. Replace the [brackets] with your details.', 'success'); };
  try { navigator.clipboard.writeText(text).then(done, function () { addToast && addToast('Could not copy', 'error'); }); }
  catch (e) { addToast && addToast('Could not copy', 'error'); }
}

// [brackets] stand out so it's clear what to change.
function Marked(props) {
  var parts = String(props.text).split(/(\[[^\]]+\])/);
  return (
    <span style={{ whiteSpace: 'pre-wrap' }}>
      {parts.map(function (p, i) {
        return /^\[.+\]$/.test(p) ? <mark key={i} style={{ background: 'rgba(var(--gold-rgb),.2)', color: 'var(--gold-ink)', borderRadius: 4, padding: '0 2px' }}>{p}</mark> : <span key={i}>{p}</span>;
      })}
    </span>
  );
}

export default function TemplatesTab(props) {
  var addToast = props.addToast;
  var go = props.setActiveTab || function () {};
  var [kitId, setKitId] = useState(function () { var f = getFocus(); return f ? f.kit : ''; });
  var [focus, setFocusState] = useState(getFocus);
  var [group, setGroup] = useState('');
  useEffect(function () {
    var on = function () { setFocusState(getFocus()); };
    window.addEventListener('sw-focus', on);
    return function () { window.removeEventListener('sw-focus', on); };
  }, []);
  var name = savedName();
  var kit = KITS.filter(function (k) { return k.id === kitId; })[0];
  var groups = TEXT.map(function (t) { return t.group; }).filter(function (g, i, a) { return a.indexOf(g) === i; });

  var schedule = function (show) { handTemplate('schedule', show); go('schedule'); };
  var newsletter = function (n) { handTemplate('newsletter', { subject: n.subject, body: fillName(n.body, name) }); go('newsletter'); };

  return (
    <div data-testid="templates-tab" style={{ maxWidth: 820, margin: '0 auto', padding: '16px 14px 60px', display: 'flex', flexDirection: 'column', gap: 16, fontFamily: FONT, color: 'var(--text)' }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 22 }}>Templates</h2>
        <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>
          Start from a kind of show. You get the tools it needs, a show ready to schedule, a newsletter issue and a go-live post. Change anything in <mark style={{ background: 'rgba(var(--gold-rgb),.2)', color: 'var(--gold-ink)', borderRadius: 4, padding: '0 2px' }}>[brackets]</mark>.
        </p>
      </div>

      {focus && (
        <div data-testid="focus-on" style={Object.assign({}, card, { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px' })}>
          <span style={{ flex: 1, fontSize: 13 }}>Your menu shows only the <strong>{focus.label}</strong> tools.</span>
          <button data-testid="focus-off" style={btn(false)} onClick={function () { setFocus(null); addToast && addToast('All tools are back in the menu', 'success'); }}>Show all tools</button>
        </div>
      )}

      <section aria-label="Show kits">
        <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>1. What kind of show?</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', gap: 8 }}>
          {KITS.map(function (k) {
            var on = k.id === kitId;
            return (
              <button key={k.id} data-testid={'kit-' + k.id} aria-pressed={on} onClick={function () { setKitId(on ? '' : k.id); }}
                style={{ textAlign: 'left', padding: 12, borderRadius: 12, cursor: 'pointer', fontFamily: FONT, color: 'var(--text)', minHeight: 92,
                  background: on ? 'rgba(var(--gold-rgb),.14)' : 'var(--card)', border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--ink-rgb),.1)') }}>
                <div style={{ fontSize: 22 }}>{k.emoji}</div>
                <div style={{ fontWeight: 700, fontSize: 14, marginTop: 4 }}>{k.label}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2, lineHeight: 1.4 }}>{k.blurb}</div>
              </button>
            );
          })}
        </div>
      </section>

      {kit && (
        <section data-testid="kit-detail" aria-label={kit.label} style={Object.assign({}, card, { display: 'flex', flexDirection: 'column', gap: 14 })}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15 }}>2. Your tools for {kit.label.toLowerCase()}</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {kit.tools.filter(function (id) { return TAB_INFO[id]; }).map(function (id) {
                return <button key={id} data-testid={'kit-tool-' + id} style={btn(false)} onClick={function () { go(id); }}>{TAB_INFO[id].icon} {TAB_INFO[id].label}</button>;
              })}
            </div>
            {!(focus && focus.kit === kit.id) && (
              <button data-testid="focus-kit" style={Object.assign(btn(true), { marginTop: 10 })}
                onClick={function () { setFocus(kit); addToast && addToast('Menu focused on ' + kit.label.toLowerCase() + ' tools. "Show all tools" brings everything back.', 'success'); }}>
                Show only these tools in my menu
              </button>
            )}
          </div>

          <div>
            <h3 style={{ margin: 0, fontSize: 15 }}>3. Schedule the show</h3>
            <div style={{ fontSize: 13, marginTop: 6, lineHeight: 1.5 }}><strong><Marked text={kit.show.title} /></strong><br /><Marked text={kit.show.desc} /></div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{kit.show.recur === 'weekly' ? 'Weekly' : 'One-time'} · {kit.show.cat}</div>
            <button data-testid="kit-schedule" style={Object.assign(btn(true), { marginTop: 8 })} onClick={function () { schedule(kit.show); }}>Use in Schedule</button>
          </div>

          <div>
            <h3 style={{ margin: 0, fontSize: 15 }}>4. Tell your fans</h3>
            <div style={{ fontSize: 13, marginTop: 6 }}><Marked text={kit.post} /></div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              <button data-testid="kit-post-copy" style={btn(false)} onClick={function () { copy(kit.post, addToast); }}>Copy go-live post</button>
              <button data-testid="kit-newsletter" style={btn(true)} onClick={function () { newsletter(kit.newsletter); }}>Draft the newsletter</button>
            </div>
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: 15 }}>5. Polls ready in the room</h3>
            <ul data-testid="kit-polls" style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
              {forKit(POLLS, kit.id).filter(function (p) { return p.kit === kit.id || p.kit === 'any'; }).slice(0, 4).map(function (p) {
                return <li key={p.id}><Marked text={p.q} /> <span style={{ color: 'var(--muted)' }}>({p.opts.join(' · ')})</span></li>;
              })}
            </ul>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>In your live room, open polls: these show as one-tap starters.</div>
          </div>
        </section>
      )}

      <section aria-label="Text templates">
        <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Text templates</h3>
        <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {['All'].concat(groups).map(function (g) {
            var on = (group || 'All') === g;
            return <button key={g} role="tab" aria-selected={on} data-testid={'tg-' + g.replace(/\W+/g, '-').toLowerCase()} onClick={function () { setGroup(g === 'All' ? '' : g); }}
              style={Object.assign(btn(false), on ? { background: 'rgba(var(--gold-rgb),.16)', borderColor: 'var(--gold)', color: 'var(--gold-ink)' } : {})}>{g}</button>;
          })}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(250px,1fr))', gap: 8 }}>
          {TEXT.filter(function (t) { return !group || t.group === group; }).map(function (t) {
            var text = fillName(t.text, name);
            return (
              <div key={t.id} data-testid={'tt-' + t.id} style={Object.assign({}, card, { padding: 12, display: 'flex', flexDirection: 'column', gap: 8 })}>
                <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600, letterSpacing: .3 }}>{t.group.toUpperCase()} · {t.label}</div>
                <div style={{ fontSize: 13, lineHeight: 1.5, flex: 1 }}><Marked text={text} /></div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button style={btn(false)} onClick={function () { copy(text, addToast); }}>Copy</button>
                  {t.use === 'schedule' && <button data-testid={'tt-use-' + t.id} style={btn(true)} onClick={function () { schedule({ desc: text }); }}>Use in Schedule</button>}
                  {t.use === 'newsletter' && <button data-testid={'tt-use-' + t.id} style={btn(true)} onClick={function () { var s = splitSubject(text); handTemplate('newsletter', s); go('newsletter'); }}>Use in Newsletter</button>}
                </div>
              </div>
            );
          })}
        </div>
        <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10 }}>
          More templates live in their tools: chat bot replies in <button style={{ background: 'none', border: 'none', padding: 0, color: 'var(--gold-ink)', cursor: 'pointer', fontSize: 12, textDecoration: 'underline' }} onClick={function () { go('bot'); }}>SwanyBot</button>, clip looks in <button style={{ background: 'none', border: 'none', padding: 0, color: 'var(--gold-ink)', cursor: 'pointer', fontSize: 12, textDecoration: 'underline' }} onClick={function () { go('replay'); }}>Replays</button>.
        </p>
      </section>
    </div>
  );
}

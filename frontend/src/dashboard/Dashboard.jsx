/* Team dashboard at /dashboard/:slug/...
   Left rail: workspace switcher and the sections your role can use.
   Header: workspace, your role, live status. Rules live in ./model.js; the
   server checks every call (server/routes/workspaces.js). */
import React, { useEffect, useState, useCallback } from 'react';
import { api, ui, copy } from '../components/growth/api.js';
import { useTheme, setTheme } from '../design/appearance.js';
import Login from '../components/Login.jsx';
import LiveControl, { ActivityFeed } from './LiveControl.jsx';
import Plan, { PlanSummary } from './Plan.jsx';
import Goals from './Goals.jsx';
import {
  parsePath, pathFor, navFor, can, assignableRoles, canRemove, invitableRoles, inviteTokenFrom,
  errorText, liveLabel, ROLE_LABEL, ROLE_BLURB, LAST_KEY,
} from './model.js';
import SwSelect from '../components/SwSelect.jsx';

var JOIN_KEY = 'seewhy.dash.join';

function signedIn() {
  try { return !!localStorage.getItem('sw_token'); } catch (e) { return false; }
}

function go(path, replace) {
  if (replace) window.history.replaceState(null, '', path); else window.history.pushState(null, '', path);
  window.dispatchEvent(new Event('sw-dash-nav'));
}

function useRoute() {
  var [route, setRoute] = useState(function () { return parsePath(window.location.pathname); });
  useEffect(function () {
    function on() { setRoute(parsePath(window.location.pathname)); }
    window.addEventListener('popstate', on);
    window.addEventListener('sw-dash-nav', on);
    return function () { window.removeEventListener('popstate', on); window.removeEventListener('sw-dash-nav', on); };
  }, []);
  return route;
}

function Link(props) {
  return (
    <a href={props.to} style={props.style} aria-current={props.current ? 'page' : undefined}
      onClick={function (e) { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(props.to); }}>
      {props.children}
    </a>
  );
}

function Center(props) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, boxSizing: 'border-box' }}>
      <div style={Object.assign({}, ui.card, { maxWidth: 440, width: '100%', textAlign: 'center' })}>{props.children}</div>
    </div>
  );
}

function ErrorLine(props) {
  if (!props.error) return null;
  return <p role="alert" style={{ color: '#C0392B', fontSize: 13, margin: '8px 0 0' }}>{errorText(props.error)}</p>;
}

function Toast(props) {
  if (!props.text) return null;
  return (
    <div role="status" style={{ position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)', background: 'var(--text)', color: 'var(--bg)', padding: '10px 16px', borderRadius: 10, fontSize: 14, zIndex: 50 }}>
      {props.text}
    </div>
  );
}

export default function Dashboard() {
  var route = useRoute();
  if (!route || route.view === 'notfound') {
    return <Center><h1 style={ui.h1}>Page not found</h1><p style={ui.sub}><Link to="/dashboard">Go to your dashboard</Link></p></Center>;
  }
  if (!signedIn()) return <SignInGate />;
  if (route.view === 'home') return <Home />;
  if (route.view === 'new') return <CreateWorkspace />;
  if (route.view === 'join') return <Join />;
  return <Workspace slug={route.slug} section={route.section} />;
}

function SignInGate() {
  // Keep an invite through sign-in: it moves from the #fragment to this tab only.
  var t = inviteTokenFrom(window.location.hash);
  if (t) { try { sessionStorage.setItem(JOIN_KEY, t); } catch (e) {} window.history.replaceState(null, '', window.location.pathname); }
  return (
    <Login
      onClose={function () { window.location.assign('/'); }}
      onSuccess={function () { go(window.location.pathname === '/dashboard/join' ? '/dashboard/join' : window.location.pathname, true); }}
    />
  );
}

function Home() {
  var [error, setError] = useState(null);
  useEffect(function () {
    var pending = null;
    try { pending = sessionStorage.getItem(JOIN_KEY); } catch (e) {}
    if (pending) { go('/dashboard/join', true); return; }
    api('/workspaces').then(function (r) {
      var list = r.workspaces || [];
      var last = null;
      try { last = localStorage.getItem(LAST_KEY); } catch (e) {}
      var pick = list.find(function (w) { return w.slug === last; }) || list[0];
      if (pick) go(pathFor(pick.slug), true); else go('/dashboard/new', true);
    }, setError);
  }, []);
  return <Center>{error ? <><h1 style={ui.h1}>Couldn’t load your workspaces</h1><ErrorLine error={error} /></> : <p style={ui.sub}>Loading your workspaces…</p>}</Center>;
}

function Join() {
  var [state, setState] = useState({ busy: true, error: null });
  useEffect(function () {
    var token = inviteTokenFrom(window.location.hash);
    if (!token) { try { token = sessionStorage.getItem(JOIN_KEY); } catch (e) {} }
    try { sessionStorage.removeItem(JOIN_KEY); } catch (e) {}
    window.history.replaceState(null, '', '/dashboard/join');
    if (!token) { setState({ busy: false, error: { message: 'invite_not_found' } }); return; }
    api('/workspaces/invites/accept', { method: 'POST', body: { token: token } }).then(function (r) {
      try { localStorage.setItem(LAST_KEY, r.workspace.slug); } catch (e) {}
      go(pathFor(r.workspace.slug), true);
    }, function (e) { setState({ busy: false, error: e }); });
  }, []);
  return (
    <Center>
      <h1 style={ui.h1}>{state.busy ? 'Joining the team…' : 'Couldn’t join'}</h1>
      <ErrorLine error={state.error} />
      {!state.busy && <p style={ui.sub}><Link to="/dashboard">Go to your dashboard</Link></p>}
    </Center>
  );
}

function CreateWorkspace() {
  var [name, setName] = useState('');
  var [slug, setSlug] = useState('');
  var [touched, setTouched] = useState(false);
  var [busy, setBusy] = useState(false);
  var [error, setError] = useState(null);
  var auto = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  var useSlug = touched ? slug : auto;
  function submit(e) {
    e.preventDefault();
    setBusy(true); setError(null);
    api('/workspaces', { method: 'POST', body: { name: name, slug: useSlug } }).then(function (r) {
      go(pathFor(r.workspace.slug));
    }, function (err) { setBusy(false); setError(err); });
  }
  return (
    <Center>
      <form onSubmit={submit} style={{ textAlign: 'left' }}>
        <h1 style={ui.h1}>New workspace</h1>
        <p style={ui.sub}>A workspace is a channel your team runs together. You’ll be its owner.</p>
        <label style={Object.assign({}, ui.label, { marginTop: 16 })} htmlFor="ws-name">Name</label>
        <input id="ws-name" style={ui.input} value={name} maxLength={80} required onChange={function (e) { setName(e.target.value); }} />
        <label style={Object.assign({}, ui.label, { marginTop: 12 })} htmlFor="ws-slug">Address</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={ui.note}>/dashboard/</span>
          <input id="ws-slug" style={ui.input} value={useSlug} maxLength={40} onChange={function (e) { setTouched(true); setSlug(e.target.value.toLowerCase()); }} />
        </div>
        <ErrorLine error={error} />
        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <button type="submit" style={ui.btn} disabled={busy || !name.trim()}>{busy ? 'Creating…' : 'Create workspace'}</button>
          <button type="button" style={ui.ghost} onClick={function () { window.history.back(); }}>Cancel</button>
        </div>
      </form>
    </Center>
  );
}

/* ── One workspace: the 3-zone shell ─────────────────────────────────────── */
function Workspace(props) {
  var [list, setList] = useState([]);
  var [me, setMe] = useState(null);
  var [error, setError] = useState(null);
  var [overview, setOverview] = useState(null);
  var [toast, setToast] = useState('');
  var [menuOpen, setMenuOpen] = useState(false);
  var theme = useTheme();
  var slug = props.slug;

  var say = useCallback(function (t) { setToast(t); setTimeout(function () { setToast(''); }, 2500); }, []);

  var load = useCallback(function () {
    setError(null);
    return Promise.all([api('/workspaces'), api('/w/' + slug + '/me')]).then(function (r) {
      setList(r[0].workspaces || []);
      setMe(r[1]);
      try { localStorage.setItem(LAST_KEY, slug); } catch (e) {}
    }, function (e) { setMe(null); setError(e); });
  }, [slug]);

  useEffect(function () { setMe(null); setOverview(null); load(); }, [load]);

  // Live status for the header, refreshed every 30 seconds.
  useEffect(function () {
    if (!me || !can(me.permissions, 'overview.view')) return undefined;
    var stop = false;
    function tick() { api('/w/' + slug + '/overview').then(function (o) { if (!stop) setOverview(o); }, function () {}); }
    tick();
    var t = setInterval(tick, 30000);
    return function () { stop = true; clearInterval(t); };
  }, [me, slug]);

  if (error) {
    return (
      <Center>
        <h1 style={ui.h1}>{error.status === 404 ? 'Workspace not found' : 'Couldn’t load this workspace'}</h1>
        <ErrorLine error={error} />
        <p style={ui.sub}><Link to="/dashboard">Go to your dashboard</Link></p>
      </Center>
    );
  }
  if (!me) return <Center><p style={ui.sub}>Loading…</p></Center>;

  var nav = navFor(me.permissions);
  var section = nav.some(function (s) { return s.id === props.section; }) ? props.section : (nav[0] && nav[0].id);
  var live = liveLabel(overview && overview.live);
  var ws = me.workspace;

  var rail = (
    <nav aria-label="Workspace" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <label style={ui.label} htmlFor="ws-switch">Workspace</label>
      <SwSelect id="ws-switch" style={Object.assign({}, ui.input, { marginBottom: 12 })} value={slug}
        onChange={function (e) { if (e.target.value === '__new') go('/dashboard/new'); else go(pathFor(e.target.value, section)); setMenuOpen(false); }}>
        {list.map(function (w) { return <option key={w.id} value={w.slug}>{w.name}{w.is_personal && w.role === 'owner' ? ' (yours)' : ''}</option>; })}
        <option value="__new">+ Create workspace</option>
      </SwSelect>
      {nav.map(function (s) {
        var on = s.id === section;
        return (
          <Link key={s.id} to={pathFor(slug, s.id)} current={on} style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, textDecoration: 'none', minHeight: 44, boxSizing: 'border-box',
            color: on ? 'var(--gold-ink)' : 'var(--text)', background: on ? 'rgba(var(--gold-rgb),.14)' : 'transparent', fontWeight: on ? 700 : 500, fontSize: 14,
          }}><span aria-hidden="true" style={{ width: 18, textAlign: 'center' }}>{s.icon}</span>{s.label}</Link>
        );
      })}
      <a href="/" style={{ marginTop: 16, fontSize: 13, color: 'var(--muted)', padding: '8px 12px' }}>← Back to the studio</a>
    </nav>
  );

  return (
    <div className="sw-dash" style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)', fontFamily: ui.page.fontFamily }}>
      <style>{'.sw-dash-grid{display:grid;grid-template-columns:240px 1fr;min-height:100vh}.sw-dash-rail{border-right:1px solid rgba(var(--ink-rgb),.08);padding:18px 14px;background:var(--surf)}.sw-dash-burger{display:none}@media (max-width:767px){.sw-dash-grid{grid-template-columns:1fr}.sw-dash-rail{display:none;border-right:none;border-bottom:1px solid rgba(var(--ink-rgb),.08)}.sw-dash-rail.open{display:block}.sw-dash-burger{display:inline-flex}}'}</style>
      <div className="sw-dash-grid">
        <aside className={'sw-dash-rail' + (menuOpen ? ' open' : '')}>{rail}</aside>
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <header style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: '1px solid rgba(var(--ink-rgb),.08)' }}>
            <button className="sw-dash-burger" style={Object.assign({}, ui.ghost, { padding: '8px 12px' })} aria-expanded={menuOpen} aria-label="Menu" onClick={function () { setMenuOpen(!menuOpen); }}>☰</button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
              <div aria-hidden="true" style={{ width: 32, height: 32, borderRadius: 8, background: (ws.brand_colors && ws.brand_colors.primary) || 'var(--gold)', color: 'var(--on-gold)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>{ws.name.slice(0, 1).toUpperCase()}</div>
              <strong style={{ fontSize: 17, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ws.name}</strong>
              <span style={{ fontSize: 12, padding: '3px 8px', borderRadius: 999, background: 'rgba(var(--ink-rgb),.07)', color: 'var(--muted)' }}>{ROLE_LABEL[me.role]}</span>
            </div>
            <span style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, whiteSpace: 'nowrap', fontWeight: 600, padding: '5px 10px', borderRadius: 999,
              background: live.live ? 'rgba(255,26,60,.12)' : 'rgba(var(--ink-rgb),.06)', color: live.live ? '#D0102E' : 'var(--muted)' }}>
              <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 8, background: live.live ? '#FF1A3C' : 'var(--dim)' }} />{live.text}
            </span>
            <button style={Object.assign({}, ui.ghost, { padding: '8px 12px' })} aria-label={'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' theme'}
              onClick={function () { setTheme(theme === 'dark' ? 'light' : 'dark'); }}>{theme === 'dark' ? '☀' : '☾'}</button>
          </header>
          <main style={{ padding: 20, maxWidth: 1080, width: '100%', boxSizing: 'border-box' }}>
            {section === 'overview' && <Overview overview={overview} me={me} slug={slug} say={say} />}
            {section === 'live' && <LiveControl me={me} slug={slug} say={say} />}
            {section === 'plan' && <Plan me={me} slug={slug} say={say} />}
            {section === 'team' && <Team me={me} slug={slug} say={say} />}
            {section === 'settings' && <Settings me={me} slug={slug} say={say} reload={load} />}
          </main>
        </div>
      </div>
      <Toast text={toast} />
    </div>
  );
}

function fmtDate(v) {
  if (!v) return '';
  var d = new Date(typeof v === 'number' ? v : Date.parse(v));
  return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function Overview(props) {
  var o = props.overview;
  if (!o) return <p style={ui.sub}>Loading…</p>;
  var s = o.last30Days || {};
  var tiles = [
    ['Broadcasts', s.broadcasts], ['Hours streamed', s.hoursStreamed], ['Watch hours', s.watchHours],
    ['Viewers', s.viewers], ['Best peak', s.bestPeak], ['New follows', s.follows],
  ];
  if (typeof s.earningsCents === 'number') tiles.push(['Earnings (net)', '$' + (s.earningsCents / 100).toFixed(2)]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div><h1 style={ui.h1}>Overview</h1><p style={ui.sub}>The last 30 days for {props.me.workspace.name}.</p></div>
      <div style={ui.grid(150)}>
        {tiles.map(function (t) {
          return <div key={t[0]} style={ui.card}><div style={ui.note}>{t[0]}</div><div style={ui.stat}>{t[1] == null ? '—' : t[1]}</div></div>;
        })}
      </div>
      <div style={ui.card}>
        <h2 style={ui.h2}>Recent broadcasts</h2>
        {!(o.recent || []).length ? <p style={ui.note}>No broadcasts yet. When you go live, they show up here.</p> : (
          <table style={ui.table}>
            <thead><tr style={{ textAlign: 'left', color: 'var(--muted)' }}><th style={{ padding: 6 }}>Title</th><th style={{ padding: 6 }}>Date</th><th style={{ padding: 6 }}>Peak</th><th style={{ padding: 6 }}>Viewers</th></tr></thead>
            <tbody>{o.recent.map(function (b) {
              return <tr key={b.id} style={{ borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}><td style={{ padding: 6 }}>{b.title || 'Untitled'}{!b.endedAt ? ' · live' : ''}</td><td style={{ padding: 6 }}>{fmtDate(b.startedAt)}</td><td style={{ padding: 6 }}>{b.peakViewers || 0}</td><td style={{ padding: 6 }}>{b.uniqueViewers || 0}</td></tr>;
            })}</tbody>
          </table>
        )}
      </div>
      <div style={ui.card}><Goals slug={props.slug} say={props.say} /></div>
      {can(props.me.permissions, 'content.view') && (
        <div style={ui.card}>
          <h2 style={ui.h2}>Needs you now</h2>
          <PlanSummary slug={props.slug} myId={props.me.user_id} planHref={pathFor(props.slug, 'plan')}
            onGo={function (e) { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); go(pathFor(props.slug, 'plan')); }} />
        </div>
      )}
      <div style={ui.card}>
        <h2 style={ui.h2}>Team activity</h2>
        <ActivityFeed slug={props.slug} limit={15} />
      </div>
    </div>
  );
}

/* ── Team ─────────────────────────────────────────────────────────────────── */
function Team(props) {
  var me = props.me; var slug = props.slug; var perms = me.permissions;
  var myId = me.user_id;
  var [members, setMembers] = useState(null);
  var [invites, setInvites] = useState([]);
  var [error, setError] = useState(null);
  var [link, setLink] = useState(null);

  var load = useCallback(function () {
    api('/w/' + slug + '/members').then(function (r) { setMembers(r.members); }, setError);
    if (can(perms, 'members.invite')) api('/w/' + slug + '/invites').then(function (r) { setInvites(r.invites); }, function () {});
  }, [slug, perms]);
  useEffect(load, [load]);

  function act(p, okText) {
    setError(null);
    return p.then(function (r) { if (okText) props.say(okText); load(); return r; }, function (e) { setError(e); throw e; });
  }
  function setRole(m, role) { act(api('/w/' + slug + '/members/' + m.user_id, { method: 'PATCH', body: { role: role } }), 'Role updated').catch(function () {}); }
  function remove(m) {
    var self = m.user_id === myId;
    if (!window.confirm(self ? 'Leave this workspace?' : 'Remove ' + (m.display_name || m.username) + ' from the team?')) return;
    act(api('/w/' + slug + '/members/' + m.user_id, { method: 'DELETE' }), self ? null : 'Removed').then(function () { if (self) go('/dashboard'); }, function () {});
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div><h1 style={ui.h1}>Team</h1><p style={ui.sub}>Who can work on {me.workspace.name}, and what each role can do.</p></div>
      <ErrorLine error={error} />
      {invitableRoles(perms).length > 0 && <InviteForm slug={slug} perms={perms} onDone={function (r) { setLink(r.invite_url); load(); }} />}
      {link && (
        <div style={Object.assign({}, ui.card, { borderColor: 'var(--gold)' })}>
          <h2 style={ui.h2}>Invite link</h2>
          <p style={ui.note}>Send this to them. It works once, only for that email address, for 7 days. You won’t see it again.</p>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <input readOnly style={ui.input} value={link} onFocus={function (e) { e.target.select(); }} aria-label="Invite link" />
            <button style={ui.btn} onClick={function () { copy(link); props.say('Copied'); }}>Copy</button>
          </div>
          <button style={Object.assign({}, ui.ghost, { marginTop: 8 })} onClick={function () { setLink(null); }}>Done</button>
        </div>
      )}
      <div style={ui.card}>
        <h2 style={ui.h2}>Members {members ? '(' + members.length + ')' : ''}</h2>
        {!members ? <p style={ui.note}>Loading…</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table style={ui.table}>
              <thead><tr style={{ textAlign: 'left', color: 'var(--muted)' }}><th style={{ padding: 6 }}>Name</th>{members.some(function (m) { return m.email; }) && <th style={{ padding: 6 }}>Email</th>}<th style={{ padding: 6 }}>Role</th><th style={{ padding: 6 }}>Joined</th><th /></tr></thead>
              <tbody>{members.map(function (m) {
                var roles = assignableRoles(me.role, myId, m, perms);
                return (
                  <tr key={m.user_id} style={{ borderTop: '1px solid rgba(var(--ink-rgb),.08)' }}>
                    <td style={{ padding: 6 }}>{m.display_name || m.username}{m.user_id === myId ? ' (you)' : ''}</td>
                    {members.some(function (x) { return x.email; }) && <td style={{ padding: 6, color: 'var(--muted)' }}>{m.email || ''}</td>}
                    <td style={{ padding: 6 }}>
                      {roles.length ? (
                        <SwSelect aria-label={'Role for ' + (m.display_name || m.username)} style={Object.assign({}, ui.input, { minHeight: 36, padding: '6px 8px', width: 'auto' })} value={m.role} onChange={function (e) { setRole(m, e.target.value); }}>
                          {roles.indexOf(m.role) === -1 && <option value={m.role}>{ROLE_LABEL[m.role]}</option>}
                          {roles.map(function (r) { return <option key={r} value={r}>{ROLE_LABEL[r]}</option>; })}
                        </SwSelect>
                      ) : <span title={ROLE_BLURB[m.role]}>{ROLE_LABEL[m.role]}</span>}
                    </td>
                    <td style={{ padding: 6, color: 'var(--muted)' }}>{fmtDate(m.joined_at)}</td>
                    <td style={{ padding: 6, textAlign: 'right' }}>
                      {canRemove(myId, m, perms) && <button style={Object.assign({}, ui.ghost, { minHeight: 36, padding: '6px 10px', fontSize: 13 })} onClick={function () { remove(m); }}>{m.user_id === myId ? 'Leave' : 'Remove'}</button>}
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </div>
      {can(perms, 'members.invite') && (
        <div style={ui.card}>
          <h2 style={ui.h2}>Pending invites</h2>
          {!invites.length ? <p style={ui.note}>No open invites.</p> : invites.map(function (i) {
            var allowed = i.role !== 'admin' || can(perms, 'members.manage_admins');
            return (
              <div key={i.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderTop: '1px solid rgba(var(--ink-rgb),.08)', flexWrap: 'wrap' }}>
                <span style={{ flex: 1, minWidth: 160 }}>{i.email} · {ROLE_LABEL[i.role]}</span>
                <span style={ui.note}>expires {fmtDate(i.expires_at)}</span>
                {allowed && <button style={Object.assign({}, ui.ghost, { minHeight: 36, padding: '6px 10px', fontSize: 13 })} onClick={function () { act(api('/w/' + slug + '/invites/' + i.id + '/resend', { method: 'POST' })).then(function (r) { setLink(r.invite_url); }, function () {}); }}>New link</button>}
                {allowed && <button style={Object.assign({}, ui.ghost, { minHeight: 36, padding: '6px 10px', fontSize: 13 })} onClick={function () { act(api('/w/' + slug + '/invites/' + i.id, { method: 'DELETE' }), 'Invite revoked').catch(function () {}); }}>Revoke</button>}
              </div>
            );
          })}
        </div>
      )}
      <div style={ui.card}>
        <h2 style={ui.h2}>Roles</h2>
        {['owner', 'admin', 'editor', 'moderator', 'viewer'].map(function (r) {
          return <p key={r} style={{ margin: '6px 0', fontSize: 14 }}><strong>{ROLE_LABEL[r]}</strong> — <span style={{ color: 'var(--muted)' }}>{ROLE_BLURB[r]}</span></p>;
        })}
      </div>
    </div>
  );
}

function InviteForm(props) {
  var roles = invitableRoles(props.perms);
  var [email, setEmail] = useState('');
  var [role, setRole] = useState(roles.indexOf('editor') !== -1 ? 'editor' : roles[0]);
  var [busy, setBusy] = useState(false);
  var [error, setError] = useState(null);
  function submit(e) {
    e.preventDefault(); setBusy(true); setError(null);
    api('/w/' + props.slug + '/invites', { method: 'POST', body: { email: email, role: role } }).then(function (r) {
      setBusy(false); setEmail(''); props.onDone(r);
    }, function (err) { setBusy(false); setError(err); });
  }
  return (
    <form onSubmit={submit} style={ui.card}>
      <h2 style={ui.h2}>Invite someone</h2>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input type="email" required placeholder="name@example.com" aria-label="Email" style={Object.assign({}, ui.input, { flex: 2, minWidth: 200 })} value={email} onChange={function (e) { setEmail(e.target.value); }} />
        <SwSelect aria-label="Role" style={Object.assign({}, ui.input, { flex: 1, minWidth: 130 })} value={role} onChange={function (e) { setRole(e.target.value); }}>
          {roles.map(function (r) { return <option key={r} value={r}>{ROLE_LABEL[r]}</option>; })}
        </SwSelect>
        <button type="submit" style={ui.btn} disabled={busy}>{busy ? 'Inviting…' : 'Create invite'}</button>
      </div>
      <p style={Object.assign({}, ui.note, { marginTop: 6 })}>{ROLE_BLURB[role]}</p>
      <ErrorLine error={error} />
    </form>
  );
}

/* ── Settings ─────────────────────────────────────────────────────────────── */
function Settings(props) {
  var me = props.me; var ws = me.workspace; var slug = props.slug; var perms = me.permissions;
  var editable = can(perms, 'settings.manage');
  var [name, setName] = useState(ws.name);
  var [newSlug, setNewSlug] = useState(ws.slug);
  var [color, setColor] = useState((ws.brand_colors && ws.brand_colors.primary) || '#b8902f');
  var [busy, setBusy] = useState(false);
  var [error, setError] = useState(null);
  var [admins, setAdmins] = useState([]);
  var [transferTo, setTransferTo] = useState('');

  useEffect(function () {
    if (!can(perms, 'ownership.transfer') || ws.is_personal) return;
    api('/w/' + slug + '/members').then(function (r) { setAdmins(r.members.filter(function (m) { return m.role === 'admin'; })); }, function () {});
  }, [slug, perms, ws.is_personal]);

  function save(e) {
    e.preventDefault(); setBusy(true); setError(null);
    var body = { name: name, brand_colors: { primary: color } };
    if (newSlug !== ws.slug) body.slug = newSlug;
    api('/w/' + slug, { method: 'PATCH', body: body }).then(function (r) {
      setBusy(false); props.say('Saved');
      if (r.workspace.slug !== slug) go(pathFor(r.workspace.slug, 'settings'), true); else props.reload();
    }, function (err) { setBusy(false); setError(err); });
  }
  function transfer() {
    var a = admins.find(function (m) { return m.user_id === transferTo; });
    if (!a || !window.confirm('Make ' + (a.display_name || a.username) + ' the owner? You’ll become an admin, and payouts will stop until they connect their own Stripe account.')) return;
    api('/w/' + slug + '/transfer', { method: 'POST', body: { user_id: a.user_id } }).then(function () { props.say('Ownership transferred'); props.reload(); }, setError);
  }
  function remove() {
    var typed = window.prompt('This hides the workspace and removes everyone’s access. Type its name to confirm:');
    if (typed !== ws.name) return;
    api('/w/' + slug, { method: 'DELETE' }).then(function () { go('/dashboard', true); }, setError);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div><h1 style={ui.h1}>Settings</h1><p style={ui.sub}>{editable ? 'Name, address and color for this workspace.' : 'Only owners and admins can change these.'}</p></div>
      <form onSubmit={save} style={ui.card}>
        <label style={ui.label} htmlFor="set-name">Name</label>
        <input id="set-name" style={ui.input} value={name} maxLength={80} disabled={!editable} onChange={function (e) { setName(e.target.value); }} />
        <label style={Object.assign({}, ui.label, { marginTop: 12 })} htmlFor="set-slug">Address</label>
        <input id="set-slug" style={ui.input} value={newSlug} maxLength={40} disabled={!editable} onChange={function (e) { setNewSlug(e.target.value.toLowerCase()); }} />
        <label style={Object.assign({}, ui.label, { marginTop: 12 })} htmlFor="set-color">Brand color</label>
        <input id="set-color" type="color" value={color} disabled={!editable} onChange={function (e) { setColor(e.target.value); }} style={{ width: 64, height: 40, border: 'none', background: 'none', padding: 0 }} />
        <ErrorLine error={error} />
        {editable && <div style={{ marginTop: 14 }}><button type="submit" style={ui.btn} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>}
      </form>
      {can(perms, 'ownership.transfer') && !ws.is_personal && (
        <div style={ui.card}>
          <h2 style={ui.h2}>Transfer ownership</h2>
          <p style={ui.note}>Hand the workspace to an admin. You’ll stay on as an admin.</p>
          {!admins.length ? <p style={ui.note}>Make someone an admin first.</p> : (
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <SwSelect aria-label="New owner" style={Object.assign({}, ui.input, { flex: 1, minWidth: 180 })} value={transferTo} onChange={function (e) { setTransferTo(e.target.value); }}>
                <option value="">Choose an admin…</option>
                {admins.map(function (a) { return <option key={a.user_id} value={a.user_id}>{a.display_name || a.username}</option>; })}
              </SwSelect>
              <button style={ui.ghost} disabled={!transferTo} onClick={transfer}>Transfer</button>
            </div>
          )}
        </div>
      )}
      {can(perms, 'workspace.delete') && !ws.is_personal && (
        <div style={Object.assign({}, ui.card, { borderColor: 'rgba(192,57,43,.4)' })}>
          <h2 style={ui.h2}>Delete workspace</h2>
          <p style={ui.note}>Everyone loses access. Broadcasts and earnings records are kept.</p>
          <button style={Object.assign({}, ui.ghost, { color: '#C0392B', borderColor: 'rgba(192,57,43,.5)', marginTop: 8 })} onClick={remove}>Delete workspace</button>
        </div>
      )}
    </div>
  );
}

/* Tiny fetch helper for the growth endpoints (plans, boosts, affiliates, ads). */
export function api(path, opts) {
  opts = opts || {};
  var headers = { 'Content-Type': 'application/json' };
  var tok = '';
  try { tok = localStorage.getItem('sw_token') || ''; } catch (e) {}
  if (tok) headers.Authorization = 'Bearer ' + tok;
  return fetch('/api' + path, { method: opts.method || 'GET', headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined })
    .then(function (r) {
      if (r.status === 204) return {};
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.error || ('Request failed (' + r.status + ')')); e.status = r.status; e.body = j; throw e; }
        return j;
      });
    });
}

export function money(cents) {
  var v = (cents || 0) / 100;
  return '$' + (v % 1 ? v.toFixed(2) : v.toFixed(0));
}

export var ui = {
  page: { maxWidth: 1080, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18, fontFamily: "'Inter','DM Sans',system-ui,sans-serif", color: 'var(--text)' },
  h1: { fontSize: 26, fontWeight: 800, margin: 0, letterSpacing: -.3 },
  sub: { fontSize: 14, color: 'var(--muted)', margin: '4px 0 0', lineHeight: 1.5 },
  card: { background: 'var(--card)', border: '1px solid rgba(var(--ink-rgb),.1)', borderRadius: 16, padding: 18, boxShadow: 'var(--shadow)' },
  h2: { fontSize: 17, fontWeight: 700, margin: '0 0 10px' },
  btn: { background: 'var(--gold)', color: 'var(--on-gold)', border: 'none', borderRadius: 12, padding: '11px 18px', fontWeight: 700, fontSize: 14, cursor: 'pointer', minHeight: 44 },
  ghost: { background: 'transparent', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.18)', borderRadius: 12, padding: '10px 16px', fontWeight: 600, fontSize: 14, cursor: 'pointer', minHeight: 44 },
  input: { width: '100%', boxSizing: 'border-box', background: 'var(--surf)', color: 'var(--text)', border: '1px solid rgba(var(--ink-rgb),.15)', borderRadius: 10, padding: '10px 12px', fontSize: 15, minHeight: 44 },
  label: { fontSize: 12, fontWeight: 600, color: 'var(--muted)', display: 'block', margin: '0 0 6px' },
  grid: function (min) { return { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(' + (min || 220) + 'px,1fr))', gap: 12 }; },
  pill: function (on) { return { padding: '6px 12px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer', border: '1px solid ' + (on ? 'var(--gold)' : 'rgba(var(--ink-rgb),.15)'), background: on ? 'rgba(var(--gold-rgb),.16)' : 'transparent', color: on ? 'var(--gold-ink)' : 'var(--text)' }; },
  stat: { fontSize: 24, fontWeight: 800 },
  note: { fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
};

export function copy(text, addToast) {
  try { navigator.clipboard.writeText(text); if (addToast) addToast('Copied', 'success'); }
  catch (e) { if (addToast) addToast('Copy failed', 'error'); }
}

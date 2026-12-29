// The signed-in session kept in localStorage (shared by every tab).
//
// existingSession(): the session another tab saved, if it has not expired,
// for the sign-in sheet's "Continue as @handle" chip.
// saveSession(data): store what a sign-in answered.
// linkSignIn(loc): the access token Supabase puts in the URL fragment when
// an emailed sign-in link is opened (…/?signin=link#access_token=…).

function decodeExp(token) {
  try {
    var part = String(token).split('.')[1];
    if (!part) return null;
    var json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return { exp: typeof json.exp === 'number' ? json.exp : null, userId: json.userId || json.sub || json.id || null, role: json.role || null };
  } catch (e) { return null; }
}

export function existingSession(store, nowMs) {
  var ls = store || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!ls) return null;
  var token = '';
  try { token = ls.getItem('sw_token') || ''; } catch (e) { return null; }
  if (!token) return null;
  var c = decodeExp(token);
  if (!c || !c.userId) return null;
  if (c.exp && c.exp * 1000 <= (nowMs == null ? Date.now() : nowMs)) return null;
  var handle = '';
  try { handle = ls.getItem('sw_handle') || ls.getItem('sw_username') || ''; } catch (e) {}
  var role = '';
  try { role = ls.getItem('sw_role') || ''; } catch (e) {}
  return { token: token, userId: c.userId, role: role || (c.role === 'standard' ? 'viewer' : c.role) || 'viewer', handle: String(handle).replace(/^@/, '').slice(0, 32) };
}

export function saveSession(data, store) {
  var ls = store || localStorage;
  try {
    ls.setItem('sw_token', data.token);
    ls.setItem('sw_role', data.role);
    ls.setItem('sw_userId', data.userId);
    if (data.username) { ls.setItem('sw_username', data.username); ls.setItem('sw_handle', data.username); }
  } catch (e) {}
}

// Sign out on this device: forget the session (the date-of-birth check and
// settings stay). Every tab shares localStorage, so they all sign out.
export function clearSession(store) {
  var ls = store || localStorage;
  ['sw_token', 'sw_role', 'sw_userId', 'sw_handle', 'sw_username'].forEach(function(k) { try { ls.removeItem(k); } catch (e) {} });
}

export function linkSignIn(loc) {
  var l = loc || (typeof window !== 'undefined' ? window.location : null);
  if (!l) return null;
  var hash = String(l.hash || '').replace(/^#/, '');
  if (!hash) return null;
  var p;
  try { p = new URLSearchParams(hash); } catch (e) { return null; }
  if (p.get('error_description') || p.get('error')) return { error: p.get('error_description') || p.get('error') };
  var t = p.get('access_token');
  if (!t || !/^[A-Za-z0-9._-]{20,4096}$/.test(t)) return null;
  return { accessToken: t };
}

/* Campaign + affiliate capture. Runs once per page load.
   - utm_* / ref on the URL → POST /api/marketing/touch (first-touch attribution)
   - aff=CODE → kept on this device and credited to the account once signed in */
import { api } from './api.js';

function visitorId() {
  try {
    var v = localStorage.getItem('sw_vid');
    if (!v) { v = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)); localStorage.setItem('sw_vid', v); }
    return v;
  } catch (e) { return ''; }
}

export function creditAffiliate() {
  var code = '';
  try { code = localStorage.getItem('sw_aff') || ''; } catch (e) {}
  if (!code || !localStorage.getItem('sw_token')) return;
  api('/affiliates/attribute', { method: 'POST', body: { code: code } })
    .then(function () { localStorage.removeItem('sw_aff'); })
    .catch(function (e) { if (e.status === 400) localStorage.removeItem('sw_aff'); });
}

export function captureCampaign() {
  try {
    var q = new URLSearchParams(window.location.search);
    var aff = (q.get('aff') || '').toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 16);
    if (aff) localStorage.setItem('sw_aff', aff);
    var t = { visitorId: visitorId(), source: q.get('utm_source') || '', medium: q.get('utm_medium') || '', campaign: q.get('utm_campaign') || '',
      content: q.get('utm_content') || '', term: q.get('utm_term') || '', ref: q.get('ref') || (aff ? 'aff-' + aff : ''), landing: window.location.pathname };
    if (t.source || t.campaign || t.ref) api('/marketing/touch', { method: 'POST', body: t }).catch(function () {});
    creditAffiliate();
  } catch (e) { /* never block the app */ }
}

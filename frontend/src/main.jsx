import React from 'react'
import ReactDOM from 'react-dom/client'
import './styles/theme.css'
import './styles/store.css'
import App from './App.jsx'
import CookieBanner from './components/CookieBanner.jsx'
import { captureCampaign } from './components/growth/track.js'
import { installErrorReporter } from './errorReporter.js'

installErrorReporter();
// After a deploy, an open tab can ask for a screen file that no longer exists.
// Reload once to get the new files (at most once a minute, so never a loop).
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', function(e) {
    try {
      var last = Number(sessionStorage.getItem('sw_chunk_reload') || 0);
      if (Date.now() - last < 60000) return;
      sessionStorage.setItem('sw_chunk_reload', String(Date.now()));
    } catch (err) {}
    if (e && e.preventDefault) e.preventDefault();
    window.location.reload();
  });
}
import PanelStandalonePage from './pages/PanelStandalonePage.jsx'
import PanelEgressView from './pages/PanelEgressView.jsx'

var Dashboard = React.lazy(function () { return import('./dashboard/Dashboard.jsx'); });

var path = window.location.pathname;
var panelEgressMatch = path.match(/^\/panel\/([^/]+)\/egress-view\/?$/);
var panelSlugMatch = !panelEgressMatch && path.match(/^\/panel\/([^/]+)\/?$/);

// The status page is its own small file (status.html). The site's nginx sends
// unknown paths to index.html, so hand /status over to it.
if (path === '/status' || path === '/status/') window.location.replace('/status.html');
// Terms, privacy, refunds, community rules and copyright live in one plain page (public/legal.html).
var legalMatch = path.match(/^\/(terms|privacy|refunds|guidelines|copyright|legal)\/?$/);
if (legalMatch) window.location.replace('/legal.html' + (legalMatch[1] === 'legal' ? '' : '#' + legalMatch[1]));

var rootEl;
if (path === '/dashboard' || path.indexOf('/dashboard/') === 0) {
  rootEl = React.createElement(React.Suspense, { fallback: null }, React.createElement(Dashboard));
} else if (panelEgressMatch) {
  document.documentElement.setAttribute('data-theme', 'stage');
  rootEl = React.createElement(PanelEgressView, { slug: panelEgressMatch[1] });
} else if (panelSlugMatch) {
  rootEl = React.createElement(PanelStandalonePage, { slug: panelSlugMatch[1] });
} else {
  captureCampaign();
  // The cookie notice sits outside App so it also shows over the first name screen.
  rootEl = React.createElement(React.Fragment, null, React.createElement(App), React.createElement(CookieBanner));
}

ReactDOM.createRoot(document.getElementById('root')).render(
  React.createElement(React.StrictMode, null, rootEl)
)

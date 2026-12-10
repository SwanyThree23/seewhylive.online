import React from 'react'
import ReactDOM from 'react-dom/client'
import './styles/theme.css'
import App from './App.jsx'
import { captureCampaign } from './components/growth/track.js'
import PanelStandalonePage from './pages/PanelStandalonePage.jsx'
import PanelEgressView from './pages/PanelEgressView.jsx'

var path = window.location.pathname;
var panelEgressMatch = path.match(/^\/panel\/([^/]+)\/egress-view\/?$/);
var panelSlugMatch = !panelEgressMatch && path.match(/^\/panel\/([^/]+)\/?$/);

var rootEl;
if (panelEgressMatch) {
  document.documentElement.setAttribute('data-theme', 'stage');
  rootEl = React.createElement(PanelEgressView, { slug: panelEgressMatch[1] });
} else if (panelSlugMatch) {
  rootEl = React.createElement(PanelStandalonePage, { slug: panelSlugMatch[1] });
} else {
  captureCampaign();
  rootEl = React.createElement(App);
}

ReactDOM.createRoot(document.getElementById('root')).render(
  React.createElement(React.StrictMode, null, rootEl)
)

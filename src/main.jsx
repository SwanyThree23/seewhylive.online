import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { notifyReady } from '@/utils/webview.js'

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)

// Notify native WebView shell that the React app has mounted
notifyReady();

// Register PWA Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function() {
    navigator.serviceWorker.register('/sw.js').catch(function() {});
  });
}
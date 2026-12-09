import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';

var PPV_PRICE_USD = 4.99;
var CREATOR_SPLIT = 0.90;
var PREVIEW_SECONDS = 120;

function _authHeaders(extra) {
  var tok = localStorage.getItem('sw_token') || '';
  var h = tok ? { 'Authorization': 'Bearer ' + tok } : {};
  return Object.assign(h, extra || {});
}

function PaywallForm({ onUnlock, roomId, addToast, ppvPriceCents }) {
  var processingState = useState(false);
  var processing = processingState[0];
  var setProcessing = processingState[1];
  var errorState = useState(null);
  var error = errorState[0];
  var setError = errorState[1];

  var actualCents = ppvPriceCents && ppvPriceCents > 0 ? ppvPriceCents : 499;
  var creatorCents = Math.floor(actualCents * CREATOR_SPLIT);
  var creatorAmt = (creatorCents / 100).toFixed(2);

  var handleSubmit = async function(e) {
    e.preventDefault();
    setProcessing(true);
    setError(null);

    try {
      var res = await fetch('/api/ppv/create', {
        method: 'POST',
        headers: _authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ streamId: roomId, priceCents: actualCents })
      });
      if (!res.ok) { var errD = await res.json(); throw new Error((errD && errD.error) || 'Payment initiation failed'); }
      var data = await res.json();
      if (!data || !data.token) throw new Error('Access token not returned');

      var verifyRes = await fetch('/api/ppv/verify', {
        method: 'POST',
        headers: _authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ token: data.token, streamId: roomId })
      });
      if (!verifyRes.ok) { var errV = await verifyRes.json(); throw new Error((errV && errV.error) || 'Payment verification failed'); }
      var verifyData = await verifyRes.json();
      if (!verifyData || !verifyData.valid) throw new Error('Payment verification failed');

      onUnlock(data.token);
    } catch (err) {
      setError(err.message);
      setProcessing(false);
    }
  }

  return (
    <form
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        padding: '28px 24px',
        background: 'rgba(26,21,16,.95)',
        border: '1px solid rgba(255,255,255,.07)',
        borderRadius: '10px',
        width: '100%',
        maxWidth: '380px',
        margin: '0 auto',
        boxSizing: 'border-box'
      }}
      onSubmit={handleSubmit}
    >
      <div
        style={{
          fontFamily: "'Bebas Neue',sans-serif",
          fontSize: '22px',
          letterSpacing: '2px',
          color: '#F0E8D4',
          textAlign: 'center'
        }}
      >
        UNLOCK FULL STREAM
      </div>
      <div
        style={{
          fontFamily: "'Bebas Neue',sans-serif",
          fontSize: '36px',
          color: '#E8C46A',
          textAlign: 'center',
          letterSpacing: '1px'
        }}
      >
        ${(actualCents / 100).toFixed(2)}
      </div>
      <div
        style={{
          fontFamily: "'Barlow Condensed',sans-serif",
          fontSize: '13px',
          color: '#8A7A62',
          textAlign: 'center'
        }}
      >
        Creator receives: ${creatorAmt} (90%)
      </div>
      {error && (
        <div
          style={{
            fontFamily: "'Barlow Condensed',sans-serif",
            fontSize: '13px',
            color: '#ff6b6b',
            background: 'rgba(255,0,0,.08)',
            border: '1px solid rgba(255,0,0,.2)',
            borderRadius: '5px',
            padding: '8px 12px',
            textAlign: 'center'
          }}
        >
          {error}
        </div>
      )}
      <button
        type="submit"
        disabled={processing}
        style={{
          fontFamily: "'Bebas Neue',sans-serif",
          fontSize: '17px',
          letterSpacing: '2px',
          color: '#0E0C09',
          background: processing ? '#8A7A62' : '#E8C46A',
          border: 'none',
          borderRadius: '6px',
          padding: '12px 0',
          cursor: processing ? 'not-allowed' : 'pointer',
          width: '100%',
          transition: 'background .2s'
        }}
      >
        {processing ? 'Processing...' : 'UNLOCK NOW'}
      </button>
    </form>
  );
}

export default function EmbedTab({ roomId, ppvToken, setPpvToken, isLive, ppvEnabled, ppvPrice }) {
  var videoRef = useRef(null);
  var hlsRef = useRef(null);
  var showPaywallState = useState(false);
  var showPaywall = showPaywallState[0];
  var setShowPaywall = showPaywallState[1];
  var previewTimerState = useState(PREVIEW_SECONDS);
  var previewTimer = previewTimerState[0];
  var setPreviewTimer = previewTimerState[1];
  var previewExpiredState = useState(false);
  var previewExpired = previewExpiredState[0];
  var setPreviewExpired = previewExpiredState[1];
  var playerReadyState = useState(false);
  var setPlayerReady = playerReadyState[1];
  var embedCodeState = useState('');
  var embedCode = embedCodeState[0];
  var setEmbedCode = embedCodeState[1];
  var hlsErrorState = useState(false);
  var hlsError = hlsErrorState[0];
  var setHlsError = hlsErrorState[1];
  var retryingState = useState(false);
  var retrying = retryingState[0];
  var setRetrying = retryingState[1];
  var retryTimerRef = useRef(null);
  var previewTimerRef = useRef(PREVIEW_SECONDS);
  var retryKeyState = useState(0);
  var retryKey = retryKeyState[0];
  var setRetryKey = retryKeyState[1];

  // Token is passed as a request header (xhrSetup below) — never in the URL
  // so it is not written to CDN access logs or Referer headers.
  // MediaMTX remuxes every room's program feed to /hls/live/<roomId>/ (fMP4,
  // standard HLS — see deploy/mediamtx.yml). Same origin as the app.
  var HLS_ORIGIN = (typeof window !== 'undefined' && window.location) ? window.location.origin : 'https://seewhylive.online';
  var HLS_URL = HLS_ORIGIN + '/hls/live/' + roomId + '/index.m3u8';

  useEffect(function() {
    if (!isLive) return;
    if (!Hls.isSupported() && videoRef.current) {
      videoRef.current.src = HLS_URL;
      setPlayerReady(true);
      return;
    }
    var hlsCfg = { enableWorker: true, lowLatencyMode: false };
    if (ppvToken) {
      // Deliver the PPV token via request header rather than a URL param.
      // Requires the CDN nginx config to accept X-PPV-Token instead of ?token=
      var _tok = ppvToken;
      hlsCfg.xhrSetup = function(xhr) { xhr.setRequestHeader('X-PPV-Token', _tok); };
    }
    var hls = new Hls(hlsCfg);
    hlsRef.current = hls;
    hls.loadSource(HLS_URL);
    if (videoRef.current) {
      hls.attachMedia(videoRef.current);
      hls.on(Hls.Events.MANIFEST_PARSED, function() {
        setPlayerReady(true);
        if (videoRef.current) videoRef.current.play().catch(function() {});
      });
      hls.on(Hls.Events.ERROR, function(event, data) {
        if (data.fatal) {
          setHlsError(true);
          setRetrying(true);
          hls.destroy();
          retryTimerRef.current = setTimeout(function() {
            setHlsError(false);
            setRetrying(false);
            // Bumping retryKey triggers the effect to re-run, creating a new hls instance.
            setRetryKey(function(k) { return k + 1; });
          }, 4000);
        }
      });
    }
    return function() { hls.destroy(); if (retryTimerRef.current) clearTimeout(retryTimerRef.current); };
  }, [isLive, ppvToken, retryKey, roomId]);

  useEffect(function() {
    if (ppvToken || !isLive || !ppvEnabled) return;
    previewTimerRef.current = PREVIEW_SECONDS;
    var interval = setInterval(function() {
      previewTimerRef.current -= 1;
      setPreviewTimer(previewTimerRef.current);
      if (previewTimerRef.current <= 0) {
        clearInterval(interval);
        setPreviewExpired(true);
        setShowPaywall(true);
        if (hlsRef.current) hlsRef.current.stopLoad();
      }
    }, 1000);
    return function() { clearInterval(interval); };
  }, [ppvToken, isLive, ppvEnabled]);

  useEffect(function() {
    var code = '<iframe src="https://srv1581658.hstgr.cloud/embed/' + roomId + '" width="640" height="360" frameborder="0" allowfullscreen></iframe>';
    setEmbedCode(code);
  }, [roomId]);

  var handleUnlock = function(token) {
    setPpvToken(token);
    setShowPaywall(false);
    setPreviewExpired(false);
  }

  return (
    <div
      style={{
        padding: '20px',
        minHeight: '100%',
        background: '#0E0C09',
        boxSizing: 'border-box'
      }}
    >
      <div
        style={{
          background: 'rgba(26,21,16,.8)',
          border: '1px solid rgba(255,255,255,.07)',
          borderRadius: '12px',
          padding: '24px',
          backdropFilter: 'blur(12px)'
        }}
      >
        <h2
          style={{
            fontFamily: "'Bebas Neue',sans-serif",
            fontSize: '26px',
            letterSpacing: '3px',
            color: '#F0E8D4',
            margin: '0 0 20px 0'
          }}
        >
          EMBEDDED PLAYER
        </h2>

        <div
          style={{
            width: '100%',
            marginBottom: '24px',
            borderRadius: '8px',
            overflow: 'hidden'
          }}
        >
          {!isLive && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                height: '200px',
                background: 'rgba(0,0,0,.4)',
                border: '1px solid rgba(255,255,255,.07)',
                borderRadius: '8px',
                gap: '8px'
              }}
            >
              <div
                style={{
                  fontFamily: "'Bebas Neue',sans-serif",
                  fontSize: '22px',
                  letterSpacing: '2px',
                  color: '#F0E8D4'
                }}
              >
                Stream Offline
              </div>
              <div
                style={{
                  fontFamily: "'Barlow Condensed',sans-serif",
                  fontSize: '14px',
                  color: '#8A7A62'
                }}
              >
                Go live to begin streaming
              </div>
            </div>
          )}

          {isLive && (
            <div style={{ position: 'relative' }}>
              <video
                ref={videoRef}
                controls={!showPaywall}
                autoPlay
                playsInline
                style={{ width: '100%', maxHeight: 360, background: '#07050A', display: 'block' }}
              />

              {!ppvToken && !previewExpired && isLive && ppvEnabled && (
                <div
                  style={{
                    position: 'absolute',
                    top: '10px',
                    right: '12px',
                    fontFamily: "'DM Mono',monospace",
                    fontSize: '12px',
                    color: '#E8C46A',
                    background: 'rgba(0,0,0,.65)',
                    padding: '4px 10px',
                    borderRadius: '4px',
                    pointerEvents: 'none'
                  }}
                >
                  Preview: {previewTimer}s remaining
                </div>
              )}

              {hlsError && (
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'rgba(15,12,20,.9)', gap: 10 }}>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, letterSpacing: 2, color: '#FF1A3C' }}>STREAM ERROR</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: '#8A7A62' }}>{retrying ? 'Reconnecting...' : 'Connection lost'}</div>
                  {retrying && <div style={{ width: 40, height: 4, background: '#3D3020', borderRadius: 2, overflow: 'hidden' }}><div style={{ height: '100%', background: '#C9A84C', borderRadius: 2, animation: 'none', width: '60%' }} /></div>}
                </div>
              )}

              {showPaywall && !ppvToken && ppvEnabled && (
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'rgba(15,12,20,.85)',
                    backdropFilter: 'blur(6px)',
                    padding: '20px',
                    boxSizing: 'border-box'
                  }}
                >
                  <PaywallForm onUnlock={handleUnlock} roomId={roomId} ppvPriceCents={ppvPrice} />
                </div>
              )}
            </div>
          )}
        </div>

        <div style={{ marginBottom: '24px' }}>
          <h3
            style={{
              fontFamily: "'Bebas Neue',sans-serif",
              fontSize: '18px',
              letterSpacing: '2px',
              color: '#F0E8D4',
              margin: '0 0 10px 0'
            }}
          >
            EMBED CODE
          </h3>
          <textarea
            readOnly
            value={embedCode}
            rows={3}
            style={{
              width: '100%',
              background: 'rgba(0,0,0,.35)',
              border: '1px solid rgba(255,255,255,.07)',
              borderRadius: '6px',
              color: '#F0E8D4',
              fontFamily: "'DM Mono',monospace",
              fontSize: '13px',
              padding: '10px 12px',
              resize: 'none',
              boxSizing: 'border-box',
              outline: 'none',
              marginBottom: '10px'
            }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={function() { navigator.clipboard.writeText(embedCode).then(function() {}).catch(function() {}); }}
              style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '15px', letterSpacing: '2px', color: '#0E0C09', background: '#C9A84C', border: 'none', borderRadius: '6px', padding: '10px 22px', cursor: 'pointer' }}>
              COPY EMBED CODE
            </button>
            <button
              onClick={function() {
                var url = 'https://seewhylive.online/watch/' + roomId;
                if (navigator.share) {
                  navigator.share({ title: 'SeeWhy LIVE', url: url }).catch(function() {});
                } else {
                  navigator.clipboard.writeText(url).then(function() {}).catch(function() {});
                }
              }}
              style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '15px', letterSpacing: '2px', color: '#C9A84C', background: 'rgba(201,168,76,.12)', border: '1px solid rgba(201,168,76,.35)', borderRadius: '6px', padding: '10px 18px', cursor: 'pointer' }}>
              &#x1F517; SHARE
            </button>
          </div>
        </div>

        <div style={{ marginBottom: '4px' }}>
          <h3
            style={{
              fontFamily: "'Bebas Neue',sans-serif",
              fontSize: '18px',
              letterSpacing: '2px',
              color: '#F0E8D4',
              margin: '0 0 10px 0'
            }}
          >
            DIRECT STREAM URL
          </h3>
          <div
            style={{
              fontFamily: "'DM Mono',monospace",
              fontSize: '13px',
              color: '#C9A84C',
              background: 'rgba(0,0,0,.35)',
              border: '1px solid rgba(255,255,255,.07)',
              borderRadius: '6px',
              padding: '10px 12px',
              wordBreak: 'break-all'
            }}
          >
            {HLS_URL}
          </div>
        </div>
      </div>
    </div>
  );
}

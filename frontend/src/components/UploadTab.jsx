import React, { useState, useRef } from 'react';
import SelectSheet from './SelectSheet.jsx';

var YT_CATEGORIES = [
  'Entertainment', 'Gaming', 'Music', 'Sports', 'Education',
  'Science & Technology', 'News & Politics', 'People & Blogs',
  'Film & Animation', 'Comedy',
];

var YT_PRIVACY = ['public', 'unlisted', 'private'];


function fmtBytes(n) {
  if (n >= 1073741824) return (Math.floor(n / 10737418.24) / 100) + ' GB';
  if (n >= 1048576)    return (Math.floor(n / 10485.76) / 100) + ' MB';
  return (Math.floor(n / 1024)) + ' KB';
}

export default function UploadTab({ addToast, isLive }) {
  var [tab,           setTab]           = useState('youtube');
  var [ytFile,        setYtFile]        = useState(null);
  var [title,         setTitle]         = useState('');
  var [desc,          setDesc]          = useState('');
  var [privacy,       setPrivacy]       = useState('public');
  var [category,      setCategory]      = useState('Entertainment');
  var [ytApiKey,      setYtApiKey]      = useState('');
  var [showApiCfg,    setShowApiCfg]    = useState(false);
  var [history,       setHistory]       = useState([]);
  var [duration,      setDuration]      = useState(null);
  var [durationError, setDurationError] = useState('');

  var [deviceFiles,    setDeviceFiles]    = useState([]);
  var [previewUrl,     setPreviewUrl]     = useState('');
  var [isDragging,     setIsDragging]     = useState(false);
  var [uploading,      setUploading]      = useState(false);
  var [uploadProgress, setUploadProgress] = useState(0);
  var [uploadedFiles,  setUploadedFiles]  = useState(function() {
    try { return JSON.parse(localStorage.getItem('sw_uploaded_files') || '[]'); } catch(e) { return []; }
  });

  var ytInputRef       = useRef(null);
  var deviceInputRef   = useRef(null);

  var handleYtFilePick = function(e) {
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    if (!f.type.startsWith('video/')) { addToast && addToast('Select a video file', 'error'); return; }
    setYtFile(f);
    setTitle(f.name.replace(/\.[^.]+$/, ''));
    setDuration(null);
    setDurationError('');

    var videoEl = document.createElement('video');
    var objUrl = URL.createObjectURL(f);
    videoEl.src = objUrl;
    videoEl.addEventListener('loadedmetadata', function() {
      var dur = videoEl.duration;
      URL.revokeObjectURL(objUrl);
      setDuration(dur);
      if (dur > 600) {
        setDurationError('Video must be 10 minutes or less');
        addToast && addToast('Video must be 10 minutes or less', 'error');
      } else {
        setDurationError('');
      }
    });
  }

  var startUpload = function() {
    if (!ytFile) { addToast && addToast('Select a video file first', 'error'); return; }
    if (durationError) { addToast && addToast('Video must be 10 minutes or less', 'error'); return; }
    if (!title.trim()) { addToast && addToast('Enter a title', 'error'); return; }
    if (!ytApiKey.trim()) { setShowApiCfg(true); addToast && addToast('Configure YouTube API key first', 'error'); return; }
    // YouTube Data API upload not yet wired — button is disabled; this code path is unreachable
  }

  var removeHistory = function(id) {
    setHistory(function(h) { return h.filter(function(x) { return x.id !== id; }); });
    addToast && addToast('Removed from history', 'info');
  }

  // Device upload
  var handleDeviceFiles = function(fileList) {
    var arr = [];
    for (var i = 0; i < fileList.length; i++) {
      var f = fileList[i];
      if (f.type.startsWith('video/') || f.type.startsWith('image/')) arr.push(f);
    }
    if (arr.length === 0) { addToast && addToast('Select video or image files', 'error'); return; }
    setDeviceFiles(function(prev) { return prev.concat(arr); });
    if (arr[0].type.startsWith('video/')) {
      var url = URL.createObjectURL(arr[0]);
      setPreviewUrl(url);
    }
  }

  var removeDeviceFile = function(idx) {
    setDeviceFiles(function(prev) {
      var next = prev.slice();
      next.splice(idx, 1);
      return next;
    });
  }

  var handleDrop = function(e) {
    e.preventDefault();
    setIsDragging(false);
    handleDeviceFiles(e.dataTransfer.files);
  }

  var uploadToplatform = function() {
    if (deviceFiles.length === 0) { addToast && addToast('Select at least one file first', 'error'); return; }
    var tok = '';
    try { tok = localStorage.getItem('sw_token') || ''; } catch(e) {}
    if (!tok) { addToast && addToast('Sign in to upload files', 'error'); return; }
    setUploading(true);
    setUploadProgress(0);
    var file = deviceFiles[0];
    var fd = new FormData();
    fd.append('file', file);
    var xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/media/upload');
    xhr.setRequestHeader('Authorization', 'Bearer ' + tok);
    xhr.upload.onprogress = function(e) {
      if (e.lengthComputable) setUploadProgress(Math.floor(e.loaded / e.total * 100));
    };
    xhr.onload = function() {
      setUploading(false);
      if (xhr.status >= 200 && xhr.status < 300) {
        var data = null;
        try { data = JSON.parse(xhr.responseText); } catch(e2) {}
        if (data && data.url) {
          var entry = { id: Date.now(), name: file.name, url: data.url, size: file.size, type: file.type, ts: Date.now() };
          setUploadedFiles(function(prev) {
            var next = [entry].concat(prev).slice(0, 20);
            try { localStorage.setItem('sw_uploaded_files', JSON.stringify(next)); } catch(e2) {}
            return next;
          });
          setDeviceFiles(function(prev) { return prev.slice(1); });
          addToast && addToast('Uploaded ' + file.name, 'success');
        } else {
          addToast && addToast('Upload failed — please try again', 'error');
        }
      } else {
        var errMsg = 'Upload failed';
        try { var d = JSON.parse(xhr.responseText); errMsg = (d && d.error) || errMsg; } catch(e2) {}
        addToast && addToast(errMsg, 'error');
      }
    };
    xhr.onerror = function() {
      setUploading(false);
      addToast && addToast('Network error — upload failed', 'error');
    };
    xhr.send(fd);
  }

  var durationDisplay = '';
  if (duration !== null) {
    durationDisplay = Math.floor(duration / 60) + ':' + String(Math.floor(duration % 60)).padStart(2, '0');
  }

  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: 480 }}>

      {/* Header */}
      <div style={{ background: 'linear-gradient(135deg,rgba(255,0,0,.08),rgba(128,0,32,.1))', border: '1px solid rgba(255,0,0,.2)', borderRadius: 10, padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 16, color: '#C0392B', letterSpacing: 1.5 }}>📤 UPLOAD CENTER</div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>YouTube · Device · Clips</div>
        </div>
        <div style={{ fontSize: 28 }}>🎬</div>
      </div>

      {/* isLive tip card */}
      {isLive && (
        <div style={{ background: 'rgba(var(--gold-rgb),.06)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 8, padding: '10px 12px', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
          <span style={{ fontSize: 14, flexShrink: 0 }}>💡</span>
          <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)', lineHeight: 1.5 }}>Tip: you can clip your current live stream instead of uploading</span>
        </div>
      )}

      {/* Sub-tabs */}
      <div style={{ display: 'flex', gap: 4 }}>
        {[['youtube','▶ YOUTUBE'],['device','💾 DEVICE']].map(function(t) {
          var active = tab === t[0];
          return (
            <button key={t[0]} onClick={function() { setTab(t[0]); }}
              style={{ flex: 1, padding: '8px 0', background: active ? 'rgba(255,68,68,.12)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (active ? 'rgba(255,68,68,.4)' : 'var(--dim)'), borderRadius: 8, color: active ? '#FF6B6B' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
              {t[1]}
            </button>
          );
        })}
      </div>

      {/* ── YOUTUBE TAB ── */}
      {tab === 'youtube' && (
        <>
          {/* File pick */}
          <div onClick={function() { ytInputRef.current && ytInputRef.current.click(); }}
            style={{ border: '2px dashed ' + (durationError ? 'rgba(255,26,60,.7)' : 'rgba(255,68,68,.3)'), borderRadius: 10, padding: '20px', textAlign: 'center', background: durationError ? 'rgba(255,26,60,.07)' : (ytFile ? 'rgba(255,68,68,.05)' : 'rgba(var(--surf-rgb),.5)'), cursor: 'pointer' }}>
            <input ref={ytInputRef} type="file" accept="video/*" style={{ display: 'none' }} onChange={handleYtFilePick} />
            {ytFile ? (
              <>
                <div style={{ fontSize: 28, marginBottom: 6 }}>🎬</div>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>{ytFile.name}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', marginTop: 2 }}>{fmtBytes(ytFile.size)}</div>
                {duration !== null && (
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: durationError ? '#FF6B81' : 'var(--gold)', marginTop: 4 }}>
                    Duration: {durationDisplay}{durationError ? ' — TOO LONG' : ' ✓'}
                  </div>
                )}
                {durationError && (
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: '#FF6B81', marginTop: 3 }}>
                    {durationError}
                  </div>
                )}
              </>
            ) : (
              <>
                <div style={{ fontSize: 28, marginBottom: 6 }}>▶</div>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--muted)' }}>TAP TO SELECT VIDEO</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', marginTop: 2 }}>mp4 · mov · webm · avi</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', marginTop: 2 }}>Max 10 minutes</div>
              </>
            )}
          </div>

          {/* Metadata */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', marginBottom: 3 }}>TITLE *</div>
              <input value={title} onChange={function(e) { setTitle(e.target.value); }} placeholder="Video title..."
                style={{ width: '100%', background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 7, padding: '8px 10px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 13 }} />
            </div>
            <div>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 3 }}>DESCRIPTION</div>
              <textarea value={desc} onChange={function(e) { setDesc(e.target.value); }} placeholder="What's this video about?" rows={3}
                style={{ width: '100%', background: 'var(--bg)', border: '1px solid var(--dim)', borderRadius: 7, padding: '8px 10px', color: 'var(--text)', fontFamily: "'Barlow Condensed',sans-serif", fontSize: 12, resize: 'vertical' }} />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 3 }}>PRIVACY</div>
                <SelectSheet
                  label="Privacy"
                  value={privacy}
                  options={YT_PRIVACY.map(function(p) { return { value: p, label: p.toUpperCase() }; })}
                  onChange={function(v) { setPrivacy(v); }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 3 }}>CATEGORY</div>
                <SelectSheet
                  label="Category"
                  value={category}
                  options={YT_CATEGORIES}
                  onChange={function(v) { setCategory(v); }}
                />
              </div>
            </div>
          </div>

          {/* Upload + config buttons */}
          <div style={{ display: 'flex', gap: 8 }}>
            <button disabled={true}
              style={{ flex: 2, padding: '10px', background: durationError ? 'rgba(255,26,60,.08)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (durationError ? 'rgba(255,26,60,.35)' : 'rgba(var(--gold-rgb),.12)'), borderRadius: 8, color: durationError ? '#FF6B81' : '#5A4F3A', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 13, cursor: 'not-allowed', opacity: 0.5, pointerEvents: 'none' }}>
              {durationError ? '✕ VIDEO TOO LONG' : '▶ UPLOAD TO YOUTUBE — COMING SOON'}
            </button>
            <button onClick={function() { setShowApiCfg(function(v) { return !v; }); }}
              style={{ flex: 1, padding: '10px', background: showApiCfg ? 'rgba(var(--gold-rgb),.15)' : 'rgba(var(--surf-rgb),.7)', border: '1px solid ' + (showApiCfg ? 'rgba(var(--gold-rgb),.4)' : 'var(--dim)'), borderRadius: 8, color: showApiCfg ? 'var(--gold)' : 'var(--muted)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
              ⚙ API
            </button>
          </div>

          {/* API Config */}
          {showApiCfg && (
            <div style={{ background: 'rgba(var(--gold-rgb),.05)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 8, padding: '12px' }}>
              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 12, color: 'var(--gold-ink)', letterSpacing: 1.2, marginBottom: 6 }}>YOUTUBE API CONFIGURATION</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7.5, color: 'var(--muted)', marginBottom: 8, lineHeight: 1.6 }}>
                Requires YouTube Data API v3 key from Google Cloud Console.<br />
                Enable "YouTube Data API v3" on your project and create OAuth2 credentials.
              </div>
              <input value={ytApiKey} onChange={function(e) { setYtApiKey(e.target.value); }} placeholder="AIzaSy... YouTube Data API v3 key" type="password"
                style={{ width: '100%', background: 'var(--bg)', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 6, padding: '7px 10px', color: 'var(--text)', fontFamily: "'DM Mono',monospace", fontSize: 9, marginBottom: 6 }} />
              <button onClick={function() { if (ytApiKey.trim()) { addToast && addToast('API key saved', 'success'); setShowApiCfg(false); } }}
                style={{ width: '100%', padding: '7px', background: 'rgba(var(--gold-rgb),.12)', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 6, color: 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 11, cursor: 'pointer' }}>
                SAVE API KEY
              </button>
            </div>
          )}

          {/* Upload history */}
          {history.length > 0 && (
            <div>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 6 }}>UPLOAD HISTORY</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {history.map(function(h) {
                  return (
                    <div key={h.id} style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 8, padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ fontSize: 22, flexShrink: 0 }}>{h.thumb}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.title}</div>
                        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{h.duration} · {h.views.toLocaleString()} views · {h.date}</div>
                      </div>
                      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: h.privacy === 'public' ? 'var(--gold)' : h.privacy === 'unlisted' ? 'var(--gold)' : 'var(--muted)', flexShrink: 0 }}>{h.privacy.toUpperCase()}</div>
                      <button onClick={function() { removeHistory(h.id); }}
                        style={{ background: 'rgba(255,26,60,.1)', border: '1px solid rgba(255,26,60,.25)', borderRadius: 5, padding: '3px 7px', color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 8, cursor: 'pointer', flexShrink: 0 }}>✕</button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* ── DEVICE TAB ── */}
      {tab === 'device' && (
        <>
          {/* Drop zone */}
          <div
            onDragOver={function(e) { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={function() { setIsDragging(false); }}
            onDrop={handleDrop}
            onClick={function() { deviceInputRef.current && deviceInputRef.current.click(); }}
            style={{ border: '2px dashed rgba(var(--gold-rgb),' + (isDragging ? '.7' : '.3') + ')', borderRadius: 12, padding: '28px 16px', textAlign: 'center', background: isDragging ? 'rgba(var(--gold-rgb),.07)' : 'rgba(var(--surf-rgb),.5)', cursor: 'pointer', transition: 'all .2s', boxShadow: isDragging ? '0 0 20px rgba(var(--gold-rgb),.12)' : 'none' }}>
            <input ref={deviceInputRef} type="file" accept="video/*,image/*" multiple style={{ display: 'none' }} onChange={function(e) { handleDeviceFiles(e.target.files); }} />
            <div style={{ fontSize: 32, marginBottom: 8 }}>{isDragging ? '📂' : '💾'}</div>
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 14, color: isDragging ? 'var(--gold)' : 'var(--muted)' }}>{isDragging ? 'DROP FILES HERE' : 'TAP OR DROP FILES'}</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)', marginTop: 3 }}>mp4 · mov · webm · avi · jpg · png</div>
          </div>

          {/* Video preview */}
          {previewUrl && (
            <div style={{ borderRadius: 10, overflow: 'hidden', background: '#000', border: '1px solid rgba(var(--gold-rgb),.2)' }}>
              <video src={previewUrl} controls style={{ width: '100%', display: 'block', maxHeight: 220 }} />
            </div>
          )}

          {/* File list */}
          {deviceFiles.length > 0 && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>{deviceFiles.length} FILE{deviceFiles.length > 1 ? 'S' : ''} SELECTED</div>
                <button onClick={function() { setDeviceFiles([]); setPreviewUrl(''); }}
                  style={{ background: 'transparent', border: '1px solid rgba(255,26,60,.3)', borderRadius: 5, padding: '2px 8px', color: '#FF6B81', fontFamily: "'DM Mono',monospace", fontSize: 7.5, cursor: 'pointer' }}>
                  CLEAR ALL
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {deviceFiles.map(function(f, i) {
                  return (
                    <div key={i} style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 8, padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ fontSize: 18, flexShrink: 0 }}>{f.type.startsWith('video/') ? '🎬' : '🖼'}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</div>
                        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{fmtBytes(f.size)} · {f.type}</div>
                      </div>
                      <button onClick={function() { removeDeviceFile(i); }}
                        style={{ background: 'transparent', border: 'none', color: 'var(--muted)', fontSize: 12, cursor: 'pointer', flexShrink: 0, padding: '0 4px' }}>✕</button>
                    </div>
                  );
                })}
              </div>
              {uploading && (
                <div style={{ marginTop: 6, background: 'rgba(var(--gold-rgb),.08)', border: '1px solid rgba(var(--gold-rgb),.2)', borderRadius: 6, padding: '8px 12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)' }}>UPLOADING...</span>
                    <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--gold-ink)' }}>{uploadProgress}%</span>
                  </div>
                  <div style={{ height: 4, background: 'rgba(var(--ink-rgb),.08)', borderRadius: 2 }}>
                    <div style={{ height: '100%', width: uploadProgress + '%', background: 'var(--gold)', borderRadius: 2, transition: 'width .2s' }} />
                  </div>
                </div>
              )}
              <button onClick={uploadToplatform} disabled={uploading}
                style={{ width: '100%', marginTop: 8, padding: '9px', background: uploading ? 'rgba(var(--surf-rgb),.4)' : 'linear-gradient(135deg,rgba(var(--gold-rgb),.2),rgba(var(--gold-rgb),.08))', border: '1px solid rgba(var(--gold-rgb),' + (uploading ? '.15' : '.4') + ')', borderRadius: 8, color: uploading ? '#5A4E3A' : 'var(--gold)', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, cursor: uploading ? 'not-allowed' : 'pointer' }}>
                {uploading ? '⏳ UPLOADING...' : '☁ UPLOAD TO PLATFORM'}
              </button>
            </div>
          )}

          {deviceFiles.length === 0 && !previewUrl && (
            <div style={{ textAlign: 'center', padding: '20px', fontFamily: "'DM Mono',monospace", fontSize: 8, color: 'var(--muted)' }}>
              No files selected · Tap the zone above to pick files from your device
            </div>
          )}

          {uploadedFiles.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontFamily: "Inter,'DM Sans',system-ui,sans-serif", fontWeight: 600, fontSize: 9, color: 'var(--muted)', marginBottom: 6, letterSpacing: 1.2 }}>UPLOADED TO PLATFORM</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {uploadedFiles.map(function(u) {
                  return (
                    <div key={u.id} style={{ background: 'rgba(var(--surf-rgb),.7)', border: '1px solid var(--dim)', borderRadius: 8, padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ fontSize: 18, flexShrink: 0 }}>{u.type && u.type.startsWith('video/') ? '🎬' : '🖼'}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 700, fontSize: 12, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.name}</div>
                        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 7, color: 'var(--muted)' }}>{fmtBytes(u.size)}</div>
                      </div>
                      <button
                        onClick={function() { try { navigator.clipboard.writeText(u.url); } catch(e2) {} addToast && addToast('URL copied!', 'success'); }}
                        style={{ background: 'transparent', border: '1px solid rgba(var(--gold-rgb),.3)', borderRadius: 5, padding: '3px 8px', color: 'var(--gold)', fontFamily: "'DM Mono',monospace", fontSize: 7, cursor: 'pointer', flexShrink: 0 }}>
                        COPY URL
                      </button>
                      <button
                        onClick={function() { setUploadedFiles(function(prev) { var next = prev.filter(function(x) { return x.id !== u.id; }); try { localStorage.setItem('sw_uploaded_files', JSON.stringify(next)); } catch(e2) {} return next; }); }}
                        style={{ background: 'transparent', border: 'none', color: 'var(--muted)', fontSize: 12, cursor: 'pointer', flexShrink: 0, padding: '0 4px' }}>✕</button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

import React, { useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Upload, Video, Clock, Lock, Globe, Share2, X, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import ShareModal from '../components/live/ShareModal';
import ShareButtons from '../components/shared/ShareButtons';
import ContentRecommendations from '../components/social/ContentRecommendations';
import CollaborationMatcher from '../components/social/CollaborationMatcher';
import StreamGoals from '../components/live/StreamGoals';
import { useStreamGoalMetrics } from '../hooks/useStreamGoalMetrics';


import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import MilestoneAlerts from '../components/creator/MilestoneAlerts';
import AlertConfig from '../components/live/AlertConfig';
import BackgroundCustomizer from '../components/settings/BackgroundCustomizer';
import CreatorBridge from '../components/social/CreatorBridge';
import HostAlertCenter from '../components/live/HostAlertCenter';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import ShopDashboard from '../components/merch/ShopDashboard';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import ViewerCount from '../components/live/ViewerCount';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var GOLD = '#D4AF37';

var MAX_DURATION_SECONDS = 600; // 10 minutes

export default function VideoPost() {
  var fileInputRef = useRef(null);
  var videoRef = useRef(null);
  var videoUrlRef = useRef(null);

  useEffect(function() { return function() { if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current); }; }, []);

  var [step, setStep] = useState('upload');
  var goalMetrics = useStreamGoalMetrics((user && user.id) || null, activeRoomId);
 // upload | details | published
  var [selectedFile, setSelectedFile] = useState(null);
  var [videoUrl, setVideoUrl] = useState(null);
  var [videoDuration, setVideoDuration] = useState(0);
  var [uploading, setUploading] = useState(false);
  var [uploadProgress, setUploadProgress] = useState(0);
  var [shareOpen, setShareOpen] = useState(false);
  var [publishedUrl, setPublishedUrl] = useState('');

  var [form, setForm] = useState({
    title: '',
    description: '',
    tags: '',
    isPrivate: false,
    isPaywalled: false,
    paywallPrice: '4.99',
    thumbnail: '',
  });

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
  });
  var { data: activeRoom } = useQuery({
    queryKey: ['activeRoom', (user && user.id)],
    queryFn: function() { return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
    enabled: !!(user && user.id),
    refetchInterval: 30000,
  });
  var activeRoomId = (activeRoom && activeRoom.id) || null;
  var roomId = activeRoomId;
  var { data: userCommunity } = useQuery({
    queryKey: ['userCommunity', (user && user.id)],
    queryFn: function() {
      return fetch(API_BASE + '/streams/my-live', { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : null; });
    },
    enabled: !!(user && user.id),
  });
  var userCommunityId = (userCommunity && userCommunity.id) || null;

  var handleFileSelect = function(e) {
    var file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      toast.error('Please select a video file');
      return;
    }

    if (file.size > 500 * 1024 * 1024) {
      toast.error('Video must be under 500MB');
      return;
    }

    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    var url = URL.createObjectURL(file);
    videoUrlRef.current = url;
    setSelectedFile(file);
    setVideoUrl(url);
    setForm(function(prev) { return Object.assign({}, prev, { title: file.name.replace(/\.[^/.]+$/, '') }); });
  };

  var handleVideoLoad = function() {
    var duration = (videoRef.current && videoRef.current.duration) || 0;
    setVideoDuration(Math.round(duration));
    if (duration > MAX_DURATION_SECONDS) {
      toast.error('Video must be ' + (MAX_DURATION_SECONDS / 60) + ' minutes or less. Your video is ' + Math.round(duration / 60) + ' minutes.');
      setSelectedFile(null);
      setVideoUrl(null);
    }
  };

  var handleUpload = async function() {
    if (!selectedFile) return;
    if (!form.title.trim()) { toast.error('Add a title'); return; }
    if (videoDuration > MAX_DURATION_SECONDS) { toast.error('Video too long'); return; }

    setUploading(true);
    setUploadProgress(10);

    try {
      // Real upload progress (bytes sent), up to 90%; the rest is saving the post.
      var _fd = new FormData();
      _fd.append('file', selectedFile);
      var _upR = await new Promise(function(resolve, reject) {
        var x = new XMLHttpRequest();
        x.open('POST', API_BASE + '/media/upload');
        x.setRequestHeader('Authorization', 'Bearer ' + getToken());
        x.upload.onprogress = function(e) { if (e.lengthComputable) setUploadProgress(Math.max(10, Math.round(e.loaded / e.total * 90))); };
        x.onload = function() { if (x.status >= 200 && x.status < 300) { try { resolve(JSON.parse(x.responseText)); } catch (e) { reject(new Error('upload_failed')); } } else reject(new Error('upload_failed')); };
        x.onerror = function() { reject(new Error('upload_failed')); };
        x.send(_fd);
      });
      var file_url = _upR.url || null;
      setUploadProgress(95);

      // Save as a stream row of type "video"
      var _postR = await fetch(API_BASE + '/stream-sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() }, body: JSON.stringify({ title: form.title, status: 'offline', category: 'video', viewer_count: 0 }) }).then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('post_failed')); });
      var _postArr = (_postR && _postR.stream) || [];
      var post = Array.isArray(_postArr) ? _postArr[0] : _postArr;
      if (!post || !post.id) throw new Error('no_post_id');

      var postUrl = window.location.origin + createPageUrl('VideoViewer') + '?id=' + post.id;
      setPublishedUrl(postUrl);
      setStep('published');
      toast.success('Video posted!');
    } catch (err) {
      toast.error('Upload failed');
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  var formatDuration = function(s) {
    var m = Math.floor(s / 60);
    var sec = s % 60;
    return m + ':' + String(sec).padStart(2, '0');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#080B18] to-[#080B18] py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Link to={createPageUrl('Home')}>
            <button style={{ padding:'6px 12px', borderRadius:8, background:'transparent', border:'none', color:'rgba(255,255,255,0.6)', fontSize:13, cursor:'pointer', fontFamily:'Barlow Condensed, sans-serif' }}>← Back</button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-white flex items-center gap-2">
              <Video className="w-6 h-6 text-[#d4af37]" />
              Post a Video
            </h1>
            <p className="text-white/40 text-sm">Short-form videos up to 10 minutes</p>
          </div>
        </div>

        {step === 'upload' && (
          <div className="space-y-5">
            {/* Drop zone */}
            {!selectedFile ? (
              <div
                onClick={function() { if (fileInputRef.current) fileInputRef.current.click(); }}
                className="border-2 border-dashed border-[#d4af37]/30 rounded-2xl p-12 text-center cursor-pointer hover:border-[#d4af37]/60 hover:bg-[#d4af37]/5 transition-all"
              >
                <Upload className="w-12 h-12 mx-auto mb-4 text-[#d4af37]/50" />
                <p className="text-white font-semibold mb-1">Click to select video</p>
                <p className="text-white/40 text-sm">MP4, MOV, WebM • Max 10 min • Max 500MB</p>
                <span style={{ display:'inline-flex', alignItems:'center', gap:4, marginTop:12, fontSize:10, fontWeight:900, padding:'2px 8px', borderRadius:99, background:'rgba(212,175,55,0.1)', color:'#D4AF37', border:'1px solid rgba(212,175,55,0.3)' }}>
                  <Clock className="w-3 h-3" /> 10 min max
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={handleFileSelect}
                />
              </div>
            ) : (
              <div className="space-y-4">
                {/* Preview */}
                <div className="relative rounded-xl overflow-hidden bg-black aspect-video">
                  <video
                    ref={videoRef}
                    src={videoUrl}
                    controls
                    className="w-full h-full object-contain"
                    onLoadedMetadata={handleVideoLoad}
                  />
                  <button
                    onClick={function() { setSelectedFile(null); setVideoUrl(null); }}
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 flex items-center justify-center hover:bg-black"
                  >
                    <X className="w-4 h-4 text-white" />
                  </button>
                  {videoDuration > 0 && (
                    <span style={{ position:'absolute', bottom:8, right:8, display:'inline-flex', alignItems:'center', gap:4, fontSize:10, fontWeight:900, padding:'2px 8px', borderRadius:99, background:'rgba(0,0,0,0.7)', color:'#fff', border:'none' }}>
                      <Clock className="w-3 h-3" />
                      {formatDuration(videoDuration)} / {formatDuration(MAX_DURATION_SECONDS)}
                    </span>
                  )}
                </div>

                {/* Duration warning */}
                {videoDuration > 0 && (
                  <div style={{ height:6, borderRadius:4, background: videoDuration > MAX_DURATION_SECONDS ? 'rgba(127,29,29,0.5)' : 'rgba(255,255,255,0.08)' }}>
                    <div style={{ height:'100%', width: Math.min((videoDuration / MAX_DURATION_SECONDS) * 100, 100) + '%', background:'#D4AF37', borderRadius:4 }} />
                  </div>
                )}

                {/* Form */}
                <div className="space-y-3 bg-[rgba(255,255,255,0.04)] border border-[rgba(212,175,55,0.1)] rounded-xl p-5">
                  <input
                    value={form.title}
                    onChange={function(e) { setForm(function(prev) { return Object.assign({}, prev, { title: e.target.value }); }); }}
                    placeholder="Video title *"
                    style={{ width:'100%', padding:'10px 14px', background:'rgba(8,11,24,0.85)', border:'1px solid rgba(255,255,255,0.1)', borderRadius:8, color:'#fff', fontSize:13, outline:'none', boxSizing:'border-box', fontFamily:'Barlow Condensed, sans-serif' }}
                  />
                  <textarea
                    value={form.description}
                    onChange={function(e) { setForm(function(prev) { return Object.assign({}, prev, { description: e.target.value }); }); }}
                    placeholder="Description (optional)"
                    rows={3}
                    style={{ width:'100%', padding:'10px 14px', background:'rgba(8,11,24,0.85)', border:'1px solid rgba(255,255,255,0.1)', borderRadius:8, color:'#fff', fontSize:13, outline:'none', boxSizing:'border-box', fontFamily:'Barlow Condensed, sans-serif', resize:'none', height:80 }}
                  />
                  <input
                    value={form.tags}
                    onChange={function(e) { setForm(function(prev) { return Object.assign({}, prev, { tags: e.target.value }); }); }}
                    placeholder="Tags (comma-separated)"
                    style={{ width:'100%', padding:'10px 14px', background:'rgba(8,11,24,0.85)', border:'1px solid rgba(255,255,255,0.1)', borderRadius:8, color:'#fff', fontSize:13, outline:'none', boxSizing:'border-box', fontFamily:'Barlow Condensed, sans-serif' }}
                  />

                  {/* Privacy & Paywall */}
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={function() { setForm(function(prev) { return Object.assign({}, prev, { isPrivate: !prev.isPrivate }); }); }}
                      className={'flex items-center gap-2 p-3 rounded-lg border transition-all ' + (form.isPrivate ? 'border-[#d4af37] bg-[#d4af37]/10' : 'border-white/10 bg-white/5')}
                    >
                      {form.isPrivate ? <Lock className="w-4 h-4 text-[#d4af37]" /> : <Globe className="w-4 h-4 text-white/50" />}
                      <div className="text-left">
                        <p className="text-xs font-semibold text-white">{form.isPrivate ? 'Private' : 'Public'}</p>
                        <p className="text-[10px] text-white/40">{form.isPrivate ? 'Only you' : 'Everyone'}</p>
                      </div>
                    </button>

                    <button
                      onClick={function() { setForm(function(prev) { return Object.assign({}, prev, { isPaywalled: !prev.isPaywalled }); }); }}
                      className={'flex items-center gap-2 p-3 rounded-lg border transition-all ' + (form.isPaywalled ? 'border-[#d4af37] bg-[#d4af37]/10' : 'border-white/10 bg-white/5')}
                    >
                      <span className="text-lg">{form.isPaywalled ? '💰' : '🆓'}</span>
                      <div className="text-left">
                        <p className="text-xs font-semibold text-white">{form.isPaywalled ? 'Paywall' : 'Free'}</p>
                        <p className="text-[10px] text-white/40">{form.isPaywalled ? '$' + form.paywallPrice : 'Open access'}</p>
                      </div>
                    </button>
                  </div>

                  {form.isPaywalled && (
                    <div className="flex items-center gap-2">
                      <span className="text-white/60 text-sm">$</span>
                      <input
                        value={form.paywallPrice}
                        onChange={function(e) { setForm(function(prev) { return Object.assign({}, prev, { paywallPrice: e.target.value }); }); }}
                        placeholder="Price"
                        type="number"
                        min="0.99"
                        step="0.50"
                        style={{ width:112, padding:'10px 14px', background:'rgba(8,11,24,0.85)', border:'1px solid rgba(255,255,255,0.1)', borderRadius:8, color:'#fff', fontSize:13, outline:'none', boxSizing:'border-box', fontFamily:'Barlow Condensed, sans-serif' }}
                      />
                      <span className="text-white/40 text-xs">per view</span>
                    </div>
                  )}
                </div>

                {uploading && (
                  <div className="space-y-2">
                    <p className="text-xs text-white/50 text-center">Uploading... {uploadProgress}%</p>
                    <div style={{ height:8, borderRadius:4, background:'rgba(255,255,255,0.08)' }}>
                      <div style={{ height:'100%', width: uploadProgress + '%', background:GOLD, borderRadius:4 }} />
                    </div>
                  </div>
                )}

                <button
                  style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:8, width:'100%', padding:'14px 20px', borderRadius:8, background:GOLD, color:'#000', border:'none', fontSize:15, fontWeight:900, cursor: (uploading || videoDuration > MAX_DURATION_SECONDS || !form.title.trim()) ? 'not-allowed' : 'pointer', opacity: (uploading || videoDuration > MAX_DURATION_SECONDS || !form.title.trim()) ? 0.5 : 1, fontFamily:'Barlow Condensed, sans-serif' }}
                  onClick={handleUpload}
                  disabled={uploading || videoDuration > MAX_DURATION_SECONDS || !form.title.trim()}
                >
                  <Video className="w-4 h-4" />
                  {uploading ? 'Uploading...' : 'Post Video'}
                </button>
              </div>
            )}
          </div>
        )}

        {step === 'published' && (
          <div className="text-center py-12 space-y-6">
            <div className="w-20 h-20 rounded-full flex items-center justify-center mx-auto" style={{ background: 'rgba(109,191,126,0.15)' }}>
              <CheckCircle className="w-10 h-10 text-[#6DBF7E]" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-white mb-2">Video Posted! 🎉</h2>
              <p className="text-white/40">Your video is now live</p>
            </div>
            <div className="flex flex-col gap-3 max-w-xs mx-auto">
              <button
                style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:8, width:'100%', padding:'10px 16px', borderRadius:8, background:GOLD, color:'#000', border:'none', fontSize:14, fontWeight:900, cursor:'pointer', fontFamily:'Barlow Condensed, sans-serif' }}
                onClick={function() { setShareOpen(true); }}
              >
                <Share2 className="w-4 h-4" />
                Share to Instagram, TikTok &amp; more
              </button>
              <div className="flex justify-center">
                <ShareButtons url={publishedUrl} title={'Watch my video: ' + form.title} />
              </div>
              <Link to={createPageUrl('Home')}>
                <button style={{ display:'flex', alignItems:'center', justifyContent:'center', width:'100%', padding:'10px 16px', borderRadius:8, background:'transparent', color:'rgba(255,255,255,0.6)', border:'1px solid rgba(255,255,255,0.15)', fontSize:14, cursor:'pointer', fontFamily:'Barlow Condensed, sans-serif' }}>
                  Back to Home
                </button>
              </Link>
            </div>
          </div>
        )}
      </div>

      <ShareModal
        isOpen={shareOpen}
        onClose={function() { return setShareOpen(false); }}
        url={publishedUrl}
        title={form.title}
      />
      <SwanAIRecommendations roomId={null} currentLayout="vod" viewerCount={0} />
      <MilestoneAlerts userId={(user && user.id)} roomId={null} />
      {(user && user.id) && <AlertConfig creatorId={user.id} />}
      {(user && user.id) && <ShopDashboard creatorId={user.id} />}
      <SwanyBotWidget />
      <CollaborationMatcher />
      <ContentRecommendations />
      <CreatorBridge user={user || null} />
      <StreamGoals isHost={true} currentTips={goalMetrics.tipTotal} currentSubs={goalMetrics.subCount} currentViewers={0} />
      <StreamerMonetizationCenter />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id) || null} roomId={null} currentUser={user || null} />
      <HostAlertCenter />
      <ViewerCount count={0} peakViewers={0} />
      {/* Creator Studios */}
      <div style={{ margin: '0 0 16px', padding: 16, borderRadius: 16, border: '1px solid rgba(123,45,139,0.22)', background: 'rgba(13,6,24,0.5)' }}>
        <p style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(176,102,204,0.7)', marginBottom: 12 }}>Creator Studios</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 10 }}>
          {[
            { emoji: '🎬', label: 'Micro Drama', sub: 'Episode creator', href: 'EpisodeCreatorStudio', color: '#7B2D8B' },
            { emoji: '🎵', label: 'AI Music', sub: 'Beat & vocal studio', href: 'AIMusic', color: '#00A8E8' },
            { emoji: '🎙️', label: 'Podcast Studio', sub: 'AI-assisted pods', href: 'PodcastStudio', color: '#B066CC' },
          ].map(function(s) {
            return (
              <Link key={s.href} to={createPageUrl(s.href)} style={{ textDecoration: 'none' }}>
                <div style={{ borderRadius: 12, padding: '10px 12px', border: '1px solid rgba(123,45,139,0.18)', background: 'rgba(255,255,255,0.03)', cursor: 'pointer' }}>
                  <div style={{ fontSize: 20, marginBottom: 4 }}>{s.emoji}</div>
                  <div style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: s.color, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{s.label}</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif', marginTop: 2 }}>{s.sub}</div>
                </div>
              </Link>
            );
          })}
        </div>
        <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none' }}>
          <div style={{ borderRadius: 12, padding: '8px 12px', textAlign: 'center', fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.08em', background: 'rgba(123,45,139,0.1)', border: '1px solid rgba(123,45,139,0.3)', color: '#B066CC', cursor: 'pointer' }}>
            🎬 Launch Episode Creator Studio →
          </div>
        </Link>
      </div>
      <BackgroundCustomizer />
    </div>
  );
}
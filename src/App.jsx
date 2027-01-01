import { Toaster } from "@/components/ui/toaster"
import { Toaster as SonnerToaster } from "sonner"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import { Suspense } from 'react';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { BackgroundProvider } from '@/lib/BackgroundManager';
import ProtectedRoute from '@/components/ProtectedRoute';
import { lazy } from 'react';
import InjectStyles from '@/components/shared/InjectStyles';
var PricingPage    = lazy(function() { return import('@/pages/Pricing'); });
var SponsorLivePage = lazy(function() { return import('@/pages/SponsorLive'); });
var AcceptInvitePage = lazy(function() { return import('@/pages/AcceptInvite'); });
var Login        = lazy(function() { return import('@/pages/Login'); });
var Register     = lazy(function() { return import('@/pages/Register'); });
var ForgotPassword = lazy(function() { return import('@/pages/ForgotPassword'); });
var ResetPassword  = lazy(function() { return import('@/pages/ResetPassword'); });
var UnifiedRoom   = lazy(function() { return import('@/pages/UnifiedRoom'); });
var RoomLobby     = lazy(function() { return import('@/pages/RoomLobby'); });
var MomentDetail  = lazy(function() { return import('@/pages/MomentDetail'); });
var SwanyBotPro   = lazy(function() { return import('@/pages/SwanyBotPro'); });
var MyDashboard   = lazy(function() { return import('@/pages/MyDashboard'); });
var RecordingsLibrary = lazy(function() { return import('@/pages/RecordingsLibrary'); });
var StudioForge   = lazy(function() { return import('@/pages/StudioForge'); });
var LinkInBio     = lazy(function() { return import('@/pages/LinkInBio'); });
var PublicStreamViewer = lazy(function() { return import('@/pages/PublicStreamViewer'); });

var Pages = pagesConfig.Pages;
var Layout = pagesConfig.Layout;
var mainPage = pagesConfig.mainPage;
var mainPageKey = (mainPage != null ? mainPage : Object.keys(Pages)[0]);
var MainPageComponent = mainPageKey ? Pages[mainPageKey] : null;

var LayoutWrapper = function(props) {
  var children = props.children;
  var currentPageName = props.currentPageName;
  if (Layout) {
    return <Layout currentPageName={currentPageName}>{children}</Layout>;
  }
  return <>{children}</>;
};

// Pages that render full-screen without nav/sidebar chrome
var NO_LAYOUT_PAGES = new Set([
  'BroadcastStudio', 'LiveRoom', 'WatchParty', 'HybridStreamRoom',
  'AudioRoom', 'ControlRoom', 'Greenroom', 'GreenroomEnhanced',
  'GoLive', 'Room', 'Welcome', 'CoverPage', 'BackPage',
  'SeeWhyLIVEv17', 'SeeWhyLIVEv36', 'SeeWhyLIVEv37', 'SeeWhyLIVEv41',
  'Onboarding', 'GuestJoin', 'PKBattlePage', 'PKBattleArena', 'Login',
  'EmbedPage', 'AuraAI', 'SwanyBotPage', 'TranscriptionStudio',
  'Register', 'ForgotPassword', 'ResetPassword',
  'GreenRoomPreFlight', 'UnifiedRoom', 'SVSArena', 'GoLiveStudio',
  'OAuthConsent', 'Mfa', 'StudioDSP', 'EpisodeSeries', 'EpisodeCreatorStudio',
  'RoomLobby', 'Pricing', 'AcceptInvite',
]);

// Auth pages handled as explicit public routes — excluded from the pagesConfig loop
var AUTH_PAGES = new Set(['Login', 'Register', 'ForgotPassword', 'ResetPassword']);

function AuthenticatedApp() {
  var authState = useAuth();
  var isLoadingAuth = authState.isLoadingAuth;
  var isLoadingPublicSettings = authState.isLoadingPublicSettings;

  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0D0D1E' }}>
        <div style={{ width: 32, height: 32, border: '3px solid rgba(201,168,76,.2)', borderTopColor: '#C9A84C', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style>
      </div>
    );
  }

  return (
    <Suspense fallback={
      <div style={{ minHeight: '100vh', background: '#080B18', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 32, height: 32, border: '3px solid rgba(212,175,55,0.2)', borderTopColor: '#D4AF37', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    }>
    <Routes>
      {/* Public auth routes */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* Public pages — no auth required */}
      <Route path="/watch" element={<PublicStreamViewer />} />
      <Route path="/pricing" element={<PricingPage />} />
      <Route path="/live-stats" element={<SponsorLivePage />} />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />

      {/* All app routes gated by ProtectedRoute */}
      <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login" replace />} />}>
        <Route path="/" element={
          <LayoutWrapper currentPageName={mainPageKey}>
            {MainPageComponent ? <MainPageComponent /> : null}
          </LayoutWrapper>
        } />
        {Object.entries(Pages).filter(([path]) => !AUTH_PAGES.has(path)).map(([path, Page]) => (
          <Route
            key={path}
            path={`/${path}`}
            element={
              NO_LAYOUT_PAGES.has(path) ? <Page /> : (
                <LayoutWrapper currentPageName={path}>
                  <Page />
                </LayoutWrapper>
              )
            }
          />
        ))}
        {/* Lowercase / short-path aliases */}
        <Route path="/messages"    element={<LayoutWrapper currentPageName="Messages"><Pages.Messages /></LayoutWrapper>} />
        <Route path="/onboarding"    element={<Pages.Onboarding />} />
        <Route path="/episode-series" element={<Pages.EpisodeSeries />} />
        <Route path="/episode-creator-studio" element={<Pages.EpisodeCreatorStudio />} />
        <Route path="/clips"       element={<LayoutWrapper currentPageName="ClipsLibrary"><Pages.ClipsLibrary /></LayoutWrapper>} />
        <Route path="/moments/:id" element={<MomentDetail />} />
        <Route path="/newsletter"  element={<LayoutWrapper currentPageName="NewsletterHub"><Pages.NewsletterHub /></LayoutWrapper>} />
        <Route path="/unified-room" element={<UnifiedRoom />} />
        {/* Pre-join lobby: camera permission, then join or create a panel/room */}
        <Route path="/RoomLobby" element={<RoomLobby />} />
        <Route path="/room-lobby" element={<RoomLobby />} />
        <Route path="/MyDashboard" element={<LayoutWrapper currentPageName="MyDashboard"><MyDashboard /></LayoutWrapper>} />
        <Route path="/SwanyBotPro" element={<LayoutWrapper currentPageName="SwanyBotPro"><SwanyBotPro /></LayoutWrapper>} />
        <Route path="/RecordingsLibrary" element={<LayoutWrapper currentPageName="RecordingsLibrary"><RecordingsLibrary /></LayoutWrapper>} />
        <Route path="/StudioForge" element={<LayoutWrapper currentPageName="StudioForge"><StudioForge /></LayoutWrapper>} />
        <Route path="/link-in-bio" element={<LinkInBio />} />
        <Route path="/link-in-bio/:userId" element={<LinkInBio />} />
        <Route path="*"            element={<PageNotFound />} />
      </Route>
    </Routes>
    </Suspense>
  );
}


function App() {
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <BackgroundProvider>
        <InjectStyles />
        <Router>
          <NavigationTracker />
          <AuthenticatedApp />
        </Router>
        <Toaster />
        {/* toast() from 'sonner' is used across the app; it needs this mounted to show. */}
        <SonnerToaster theme="dark" richColors closeButton position="top-center" />
        </BackgroundProvider>
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App
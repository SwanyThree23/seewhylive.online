/**
 * pages.config.js - Page routing configuration
 *
 * Pages use React.lazy() for code splitting — each page is a separate JS chunk
 * loaded on demand. The Layout is eagerly imported since it renders on every route.
 *
 * THE ONLY EDITABLE VALUE: mainPage (controls the landing page)
 */
import { lazy } from 'react';
import __Layout from './Layout.jsx';

var AIHub               = lazy(() => import('./pages/AIHub'));
var AIModeration        = lazy(() => import('./pages/AIModeration'));
var Activity            = lazy(() => import('./pages/Activity'));
var AdvancedAnalytics   = lazy(() => import('./pages/AdvancedAnalytics'));
var Analytics           = lazy(() => import('./pages/Analytics'));
var Communities         = lazy(() => import('./pages/Communities'));
var Community           = lazy(() => import('./pages/Community'));
var CommunityAdmin      = lazy(() => import('./pages/CommunityAdmin'));
var CommunityGrowth     = lazy(() => import('./pages/CommunityGrowth'));
var CommunitySettings   = lazy(() => import('./pages/CommunitySettings'));
var ContentCalendar     = lazy(() => import('./pages/ContentCalendar'));
var CreateCommunity     = lazy(() => import('./pages/CreateCommunity'));
var CreateRoom          = lazy(() => import('./pages/CreateRoom'));
var CreatorChannel      = lazy(() => import('./pages/CreatorChannel'));
var CreatorDashboard    = lazy(() => import('./pages/CreatorDashboard'));
var CreatorSubscriptions = lazy(() => import('./pages/CreatorSubscriptions'));
var Discover            = lazy(() => import('./pages/Discover'));
var Home                = lazy(() => import('./pages/Home'));
var HybridStreamRoom    = lazy(() => import('./pages/HybridStreamRoom'));
var LiveRoom            = lazy(() => import('./pages/LiveRoom'));
var LoyaltyProgram      = lazy(() => import('./pages/LoyaltyProgram'));
var ModerationDashboard = lazy(() => import('./pages/ModerationDashboard'));
var Monetization        = lazy(() => import('./pages/Monetization'));
var MonetizationWidgets = lazy(() => import('./pages/MonetizationWidgets'));
var MultiStreamManager  = lazy(() => import('./pages/MultiStreamManager'));
var Newsletter          = lazy(() => import('./pages/Newsletter'));
var Notifications       = lazy(() => import('./pages/Notifications'));
var OverlayEditor       = lazy(() => import('./pages/OverlayEditor'));
var PayPerViewEvents    = lazy(() => import('./pages/PayPerViewEvents'));
var Profile             = lazy(() => import('./pages/Profile'));
var Room                = lazy(() => import('./pages/Room'));
var Search              = lazy(() => import('./pages/Search'));
var Settings            = lazy(() => import('./pages/Settings'));
var StreamDestinations  = lazy(() => import('./pages/StreamDestinations'));
var StreamAnalytics     = lazy(() => import('./pages/StreamAnalytics'));
var StreamScheduler     = lazy(() => import('./pages/StreamScheduler'));
var ViewerDashboard     = lazy(() => import('./pages/ViewerDashboard'));
var Welcome             = lazy(() => import('./pages/Welcome'));
var DataExport          = lazy(() => import('./pages/DataExport'));
var EnhancementSuite    = lazy(() => import('./pages/EnhancementSuite'));
var InviteUsers         = lazy(() => import('./pages/InviteUsers'));
var BetaStatus          = lazy(() => import('./pages/BetaStatus'));
var Payouts             = lazy(() => import('./pages/Payouts'));
var VideoPost           = lazy(() => import('./pages/VideoPost'));
var VideoViewer         = lazy(() => import('./pages/VideoViewer'));
var FeaturedContent     = lazy(() => import('./pages/FeaturedContent'));
var WatchParty          = lazy(() => import('./pages/WatchParty'));
var PublicProfile       = lazy(() => import('./pages/PublicProfile'));
var TermsOfService      = lazy(() => import('./pages/TermsOfService'));
var PrivacyPolicy       = lazy(() => import('./pages/PrivacyPolicy'));
var StageCleanup        = lazy(() => import('./pages/StageCleanup'));
var VODLibrary          = lazy(() => import('./pages/VODLibrary'));
var PKBattlePage        = lazy(() => import('./pages/PKBattlePage'));
var RTMPServer          = lazy(() => import('./pages/RTMPServer'));
var StudioDSP           = lazy(() => import('./pages/StudioDSP'));
var LiveBattles         = lazy(() => import('./pages/LiveBattles'));
var AdminDashboard      = lazy(() => import('./pages/AdminDashboard'));
var Leaderboard         = lazy(() => import('./pages/Leaderboard'));
var GuestJoin           = lazy(() => import('./pages/GuestJoin'));
var StreamInfra         = lazy(() => import('./pages/StreamInfra'));
var PKBattleManager     = lazy(() => import('./pages/PKBattleManager'));
var Greenroom           = lazy(() => import('./pages/Greenroom'));
var ControlRoom         = lazy(() => import('./pages/ControlRoom'));
var Dashboard           = lazy(() => import('./pages/Dashboard'));
var OverlayBuilder      = lazy(() => import('./pages/OverlayBuilder'));
var LoyaltyHub          = lazy(() => import('./pages/LoyaltyHub'));
var ChallengesHub       = lazy(() => import('./pages/ChallengesHub'));
var AIMusic             = lazy(() => import('./pages/AIMusic'));
var BroadcastStudio     = lazy(() => import('./pages/BroadcastStudio'));
var Messages            = lazy(() => import('./pages/Messages'));
var ClipsLibrary        = lazy(() => import('./pages/ClipsLibrary'));
var Onboarding          = lazy(() => import('./pages/Onboarding'));
var PKBattle            = lazy(() => import('./pages/PKBattle'));
var PollManager         = lazy(() => import('./pages/PollManager'));
var PlatformShowcase    = lazy(() => import('./pages/PlatformShowcase'));
var TestMode            = lazy(() => import('./pages/TestMode'));
var GoLive              = lazy(() => import('./pages/GoLive'));
var GreenroomEnhanced   = lazy(() => import('./pages/GreenroomEnhanced'));
var VaultPro            = lazy(() => import('./pages/VaultPro'));
var AudioRoom           = lazy(() => import('./pages/AudioRoom'));
var SceneTemplates      = lazy(() => import('./pages/SceneTemplates'));
var EpisodeSeries       = lazy(() => import('./pages/EpisodeSeries'));
var StreamAlerts        = lazy(() => import('./pages/StreamAlerts'));
var PodcastStudio       = lazy(() => import('./pages/PodcastStudio'));
var MultiPlatform       = lazy(() => import('./pages/MultiPlatform'));
var StateVsState        = lazy(() => import('./pages/StateVsState'));
var TributeWall         = lazy(() => import('./pages/TributeWall'));
var INSForge            = lazy(() => import('./pages/INSForge'));
var JoyceAI             = lazy(() => import('./pages/JoyceAI'));
var AuraAI              = lazy(() => import('./pages/AuraAI'));
var SwanyBotPage        = lazy(() => import('./pages/SwanyBotPage'));
var VoiceAISettings     = lazy(() => import('./pages/VoiceAISettings'));
var GuardianAI          = lazy(() => import('./pages/GuardianAI'));
var StreamRefDash            = lazy(() => import('./pages/StreamRefDash'));
var StreamInfraRef           = lazy(() => import('./pages/StreamInfraRef'));
var CreatorPublicProfile     = lazy(() => import('./pages/CreatorPublicProfile'));
var MultiPlatformIntegration = lazy(() => import('./pages/MultiPlatformIntegration'));
var NewsletterHub            = lazy(() => import('./pages/NewsletterHub'));
var SocialExpo               = lazy(() => import('./pages/SocialExpo'));
var SeeWhyLIVEv37            = lazy(() => import('./pages/SeeWhyLIVEv37'));
var SeeWhyLIVEv36            = lazy(() => import('./pages/SeeWhyLIVEv36'));
var SeeWhyLIVEv17            = lazy(() => import('./pages/SeeWhyLIVEv17'));
var BackPage                 = lazy(() => import('./pages/BackPage'));
var CoverPage                = lazy(() => import('./pages/CoverPage'));
var Login                    = lazy(() => import('./pages/Login'));
var TranscriptionStudio      = lazy(() => import('./pages/TranscriptionStudio'));
var RoomsManager             = lazy(() => import('./pages/RoomsManager'));
var PKBattleArena            = lazy(() => import('./pages/PKBattleArena'));
var EmbedPage                = lazy(() => import('./pages/EmbedPage'));
var MerchStore               = lazy(() => import('./pages/MerchStore'));
var StreamShareHub           = lazy(() => import('./pages/StreamShareHub'));
var SeeWhyLIVEv41            = lazy(() => import('./pages/SeeWhyLIVEv41'));
var CreatorAnalytics         = lazy(() => import('./pages/CreatorAnalytics'));
var ClipRevenue              = lazy(() => import('./pages/ClipRevenue'));
var AIStoryboardAssistant    = lazy(() => import('./pages/AIStoryboardAssistant'));
var FallenLegendsPage        = lazy(() => import('./pages/FallenLegendsPage'));
var ForgotPassword           = lazy(() => import('./pages/ForgotPassword'));
var GreenRoomPreFlight       = lazy(() => import('./pages/GreenRoomPreFlight'));
var GoLiveStudio             = lazy(() => import('./pages/GoLiveStudio'));
var INSForgeStudio           = lazy(() => import('./pages/INSForgeStudio'));
var PayoutCenter             = lazy(() => import('./pages/PayoutCenter'));
var Referrals                = lazy(() => import('./pages/Referrals'));
var Register                 = lazy(() => import('./pages/Register'));
var ResetPassword            = lazy(() => import('./pages/ResetPassword'));
var SVSArena                 = lazy(() => import('./pages/SVSArena'));
var StudioHub                = lazy(() => import('./pages/StudioHub'));
var UnifiedRoom              = lazy(() => import('./pages/UnifiedRoom'));
var WebsiteGenerator         = lazy(() => import('./pages/WebsiteGenerator'));
var VoiceAgentBuilder        = lazy(() => import('./pages/VoiceAgentBuilder'));
var WashingtonClassic        = lazy(() => import('./pages/WashingtonClassic'));
var WisperFlo                = lazy(() => import('./pages/WisperFlo'));
var EmbedPlayer              = lazy(() => import('./pages/EmbedPlayer'));
var OpenRouterHub            = lazy(() => import('./pages/OpenRouterHub'));
var LLMLinguaStudio          = lazy(() => import('./pages/LLMLinguaStudio'));
var VDONinjaManager          = lazy(() => import('./pages/VDONinjaManager'));
var DeviceManager            = lazy(() => import('./pages/DeviceManager'));
var RecordingsLibrary        = lazy(() => import('./pages/RecordingsLibrary'));
var OAuthConsent             = lazy(() => import('./pages/OAuthConsent'));
var Mfa                      = lazy(() => import('./pages/Mfa'));
var EpisodeCreatorStudio     = lazy(() => import('./pages/EpisodeCreatorStudio'));
var Pricing                  = lazy(() => import('./pages/Pricing'));
var WhiteLabelSettings       = lazy(() => import('./pages/WhiteLabelSettings'));
var AgencyDashboard          = lazy(() => import('./pages/AgencyDashboard'));
var AcceptInvite             = lazy(() => import('./pages/AcceptInvite'));
var SponsorMediaKit          = lazy(() => import('./pages/SponsorMediaKit'));
var LinkInBio                = lazy(() => import('./pages/LinkInBio'));
var MomentDetail             = lazy(() => import('./pages/MomentDetail'));
var MyDashboard              = lazy(() => import('./pages/MyDashboard'));
var PublicStreamViewer       = lazy(() => import('./pages/PublicStreamViewer'));
var RoomLobby                = lazy(() => import('./pages/RoomLobby'));
var SwanyBotPro              = lazy(() => import('./pages/SwanyBotPro'));

export const PAGES = {
    "AIHub": AIHub,
    "AIModeration": AIModeration,
    "Activity": Activity,
    "AdvancedAnalytics": AdvancedAnalytics,
    "Analytics": Analytics,
    "Communities": Communities,
    "Community": Community,
    "CommunityAdmin": CommunityAdmin,
    "CommunityGrowth": CommunityGrowth,
    "CommunitySettings": CommunitySettings,
    "ContentCalendar": ContentCalendar,
    "CreateCommunity": CreateCommunity,
    "CreateRoom": CreateRoom,
    "CreatorChannel": CreatorChannel,
    "CreatorDashboard": CreatorDashboard,
    "CreatorSubscriptions": CreatorSubscriptions,
    "Discover": Discover,
    "Home": Home,
    "HybridStreamRoom": HybridStreamRoom,
    "LiveRoom": LiveRoom,
    "LoyaltyProgram": LoyaltyProgram,
    "ModerationDashboard": ModerationDashboard,
    "Monetization": Monetization,
    "MonetizationWidgets": MonetizationWidgets,
    "MultiStreamManager": MultiStreamManager,
    "Newsletter": Newsletter,
    "Notifications": Notifications,
    "OverlayEditor": OverlayEditor,
    "PayPerViewEvents": PayPerViewEvents,
    "Profile": Profile,
    "Room": Room,
    "Search": Search,
    "Settings": Settings,
    "StreamDestinations": StreamDestinations,
    "StreamAnalytics": StreamAnalytics,
    "StreamScheduler": StreamScheduler,
    "ViewerDashboard": ViewerDashboard,
    "Welcome": Welcome,
    "DataExport": DataExport,
    "EnhancementSuite": EnhancementSuite,
    "InviteUsers": InviteUsers,
    "BetaStatus": BetaStatus,
    "Payouts": Payouts,
    "VideoPost": VideoPost,
    "VideoViewer": VideoViewer,
    "FeaturedContent": FeaturedContent,
    "WatchParty": WatchParty,
    "PublicProfile": PublicProfile,
    "TermsOfService": TermsOfService,
    "PrivacyPolicy": PrivacyPolicy,
    "StageCleanup": StageCleanup,
    "VODLibrary": VODLibrary,
    "PKBattlePage": PKBattlePage,
    "RTMPServer": RTMPServer,
    "StudioDSP": StudioDSP,
    "LiveBattles": LiveBattles,
    "AdminDashboard": AdminDashboard,
    "Leaderboard": Leaderboard,
    "GuestJoin": GuestJoin,
    "StreamInfra": StreamInfra,
    "PKBattleManager": PKBattleManager,
    "Greenroom": Greenroom,
    "ControlRoom": ControlRoom,
    "Dashboard": Dashboard,
    "OverlayBuilder": OverlayBuilder,
    "LoyaltyHub": LoyaltyHub,
    "ChallengesHub": ChallengesHub,
    "AIMusic": AIMusic,
    "BroadcastStudio": BroadcastStudio,
    "Messages": Messages,
    "ClipsLibrary": ClipsLibrary,
    "Onboarding": Onboarding,
    "PKBattle": PKBattle,
    "PollManager": PollManager,
    "PlatformShowcase": PlatformShowcase,
    "TestMode": TestMode,
    "GoLive": GoLive,
    "GreenroomEnhanced": GreenroomEnhanced,
    "VaultPro": VaultPro,
    "AudioRoom": AudioRoom,
    "SceneTemplates": SceneTemplates,
    "EpisodeSeries": EpisodeSeries,
    "StreamAlerts": StreamAlerts,
    "PodcastStudio": PodcastStudio,
    "MultiPlatform": MultiPlatform,
    "StateVsState": StateVsState,
    "TributeWall": TributeWall,
    "INSForge": INSForge,
    "JoyceAI": JoyceAI,
    "AuraAI": AuraAI,
    "SwanyBotPage": SwanyBotPage,
    "VoiceAISettings": VoiceAISettings,
    "GuardianAI": GuardianAI,
    "StreamRefDash": StreamRefDash,
    "StreamInfraRef": StreamInfraRef,
    "CreatorPublicProfile": CreatorPublicProfile,
    "MultiPlatformIntegration": MultiPlatformIntegration,
    "NewsletterHub": NewsletterHub,
    "SocialExpo": SocialExpo,
    "SeeWhyLIVEv37": SeeWhyLIVEv37,
    "SeeWhyLIVEv36": SeeWhyLIVEv36,
    "SeeWhyLIVEv17": SeeWhyLIVEv17,
    "BackPage": BackPage,
    "CoverPage": CoverPage,
    "Login": Login,
    "TranscriptionStudio": TranscriptionStudio,
    "RecordingsLibrary": RecordingsLibrary,
    "RoomsManager": RoomsManager,
    "PKBattleArena": PKBattleArena,
    "EmbedPage": EmbedPage,
    "MerchStore": MerchStore,
    "StreamShareHub": StreamShareHub,
    "SeeWhyLIVEv41": SeeWhyLIVEv41,
    "CreatorAnalytics": CreatorAnalytics,
    "ClipRevenue": ClipRevenue,
    "AIStoryboardAssistant": AIStoryboardAssistant,
    "FallenLegendsPage": FallenLegendsPage,
    "ForgotPassword": ForgotPassword,
    "GreenRoomPreFlight": GreenRoomPreFlight,
    "GoLiveStudio": GoLiveStudio,
    "INSForgeStudio": INSForgeStudio,
    "PayoutCenter": PayoutCenter,
    "Referrals": Referrals,
    "Register": Register,
    "ResetPassword": ResetPassword,
    "SVSArena": SVSArena,
    "StudioHub": StudioHub,
    "UnifiedRoom": UnifiedRoom,
    "WebsiteGenerator": WebsiteGenerator,
    "VoiceAgentBuilder": VoiceAgentBuilder,
    "WashingtonClassic": WashingtonClassic,
    "WisperFlo": WisperFlo,
    "EmbedPlayer": EmbedPlayer,
    "OpenRouterHub": OpenRouterHub,
    "LLMLinguaStudio": LLMLinguaStudio,
    "VDONinjaManager": VDONinjaManager,
    "DeviceManager": DeviceManager,
    "OAuthConsent": OAuthConsent,
    "Mfa": Mfa,
    "EpisodeCreatorStudio": EpisodeCreatorStudio,
    "Pricing": Pricing,
    "WhiteLabelSettings": WhiteLabelSettings,
    "AgencyDashboard": AgencyDashboard,
    "AcceptInvite": AcceptInvite,
    "SponsorMediaKit": SponsorMediaKit,
    "LinkInBio": LinkInBio,
    "MomentDetail": MomentDetail,
    "MyDashboard": MyDashboard,
    "PublicStreamViewer": PublicStreamViewer,
    "RoomLobby": RoomLobby,
    "SwanyBotPro": SwanyBotPro,
}

export const pagesConfig = {
    mainPage: "Home",
    Pages: PAGES,
    Layout: __Layout,
};
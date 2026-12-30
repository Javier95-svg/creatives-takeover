import { Suspense, lazy, useEffect, useLayoutEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { prefetchPublicListForPath } from "@/lib/publicListPrefetch";
import { BrowserRouter, Routes, Route, useLocation, useNavigate, Navigate } from "react-router-dom";
import { bindWorkspaceNavigator } from '@/lib/workspaceNavigation';
import { WorkspaceRolloutProvider, useWorkspaceRollout } from '@/contexts/WorkspaceRolloutContext';
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { UpgradePromptProvider } from "@/contexts/UpgradePromptContext";
import MobileOptimization from "@/components/MobileOptimization";
import VersionUpdateBanner from "@/components/VersionUpdateBanner";
import { useVersionCheck } from "@/hooks/useVersionCheck";
import { shouldShowPulseForPath } from "@/config/pulseRoutes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { RouteErrorBoundary } from '@/components/RouteErrorBoundary';
import { RoutePerformanceTelemetry } from '@/components/performance/RoutePerformanceTelemetry';
import ScrollToTop from "./components/ScrollToTop";
import AdminRoute from "@/components/AdminRoute";
import { useInteractionTelemetry } from "@/hooks/useInteractionTelemetry";
import { useEngagementSession } from "@/hooks/useEngagementSession";
import { captureReferralFromUrl } from "@/lib/referral";
import { useAnalyticsConsent } from "@/hooks/useAnalyticsConsent";
import { isProjectSubdomain } from "@/lib/demoStudio/publishedHost";
import { isEmbedPath } from "@/lib/demoStudio/share";

const PulseWidget = lazy(() => import("@/components/pulse/PulseWidget"));
const ProUpgradeBanner = lazy(() => import("@/components/ProUpgradeBanner"));
const ActivationFocusShell = lazy(() =>
  import("@/components/activation/ActivationFocusShell").then((module) => ({
    default: module.ActivationFocusShell,
  }))
);
const ActivationResumeBanner = lazy(() =>
  import("@/components/activation/ActivationResumeBanner").then((module) => ({
    default: module.ActivationResumeBanner,
  }))
);
const RoadmapRetentionTracking = lazy(() => import("@/components/RoadmapRetentionTracking").then(module => ({ default: module.RoadmapRetentionTracking })));
const RetentionEmailAttribution = lazy(() =>
  import("@/components/RetentionEmailAttribution").then((module) => ({
    default: module.RetentionEmailAttribution,
  }))
);
const ReelPopupHost = lazy(() => import("@/components/reel-popup/ReelPopupHost"));
const CookieConsentBanner = lazy(() =>
  import("@/components/consent/CookieConsentBanner").then((module) => ({
    default: module.CookieConsentBanner,
  }))
);
const Analytics = lazy(() =>
  import("@vercel/analytics/react").then((module) => ({
    default: module.Analytics,
  }))
);
const CreditGateRoute = lazy(() => import('@/components/CreditGateRoute'));
const AppOverlays = lazy(() => import('@/components/AppOverlays'));

const Index = lazy(() => import("./pages/Index"));
const AppEntry = lazy(() => import('./pages/AppEntry'));
const ProductGuidePrototype = lazy(() => import('./pages/prototypes/ProductGuidePrototype'));
const FindCustomersPreview = lazy(() => import('./pages/prototypes/FindCustomersPreview'));
const WorkspaceRouteFrame = lazy(() => import('./components/WorkspaceRouteFrame'));
const About = lazy(() => import("./pages/About"));
const PricingPage = lazy(() => import("./pages/PricingPage"));
const ForFounders = lazy(() => import("./pages/ForFounders"));
const Enterprise = lazy(() => import("./pages/Enterprise"));
const EnterpriseOverview = lazy(() => import("./pages/EnterpriseOverview"));
const EnterpriseApplicantAcquisition = lazy(() => import("./pages/EnterpriseApplicantAcquisition"));
const CohortAnalyticaHome = lazy(() => import("./features/cohort-analytica/pages/CohortAnalyticaHome"));
const CohortAnalyticaDemo = lazy(() => import("./features/cohort-analytica/pages/CohortAnalyticaDemo"));
const ForInvestors = lazy(() => import("./pages/ForInvestors"));
const SubscriptionSuccess = lazy(() => import("./pages/SubscriptionSuccess"));
const PurchaseHistory = lazy(() => import("./pages/PurchaseHistory"));
const Contact = lazy(() => import("./pages/Contact"));
const Apply = lazy(() => import("./pages/Apply"));
const FAQPage = lazy(() => import("./pages/FAQPage"));
const Resources = lazy(() => import("./pages/Resources"));
const StartupPediaHub = lazy(() => import("./pages/StartupPediaHub"));
const StartupPediaTopic = lazy(() => import("./pages/StartupPediaTopic"));
const StartupPediaEntry = lazy(() => import("./pages/StartupPediaEntry"));
const StartupGuide = lazy(() => import("./pages/StartupGuide"));
const Software = lazy(() => import("./pages/Software"));
const CommunityPage = lazy(() => import("./pages/CommunityPage"));
const LaunchpadHome = lazy(() => import("./pages/launchpad/LaunchpadHome"));
const LaunchpadRooms = lazy(() => import("./pages/launchpad/LaunchpadRooms"));
const LaunchpadPostDetail = lazy(() => import("./pages/launchpad/LaunchpadPostDetail"));
const NotFound = lazy(() => import("./pages/NotFound"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const ResearchOptOut = lazy(() => import("./pages/ResearchOptOut"));
const DataPrivacy = lazy(() => import("./pages/DataPrivacy"));
const Terms = lazy(() => import("./pages/Terms"));
const CookieSettings = lazy(() => import("./pages/CookieSettings"));
const SharedBizMapOutputPage = lazy(() => import("./pages/SharedBizMapOutputPage"));
const Unsubscribe = lazy(() => import("./pages/Unsubscribe"));
const Signup = lazy(() => import("./pages/Signup"));
const BizMapJourneyHubPage = lazy(() => import("./pages/BizMapJourneyHubPage"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const StartOnboarding = lazy(() => import("./pages/StartOnboarding"));
const ProductStoryStart = lazy(() => import("./pages/ProductStoryStart"));
const AdminFirstCustomerSprintPage = lazy(() => import("./pages/AdminFirstCustomerSprintPage"));
const AdminCohortsPage = lazy(() => import("./pages/AdminCohortsPage"));
const AdminCohortDetailPage = lazy(() => import("./pages/AdminCohortsPage").then((module) => ({ default: module.AdminCohortDetailPage })));
const CohortJoinPage = lazy(() => import("./pages/CohortJoinPage"));
const CohortPilotSummaryPage = lazy(() => import("./pages/CohortPilotSummaryPage"));

const Login = lazy(() => import("./pages/Login"));
const Auth = lazy(() => import("./pages/Auth"));
const AuthCallback = lazy(() => import("./pages/AuthCallback"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const PromptLibrary = lazy(() => import("./pages/PromptLibrary"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const DashboardShell = lazy(() => import("./components/dashboard/DashboardShell"));
const SavedMentorsPage = lazy(() => import("./pages/SavedMentorsPage"));
const Accountability = lazy(() => import("./pages/Accountability"));
const Blog = lazy(() => import("./pages/Blog"));
const VCSearchPage = lazy(() => import("./pages/VCSearchPage"));
const EmailTemplatesPage = lazy(() => import("./pages/EmailTemplatesPage"));
const AcceleratorTermsPage = lazy(() => import("./pages/AcceleratorTermsPage"));
const AcceleratorHuntPage = lazy(() => import("./pages/AcceleratorHuntPage"));
const InsightaTestPage = lazy(() => import("./pages/InsightaTestPage"));
const Stories = lazy(() => import("./pages/Stories"));
const StoryArticle = lazy(() => import("./pages/StoryArticle"));
const StoryTagPage = lazy(() => import("./pages/StoryTagPage"));
const AdminStoryEditor = lazy(() => import("./pages/AdminStoryEditor"));
const AdminHeroImages = lazy(() => import("./pages/AdminHeroImages"));
const AdminAccountRequests = lazy(() => import("./pages/AdminAccountRequests"));
const AdminAdoption = lazy(() => import("./pages/AdminAdoption"));
const AdminTrust = lazy(() => import("./pages/AdminTrust"));
const StoriesRSS = lazy(() => import("./pages/StoriesRSS"));
const WaitlistPublicPage = lazy(() => import("./pages/WaitlistPublicPage"));
const AdminVCManagement = lazy(() => import("./pages/AdminVCManagement"));
const AdminAcceleratorManagement = lazy(() => import("./pages/AdminAcceleratorManagement"));

// The guided tour of the workspace for visitors without an account. Named
// PlatformTour everywhere in code so it is never read as Demo Studio, which is
// the founder tool for building product demos.
const PlatformTour = lazy(() => import("./pages/PlatformTour"));
const Profile = lazy(() => import("./pages/Profile"));
const Account = lazy(() => import("./pages/Account"));
const SecuritySettings = lazy(() => import("./pages/SecuritySettings"));
const DeleteAccountSettings = lazy(() => import("./pages/DeleteAccountSettings"));
const DashboardSettingsPage = lazy(() => import("./pages/DashboardSettingsPage"));
const SetupQuiz = lazy(() => import("./pages/SetupQuiz"));
const Messages = lazy(() => import("./pages/Messages"));
const RAGTest = lazy(() => import("./pages/RAGTest"));
const TestPhase1 = lazy(() => import("./pages/TestPhase1"));
const MentorProfilePage = lazy(() => import("./pages/community/MentorProfilePage"));
const ServiceMarketplaceHub = lazy(() => import("./pages/community/ServiceMarketplaceHub"));
const MarketplaceJoin = lazy(() => import("./pages/community/MarketplaceJoin"));
const ServiceProfilePage = lazy(() => import("./pages/community/ServiceProfilePage"));
const CofounderMarketplaceRoute = lazy(() => import("./pages/community/CofounderMarketplaceRoute"));
const CofounderListingEditorRoute = lazy(() => import("./pages/community/CofounderListingEditorRoute"));
const CofounderListingDetailPage = lazy(() => import("./pages/community/CofounderListingDetailPage"));
const AdminCofounderMarketplacePage = lazy(() => import("./pages/community/AdminCofounderMarketplacePage"));
const VCProfilePage = lazy(() => import("./components/vc/VCProfilePage"));
const AcceleratorProfilePage = lazy(() => import("./components/accelerator/AcceleratorProfilePage"));
const PitchDeckAnalyzerPage = lazy(() => import("./pages/PitchDeckAnalyzerPage"));
const MyBookings = lazy(() => import("./pages/community/MyBookings"));
const MentorBookings = lazy(() => import("./pages/account/MentorBookings"));
const MarketplaceEnquiries = lazy(() => import("./pages/account/MarketplaceEnquiries"));
const InvestorMatches = lazy(() => import("./pages/account/InvestorMatches"));
const AccountAnalytics = lazy(() => import("./pages/account/AccountAnalytics"));
const MentorBookingPage = lazy(() => import("./pages/community/MentorBookingPage"));
const MentorDiscoveryResponsePage = lazy(() => import("./pages/community/MentorDiscoveryResponsePage"));
const MentorDiscoveryAvailabilityPage = lazy(() => import("./pages/community/MentorDiscoveryAvailabilityPage"));
const DiscoveryCallAttendanceResponsePage = lazy(() => import("./pages/community/DiscoveryCallAttendanceResponsePage"));
const AdminMentorEditor = lazy(() => import("./pages/community/AdminMentorEditor"));
const AdminDiscoveryCallsPage = lazy(() => import("./pages/community/AdminDiscoveryCallsPage"));
const AdminServiceEditor = lazy(() => import("./pages/community/AdminServiceEditor"));
const PMFLabPage = lazy(() => import("./pages/PMFLabPage"));
const ICPBuilderPage = lazy(() => import("./pages/IcpBuilderPage"));
const IcpDraftPage = lazy(() => import("./pages/IcpDraftPage"));
const IcpPublicDraftPage = lazy(() => import("./pages/IcpPublicDraftPage"));
const IcpPublicScorePage = lazy(() => import("./pages/IcpPublicScorePage"));
const ValidateJourneyPage = lazy(() => import("./pages/ValidateJourneyPage"));
const ProjectSetupPage = lazy(() => import("./pages/ProjectSetupPage"));
const TechStackPage = lazy(() => import("./pages/TechStackPage"));
const AppBuilderPage = lazy(() => import("./pages/AppBuilderPage"));
const GTMStrategistPage = lazy(() => import("./pages/GTMStrategistPage"));
const FilesPage = lazy(() => import("./pages/FilesPage"));
const AiGoalsPage = lazy(() => import("./pages/AiGoalsPage"));
const CoreMetricsPage = lazy(() => import("./pages/CoreMetricsPage"));
const YourRoutinePage = lazy(() => import("./pages/YourRoutinePage"));
const TasksPage = lazy(() => import("./pages/TasksPage"));
const ValidateJourney = lazy(() => import("./pages/journeys/ValidateJourney"));
const WaitlistMakerPage = lazy(() => import("./pages/WaitlistMakerPage"));
const WaitlistTemplatesPage = lazy(() => import("./pages/WaitlistTemplatesPage"));
const DirectoriesPage = lazy(() => import("./pages/DirectoriesPage"));
const FindYourAngel = lazy(() => import("./pages/community/FindYourAngel"));
const AdminAngelEditor = lazy(() => import("./pages/community/AdminAngelEditor"));
const Podcast = lazy(() => import("./pages/Podcast"));
const ReferralProgram = lazy(() => import("./pages/ReferralProgram"));
const ReferralDashboardPage = lazy(() => import("./pages/ReferralDashboardPage"));
const DemoCalls = lazy(() => import("./pages/DemoCalls"));
const MVPBuilderBetaPage = lazy(() => import("./pages/MVPBuilderBetaPage"));
const BuildPage = lazy(() => import("./pages/BuildPage"));
const FounderIdPage = lazy(() => import("./pages/FounderIdPage"));
const CohortShowcasePage = lazy(() => import("./pages/CohortShowcasePage"));
const TractionEnginePage = lazy(() => import("./pages/TractionEnginePage"));
const InvestorUpdatesPage = lazy(() => import("./pages/InvestorUpdatesPage"));
const InvestorUpdateSharePage = lazy(() => import("./pages/InvestorUpdateSharePage"));
const ProjectsDashboard = lazy(() => import("./components/dashboard/ProjectsDashboard"));

// Demo Studio (interactive demo builder + public demo viewer)
const DemoStudioProjectsPage = lazy(() => import("./pages/demo-studio/ProjectsDashboardPage"));
const DemoStudioProjectOverviewPage = lazy(() => import("./pages/demo-studio/ProjectOverviewPage"));
const DemoStudioBriefPage = lazy(() => import("./pages/demo-studio/DemoBriefPage"));
const DemoStudioEditorPage = lazy(() => import("./pages/demo-studio/DemoEditorPage"));
const WorkingDemoEditPage = lazy(() => import("./pages/demo-studio/WorkingDemoEditPage"));
const DemandTestPage = lazy(() => import("./pages/demo-studio/DemandTestPage"));
const DemoStudioAnalyticsPage = lazy(() => import("./pages/demo-studio/DemoAnalyticsPage"));
const DemoStudioVslStudioPage = lazy(() => import("./pages/demo-studio/VslStudioPage"));
const DemoStudioLaunchComposerPage = lazy(() => import("./pages/demo-studio/LaunchComposerPage"));
const PublicDemoPage = lazy(() => import("./pages/demo-studio/PublicDemoPage"));
const EmbedDemoPage = lazy(() => import("./pages/demo-studio/EmbedDemoPage"));
const PublicLaunchPage = lazy(() => import("./pages/demo-studio/PublicLaunchPage"));
const LaunchGalleryPage = lazy(() => import("./pages/demo-studio/LaunchGalleryPage"));
const PMFSurveyPage = lazy(() => import("./pages/pmf/PMFSurveyPage"));
const PMFBookingPage = lazy(() => import("./pages/pmf/PMFBookingPage"));
const DemoStudioTryPage = lazy(() => import("./pages/demo-studio/WorkingDemoTryPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnMount: true,
      refetchOnReconnect: true,
      staleTime: 60 * 1000, // 1 minute
      gcTime: 10 * 60 * 1000, // 10 minutes
    },
  },
});

// Start the Newspaper/Podcast list download now, alongside the page code,
// rather than after it (see publicListPrefetch).
if (typeof window !== "undefined") prefetchPublicListForPath(window.location.pathname, queryClient);

const LegacyCommunityRedirect = () => {
  const location = useLocation();
  const pathname = location.pathname;
  const nextPath = pathname.startsWith("/community/co-founders")
    ? pathname.replace("/community/co-founders", "/co-founder")
    : pathname.startsWith("/community/angels")
      ? pathname.replace("/community/angels", "/investors")
      : pathname.replace("/community", "/mentorship");

  return <Navigate to={`${nextPath}${location.search}${location.hash}`} replace />;
};

// Rooms moved to /rooms. Earlier addresses map onto it:
// /launchpad/rooms/... → /rooms/..., /launchpad/posts/:id → /rooms/posts/:id,
// /launchpad/topics/:slug → /rooms/:slug.
const LegacyLaunchpadRedirect = () => {
  const location = useLocation();
  const next = location.pathname
    .replace(/^\/launchpad\/rooms(?=\/|$)/, '/rooms')
    .replace(/^\/launchpad\/posts\//, '/rooms/posts/')
    .replace(/^\/launchpad\/topics\//, '/rooms/');
  return <Navigate to={`${next}${location.search}${location.hash}`} replace />;
};

const LegacyFirstCustomerProofRedirect = () => {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  params.set('workspace', 'first-customer-proof');
  params.set('legacy', 'first-customer-sprint');
  return <Navigate to={`/go-to-market?${params.toString()}${location.hash}`} replace />;
};

function DemoStudioEntry() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? <DemoStudioProjectsPage /> : <DemoStudioTryPage />;
}

const PulseWidgetWrapper = () => {
  const location = useLocation();
  const { enabled, pending } = useWorkspaceRollout();
  const { user, loading } = useAuth();
  // The assistant bubble and its data (about 25KB of script plus its own reads)
  // wait until the page has loaded and gone idle, so they never compete with
  // the page the member opened.
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (idle || loading || !user) return;
    const start = () => setIdle(true);
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(start, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(start, 2000);
    return () => window.clearTimeout(timer);
  }, [idle, loading, user]);

  if (loading || !user || !idle) return null;
  if (!shouldShowPulseForPath(location.pathname)) return null;
  if (location.pathname.startsWith('/prototypes/') || (location.pathname === '/' && (enabled || pending))) return null;

  return <PulseWidget />;
};

const WorkspaceNavigationBridge = () => {
  const navigate = useNavigate();
  useLayoutEffect(() => bindWorkspaceNavigator(navigate), [navigate]);
  return null;
};

const InteractionTelemetryBridge = () => {
  useInteractionTelemetry();
  return null;
};

const EngagementSessionBridge = () => {
  useEngagementSession();
  return null;
};

const ReferralCaptureBridge = () => {
  const location = useLocation();
  useEffect(() => {
    captureReferralFromUrl();
  }, [location.search]);
  return null;
};

// The consent strip is CT's, not the founder's. It must never appear inside an embed
// pasted onto someone else's page.
const EmbedAwareCookieConsent = () => {
  const location = useLocation();
  if (isEmbedPath(location.pathname)) return null;
  return <CookieConsentBanner />;
};

// Signed-out visitors only. Unmounting on sign-in removes the card at once.
// `?reel=preview` shows it at once to anyone, for the team to look at. Nothing is counted.
const reelPreview = new URLSearchParams(window.location.search).get('reel') === 'preview';

const GuestReelPopup = () => {
  const { user, loading } = useAuth();
  if (reelPreview) return <ReelPopupHost preview />;
  if (loading || user) return null;
  return <ReelPopupHost />;
};

const DeferredGlobalFeatures = () => {
  const location = useLocation();
  const { enabled, pending } = useWorkspaceRollout();
  const { user, loading } = useAuth();
  // The embed renders inside a third-party page. Authenticated CT UI in a frame that
  // site controls is a clickjacking surface, so no global chrome runs there.
  const embedded = isEmbedPath(location.pathname);
  const params = new URLSearchParams(location.search);
  const hasActivationJourney = params.get("activation") === "1";
  const hasRetentionAttribution = params.has("retention_email_id");
  const showAuthenticatedFeatures = !loading && Boolean(user) && !embedded;

  if (embedded) return null;

  return (
    <>
      {hasActivationJourney && (
        <Suspense fallback={null}>
          <ActivationFocusShell />
        </Suspense>
      )}
      {showAuthenticatedFeatures && (
        <Suspense fallback={null}>
          {!(location.pathname === '/' && (enabled || pending)) && <ActivationResumeBanner />}
          <RoadmapRetentionTracking />
          {hasRetentionAttribution && <RetentionEmailAttribution />}
          {location.pathname === "/" && !enabled && !pending && <ProUpgradeBanner />}
        </Suspense>
      )}
    </>
  );
};

const ToolRouteWithCreditGate = CreditGateRoute;

function App() {
  const { hasUpdate, refreshApp } = useVersionCheck();
  const analyticsConsent = useAnalyticsConsent();

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          {/* Radix Tooltip needs a provider above every Tooltip. Pages were
              mounting their own, and the ones that forgot crashed the route:
              /investors took down the whole Guided Journey shell this way.
              One provider here is context only, renders no DOM, and nests
              harmlessly under the local providers that already exist. */}
          <TooltipProvider>
          <WorkspaceRolloutProvider>
                {/* Outside BrowserRouter, so no useLocation. Reading the address directly
                    is safe here because the embed is never client-navigated into. */}
                {hasUpdate && !isEmbedPath(window.location.pathname) && (
                  <VersionUpdateBanner onRefresh={refreshApp} />
                )}
                <MobileOptimization />
                <Suspense fallback={null}><AppOverlays /></Suspense>
                <BrowserRouter>
                  <Suspense fallback={<div style={{ minHeight: '100vh', background: '#1a1a2e' }} />}>
                    <ScrollToTop />
                    <WorkspaceNavigationBridge />
                    <InteractionTelemetryBridge />
                    <EngagementSessionBridge />
                    <ReferralCaptureBridge />
                    <RoutePerformanceTelemetry />
                    <DeferredGlobalFeatures />
                    <UpgradePromptProvider>
                        <Suspense fallback={null}>
                          <PulseWidgetWrapper />
                        </Suspense>
                        <WorkspaceRouteFrame>
                        <Routes>
                        <Route path="/app-entry" element={<AppEntry />} />
                        <Route path="/prototypes/founder-guide" element={<ProductGuidePrototype concept="founder-guide" />} />
                        <Route path="/prototypes/command-center" element={<ProductGuidePrototype concept="command-center" />} />
                        <Route path="/prototypes/guided-journey" element={<ProductGuidePrototype concept="guided-journey" />} />
                        <Route path="/prototypes/find-customers" element={<CreditGateRoute><FindCustomersPreview /></CreditGateRoute>} />
                        {/* On a project subdomain ({slug}.creatives-takeover.com) the
                            root is that founder's published launch page, not the CT
                            marketing site. api/published-site.ts serves the shell. */}
                        <Route path="/" element={isProjectSubdomain() ? <PublicLaunchPage /> : <Index />} />
                        <Route path="/about" element={<About />} />
                        <Route path="/pricing" element={<PricingPage />} />
                        <Route path="/for-founders" element={<ForFounders />} />
                        {/* Enterprise offer test (2026-12-12, src/config/enterpriseOffers.ts): overview plus one page per offer. */}
                        <Route path="/enterprise" element={<EnterpriseOverview />} />
                        <Route path="/enterprise/cohort-tracking" element={<Enterprise />} />
                        <Route path="/enterprise/applicant-acquisition" element={<EnterpriseApplicantAcquisition />} />
                        <Route path="/cohort-analytica" element={<AdminRoute><CohortAnalyticaHome /></AdminRoute>} />
                        <Route path="/cohort-analytica/demo" element={<AdminRoute><CohortAnalyticaDemo /></AdminRoute>} />
                        <Route path="/join/:code" element={<CohortJoinPage />} />
                        <Route path="/for-investors" element={<ForInvestors />} />
                        <Route path="/subscription-success" element={<SubscriptionSuccess />} />
                        <Route path="/purchase-history" element={<PurchaseHistory />} />
                        <Route path="/build" element={<BuildPage />} />
                        <Route path="/founder-id" element={<FounderIdPage />} />
                        <Route path="/cohort/:slug" element={<CohortShowcasePage />} />
                        <Route path="/contact" element={<Contact />} />
                        <Route path="/apply" element={<Apply />} />
                        <Route path="/faq" element={<FAQPage />} />
                        <Route path="/resources" element={<Resources />} />
                        {/* /answers and /answers/:slug 301 here from vercel.json. */}
                        <Route path="/startup-pedia" element={<StartupPediaHub />} />
                        <Route path="/startup-pedia/topics/:topic" element={<StartupPediaTopic />} />
                        <Route path="/startup-pedia/:slug" element={<StartupPediaEntry />} />
                        <Route path="/startup-guide" element={<StartupGuide />} />
                        {/* Legacy "Creative Subscription" page (unlimited design access, a money-back
                            guarantee the Terms do not offer); 301 to /pricing in vercel.json too. */}
                        <Route path="/services" element={<Navigate to="/pricing" replace />} />
                        <Route path="/software" element={<Software />} />
                        <Route path="/mentorship" element={<CommunityPage />} />
                        {/* Community: Rooms (/rooms) and Launches (/launchpad). The
                            progress feed, Posts, Topics and Profiles all folded into
                            Rooms; their old addresses (and links in notifications
                            already sent) redirect. */}
                        <Route path="/launchpad" element={<LaunchpadHome />} />
                        <Route path="/rooms" element={<LaunchpadRooms />} />
                        <Route path="/rooms/posts/:id" element={<LaunchpadPostDetail />} />
                        <Route path="/rooms/:slug" element={<LaunchpadRooms />} />
                        <Route path="/launchpad/rooms/*" element={<LegacyLaunchpadRedirect />} />
                        <Route path="/launchpad/posts/:id" element={<LegacyLaunchpadRedirect />} />
                        <Route path="/launchpad/topics/:slug" element={<LegacyLaunchpadRedirect />} />
                        <Route path="/launchpad/rooms" element={<Navigate to="/rooms" replace />} />
                        <Route path="/mentorship/progress" element={<Navigate to="/rooms" replace />} />
                        <Route path="/launchpad/posts" element={<Navigate to="/rooms" replace />} />
                        <Route path="/launchpad/topics" element={<Navigate to="/rooms" replace />} />
                        <Route path="/launchpad/profiles" element={<Navigate to="/rooms" replace />} />
                        <Route path="/mentorship/mentors/:id" element={<MentorProfilePage />} />
                        <Route path="/mentorship/book/:id" element={<MentorBookingPage />} />
                        <Route path="/mentorship/calls/respond" element={<MentorDiscoveryResponsePage />} />
                        <Route path="/mentorship/calls/availability" element={<MentorDiscoveryAvailabilityPage />} />
                        <Route path="/mentorship/calls/attendance" element={<DiscoveryCallAttendanceResponsePage />} />
                        <Route path="/first-customer-sprint" element={<LegacyFirstCustomerProofRedirect />} />
                        <Route path="/first-customer-sprint/apply" element={<LegacyFirstCustomerProofRedirect />} />
                        <Route path="/admin/first-customer-sprint" element={<AdminRoute><AdminFirstCustomerSprintPage /></AdminRoute>} />
                        <Route path="/admin/cohorts" element={<AdminRoute><AdminCohortsPage /></AdminRoute>} />
                        <Route path="/admin/cohorts/:cohortId" element={<AdminRoute><AdminCohortDetailPage /></AdminRoute>} />
                        {/* End-of-pilot summary for program staff and admins; cohort_dashboard_v1 checks access.
                            Top level on purpose: the /dashboard shell renders only its own tabs, not nested routes. */}
                        <Route path="/cohort-summary/:cohortId" element={<CohortPilotSummaryPage />} />
                        <Route path="/marketplace" element={<ToolRouteWithCreditGate><ServiceMarketplaceHub /></ToolRouteWithCreditGate>} />
                        <Route path="/marketplace/join" element={<MarketplaceJoin />} />
                        <Route path="/marketplace/admin/new" element={<AdminRoute><AdminServiceEditor /></AdminRoute>} />
                        <Route path="/marketplace/admin/edit/:id" element={<AdminRoute><AdminServiceEditor /></AdminRoute>} />
                        <Route path="/marketplace/:slug" element={<ToolRouteWithCreditGate><ServiceProfilePage /></ToolRouteWithCreditGate>} />
                        <Route path="/co-founder" element={<CofounderMarketplaceRoute />} />
                        <Route path="/co-founder/create" element={<ToolRouteWithCreditGate><CofounderListingEditorRoute /></ToolRouteWithCreditGate>} />
                        <Route path="/co-founder/edit/:postId" element={<ToolRouteWithCreditGate><CofounderListingEditorRoute /></ToolRouteWithCreditGate>} />
                        <Route path="/co-founder/listing/:listingId" element={<CofounderListingDetailPage />} />
                        <Route path="/admin/cofounder-marketplace" element={<AdminRoute><AdminCofounderMarketplacePage /></AdminRoute>} />
                        <Route path="/investors" element={<FindYourAngel />} />
                        <Route path="/investors/admin/new" element={<AdminRoute><AdminAngelEditor /></AdminRoute>} />
                        <Route path="/investors/admin/edit/:id" element={<AdminRoute><AdminAngelEditor /></AdminRoute>} />
                        {/* Category surfaces. Each page checks the caller's own
                            account type; the nav simply never offers them to
                            somebody they do not belong to. */}
                        <Route path="/mentor/bookings" element={<MentorBookings />} />
                        <Route path="/marketplace/enquiries" element={<MarketplaceEnquiries />} />
                        <Route path="/investors/matches" element={<InvestorMatches />} />
                        <Route path="/account/analytics" element={<AccountAnalytics />} />
                        <Route path="/mentorship/my-bookings" element={<MyBookings />} />
                        <Route path="/mentorship/admin/new" element={<AdminRoute><AdminMentorEditor /></AdminRoute>} />
                        <Route path="/mentorship/admin/edit/:id" element={<AdminRoute><AdminMentorEditor /></AdminRoute>} />
                        <Route path="/mentorship/admin/discovery-calls" element={<AdminRoute><AdminDiscoveryCallsPage /></AdminRoute>} />
                        <Route path="/mentorship/:slug" element={<MentorProfilePage />} />
                        <Route path="/community" element={<LegacyCommunityRedirect />} />
                        <Route path="/community/*" element={<LegacyCommunityRedirect />} />
                        <Route path="/podcast" element={<Podcast />} />
                        <Route path="/newspaper" element={<Stories />} />
                        <Route path="/newspaper/rss.xml" element={<StoriesRSS />} />
                        <Route path="/newspaper/tags/:tagSlug" element={<StoryTagPage />} />
                        <Route path="/newspaper/admin/new" element={<AdminRoute><AdminStoryEditor /></AdminRoute>} />
                        <Route path="/newspaper/admin/edit/:id" element={<AdminRoute><AdminStoryEditor /></AdminRoute>} />
                        <Route path="/newspaper/:slug" element={<StoryArticle />} />
                        <Route path="/stories" element={<Navigate to="/newspaper" replace />} />
                        <Route path="/stories/rss.xml" element={<Navigate to="/newspaper/rss.xml" replace />} />
                        <Route path="/stories/tags/:tagSlug" element={<StoryTagPage />} />
                        <Route path="/stories/admin/new" element={<Navigate to="/newspaper/admin/new" replace />} />
                        <Route path="/stories/admin/edit/:id" element={<AdminRoute><AdminStoryEditor /></AdminRoute>} />
                        <Route path="/stories/:slug" element={<StoryArticle />} />
                        <Route path="/admin/hero-images" element={<AdminRoute><AdminHeroImages /></AdminRoute>} />
                        <Route path="/admin/account-requests" element={<AdminRoute><AdminAccountRequests /></AdminRoute>} />
                        <Route path="/admin/adoption" element={<AdminRoute><AdminAdoption /></AdminRoute>} />
                        <Route path="/admin/trust" element={<AdminRoute><AdminTrust /></AdminRoute>} />
                        <Route path="/admin/vc-management" element={<AdminRoute><AdminVCManagement /></AdminRoute>} />
                        <Route path="/admin/accelerator-management" element={<AdminRoute><AdminAcceleratorManagement /></AdminRoute>} />
                        <Route path="/prompt-library" element={<ToolRouteWithCreditGate><PromptLibrary /></ToolRouteWithCreditGate>} />
                        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
                        <Route path="/research-opt-out" element={<ResearchOptOut />} />
                        <Route path="/data-privacy" element={<DataPrivacy />} />
                        <Route path="/terms" element={<Terms />} />
                        <Route path="/cookie-settings" element={<CookieSettings />} />
                        <Route path="/unsubscribe" element={<Unsubscribe />} />
                        <Route path="/bizmap-ai" element={<BizMapJourneyHubPage />} />
                        <Route path="/pmf-lab" element={<RouteErrorBoundary routeName="PMF Lab"><ToolRouteWithCreditGate><PMFLabPage /></ToolRouteWithCreditGate></RouteErrorBoundary>} />
                        <Route path="/bizmap-ai/pmf-lab" element={<Navigate to="/pmf-lab" replace />} />
                        <Route path="/tech-stack" element={<ToolRouteWithCreditGate><TechStackPage /></ToolRouteWithCreditGate>} />
                        <Route path="/bizmap-ai/tech-stack" element={<Navigate to="/tech-stack" replace />} />
                        <Route path="/icp-builder" element={<RouteErrorBoundary routeName="ICP Builder"><ToolRouteWithCreditGate><ICPBuilderPage /></ToolRouteWithCreditGate></RouteErrorBoundary>} />
                        <Route path="/icp/draft/:draftId" element={<IcpDraftPage />} />
                        <Route path="/icp/:draftId/public" element={<IcpPublicDraftPage />} />
                        {/* Guest-shareable score card. Deliberately short and
                            memorable: this is the link that gets pasted. */}
                        <Route path="/idea/:slug" element={<IcpPublicScorePage />} />
                        {/* PMF Lab and GTM Strategist share links. */}
                        <Route path="/share/:slug" element={<SharedBizMapOutputPage />} />
                        <Route path="/bizmap-ai/icp-builder" element={<Navigate to="/icp-builder" replace />} />
                        <Route path="/decision-sprint" element={<ToolRouteWithCreditGate><ValidateJourneyPage /></ToolRouteWithCreditGate>} />
                        <Route path="/project-setup" element={<RouteErrorBoundary routeName="Project setup"><ProjectSetupPage /></RouteErrorBoundary>} />
                        <Route path="/validate" element={<ToolRouteWithCreditGate><ValidateJourney /></ToolRouteWithCreditGate>} />
                        {/* Demo Studio = the new interactive demo builder (front door) */}
                        <Route path="/demo-studio" element={<RouteErrorBoundary routeName="Demo Studio"><DemoStudioEntry /></RouteErrorBoundary>} />
                        <Route path="/demo-studio/projects" element={<RouteErrorBoundary routeName="Demo Studio"><DemoStudioProjectsPage /></RouteErrorBoundary>} />
                        {/* Legacy waitlist builder, preserved until the Launch Page replaces it */}
                        <Route path="/demo-studio/classic" element={<ToolRouteWithCreditGate><WaitlistMakerPage /></ToolRouteWithCreditGate>} />
                        <Route path="/demo-studio/classic/templates" element={<WaitlistTemplatesPage />} />
                        <Route path="/demo-studio/templates" element={<Navigate to="/demo-studio/classic/templates" replace />} />
                        <Route path="/demo-studio/projects/:id" element={<RouteErrorBoundary routeName="Demo Studio Project"><DemoStudioProjectOverviewPage /></RouteErrorBoundary>} />
                        <Route path="/demo-studio/projects/:id/brief" element={<RouteErrorBoundary routeName="Demo Brief"><DemoStudioBriefPage /></RouteErrorBoundary>} />
                        <Route path="/demo-studio/projects/:projectId/demos/:demoId/edit" element={<RouteErrorBoundary routeName="Demo Editor"><ToolRouteWithCreditGate><DemoStudioEditorPage /></ToolRouteWithCreditGate></RouteErrorBoundary>} />
                        <Route path="/demo-studio/projects/:projectId/demos/:demoId/build" element={<RouteErrorBoundary routeName="Demo"><ToolRouteWithCreditGate><WorkingDemoEditPage /></ToolRouteWithCreditGate></RouteErrorBoundary>} />
                        <Route path="/demo-studio/projects/:projectId/demos/:demoId/test" element={<RouteErrorBoundary routeName="Demand test"><ToolRouteWithCreditGate><DemandTestPage /></ToolRouteWithCreditGate></RouteErrorBoundary>} />
                        <Route path="/demo-studio/projects/:projectId/demos/:demoId/analytics" element={<RouteErrorBoundary routeName="Demo Analytics"><DemoStudioAnalyticsPage /></RouteErrorBoundary>} />
                        <Route path="/demo-studio/projects/:id/vsl" element={<RouteErrorBoundary routeName="VSL Studio"><DemoStudioVslStudioPage /></RouteErrorBoundary>} />
                        <Route path="/demo-studio/projects/:id/launch" element={<RouteErrorBoundary routeName="Launch Composer"><DemoStudioLaunchComposerPage /></RouteErrorBoundary>} />
                        {/* Public no-auth lead magnet: produce a demo before signup */}
                        <Route path="/demo-studio/try" element={<DemoStudioTryPage />} />
                        {/* Defensive: catch the hyphenated form some external links may use */}
                        <Route path="/demo-studio-try" element={<Navigate to="/demo-studio/try" replace />} />
                        <Route path="/p/:slug" element={<PublicLaunchPage />} />
                        <Route path="/launches" element={<LaunchGalleryPage />} />
                        <Route path="/demo/:publicId" element={<PublicDemoPage />} />
                        <Route path="/embed/demo/:publicId" element={<EmbedDemoPage />} />
                        <Route path="/waitlist" element={<Navigate to="/demo-studio/classic" replace />} />
                        <Route path="/waitlist/templates" element={<Navigate to="/demo-studio/classic/templates" replace />} />
                        <Route path="/waitlist-maker" element={<Navigate to="/demo-studio/classic" replace />} />
                        <Route path="/w/:slug" element={<WaitlistPublicPage />} />
                        <Route path="/pmf-survey/:slug" element={<PMFSurveyPage />} />
                        <Route path="/talk/:token" element={<PMFBookingPage />} />
                        <Route path="/directories" element={<DirectoriesPage />} />
                        <Route path="/mvp-builder" element={<ToolRouteWithCreditGate><AppBuilderPage /></ToolRouteWithCreditGate>} />
                        <Route path="/mvp-scope" element={<MVPBuilderBetaPage />} />
                        <Route path="/go-to-market" element={<RouteErrorBoundary routeName="GTM Strategist"><ToolRouteWithCreditGate><GTMStrategistPage /></ToolRouteWithCreditGate></RouteErrorBoundary>} />
                        <Route path="/gtm-strategist" element={<Navigate to="/go-to-market" replace />} />
                        <Route path="/client-acquisition" element={<Navigate to="/go-to-market" replace />} />

                        <Route path="/auth" element={<Auth />} />
                        <Route path="/login" element={<Login />} />
                <Route path="/sign-up" element={<Signup />} />
                <Route path="/signup" element={<Signup />} />
                        <Route path="/forgot-password" element={<ForgotPassword />} />
                        <Route path="/reset-password" element={<ResetPassword />} />
                        <Route path="/onboarding" element={<Onboarding />} />
                        {/* The homepage box's quiz for signed-out visitors: answers first, account last. */}
                        <Route path="/start" element={<StartOnboarding />} />
                        <Route path="/start/product" element={<RouteErrorBoundary routeName="Demo story"><ProductStoryStart /></RouteErrorBoundary>} />
                        <Route
                          path="/dashboard"
                          element={
                            <RouteErrorBoundary routeName="Dashboard">
                              <DashboardShell />
                            </RouteErrorBoundary>
                          }
                        >
                          <Route index element={<Dashboard />} />
                          <Route path="files" element={<FilesPage />} />
                          <Route path="tasks" element={<TasksPage />} />
                          <Route path="routine" element={<YourRoutinePage />} />
                          <Route path="weekly-mission" element={<Navigate to="/dashboard/routine" replace />} />
                          <Route path="referral" element={<ReferralDashboardPage />} />
                          <Route path="settings" element={<DashboardSettingsPage />} />
                          <Route path="focus-funnel" element={<Navigate to="/dashboard/tasks" replace />} />
                        </Route>
                        <Route path="/projects-dashboard" element={<ProjectsDashboard />} />
                        <Route path="/referral-program" element={<ReferralProgram />} />
                        <Route path="/accountability" element={<Accountability />} />
                        <Route path="/saved-mentors" element={<SavedMentorsPage />} />
                        <Route path="/account" element={<Account />} />
                        <Route path="/settings/security" element={<SecuritySettings />} />
                        <Route path="/settings/delete-account" element={<DeleteAccountSettings />} />
                        <Route path="/setup-quiz" element={<SetupQuiz />} />
                        <Route path="/files" element={<Navigate to="/dashboard/files" replace />} />
                        <Route path="/focus-funnel" element={<Navigate to="/dashboard/tasks" replace />} />
                        <Route path="/ai-goals" element={<AiGoalsPage />} />
                        <Route path="/core-metrics" element={<CoreMetricsPage />} />
                        <Route path="/routine" element={<Navigate to="/dashboard/routine" replace />} />
                        <Route path="/weekly-mission" element={<Navigate to="/dashboard/routine" replace />} />
                        <Route path="/tasks" element={<Navigate to="/dashboard/tasks" replace />} />
                        <Route path="/insighta" element={<Blog />} />
                        <Route path="/vc-search" element={<VCSearchPage />} />
                        <Route path="/email-templates" element={<EmailTemplatesPage />} />
                        <Route path="/accelerator-hunt" element={<AcceleratorHuntPage />} />
                        <Route path="/accelerator-terms" element={<AcceleratorTermsPage />} />
                        <Route path="/insighta/vc-search" element={<Navigate to="/vc-search" replace />} />
                        <Route path="/insighta/email-templates" element={<Navigate to="/email-templates" replace />} />
                        <Route path="/insighta/accelerator-hunt" element={<Navigate to="/accelerator-hunt" replace />} />
                        <Route
                          path="/traction-engine"
                          element={
                            <RouteErrorBoundary routeName="TractionEngine">
                              <ToolRouteWithCreditGate>
                                <TractionEnginePage />
                              </ToolRouteWithCreditGate>
                            </RouteErrorBoundary>
                          }
                        />
                        <Route path="/insighta/traction-engine" element={<Navigate to="/traction-engine" replace />} />
                        <Route path="/investor-updates" element={<RouteErrorBoundary routeName="Investor Updates"><InvestorUpdatesPage /></RouteErrorBoundary>} />
                        <Route path="/investor-updates/share/:token" element={<RouteErrorBoundary routeName="Private investor update"><InvestorUpdateSharePage /></RouteErrorBoundary>} />
                        <Route path="/pitch-deck-analyzer" element={<ToolRouteWithCreditGate><PitchDeckAnalyzerPage /></ToolRouteWithCreditGate>} />
                        <Route path="/insighta-test" element={<ToolRouteWithCreditGate><InsightaTestPage /></ToolRouteWithCreditGate>} />
                        <Route path="/insighta/pitch-deck-analyzer" element={<Navigate to="/pitch-deck-analyzer" replace />} />
                        <Route path="/insighta/test" element={<Navigate to="/insighta-test" replace />} />
                        <Route path="/insighta/vc/:slug" element={<VCProfilePage />} />
                        <Route path="/insighta/accelerator/:slug" element={<AcceleratorProfilePage />} />
                        <Route path="/demo" element={<RouteErrorBoundary routeName="Platform Tour"><PlatformTour /></RouteErrorBoundary>} />
                        <Route path="/demo-calls" element={<ToolRouteWithCreditGate><DemoCalls /></ToolRouteWithCreditGate>} />
                        <Route path="/messages/:username" element={<Messages />} />
                        <Route path="/messages" element={<Messages />} />
                        <Route path="/profile/:username" element={<Profile />} />
                        <Route path="/auth/callback" element={<AuthCallback />} />
                        <Route path="/rag-test" element={<AdminRoute><RAGTest /></AdminRoute>} />
                        <Route path="/test-phase1" element={<AdminRoute><TestPhase1 /></AdminRoute>} />
                        {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                        <Route path="*" element={<NotFound />} />
                        </Routes>
                        </WorkspaceRouteFrame>
                        <Suspense fallback={null}>
                          <EmbedAwareCookieConsent />
                          <GuestReelPopup />
                        </Suspense>
                    </UpgradePromptProvider>
                  </Suspense>
                </BrowserRouter>
          </WorkspaceRolloutProvider>
          </TooltipProvider>
        </AuthProvider>
      </QueryClientProvider>
      {analyticsConsent === 'granted' && (
        <Suspense fallback={null}>
          <Analytics />
        </Suspense>
      )}
    </ErrorBoundary>
  );
};

export default App;

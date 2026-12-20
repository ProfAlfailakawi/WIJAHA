import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth-client';
import { AiConsentProvider } from './lib/ai-consent';
import { isNativeApp } from './lib/native-auth';
import { NativeDataPublisher } from './native/NativeDataPublisher';
import { I18nProvider, useI18n } from './lib/i18n';
import { pageTitleFor } from './shared/page-titles';
import { HomePage } from './pages/HomePage';

/* Only the home page ships in the first bundle; every other route loads on demand. */
const EventPage = lazy(() => import('./pages/tools/EventPage').then((m) => ({ default: m.EventPage })));
const ExplorePage = lazy(() => import('./pages/ExplorePage').then((m) => ({ default: m.ExplorePage })));
const ReviewPage = lazy(() => import('./pages/tools/ReviewPage').then((m) => ({ default: m.ReviewPage })));
const ShowcasePage = lazy(() => import('./pages/tools/ShowcasePage').then((m) => ({ default: m.ShowcasePage })));
const PosturePage = lazy(() => import('./pages/tools/PosturePage').then((m) => ({ default: m.PosturePage })));
const ToolsHubPage = lazy(() => import('./pages/tools/ToolsHubPage').then((m) => ({ default: m.ToolsHubPage })));
const LivePage = lazy(() => import('./pages/tools/LivePage').then((m) => ({ default: m.LivePage })));
const VoicePage = lazy(() => import('./pages/tools/VoicePage').then((m) => ({ default: m.VoicePage })));
const PhotoCheckPage = lazy(() => import('./pages/tools/PhotoCheckPage').then((m) => ({ default: m.PhotoCheckPage })));
const OrgProtocolPage = lazy(() => import('./pages/tools/OrgProtocolPage').then((m) => ({ default: m.OrgProtocolPage })));
const LearnPage = lazy(() => import('./pages/tools/LearnPage').then((m) => ({ default: m.LearnPage })));
const VerifyPage = lazy(() => import('./pages/tools/VerifyPage').then((m) => ({ default: m.VerifyPage })));
const TentPage = lazy(() => import('./pages/tools/TentPage').then((m) => ({ default: m.TentPage })));
const GuestbookPage = lazy(() => import('./pages/GuestbookPage').then((m) => ({ default: m.GuestbookPage })));
const VisualsPage = lazy(() => import('./pages/VisualsPage').then((m) => ({ default: m.VisualsPage })));
const SeatingStudioPage = lazy(() => import('./pages/SeatingStudioPage').then((m) => ({ default: m.SeatingStudioPage })));
const OccasionsPage = lazy(() => import('./pages/OccasionsPage').then((m) => ({ default: m.OccasionsPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const CheckPlanPage = lazy(() => import('./pages/CheckPlanPage').then((m) => ({ default: m.CheckPlanPage })));
const ExpertDetailPage = lazy(() => import('./pages/ExpertsPage').then((m) => ({ default: m.ExpertDetailPage })));
const ExpertsListPage = lazy(() => import('./pages/ExpertsPage').then((m) => ({ default: m.ExpertsListPage })));
const ServiceRequestPage = lazy(() => import('./pages/ExpertsPage').then((m) => ({ default: m.ServiceRequestPage })));
const NativeAuthPage = lazy(() => import('./pages/NativeAuthPage').then((m) => ({ default: m.NativeAuthPage })));
const DeleteAccountPage = lazy(() => import('./pages/DeleteAccountPage').then((m) => ({ default: m.DeleteAccountPage })));
const PracticeListPage = lazy(() => import('./pages/PracticePage').then((m) => ({ default: m.PracticeListPage })));
const SimulationReportPage = lazy(() => import('./pages/PracticePage').then((m) => ({ default: m.SimulationReportPage })));
const SimulationRunnerPage = lazy(() => import('./pages/PracticePage').then((m) => ({ default: m.SimulationRunnerPage })));
const AccountPage = lazy(() => import('./pages/PricingAndAccountPages').then((m) => ({ default: m.AccountPage })));
const InviteAcceptPage = lazy(() => import('./pages/PricingAndAccountPages').then((m) => ({ default: m.InviteAcceptPage })));
const OrgPage = lazy(() => import('./pages/PricingAndAccountPages').then((m) => ({ default: m.OrgPage })));
const PricingPage = lazy(() => import('./pages/PricingAndAccountPages').then((m) => ({ default: m.PricingPage })));
const ProjectsListPage = lazy(() => import('./pages/ProjectsPage').then((m) => ({ default: m.ProjectsListPage })));
const ProjectWorkspacePage = lazy(() => import('./pages/ProjectsPage').then((m) => ({ default: m.ProjectWorkspacePage })));
const SharedProjectPage = lazy(() => import('./pages/ProjectsPage').then((m) => ({ default: m.SharedProjectPage })));
const ResultPage = lazy(() => import('./pages/ResultPage').then((m) => ({ default: m.ResultPage })));
const AboutPage = lazy(() => import('./pages/StaticTrustPages').then((m) => ({ default: m.AboutPage })));
const DevComponentsPage = lazy(() => import('./pages/ReferencePage').then((m) => ({ default: m.ReferencePage })));
const LegalPage = lazy(() => import('./pages/StaticTrustPages').then((m) => ({ default: m.LegalPage })));
const MethodologyPage = lazy(() => import('./pages/StaticTrustPages').then((m) => ({ default: m.MethodologyPage })));
const NotFoundPage = lazy(() => import('./pages/StaticTrustPages').then((m) => ({ default: m.NotFoundPage })));

/**
 * The internal components page is for the team only (phase 6-b). In development it is open;
 * on the live site it shows only when the admin endpoint accepts the signed-in user.
 */
function AdminOnly({ children }: { children: React.ReactNode }) {
  const { getBearerHeaders } = useAuth();
  const [ok, setOk] = useState<boolean | null>(import.meta.env.DEV ? true : null);
  useEffect(() => {
    if (ok !== null) return;
    let alive = true;
    void fetch('/api/admin/overview', { credentials: 'include', headers: getBearerHeaders() })
      .then(async (r) => {
        if (r.ok) return true;
        const body = (await r.json().catch(() => ({}))) as { error?: { code?: string } };
        return body?.error?.code === 'MFA_REQUIRED';
      })
      .catch(() => false)
      .then((v) => { if (alive) setOk(v); });
    return () => { alive = false; };
  }, [ok, getBearerHeaders]);
  if (ok === null) return null;
  return ok ? <>{children}</> : <NotFoundPage />;
}

function RouteFallback() {
  return <div className="min-h-[60vh] flex items-center justify-center" role="status" aria-label="…"><span className="w-8 h-8 rounded-full border-2 border-[var(--line)] border-t-[var(--gold)] animate-spin" /></div>;
}

/** The app opens on search; its feature spaces are reachable from the separate Explore page. */
function NativeFeatureBoundary({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const searchRoute = pathname === '/' || /^\/r\/[^/]+\/?$/.test(pathname);
  const legalRoute = /^\/legal\/(?:terms|privacy|disclaimer|delete-account)\/?$/.test(pathname);
  const nativeAuthRoute = pathname === '/auth/native';
  const featureRoute = /^\/(?:explore|projects|share|visuals|seating|occasions|tools|showcase|posture|tent|event|review|live|voice|photo-check|org-protocol|learn|verify|practice|check|experts|request|pricing|account|org|invite|about|methodology)(?:\/|$)/.test(pathname);
  if (isNativeApp() && !searchRoute && !featureRoute && !legalRoute && !nativeAuthRoute) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}


/**
 * Supports optional /ar/* and /en/* locale prefixes cleanly while keeping canonical paths crisp
 */
function LocalePrefixRedirect() {
  const location = useLocation();
  const { setLocale } = useI18n();
  const seg = location.pathname.split('/')[1];

  useEffect(() => {
    if (seg === 'ar' || seg === 'en') {
      setLocale(seg);
    }
  }, [seg, setLocale]);

  if (seg === 'ar' || seg === 'en') {
    const rest = location.pathname.replace(/^\/(ar|en)/, '') || '/';
    return <Navigate to={`${rest}${location.search}`} replace />;
  }
  return <NotFoundPage />;
}

/** Keeps the browser title in step with the page (the server already sends the right one on a first load). */
function DocumentTitle() {
  const { pathname } = useLocation();
  const { locale } = useI18n();
  useEffect(() => {
    // Pages that name themselves (the place card) set their own title after this runs.
    document.title = pageTitleFor(pathname, locale === 'en' ? 'en' : 'ar');
  }, [pathname, locale]);
  return null;
}

export default function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <BrowserRouter>
          <AiConsentProvider>
          <DocumentTitle />
          <NativeDataPublisher />
          <NativeFeatureBoundary>
          <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/explore" element={<ExplorePage />} />
            <Route path="/r/:resultId" element={<ResultPage />} />

            <Route path="/projects" element={<ProjectsListPage />} />
            <Route path="/projects/:id" element={<ProjectWorkspacePage />} />
            <Route path="/projects/:id/book" element={<GuestbookPage />} />
            <Route path="/share/:token" element={<SharedProjectPage />} />

            <Route path="/visuals" element={<VisualsPage />} />
            <Route path="/seating" element={<SeatingStudioPage />} />
            <Route path="/occasions" element={<OccasionsPage />} />
            <Route path="/tools" element={<ToolsHubPage />} />
            <Route path="/showcase" element={<ShowcasePage />} />
            <Route path="/posture" element={<PosturePage />} />
            <Route path="/tent" element={<TentPage />} />
            <Route path="/event" element={<EventPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/live" element={<LivePage />} />
            <Route path="/voice" element={<VoicePage />} />
            <Route path="/photo-check" element={<PhotoCheckPage />} />
            <Route path="/org-protocol" element={<OrgProtocolPage />} />
            <Route path="/learn" element={<LearnPage />} />
            <Route path="/verify" element={<VerifyPage />} />
            <Route path="/verify/:code" element={<VerifyPage />} />
            <Route path="/practice" element={<PracticeListPage />} />
            <Route path="/practice/:scenarioId" element={<SimulationRunnerPage />} />
            <Route path="/practice/report/:runId" element={<SimulationReportPage />} />

            <Route path="/check" element={<CheckPlanPage />} />

            <Route path="/experts" element={<ExpertsListPage />} />
            <Route path="/experts/:slug" element={<ExpertDetailPage />} />
            <Route path="/request/:serviceId" element={<ServiceRequestPage />} />

            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/org" element={<OrgPage />} />
            <Route path="/invite/:token" element={<InviteAcceptPage />} />

            <Route path="/auth/native" element={<NativeAuthPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/methodology" element={<MethodologyPage />} />
            <Route path="/legal/terms" element={<LegalPage kind="terms" />} />
            <Route path="/legal/privacy" element={<LegalPage kind="privacy" />} />
            <Route path="/legal/disclaimer" element={<LegalPage kind="disclaimer" />} />
            <Route path="/legal/delete-account" element={<DeleteAccountPage />} />
            <Route path="/dev/components" element={<AdminOnly><DevComponentsPage /></AdminOnly>} />

            <Route path="/admin/*" element={<AdminPage />} />

            <Route path="/ar/*" element={<LocalePrefixRedirect />} />
            <Route path="/en/*" element={<LocalePrefixRedirect />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          </Suspense>
          </NativeFeatureBoundary>
          </AiConsentProvider>
        </BrowserRouter>
      </AuthProvider>
    </I18nProvider>
  );
}

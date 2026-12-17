import { Helmet } from "react-helmet-async";
import { useLocation } from "react-router-dom";

const EXACT_NOINDEX_ROUTES = new Set([
  "/login",
  "/signup",
  "/apply",
  "/forgot-password",
  "/reset-password",
  "/onboarding",
  "/start",
  "/dashboard",
  "/account",
  "/setup-quiz",
  "/focus-funnel",
  "/core-metrics",
  "/weekly-mission",
  "/tasks",
  "/subscription-success",
  "/rag-test",
  "/test-phase1",
  // Utility pages linked from the legal pages: controls and forms, not content.
  // The Privacy Policy covers what they say (agreed 2026-12-17).
  "/cookie-settings",
  "/research-opt-out",
  "/unsubscribe",
]);

const NOINDEX_PREFIXES = [
  "/admin",
  "/first-customer-sprint",
  "/auth",
  "/messages",
  "/mentorship/book/",
  "/mentorship/my-bookings",
  "/mentorship/calls/respond",
  "/mentorship/calls/availability",
  "/mentorship/admin",
  "/co-founder/create",
  "/co-founder/edit/",
  "/investors/admin/",
  "/newspaper/admin",
  "/stories/admin",
  "/w/",
];

export default function RouteRobots() {
  const location = useLocation();
  const pathname = location.pathname;

  const shouldNoindex =
    EXACT_NOINDEX_ROUTES.has(pathname) ||
    NOINDEX_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (!shouldNoindex) {
    return null;
  }

  return (
    <Helmet>
      <meta name="robots" content="noindex,nofollow" />
    </Helmet>
  );
}

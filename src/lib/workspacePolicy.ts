// The workspace frame (sidebar + top bar) is the only signed-in navigation.
// Every route inherits it by default, so a new route needs no configuration;
// the routes below are the deliberate exceptions, each with its own layout.
// The old signed-in top navbar was removed on 2026-12-03; there is no
// legacy layout to fall back to.
export const WORKSPACE_HOME_CONCEPT = 'guided-journey' as const;
export const APP_ENTRY_PATH = '/app-entry';

/** Signing in, onboarding and email-link flows: full-screen forms with no navigation. */
const FLOW_ROUTES = ['/auth', '/auth/callback', '/login', '/signup', '/sign-up', '/forgot-password', '/reset-password',
  '/apply', '/unsubscribe', '/app-entry', '/onboarding', '/start', '/start/product', '/setup-quiz'];
/** Pages that exist to be seen by people outside the platform, or that bring their own shell. */
const OWN_LAYOUT_ROUTES = ['/demo', '/newspaper/rss.xml', '/stories/rss.xml',
  '/prototypes/founder-guide', '/prototypes/command-center', '/prototypes/guided-journey'];
/** Published outputs: launch pages, waitlists, public demos, surveys, shared drafts and scores. */
const PUBLIC_OUTPUT_PREFIXES = ['/p/', '/w/', '/demo/', '/pmf-survey/', '/talk/', '/idea/', '/share/', '/icp/draft/'];
/** Any public, embed or share segment marks a page made for outside viewers. */
const PUBLIC_OUTPUT_SEGMENT = /(^|\/)(public|embed|share)(\/|$)/;

export const WORKSPACE_EXCLUDED_ROUTES = [...FLOW_ROUTES, ...OWN_LAYOUT_ROUTES] as const;
export const WORKSPACE_EXCLUDED_PREFIXES = PUBLIC_OUTPUT_PREFIXES;

export function isWorkspaceRoute(path: string) {
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path;
  if ((WORKSPACE_EXCLUDED_ROUTES as readonly string[]).includes(clean)) return false;
  if (PUBLIC_OUTPUT_PREFIXES.some(prefix => clean.startsWith(prefix))) return false;
  return !PUBLIC_OUTPUT_SEGMENT.test(clean);
}
/** Tools that fill the screen with their own header, so the workspace top bar is hidden. Only MVP Builder. */
export function isFullScreenToolPath(path: string) {
  return path === '/mvp-builder' || path.startsWith('/mvp-builder/');
}
export function workspaceEligible(userId: string | undefined, authLoading: boolean, configured: boolean) {
  return configured && !authLoading && Boolean(userId);
}
export function defaultWorkspaceDestination(enabled: boolean) { return enabled ? '/' : '/dashboard'; }

export type PlatformUpdate = { id: string; section: string; title: string; detail: string; route: string; createdAt: string };
export const PLATFORM_UPDATE_TYPES = ['platform_update', 'mentor_banner_created', 'newspaper_article_published', 'podcast_episode_published', 'angel_banner_created', 'cofounder_post_created'];
export function platformUpdates(rows: Array<{ id: string; notification_type: string; created_at: string; metadata: unknown }>): PlatformUpdate[] {
  return rows.flatMap(row => {
    const data = row.metadata && typeof row.metadata === 'object' ? row.metadata as Record<string, unknown> : {};
    const route = typeof data.route === 'string' ? data.route : '';
    if (!route.startsWith('/') || route.startsWith('//') || route.includes('\\')) return [];
    const path = route.split(/[?#]/)[0];
    const sections: Record<string, string> = { '/newspaper': 'Newspaper', '/mentorship': 'Mentorship', '/marketplace': 'Marketplace', '/podcast': 'Podcast', '/investors': 'Investors', '/co-founder': 'Co-founder', '/go-to-market': 'GTM Strategist', '/icp-builder': 'ICP Builder', '/demo-studio': 'Demo Studio', '/pmf-lab': 'PMF Lab', '/mvp-builder': 'MVP Builder', '/traction-engine': 'Traction Engine', '/vc-search': 'VC Search', '/accelerator-hunt': 'Accelerator Hunt', '/startup-pedia': 'Startup Pedia', '/rooms': 'Community', '/launchpad': 'Community' };
    const section = Object.entries(sections).find(([root]) => path === root || path.startsWith(root + '/'))?.[1];
    if (!section || !PLATFORM_UPDATE_TYPES.includes(row.notification_type)) return [];
    const title = typeof data.title === 'string' && data.title.trim() ? data.title :
      row.notification_type === 'mentor_banner_created' ? `New mentor${typeof data.mentor_name === 'string' ? `: ${data.mentor_name}` : ' joined'}` :
      row.notification_type === 'angel_banner_created' ? 'New investor joined' :
      row.notification_type === 'cofounder_post_created' ? 'New co-founder listing' : '';
    if (!title) return [];
    return [{ id: row.id, section, title, detail: typeof data.message === 'string' ? data.message : '', route, createdAt: row.created_at }];
  }).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).filter((row, i, all) => all.findIndex(other => other.id === row.id) === i).slice(0, 3);
}


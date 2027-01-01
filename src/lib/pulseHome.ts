import { FOUNDER_TOOL_CATALOG } from '../config/founderToolCatalog.ts';
import type { DashboardAction, DashboardSnapshot } from '../types/dashboardSnapshot.ts';
import { PULSE_UUID } from './pulseScope.ts';
import type { PulseRetrievalReference, PulseSourceReference } from './pulseSources.ts';
import type { CommitmentCheck, MemorySuggestion } from './pulseMemory.ts';
import type { TaskSuggestion } from './pulseActions.ts';
import type { PulseNextAction } from './pulseNextAction.ts';
import type { PulseProgress } from './pulseProgress.ts';
import { homeToolActions } from './pulseHomeRecommendations.ts';
import { PEDIA_SLUGS } from '../data/startupPedia/slugs.ts';
import { LAUNCH_DIRECTORIES } from '../data/launchDirectories.ts';

export type PulseHomeConcept = 'founder-guide' | 'command-center' | 'guided-journey';
export interface PulseHomeAction {
  kind: 'tool' | 'mentor' | 'investor' | 'browse' | 'article' | 'podcast' | 'service' | 'pedia' | 'cofounder' | 'vc' | 'accelerator' | 'directory' | 'community';
  id: string;
  title: string;
  reason: string;
  route: string;
  image?: string;
  slug?: string;
  /** Investor cards: opening the profile needs the Pro plan for this account. */
  locked?: boolean;
  /** Verified, display-only reasons derived from stored fields. */
  badges?: string[];
  /** Mentor fit band: exact structured fit, partial fit, or legacy text fallback. */
  confidence?: 'A' | 'B' | 'C';
}
export interface PulseHomeMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  /** What Pulse is doing before the first words arrive ("Reading your project…"). */
  status?: string;
  /** The same, with its phase and detail line, for the thinking indicator. */
  progress?: PulseProgress;
  actions?: PulseHomeAction[];
  sources?: PulseSourceReference[];
  retrievedSources?: PulseRetrievalReference[];
  /** Things Pulse offers to remember from this turn; the founder decides. */
  memorySuggestions?: MemorySuggestion[];
  /** A saved commitment this answer asked about. */
  commitmentCheck?: CommitmentCheck | null;
  /** Next actions Pulse proposed; the founder adds them to the task list with one tap. */
  taskSuggestions?: TaskSuggestion[];
  /** The one next action, with its success check, shown as a card under the answer. */
  nextAction?: PulseNextAction | null;
}
export interface PulseHomePriority { id: string; title: string; route: string }

// Models supply identifiers, never executable URLs. Only these destinations
// and canonical mentor slugs can be rendered as actions.
export function validateHomeActions(value: unknown): PulseHomeAction[] {
  if (!Array.isArray(value)) return [];
  // Three primary results plus one optional browse/more action.
  return value.slice(0, 4).flatMap<PulseHomeAction>((item) => {
    if (!item || typeof item !== 'object') return [];
    const action = item as PulseHomeAction;
    if (typeof action.id !== 'string' || typeof action.title !== 'string' || typeof action.reason !== 'string') return [];
    if (action.kind === 'tool') {
      // The lookup the server built the card with: tools, workspace pages, the
      // Builder path's first step and the import routes. Until 2026-12-21 only the
      // first two were known here, so the CSV import card never reached the screen.
      const resolved = homeToolActions([action.id])[0];
      return resolved ? [{ ...action, title: resolved.title, route: resolved.route, badges: undefined }] : [];
    }
    if (action.kind === 'browse') {
      const routes: Record<string, string> = { mentorship: '/mentorship', investors: '/investors', newspaper: '/newspaper', podcast: '/podcast', marketplace: '/marketplace', tasks: '/dashboard/tasks', bookings: '/mentor/bookings', enquiries: '/marketplace/enquiries', matches: '/investors/matches', pricing: '/pricing', contact: '/contact' };
      if (!Object.prototype.hasOwnProperty.call(routes, action.id)) return [];
      let route = routes[action.id];
      if (action.id === 'mentorship' && typeof action.route === 'string' && action.route.startsWith('/mentorship?')) {
        const input = new URLSearchParams(action.route.slice(action.route.indexOf('?') + 1));
        const output = new URLSearchParams();
        const allowed = new Set(['mentorSource', 'mentorTrack', 'expertise', 'industries', 'languages', 'stages', 'coachingFormats', 'timezone', 'location', 'maxRate', 'sort']);
        for (const [key, value] of input) if (allowed.has(key) && value.length <= 300) output.set(key, value);
        route = `/mentorship?${output.toString()}`;
      }
      return [{ ...action, route, image: undefined }];
    }
    if (['article', 'podcast', 'service'].includes(action.kind) && PULSE_UUID.test(action.id)) {
      if (action.kind === 'podcast') return [{ ...action, route: `/podcast?episode=${encodeURIComponent(action.id)}`, image: undefined }];
      if (typeof action.slug !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,199}$/i.test(action.slug)) return [];
      return [{ ...action, route: `${action.kind === 'article' ? '/newspaper' : '/marketplace'}/${encodeURIComponent(action.slug)}`, image: undefined }];
    }
    if (action.kind === 'pedia' && typeof action.id === 'string' && PEDIA_SLUGS.has(action.id)) {
      return [{ ...action, slug: action.id, route: `/startup-pedia/${encodeURIComponent(action.id)}`, image: undefined,
        badges: Array.isArray(action.badges) ? action.badges.filter(value => typeof value === 'string').slice(0, 4) : undefined }];
    }
    if (action.kind === 'directory' && LAUNCH_DIRECTORIES.some(directory => directory.id === action.id)) {
      return [{ ...action, route: `/directories?source=pulse&directory=${encodeURIComponent(action.id)}`, image: undefined }];
    }
    if ((action.kind === 'cofounder' || action.kind === 'community') && PULSE_UUID.test(action.id)) {
      return [{ ...action, route: action.kind === 'cofounder' ? `/co-founder/listing/${action.id}` : `/rooms/posts/${action.id}`, image: undefined }];
    }
    if ((action.kind === 'vc' || action.kind === 'accelerator') && PULSE_UUID.test(action.id) && typeof action.slug === 'string' && /^[a-z0-9][a-z0-9_-]{0,199}$/i.test(action.slug)) {
      return [{ ...action, route: action.kind === 'vc' ? `/insighta/vc/${encodeURIComponent(action.slug)}` : `/insighta/accelerator/${encodeURIComponent(action.slug)}`,
        image: typeof action.image === 'string' && /^https:\/\//.test(action.image) ? action.image : undefined,
        // The only label these cards carry is the program-partner disclosure, on accelerators.
        badges: action.kind === 'accelerator' && Array.isArray(action.badges) && action.badges.includes('Partner') ? ['Partner'] : undefined }];
    }
    // Angels have no profile page of their own: the route is always rebuilt as
    // Find your Angel filtered to that name, never taken from the payload.
    if (action.kind === 'investor' && PULSE_UUID.test(action.id) && action.title.trim()) {
      return [{ ...action, route: `/investors?q=${encodeURIComponent(action.title.trim())}&source=pulse`, locked: action.locked === true,
        image: typeof action.image === 'string' && /^https:\/\//.test(action.image) ? action.image : undefined }];
    }
    if (action.kind === 'mentor' && /^[a-z0-9-]+$/i.test(action.id) && /^\/mentorship\/[a-z0-9-]+$/.test(action.route)) {
      return [{ ...action, image: typeof action.image === 'string' && /^https:\/\//.test(action.image) ? action.image : undefined,
        badges: Array.isArray(action.badges) ? action.badges.filter(value => typeof value === 'string').slice(0, 5) : undefined,
        confidence: ['A', 'B', 'C'].includes(action.confidence ?? '') ? action.confidence : undefined }];
    }
    return [];
  });
}

function safePriorityRoute(route?: string | null) {
  if (!route) return '/dashboard/tasks';
  if (!/^\/(?!\/)[a-z0-9/_-]+(?:[?#][^\\\s]*)?$/i.test(route)) return '/dashboard/tasks';
  return route;
}

export function homePriorities(snapshot: DashboardSnapshot | null, primary?: DashboardAction | null, toolRoute: (key: string | null) => string | undefined = key => FOUNDER_TOOL_CATALOG.find(tool => tool.key === key)?.route): PulseHomePriority[] {
  if (!snapshot) return [];
  const completed = new Set(snapshot.focus.dueToday.filter(task => task.completed).map(task => task.id));
  const actions = [primary ?? snapshot.focus.primaryAction, ...snapshot.focus.secondaryActions]
    .filter((action): action is DashboardAction => Boolean(action) && !(action?.entityId && completed.has(action.entityId)));
  const candidates: PulseHomePriority[] = actions.map(action => ({ id: action.entityId ?? action.key, title: action.title, route: safePriorityRoute(action.actionUrl || toolRoute(action.toolKey)) }));
  candidates.push(...snapshot.focus.dueToday.filter(task => !task.completed).map(task => ({ id: task.id, title: task.title, route: '/dashboard/tasks' })));
  const ids = new Set<string>();
  const titles = new Set<string>();
  return candidates.filter(item => {
    const title = item.title.trim().toLowerCase();
    if (!title || ids.has(item.id) || titles.has(title)) return false;
    ids.add(item.id); titles.add(title); return true;
  }).slice(0, 3);
}

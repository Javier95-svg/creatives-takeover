import { supabaseBrowserConfig } from '@/integrations/supabase/env';
import { getSupabaseAuthStorageKey } from '@/integrations/supabase/sessionStorage';
import { createErrorReportThrottle, isBenignErrorMessage } from '@/lib/errorReportThrottle';
import { trackActivity } from '@/lib/activity';
import { logError } from '@/lib/logger';

export type ErrorSource = 'error_boundary' | 'unhandled_rejection' | 'window_error';

export type ErrorReport = {
  id: string;
  message: string;
  name?: string;
  stack?: string;
  source: ErrorSource;
  timestamp: string;
  route?: string;
  userAgent?: string;
  appVersion?: string;
  extra?: Record<string, unknown>;
};

const MAX_STACK_LENGTH = 4000;
const MAX_MESSAGE_LENGTH = 600;
const ERROR_EVENT = 'app:error';

const clamp = (value: string | undefined, maxLength: number) => {
  if (!value) return value;
  return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value;
};

const getAppVersion = () => import.meta.env.VITE_APP_VERSION || 'unknown';

export const createErrorId = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `err_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
};

export const buildErrorReport = (
  error: unknown,
  source: ErrorSource,
  extra?: Record<string, unknown>,
  id?: string
): ErrorReport => {
  // A window error with no Error object passes its message as a string: keep it.
  const normalized = error instanceof Error
    ? error
    : new Error(typeof error === 'string' && error.trim() ? error : 'Unknown error');
  const reportId = id ?? createErrorId();

  return {
    id: reportId,
    message: clamp(normalized.message, MAX_MESSAGE_LENGTH) || 'Unknown error',
    name: normalized.name,
    stack: clamp(normalized.stack, MAX_STACK_LENGTH),
    source,
    timestamp: new Date().toISOString(),
    route: typeof window !== 'undefined' ? window.location.pathname : undefined,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
    appVersion: getAppVersion(),
    extra,
  };
};

// The signed-in user's id, read from the stored session. Never ask Supabase
// Auth here: getUser() is a network call made inside the auth lock, and an error
// storm turned it into ~260 calls a minute that starved every other request
// waiting for the lock (a banner upload never started, 2026-12-19).
const storedUserId = (): string | undefined => {
  try {
    const key = getSupabaseAuthStorageKey(supabaseBrowserConfig.url);
    const raw = key ? window.localStorage.getItem(key) : null;
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { user?: { id?: unknown }; currentSession?: { user?: { id?: unknown } } };
    const id = parsed.user?.id ?? parsed.currentSession?.user?.id;
    return typeof id === 'string' ? id : undefined;
  } catch {
    return undefined;
  }
};

const shouldSendReport = createErrorReportThrottle();

const sendErrorReport = async (report: ErrorReport) => {
  try {
    const userId = storedUserId();
    await trackActivity(ERROR_EVENT, report, userId);
  } catch (err) {
    logError('Error reporting failed', err, { errorId: report.id });
  }
};

export const reportAppError = (
  error: unknown,
  source: ErrorSource,
  extra?: Record<string, unknown>,
  id?: string
) => {
  const report = buildErrorReport(error, source, extra, id);
  // Browser noise (ResizeObserver loop, hidden cross-origin errors) is not ours to fix.
  if (isBenignErrorMessage(report.message)) return report.id;
  logError(`App error (${source})`, error, {
    errorId: report.id,
    route: report.route,
    appVersion: report.appVersion,
  });

  // One copy of a repeating error a minute, ten reports a minute at most.
  if (!shouldSendReport(`${source}:${report.message}`)) return report.id;

  const schedule = () => {
    void sendErrorReport(report);
  };

  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    window.requestIdleCallback(() => schedule());
  } else {
    setTimeout(schedule, 300);
  }

  return report.id;
};

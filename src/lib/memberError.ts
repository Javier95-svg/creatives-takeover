/**
 * The database refuses some actions on purpose (daily limit, unconfirmed email,
 * restricted account) and says why in plain words starting with "You ". Show that
 * sentence instead of a generic failure; keep the fallback for real faults.
 */
export function memberErrorMessage(error: unknown, fallback: string): string {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  return code === 'P0001' && typeof message === 'string' && message.startsWith('You ') ? message : fallback;
}

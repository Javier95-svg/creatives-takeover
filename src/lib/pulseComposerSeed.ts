/**
 * A question another page hands to Pulse Home: written on click, read once
 * when Pulse Home opens, and placed in the composer without being sent. The
 * founder presses send themselves, so a link never starts a slow answer they
 * did not ask for. Kept per user in the session, and only briefly.
 */
export const PULSE_COMPOSER_SEED_TTL_MS = 30 * 60_000;
const MAX_SEED_LENGTH = 4_000;

export const pulseComposerSeedKey = (userId: string) => `ct:pulse-composer-seed:v1:${userId}`;

/** The question the saved ICP draft page hands over ("Ask Pulse about this draft"). */
export const ICP_DRAFT_PULSE_QUESTION =
  "Look at the customer draft I just saved. Which assumption in it is the weakest, and how could I test it this week?";

interface StoredSeed { text: string; expiresAt: number }

export function writePulseComposerSeed(userId: string, text: string, now = Date.now()) {
  const trimmed = text.trim().slice(0, MAX_SEED_LENGTH);
  if (!userId || !trimmed) return;
  try {
    sessionStorage.setItem(pulseComposerSeedKey(userId), JSON.stringify({ text: trimmed, expiresAt: now + PULSE_COMPOSER_SEED_TTL_MS } satisfies StoredSeed));
  } catch { /* storage blocked: Pulse simply opens with an empty composer */ }
}

/** Returns the seed once and removes it; null when missing, expired or malformed. */
export function takePulseComposerSeed(userId: string, now = Date.now()): string | null {
  if (!userId) return null;
  try {
    const key = pulseComposerSeedKey(userId);
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    sessionStorage.removeItem(key);
    const seed = JSON.parse(raw) as Partial<StoredSeed> | null;
    if (typeof seed?.text !== 'string' || typeof seed.expiresAt !== 'number' || seed.expiresAt <= now) return null;
    return seed.text.trim().slice(0, MAX_SEED_LENGTH) || null;
  } catch {
    return null;
  }
}

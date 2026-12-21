/**
 * What a prepared Founder ID update is about: the project a first update
 * introduces, or the journey stage a milestone update shares. Saved in the
 * session next to the draft and written to profile_posts.project_id and
 * milestone_key when the founder posts it. The database drops a project that
 * is not the author's own, so this only ever narrows, never grants.
 */
export interface DraftLink { projectId?: string | null; milestone?: string | null }

export const draftLinkKey = (userId: string) => `ct:journey-draft-link:v1:${userId}`;

/** Allowed milestone_key values; matches the profile_posts_milestone_key check. */
export const POST_MILESTONE_KEYS = ['intro', 'IDENTITY', 'PROTOTYPE', 'VALIDATING', 'BUILDING', 'LAUNCH', 'TRACTION'] as const;
const MILESTONES = new Set<string>(POST_MILESTONE_KEYS);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Saves the link, or clears it when the draft is about nothing in particular. */
export function writeDraftLink(userId: string, link: DraftLink) {
  try {
    if (link.projectId || link.milestone) {
      sessionStorage.setItem(draftLinkKey(userId), JSON.stringify({ projectId: link.projectId ?? null, milestone: link.milestone ?? null }));
    } else {
      sessionStorage.removeItem(draftLinkKey(userId));
    }
  } catch { /* storage blocked: the post is simply not linked */ }
}

export function clearDraftLink(userId: string) {
  try { sessionStorage.removeItem(draftLinkKey(userId)); } catch { /* storage blocked */ }
}

/** The link as profile_posts columns; anything malformed is left out. */
export function readDraftLink(userId: string): { project_id?: string; milestone_key?: string } {
  try {
    const link = JSON.parse(sessionStorage.getItem(draftLinkKey(userId)) ?? 'null') as DraftLink | null;
    return {
      ...(typeof link?.projectId === 'string' && UUID.test(link.projectId) ? { project_id: link.projectId } : {}),
      ...(typeof link?.milestone === 'string' && MILESTONES.has(link.milestone) ? { milestone_key: link.milestone } : {}),
    };
  } catch { return {}; }
}

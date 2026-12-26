/** A guest's working demo: kept in this tab, and on our server for seven days once they choose to save. */
import { readWorkingDemo, type WorkingDemoV1 } from '../../../supabase/functions/_shared/working-demo.ts';

export interface WorkingDemoDraft {
  description: string;
  demo: WorkingDemoV1;
  /** The saved ICP draft this demo was made from, if any. */
  icpAnalysisId?: string | null;
}

const KEY = 'ct_working_demo_draft';

/** Reads what a guest saved. Null for the older screenshot drafts, which share the same store. */
export function readDraftPayload(value: unknown): WorkingDemoDraft | null {
  const raw = value as { kind?: unknown; description?: unknown; demo?: unknown; icpAnalysisId?: unknown } | null;
  if (raw?.kind !== 'working_demo') return null;
  const { demo } = readWorkingDemo(raw.demo, { wording: 'founder' });
  return demo ? {
    demo,
    description: typeof raw.description === 'string' ? raw.description.slice(0, 5000) : '',
    ...(typeof raw.icpAnalysisId === 'string' ? { icpAnalysisId: raw.icpAnalysisId } : {}),
  } : null;
}

export const draftPayload = (draft: WorkingDemoDraft) => ({ kind: 'working_demo' as const, productName: draft.demo.productName, assetMode: 'working_demo', ...draft });

export function keepDraft(draft: WorkingDemoDraft | null): void {
  try {
    if (draft) window.sessionStorage.setItem(KEY, JSON.stringify(draftPayload(draft)));
    else window.sessionStorage.removeItem(KEY);
  } catch { /* Private mode: the demo still plays, it just will not survive a reload. */ }
}

export function keptDraft(): WorkingDemoDraft | null {
  try { return readDraftPayload(JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null')); } catch { return null; }
}

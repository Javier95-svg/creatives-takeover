import type { User } from '@supabase/supabase-js';
import { createDemo, createProject, deleteProject, publishDemo } from '@/lib/demoStudio/api';
import type { DemoTheme } from '@/lib/demoStudio/types';
import type { WorkingDemoDraft } from '@/lib/demoStudio/workingDemoDraft';
import { markFirstArtifactCreated } from '@/lib/retentionSystem';
import { normalizePlan } from '@/config/planPermissions';
import { ensurePrebuildContext, findCaseByLabel } from '@/lib/prebuildContext';
import { loadIcpArtifactById } from '@/lib/icpHandoffSource';
import { captureEvent } from '@/lib/analytics';

/** Every working demo asks viewers for their email until its founder turns that off. */
export const WORKING_DEMO_THEME: DemoTheme = { demoGoal: 'collect_signups', collectEmail: true };

/**
 * The PMF Lab case that collects what viewers answer. A demo made from an ICP
 * joins that ICP's case; another version of the same product joins its own.
 * Never blocks the save: a demo without a case still works, it just cannot be scored.
 */
async function caseFor(userId: string, { demo, icpAnalysisId }: WorkingDemoDraft): Promise<{ id: string | null; icpAnalysisId: string | null }> {
  const label = demo.productName;
  try {
    // The id can come from a link, so it only counts if the draft is still theirs.
    if (icpAnalysisId && await loadIcpArtifactById(userId, icpAnalysisId)) {
      return { id: (await ensurePrebuildContext({ userId, icpAnalysisId, label, sourceTool: 'demo_studio' })).id, icpAnalysisId };
    }
    const found = await findCaseByLabel(userId, label)
      ?? (await ensurePrebuildContext({ userId, explicitlyUnscoped: true, label, sourceTool: 'demo_studio' })).id;
    return { id: found, icpAnalysisId: null };
  } catch {
    captureEvent('working_demo_case_failed', {});
    return { id: null, icpAnalysisId: null };
  }
}

/** Saves a demo as its own project and publishes it. A full plan leaves it saved as a draft. */
export async function saveWorkingDemo({ user, plan, draft }: { user: User; plan: string | null | undefined; draft: WorkingDemoDraft }) {
  const { demo } = draft;
  const evidence = await caseFor(user.id, draft);
  const project = await createProject(user.id, {
    name: demo.productName, tagline: demo.tagline, acquisitionSource: 'demo-try',
    validationContextId: evidence.id, sourceIcpAnalysisId: evidence.icpAnalysisId,
  });
  let demoId: string;
  try {
    demoId = (await createDemo(project.id, user.id, demo.productName, { prototype: demo, theme: { ...WORKING_DEMO_THEME, primaryColor: demo.color } })).id;
  } catch (error) {
    await deleteProject(project.id).catch(() => {}); // Nothing half-saved, and a retry starts clean.
    throw error;
  }
  const published = await publishDemo(demoId, { ownerId: user.id, ownerPlan: normalizePlan(plan) }).then(() => true, () => false);
  void markFirstArtifactCreated({
    userId: user.id, artifactType: 'demo_studio_draft', artifactId: demoId, label: `${demo.productName} demo`,
    resumeUrl: `/demo-studio/projects/${project.id}/demos/${demoId}/build`, source: 'demo_try',
  }).catch(() => {});
  return { projectId: project.id, demoId, published };
}

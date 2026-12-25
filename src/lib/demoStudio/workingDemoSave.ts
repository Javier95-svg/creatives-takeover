import type { User } from '@supabase/supabase-js';
import { createDemo, createProject, deleteProject, publishDemo } from '@/lib/demoStudio/api';
import type { DemoTheme } from '@/lib/demoStudio/types';
import type { WorkingDemoDraft } from '@/lib/demoStudio/workingDemoDraft';
import { markFirstArtifactCreated } from '@/lib/retentionSystem';
import { normalizePlan } from '@/config/planPermissions';

/** Every working demo asks viewers for their email until its founder turns that off. */
export const WORKING_DEMO_THEME: DemoTheme = { demoGoal: 'collect_signups', collectEmail: true };

/** Saves a demo as its own project and publishes it. A full plan leaves it saved as a draft. */
export async function saveWorkingDemo({ user, plan, draft }: { user: User; plan: string | null | undefined; draft: WorkingDemoDraft }) {
  const { demo } = draft;
  const project = await createProject(user.id, { name: demo.productName, tagline: demo.tagline, acquisitionSource: 'demo-try' });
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

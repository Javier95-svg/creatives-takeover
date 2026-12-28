import { captureEvent, trackShareLinkCreated, trackShareLinkViewed } from '@/lib/analytics';

export type PublicArtifactType = 'icp' | 'demo' | 'demo_launch' | 'pmf' | 'gtm';

/** Where "make yours" leads: the tool that made what the visitor is looking at. ICP starts in the homepage idea box. */
const DESTINATIONS: Record<PublicArtifactType, { path: string; campaign: string }> = {
  icp: { path: '/', campaign: 'shared-icp' },
  demo: { path: '/demo-studio/try', campaign: 'shared-demo' },
  demo_launch: { path: '/demo-studio/try', campaign: 'shared-demo' },
  pmf: { path: '/pmf-lab', campaign: 'shared-pmf' },
  gtm: { path: '/go-to-market', campaign: 'shared-gtm' },
};

export const buildArtifactReferralPath = (artifactType: PublicArtifactType) => {
  const { path, campaign } = DESTINATIONS[artifactType];
  return `${path}?utm_source=public_artifact&utm_medium=referral&utm_campaign=${campaign}`;
};

export const trackArtifactReferralClicked = (
  artifactType: PublicArtifactType,
  placement: 'footer' | 'header' | 'missing_state' | 'footer_module' | 'share_bar' | 'gallery_card',
) => {
  captureEvent('artifact_referral_clicked', {
    artifact_type: artifactType,
    placement,
    source: 'public_artifact',
  });
};

/** A member or guest made a public link. The link itself is never sent. */
export const trackArtifactShared = (artifactType: PublicArtifactType) =>
  trackShareLinkCreated({ artifact_type: artifactType });

/** Someone opened a shared page that exists. */
export const trackArtifactViewed = (artifactType: PublicArtifactType) =>
  trackShareLinkViewed({ artifact_type: artifactType });

import { useAuth } from "@/contexts/AuthContext";
import VisitorNavbar from "@/components/VisitorNavbar";
import { useWorkspaceFrame } from '@/contexts/WorkspaceFrameContext';

// The site navbar for visitors. Signed-in people get the workspace frame
// (sidebar + top bar) on every route instead; see lib/workspacePolicy.ts.
// The separate signed-in navbar was removed on 2026-12-03.
const Navigation = () => {
  const inWorkspace = useWorkspaceFrame();
  const { user, loading } = useAuth();
  if (inWorkspace || loading || user) return null;
  return <VisitorNavbar />;
};

export default Navigation;

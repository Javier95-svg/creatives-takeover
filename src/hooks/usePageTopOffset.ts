import { useWorkspaceFrame } from "@/contexts/WorkspaceFrameContext";

/**
 * Top padding for a page whose first element is its title. Visitors get the
 * fixed floating navbar (about 84px plus any announcement banner), so the
 * title needs real room below it; inside the signed-in workspace frame there
 * is no floating navbar, so a normal gap is enough.
 */
export const usePageTopOffset = () =>
  useWorkspaceFrame()
    ? "pt-10 md:pt-14"
    : "pt-[calc(var(--banner-height,0px)+7.5rem)] md:pt-[calc(var(--banner-height,0px)+8.5rem)]";

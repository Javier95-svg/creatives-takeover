import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Menu, MoreHorizontal, Search } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetTrigger } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { WorkspaceFrameContext } from '@/contexts/WorkspaceFrameContext';
import { WorkspaceSidebar } from './WorkspaceSidebar';
import type { UserType } from '@/lib/accountTypes';
import { enterWorkspaceRoute } from '@/lib/workspaceNavigation';
import { isFullScreenToolPath } from '@/lib/workspacePolicy';
import '@/components/workspace-route-frame.css';
import { createScrollbarWidthTracker } from '@/lib/scrollbarWidthTracker';

export interface WorkspaceLayoutProps {
  children: ReactNode;
  account: { username: string; plan: string };
  avatar: ReactNode;
  profileHref: string;
  updates?: ReactNode;
  search: ReactNode;
  credits: ReactNode;
  utilities: ReactNode;
  theme: ReactNode;
  signOut?: ReactNode;
  home?: boolean;
  persistentPreviewNavigation?: boolean;
  /** Intercepts sidebar navigation. Production passes nothing and keeps the
      router navigate; the anonymous tour at /demo swaps panels in place rather
      than letting a sidebar click leave the route. */
  onNavigate?: (path: string) => void;
  /** Overrides the path the sidebar highlights. The tour lives on one URL, so
      location.pathname cannot express which tool the visitor has open. */
  currentPath?: string;
  /** Selects the sidebar's nav slice. Founder is the default and unchanged. */
  userType?: UserType;
}

export default function WorkspaceLayout({ children, account, avatar, profileHref, updates, search, credits, utilities, theme, signOut, home = false, persistentPreviewNavigation = false, onNavigate, currentPath, userType = 'founder' }: WorkspaceLayoutProps) {
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [mobile, setMobile] = useState(() => !persistentPreviewNavigation && window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = () => setMobile(!persistentPreviewNavigation && media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [persistentPreviewNavigation]);
  useEffect(() => {
    setDrawer(false); setSearchOpen(false); setMore(false);
    document.querySelector('.workspace-route-content')?.scrollTo(0, 0);
  }, [location.pathname, location.search]);
  // The frame anchors fixed wallpapers; its padding box must stop short of
  // the scroller's scrollbar or an opaque wallpaper paints over the thumb. The
  // width is measured because it is 0 with overlay scrollbars or short pages.
  // A callback ref, as the frame sits under Suspense and can mount late.
  const frameObserver = useRef<ResizeObserver | null>(null);
  const routeFrame = useCallback((frame: HTMLDivElement | null) => {
    frameObserver.current?.disconnect();
    frameObserver.current = null;
    const scroller = frame?.firstElementChild as HTMLElement | null;
    if (!frame || !scroller || typeof ResizeObserver === 'undefined') return;
    // Setting the width resizes the frame around the scroller, so this is a
    // feedback loop: the tracker ignores 1px rounding flips and freezes a value
    // that keeps changing (it shook the whole page at 125% display scaling), and
    // the write waits a frame so it never runs inside the observer's own pass.
    const track = createScrollbarWidthTracker();
    let pending = 0;
    const apply = () => {
      pending = 0;
      const width = track(scroller.offsetWidth - scroller.clientWidth);
      if (width !== null) frame.style.setProperty('--workspace-scrollbar', `${width}px`);
    };
    frameObserver.current = new ResizeObserver(() => { if (!pending) pending = requestAnimationFrame(apply); });
    frameObserver.current.observe(scroller);
    apply();
  }, []);
  // MVP Builder is the one exception: it is a full-screen workspace with its
  // own header (projects, credits, save), so the shell's top bar is dropped
  // there to give the chat and preview the full height.
  const hideTopBar = isFullScreenToolPath(location.pathname);
  const sidebar = <WorkspaceSidebar account={account} avatar={avatar} profileHref={profileHref} updates={updates} userType={userType}
    currentPath={currentPath ?? (home ? '/' : location.pathname)} initialCollapsed={persistentPreviewNavigation || !home} mobile={mobile}
    navigateTo={path => { setDrawer(false); (onNavigate ?? enterWorkspaceRoute)(path); }} />;
  return <WorkspaceFrameContext.Provider value={true}>
    {/* The shell never scrolls; only the route content does. overflow-hidden
        still lets scrollIntoView or focus nudge it, which pushes the logo and
        top bar off screen, so any such offset is put straight back. */}
    <div data-telemetry-private onScroll={(event) => { if (event.currentTarget.scrollTop || event.currentTarget.scrollLeft) event.currentTarget.scrollTo(0, 0); }}
      className={`ph-no-capture ph-mask workspace-shell flex h-dvh overflow-hidden bg-background text-foreground ${persistentPreviewNavigation ? 'workspace-preview-persistent' : ''}`}>
      {!mobile && sidebar}
      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {hideTopBar ? null : <header className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-card/60 px-3 md:gap-4 md:pl-5 lg:pl-8">
          {mobile ? <div className="flex items-center gap-1">
            <Sheet open={drawer} onOpenChange={setDrawer}>
              <SheetTrigger asChild><button aria-label="Open navigation" className="workspace-icon-button"><Menu /></button></SheetTrigger>
              <SheetContent side="left" data-telemetry-private className="ph-no-capture ph-mask w-80 max-w-full p-0"><SheetTitle className="sr-only">Navigation</SheetTitle><SheetDescription className="sr-only">Platform tools and your account</SheetDescription>{sidebar}</SheetContent>
            </Sheet>
            <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
              <DialogTrigger asChild><button aria-label="Search accounts" className="workspace-icon-button"><Search /></button></DialogTrigger>
              <DialogContent data-telemetry-private className="ph-no-capture ph-mask top-8 translate-y-0"><DialogTitle>Search accounts</DialogTitle><DialogDescription>Find people by name or username.</DialogDescription>{search}</DialogContent>
            </Dialog>
          </div> : search}
          <div className="flex shrink-0 items-center gap-2">
            {credits}
            {mobile ? <Popover open={more} onOpenChange={setMore}><PopoverTrigger asChild><button aria-label="Account utilities" className="workspace-icon-button"><MoreHorizontal /></button></PopoverTrigger><PopoverContent align="end" className="w-auto"><div className="flex items-center gap-1">{utilities}</div><div className="mt-2 flex items-center justify-between gap-3 border-t border-border pt-2">{theme}{signOut}</div></PopoverContent></Popover>
              : <><div className="ml-2 flex items-center gap-1 border-x border-border/60 px-2" role="group" aria-label="Account utilities">{utilities}</div>{theme}{signOut}</>}
          </div>
        </header>}
        <Suspense fallback={<div role="status" aria-live="polite" className="min-h-0 flex-1 p-8 text-muted-foreground">Loading page…</div>}>
          {/* The frame holds still and the content scrolls inside it. Fixed
              wallpapers anchor to the frame, so they fill the visible region at
              every scroll position instead of scrolling away after one screen. */}
          {home ? children : <div ref={routeFrame} className="workspace-route-frame min-h-0 flex-1"><div role="region" aria-label="Route content" className="workspace-route-content h-full overflow-auto">{children}</div></div>}
        </Suspense>
      </main>
    </div>
  </WorkspaceFrameContext.Provider>;
}

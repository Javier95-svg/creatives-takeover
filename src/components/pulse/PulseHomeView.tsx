import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { ReactNode } from 'react';
import { ArrowRight, ArrowUp, Bookmark, BookmarkCheck, ChevronDown, Sparkles, SquarePen } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { pulseLists } from './pulseLists';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CHAT_NAME_LIMIT, cleanChatName } from '@/lib/pulseConversationPreview';
import { enterWorkspaceRoute } from '@/lib/workspaceNavigation';
import { STAGE_EXAMPLE_QUESTION, toolNameForRoute } from '@/lib/pulseHomeShortcuts';
import { BIZMAP_STAGE_ORDER } from '@/lib/bizmapStageOrder';
import type { PulseHomeAction, PulseHomeConcept, PulseHomeMessage, PulseHomePriority } from '@/lib/pulseHome';
import type { PersonaChip, PersonaHome } from '@/lib/personaHome';
import './pulse-home.css';
import { PulseRetrievedSources, PulseSources } from './PulseSources';
import { PulseFounderHome } from './PulseFounderHome';
import { PulseGuillocheWallpaper } from './PulseGuillocheWallpaper';
import { PulseThinking } from './PulseThinking';

// A Founder brings a project Pulse can read; a Builder starts from an idea.
const COMPOSER_PLACEHOLDER: Record<'founder' | 'builder' | 'other', string> = {
  founder: "What's the bottleneck in my project?",
  builder: 'I have an idea. Where do I start?',
  other: "What's on your mind?",
};

export interface PulseHomeViewProps {
  concept: PulseHomeConcept;
  name?: string;
  stage?: string;
  /** The founder's own name for what they are building. */
  projectName?: string | null;
  /** 1 to 7, the Startup Development Cycle stage the onboarding quiz assigned. */
  assignedStage?: number | null;
  /** Founder (existing project) or Builder (from an idea): sets the composer's prompt. */
  accountType?: 'founder' | 'builder' | null;
  priorities?: PulseHomePriority[];
  messages?: PulseHomeMessage[];
  loading?: boolean;
  streaming?: boolean;
  unavailable?: string;
  contextNotice?: string;
  error?: string;
  onSend?: (text: string) => void;
  onNew?: () => void;
  /** The open conversation is kept at the top of Conversations. */
  saved?: boolean;
  /** The name it was saved under; otherwise the suggested name. */
  saveName?: string;
  /** Saves (or renames) the chat; resolves false when it failed. Absent
      hides "Save this chat" (no conversation stored yet). */
  onSave?: (name: string) => Promise<boolean>;
  onUnsave?: () => Promise<boolean>;
  onRetry?: () => void;
  /** Set for mentors, marketplace members and investors. Absent means the
      founder home (PulseFounderHome until a conversation starts). */
  persona?: PersonaHome | null;
  /** Counts already resolved, shown beside the type chip. */
  personaChips?: readonly PersonaChip[];
  personaInterest?: string | null;
  /** Where priority links, action cards and shortcut chips lead. Defaults to a
      real navigation; the anonymous tour at /demo swaps panels instead. */
  navigate?: (path: string) => void;
  /** Extra controls under a finished answer (memory chips, follow-up, rating).
      These three slots are supplied by the live page only, so the public tour
      never loads account code. */
  renderAnswerFooter?: (message: PulseHomeMessage, turnId: string) => ReactNode;
  /** The next action card, right under a finished answer's text (live page only). */
  renderNextAction?: (message: PulseHomeMessage, turnId: string) => ReactNode;
  /** In the composer footer, beside "Ask Pulse" (the Conversations and
      "Pulse remembers" buttons). Supplied by the live page only. */
  composerExtras?: ReactNode;
  /** After Today's Focus on the home view ("Pulse noticed"). */
  homeExtras?: ReactNode;
  /** A question handed over by another page; placed in the composer, never sent. */
  composerSeed?: string | null;
  /** Called before following an investor card; rank is its 1-based position. */
  onInvestorClick?: (action: PulseHomeAction, rank: number) => void;
  onMentorClick?: (action: PulseHomeAction, rank: number, turnId: string) => void;
  onSourceClick?: (action: PulseHomeAction) => void;
}

export function PulseHomeView({ concept, name, stage, projectName, assignedStage, accountType = null, priorities = [], messages = [], loading, streaming, unavailable, contextNotice, error, onSend, onNew, saved = false, saveName = '', onSave, onUnsave, onRetry, navigate = enterWorkspaceRoute, persona = null, personaChips = [], personaInterest = null, onInvestorClick, onMentorClick, onSourceClick, renderAnswerFooter, renderNextAction, composerExtras, homeExtras, composerSeed = null }: PulseHomeViewProps) {
  const [input, setInput] = useState('');
  const [showPriorities, setShowPriorities] = useState(false);
  const [headline, setHeadline] = useState(0);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const end = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!composerSeed) return;
    setInput(current => current || composerSeed);
    textarea.current?.focus();
  }, [composerSeed]);
  const active = messages.length > 0;
  const responding = streaming && messages[messages.length - 1]?.role === 'assistant' && Boolean(messages[messages.length - 1]?.content);
  const composerStatus = unavailable ? 'Preview · not connected' : loading ? 'Loading workspace…' : streaming ? responding ? 'Responding…' : messages[messages.length - 1]?.status ?? 'Thinking…' : error ? 'Response interrupted · retry above' : contextNotice ? 'Ready · limited saved context' : 'Ready · using your workspace context';
  useEffect(() => {
    const field = textarea.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, 180)}px`;
  }, [input]);
  const trimmedProjectName = projectName?.trim() || '';
  // The quiz assigns 1 to 7 against the Startup Development Cycle. Fall back to
  // the journey stage when the quiz has not run, and show neither rather than a
  // wrong one if the number is outside the cycle.
  const stageFromQuiz = typeof assignedStage === 'number' && assignedStage >= 1 && assignedStage <= BIZMAP_STAGE_ORDER.length
    ? { number: assignedStage, key: BIZMAP_STAGE_ORDER[assignedStage - 1] }
    : null;
  const stageFromJourney = !stageFromQuiz && stage
    ? (() => {
        const index = BIZMAP_STAGE_ORDER.indexOf(stage.toUpperCase() as (typeof BIZMAP_STAGE_ORDER)[number]);
        return index >= 0 ? { number: index + 1, key: BIZMAP_STAGE_ORDER[index] } : null;
      })()
    : null;
  const resolvedStage = stageFromQuiz ?? stageFromJourney;
  const stageBadge = resolvedStage
    ? `Stage ${resolvedStage.number} · ${resolvedStage.key.charAt(0)}${resolvedStage.key.slice(1).toLowerCase()}`
    : '';
  // Four headlines that rotate for founders; the other account types keep their own.
  const headings: readonly (readonly [string, string])[] = persona
    ? [persona.headline]
    : [
      [name ? `Back at it, ${name}.` : 'Your idea has potential.', 'Let’s find its path.'],
      ['One clear direction.', 'Your next chapter.'],
      ['Think clearly.', 'Move confidently.'],
      ['Less guesswork.', 'More momentum.'],
    ];
  const currentHeading = headings[headline % headings.length];
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  // Rotates every 7 seconds, and holds still while the founder is typing or chatting.
  useEffect(() => {
    if (active || input || focused || reducedMotion || headings.length < 2) return;
    const timer = window.setInterval(() => setHeadline(value => (value + 1) % headings.length), 7000);
    return () => window.clearInterval(timer);
  }, [active, input, focused, reducedMotion, headings.length]);
  const exampleQuestion = resolvedStage ? STAGE_EXAMPLE_QUESTION[resolvedStage.key] : null;
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' }); }, [messages]);
  const send = (text: string) => {
    if (!text.trim() || streaming || loading || unavailable || !onSend) return;
    onSend(text.trim()); setInput(''); setShowPriorities(false);
  };
  const openRoute = (event: React.MouseEvent<HTMLAnchorElement>, route: string) => {
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.button === 0) { event.preventDefault(); navigate(route); }
  };
  const personaShortcuts = persona ? persona.shortcuts.map(shortcut => ({ label: shortcut.label, route: shortcut.route })) : [];
  const composer = <form onSubmit={event => { event.preventDefault(); send(input); }} className="pulse-home-composer">
    <div className="pulse-home-input-row">
      <span aria-hidden="true" className={cn('pulse-home-wave', streaming && !unavailable && 'pulse-home-wave--active')}>{[0, 1, 2, 3, 4].map(bar => <span key={bar} />)}</span>
      <div className="min-w-0 flex-1">
        <textarea ref={textarea} aria-label="Message Pulse" aria-describedby="pulse-composer-hint" placeholder={COMPOSER_PLACEHOLDER[active ? 'other' : accountType ?? 'other']} rows={1} maxLength={4000} value={input} onChange={event => setInput(event.target.value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(input); } }} className="block w-full resize-none bg-transparent text-foreground outline-none placeholder:text-muted-foreground" />
        <p id="pulse-composer-hint" className="pulse-home-input-hint">{exampleQuestion && !persona ? <>Try: “{exampleQuestion}”</> : 'Ask a question, explore an idea, or find your next step.'}</p>
      </div>
    </div>
    <div className="pulse-home-composer-footer"><span role="status" className="inline-flex items-center gap-2 text-xs text-muted-foreground"><span aria-hidden="true" className={cn('h-1.5 w-1.5 shrink-0 rounded-full', unavailable || contextNotice || error ? 'bg-muted-foreground' : 'pulse-home-status-live')} />{composerStatus}</span><div className="pulse-home-composer-actions">{composerExtras}<button type="submit" aria-label="Send message" disabled={!input.trim() || streaming || loading || Boolean(unavailable)}><span>Ask Pulse</span><ArrowUp aria-hidden="true" className="h-4 w-4" /></button></div></div>
  </form>;

  // The founder home before a conversation starts. Other account types and the
  // conversation itself keep the view below.
  if (!active && !persona) {
    return <section aria-label="Pulse home" data-telemetry-private className={cn('ph-no-capture ph-mask pulse-home relative isolate flex min-h-0 flex-1 flex-col overflow-hidden', `pulse-home--${concept}`)}>
      <div className="pulse-home-wallpaper pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true"><PulseGuillocheWallpaper /></div>
      <PulseFounderHome
        heading={currentHeading}
        headingKey={headline}
        projectName={trimmedProjectName}
        stageBadge={stageBadge}
        stageNumber={resolvedStage?.number}
        priorities={priorities}
        loading={loading}
        emptyText={unavailable ? 'Your dashboard priorities will appear here after sign-in.' : contextNotice ? 'Your priorities are temporarily unavailable.' : 'Nothing on your list yet. Ask Pulse below for a useful first step.'}
        composer={composer}
        error={error ? <div role="alert" className="mb-3 flex items-center justify-between gap-3 text-xs text-destructive"><span>{error}</span><button type="button" onClick={onRetry} disabled={streaming || loading} className="shrink-0 underline disabled:opacity-50">Retry</button></div> : null}
        footnote={unavailable || contextNotice || 'Pulse guides. You decide.'}
        homeExtras={homeExtras}
        openRoute={openRoute}
      />
    </section>;
  }

  return <section aria-label="Pulse home" data-telemetry-private className={cn('ph-no-capture ph-mask pulse-home relative isolate flex min-h-0 flex-1 flex-col overflow-hidden', `pulse-home--${concept}`, active && 'pulse-home--chat')}>
    <div className="pulse-home-wallpaper pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true"><PulseGuillocheWallpaper /></div>
    <div className="pulse-home-content">
    {/* Stays in view while the conversation scrolls. */}
    {active && <div className="shrink-0 px-6 pt-3 lg:px-12"><div className="mx-auto flex w-full max-w-3xl justify-end gap-1">
      <ChatTool label="New conversation" onClick={onNew} disabled={streaming || loading}><SquarePen className="h-4 w-4" /></ChatTool>
      {onSave && <SaveChat saved={saved} name={saveName} onSave={onSave} onUnsave={onUnsave} />}
    </div></div>}
    <div className="pulse-home-scroll min-h-0 flex-1 overflow-y-auto px-6 lg:px-12">
      <div className={cn('pulse-home-column mx-auto w-full max-w-3xl', active ? 'pt-2' : 'pt-16 lg:pt-20')}>
        <header className={cn('pulse-home-hero', !active && concept !== 'command-center' && 'text-center')}>
          {persona && !active && <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
            <span className="rounded-full border border-border/60 bg-card/60 px-3 py-1 text-xs font-medium text-foreground">{persona.label}</span>
            {personaInterest && <a href="/account" onClick={event => { event.preventDefault(); navigate('/account'); }} className="rounded-full border border-border/60 bg-card/60 px-3 py-1 text-xs text-foreground hover:border-primary/50" title="Edit your profile focus">Focus: {personaInterest}</a>}
            {personaChips.map(chip => <span key={chip.key} className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">{chip.count} {chip.label}</span>)}
          </div>}
          <h1 key={active ? 'active' : headline} className={cn('font-space-grotesk font-semibold tracking-tight text-foreground', active ? 'text-xl' : 'pulse-home-headline')}>
            {active ? 'Let’s work through it.'
              : <><span className="block">{currentHeading[0]}</span><span className="pulse-home-headline-second block">{currentHeading[1]}</span></>}
          </h1>
        </header>
        {active && <p className="mt-2 text-xs text-muted-foreground">{persona ? persona.label : trimmedProjectName ? `Project: ${trimmedProjectName}` : 'No project selected'}</p>}

        <div className={cn('pulse-home-priorities', active ? 'my-4' : 'mx-auto my-8 max-w-xl')}>
          {active ? <button type="button" aria-expanded={showPriorities} onClick={() => setShowPriorities(value => !value)} className="inline-flex items-center gap-2 rounded-lg py-1 text-xs text-muted-foreground hover:text-foreground">Today’s priorities <ChevronDown className={cn('h-3 w-3 transition-transform', showPriorities && 'rotate-180')} /></button> : priorities.length > 0 && <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">Today’s focus</h2>}
          {(!active || showPriorities) && (loading && !priorities.length ? <p role="status" className="text-sm text-muted-foreground">Loading your workspace…</p> : priorities.length ? <ul className="pulse-home-focus-list">{priorities.map((item, index) => {
            const tool = toolNameForRoute(item.route);
            return <li key={item.id}><a href={item.route} onClick={event => openRoute(event, item.route)} className="pulse-home-focus-row group">
              <span aria-hidden="true" className="pulse-home-focus-dot" style={{ animationDelay: `${index * 0.4}s` }} />
              <span className="min-w-0">{item.title}{tool && <span className="pulse-home-focus-tool"> · {tool}</span>}</span>
              <ArrowRight aria-hidden="true" className="pulse-home-focus-arrow h-3.5 w-3.5 shrink-0" />
            </a></li>;
          })}</ul> : <div className="text-sm text-muted-foreground"><p>{unavailable ? 'Your dashboard priorities will appear here after sign-in.' : contextNotice ? 'Your priorities are temporarily unavailable.' : persona ? persona.emptyFocus : 'Nothing on your list yet. Let’s find a useful first step.'}</p><button type="button" disabled={Boolean(unavailable) || loading} onClick={() => send('Help me plan my next step')} className="mt-2 text-primary hover:underline disabled:opacity-50">Plan my next step <span aria-hidden="true">↗</span></button></div>)}
        </div>

        {!active && homeExtras}
        {active && <div role="log" aria-label="Conversation with Pulse" aria-live="polite" aria-busy={streaming} className="space-y-6 pb-6">{messages.map((message, index) => <article key={message.id} className={cn('text-sm leading-7', message.role === 'user' ? 'ml-auto max-w-xl rounded-2xl bg-muted/70 px-5 py-3' : 'pr-2')}>
          {message.role === 'assistant' && <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-primary"><Sparkles className="h-3.5 w-3.5" />Pulse</p>}
          {message.role === 'assistant' && !message.content && streaming && index === messages.length - 1
            ? <PulseThinking progress={message.progress} fallback={message.status} />
            : <ReactMarkdown components={{
                ...(message.role === 'assistant' ? pulseLists : {}),
                a: ({ children }) => <span>{children}</span>,
                img: () => null,
                p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
              }}>{message.content}</ReactMarkdown>}
          {message.role === 'assistant' && message.nextAction && renderNextAction && message.id.endsWith(':assistant') && renderNextAction(message, message.id.slice(0, -':assistant'.length))}
          {/* The next action card already opens its tool: that tool's card is not repeated. */}
          {message.actions?.some(action => action.id !== message.nextAction?.tool?.id) ? <div className="mt-4 space-y-2">{message.actions.filter(action => action.id !== message.nextAction?.tool?.id).map((action, index) => <a key={action.id} href={action.route} onClick={event => { if (action.kind === 'investor') onInvestorClick?.(action, index + 1); if (action.kind === 'mentor') onMentorClick?.(action, index + 1, message.id.replace(/:assistant$/, '')); if (action.kind === 'pedia' || action.kind === 'article' || action.kind === 'podcast' || action.kind === 'service') onSourceClick?.(action); openRoute(event, action.route); }} className="flex items-center gap-3 rounded-xl border border-border bg-card/80 px-4 py-3 transition-colors hover:border-primary/60 hover:bg-primary/5">
            {action.image && <img src={action.image} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />}
            <span className="min-w-0 flex-1"><span className="block font-medium text-foreground">{action.title}</span>{action.badges?.length ? <span className="my-1 flex flex-wrap gap-1">{action.badges.map(badge => <span key={badge} className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{badge}</span>)}</span> : null}<span className="block text-xs leading-5 text-muted-foreground">{action.reason}</span><span className="text-xs font-medium text-primary">{action.kind === 'mentor' ? 'View mentor' : action.kind === 'investor' ? (action.locked ? 'Visit profile · Pro' : 'Visit profile') : action.kind === 'browse' ? action.title : action.kind === 'article' || action.kind === 'pedia' ? 'Read article' : action.kind === 'podcast' ? 'Watch episode' : action.kind === 'service' ? 'View service' : `Open ${action.title}`}</span></span><ArrowRight className="h-4 w-4 text-primary" />
          </a>)}</div> : null}
          {message.role === 'assistant' && <PulseSources sources={message.sources} />}
          {message.role === 'assistant' && <PulseRetrievedSources sources={message.retrievedSources} />}
          {message.role === 'assistant' && renderAnswerFooter && message.id.endsWith(':assistant') && message.content && !(streaming && index === messages.length - 1) &&
            renderAnswerFooter(message, message.id.slice(0, -':assistant'.length))}
        </article>)}<div ref={end} /></div>}
      </div>
    </div>

    <div className={cn('pulse-home-compose shrink-0 px-6 pb-6 lg:px-12', active && 'border-t border-border/40 bg-background/80 pt-4 backdrop-blur')}>
      <div className="mx-auto w-full max-w-3xl">
        {error && <div role="alert" className="mb-3 flex items-center justify-between gap-3 text-xs text-destructive"><span>{error}</span><button type="button" onClick={onRetry} disabled={streaming || loading} className="shrink-0 underline disabled:opacity-50">Retry</button></div>}
        {composer}
        {!active && persona && <nav aria-label="Quick starts" className="pulse-home-shortcuts">{personaShortcuts.map(({ label, route }) => <a key={route} href={route} onClick={event => openRoute(event, route)} className="pulse-home-shortcut">
          <span className="pulse-home-shortcut-icon"><ArrowRight aria-hidden="true" className="h-4 w-4" /></span><span className="flex-1">{label}</span><ArrowRight aria-hidden="true" className="pulse-home-shortcut-arrow h-3.5 w-3.5 shrink-0" />
        </a>)}</nav>}
        <p className="mt-3 text-center text-xs leading-5 text-muted-foreground">{unavailable || contextNotice || 'Pulse guides. You decide.'}</p>
      </div>
    </div>
    </div>
  </section>;
}

/**
 * "Save this chat": the founder names the chat so it is easy to find in
 * Conversations. Opened again on a saved chat, it renames or unsaves it.
 */
function SaveChat({ saved, name, onSave, onUnsave }: { saved: boolean; name: string; onSave: (name: string) => Promise<boolean>; onUnsave?: () => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(name);
  const [working, setWorking] = useState(false);
  useEffect(() => { if (open) setDraft(name); }, [open, name]);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = cleanChatName(draft);
    if (!clean || working) return;
    setWorking(true);
    const ok = await onSave(clean);
    setWorking(false);
    if (ok) setOpen(false);
  };
  const unsave = async () => {
    if (!onUnsave || working) return;
    setWorking(true);
    const ok = await onUnsave();
    setWorking(false);
    if (ok) setOpen(false);
  };
  const label = saved ? 'Saved chat: rename or unsave' : 'Save this chat';
  return <Popover open={open} onOpenChange={setOpen}>
    <Tooltip>
      <TooltipTrigger asChild>
        <PopoverTrigger asChild>
          <button type="button" aria-label={label} aria-pressed={saved}
            className="rounded-lg border border-transparent p-2 text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground">
            {saved ? <BookmarkCheck className="h-4 w-4 text-primary" /> : <Bookmark className="h-4 w-4" />}
          </button>
        </PopoverTrigger>
      </TooltipTrigger>
      <TooltipContent side="bottom">{saved ? 'Saved' : 'Save this chat'}</TooltipContent>
    </Tooltip>
    <PopoverContent align="end" className="w-80">
      <form onSubmit={event => { void submit(event); }} className="space-y-3">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-foreground">{saved ? 'Rename this chat' : 'Name this chat'}</span>
          <span className="block text-xs text-muted-foreground">Saved chats stay at the top of Conversations under this name.</span>
          <input autoFocus value={draft} maxLength={CHAT_NAME_LIMIT} onChange={event => setDraft(event.target.value)} onFocus={event => event.currentTarget.select()}
            className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" placeholder="e.g. Buyer persona plan" />
        </label>
        <div className="flex items-center justify-between gap-2">
          {saved && onUnsave ? <button type="button" disabled={working} onClick={() => { void unsave(); }} className="text-xs text-muted-foreground underline-offset-2 hover:text-destructive hover:underline disabled:opacity-50">Remove from saved</button> : <span />}
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground">Cancel</button>
            <button type="submit" disabled={working || !cleanChatName(draft)} className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50">{saved ? 'Rename' : 'Save'}</button>
          </div>
        </div>
      </form>
    </PopoverContent>
  </Popover>;
}

/** An icon button in the conversation toolbar, named by its tooltip. */
function ChatTool({ label, onClick, disabled, pressed, children }: { label: string; onClick?: () => void; disabled?: boolean; pressed?: boolean; children: ReactNode }) {
  return <Tooltip>
    <TooltipTrigger asChild>
      <button type="button" aria-label={label} aria-pressed={pressed} onClick={onClick} disabled={disabled}
        className="rounded-lg border border-transparent p-2 text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground disabled:opacity-50">{children}</button>
    </TooltipTrigger>
    <TooltipContent side="bottom">{label}</TooltipContent>
  </Tooltip>;
}

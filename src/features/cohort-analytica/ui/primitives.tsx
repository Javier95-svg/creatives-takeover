import type { ReactNode } from 'react';
import { Bot, BadgeCheck, MousePointerClick, UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DECISION_LABEL, ICP_BAND_LABEL, icpBand, STAGE_LABEL } from '../model/kpis';
import { STATUS_LABEL, STATUS_RULE } from '../model/status';
import type { FounderStatus, PmfDecision, Provenance, Stage } from '../model/types';

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  platform: 'Platform-verified',
  customer: 'Customer-provided',
  founder: 'Founder-reported',
  ai: 'AI interpretation',
};

export const PROVENANCE_HELP: Record<Provenance, string> = {
  platform: 'Recorded by Creatives Takeover as it happened (e.g. an interview logged in PMF Lab, a page view).',
  customer: 'Backed by a customer action: a verified signup, a survey answer, a letter of intent or a payment.',
  founder: 'Entered by the founder. Useful, but not independently confirmed.',
  ai: 'An AI reading of the evidence. A starting point for a conversation, never a fact.',
};

const PROVENANCE_ICON: Record<Provenance, typeof BadgeCheck> = {
  platform: BadgeCheck,
  customer: MousePointerClick,
  founder: UserRound,
  ai: Bot,
};

export function ProvenanceChip({ p, short = false }: { p: Provenance; short?: boolean }) {
  const Icon = PROVENANCE_ICON[p];
  return (
    <span className="ca-chip" data-p={p} title={`${PROVENANCE_LABEL[p]}: ${PROVENANCE_HELP[p]}`}>
      <Icon aria-hidden="true" />
      {short ? PROVENANCE_LABEL[p].split('-')[0] : PROVENANCE_LABEL[p]}
    </span>
  );
}

export function StatusPill({ status }: { status: FounderStatus }) {
  return <span className="ca-pill" data-status={status} title={STATUS_RULE[status]}>{STATUS_LABEL[status]}</span>;
}

export function StageTag({ stage }: { stage: Stage }) {
  return <span className="ca-tag">{STAGE_LABEL[stage]}</span>;
}

export function DecisionTag({ decision }: { decision: PmfDecision | 'continue' }) {
  return <span className="ca-tag" data-tone={decision}>{DECISION_LABEL[decision]}</span>;
}

export function IcpTag({ score, compact = false }: { score: number | null; compact?: boolean }) {
  if (score === null) return <span className="text-xs text-muted-foreground">{compact ? '—' : 'No ICP yet'}</span>;
  const band = icpBand(score);
  return <span className="ca-tag" data-tone={band} title={`ICP viability ${score}/100 (${ICP_BAND_LABEL[band]}: promising from 50, strong from 80)`}>{compact ? score : `${score} · ${ICP_BAND_LABEL[band]}`}</span>;
}

const HUES = [168, 200, 222, 262, 292, 14, 32, 140];
export function Avatar({ name, size = 34 }: { name: string; size?: number }) {
  const initials = name.split(' ').map((part) => part[0]).slice(0, 2).join('');
  const hue = HUES[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % HUES.length];
  return (
    <span className="ca-avatar" style={{ width: size, height: size, background: `linear-gradient(135deg, hsl(${hue} 60% 45%), hsl(${(hue + 30) % 360} 55% 38%))` }} aria-hidden="true">
      {initials}
    </span>
  );
}

export function Card({ title, action, children, className, bodyClassName, tour }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string; tour?: string }) {
  return (
    <section className={cn('ca-card', className)} data-tour={tour}>
      {(title || action) && (
        <div className="ca-card__head">
          {title ? <h2 className="ca-card__title">{title}</h2> : <span />}
          {action}
        </div>
      )}
      <div className={cn('ca-card__body', bodyClassName)}>{children}</div>
    </section>
  );
}

export function Metric({ label, value, sub, onClick, tone, go, tour }: { label: string; value: ReactNode; sub?: ReactNode; onClick?: () => void; tone?: string; go?: string; tour?: string }) {
  const content = (
    <>
      <span className="ca-metric__label">{label}</span>
      <span className="ca-metric__value" style={tone ? { color: tone } : undefined}>{value}</span>
      {sub ? <span className="ca-metric__sub">{sub}</span> : null}
      {onClick && go ? <span className="ca-metric__go">{go} →</span> : null}
    </>
  );
  return onClick ? (
    <button type="button" className="ca-metric" onClick={onClick} data-tour={tour}>{content}</button>
  ) : (
    <div className="ca-metric" data-tour={tour}>{content}</div>
  );
}

export function ProgressBar({ value, max, marker, tone, label }: { value: number; max: number; marker?: number; tone?: string; label?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="ca-bar" role="img" aria-label={label ?? `${value} of ${max}`}>
      <i style={{ width: `${pct}%`, background: tone }} />
      {marker !== undefined && max > 0 ? <span className="ca-bar__marker" style={{ left: `${Math.min(100, (marker / max) * 100)}%` }} /> : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</p>;
}

export function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>Evidence sources:</span>
      {(['platform', 'customer', 'founder', 'ai'] as Provenance[]).map((p) => <ProvenanceChip key={p} p={p} />)}
    </div>
  );
}

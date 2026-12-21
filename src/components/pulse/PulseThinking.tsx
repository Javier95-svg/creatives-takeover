import { useEffect, useState } from 'react';
import { BrandLogo } from '@/components/BrandLogo';
import { PULSE_PROGRESS_STEPS, pulseProgressStep, type PulseProgress } from '@/lib/pulseProgress';

/**
 * What Pulse shows before its first word (design D, Javier 2026-12-21): the
 * brand mark breathing mildly (never spinning), the phase the server reports, its detail line (the saved
 * results used, or "Strategy question · deeper reasoning"), the time since the
 * question, and Read / Understand / Think. It leaves as the answer starts.
 */
export function PulseThinking({ progress, fallback }: { progress?: PulseProgress; fallback?: string }) {
  const [started] = useState(() => Date.now());
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [started]);
  const step = pulseProgressStep(progress?.phase ?? 'read');
  const title = (progress?.text ?? fallback ?? 'Reading your project…').replace(/…$/, '');
  return <div className="pulse-thinking">
    <span className="pulse-thinking-logo" aria-hidden="true"><BrandLogo size={36} alt="" /></span>
    <span className="pulse-thinking-text">
      <span className="pulse-thinking-title">{title}</span>
      {(progress?.detail || seconds >= 2) && <span className="pulse-thinking-detail">
        {progress?.detail}
        {/* The timer is not read aloud every second. */}
        {seconds >= 2 && <span aria-hidden="true">{progress?.detail ? ' · ' : ''}{seconds} s</span>}
      </span>}
      <span className="pulse-thinking-steps" aria-hidden="true">{PULSE_PROGRESS_STEPS.map((label, index) =>
        <span key={label} data-state={index < step ? 'done' : index === step ? 'active' : 'pending'}>{label}</span>)}</span>
    </span>
  </div>;
}

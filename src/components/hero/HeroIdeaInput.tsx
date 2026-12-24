import { forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { HERO_MODES, type HeroMode } from "@/lib/heroFunnelRules";
import { useTypingCarousel } from "@/hooks/useTypingCarousel";
import { BrandLogo } from "@/components/BrandLogo";

const MIN_CHARS = 3;
const MAX_ROWS = 3;
const MODE_ORDER: HeroMode[] = ["idea", "product"];
/** How long the send button shows its progress pill before moving on. */
const LAUNCH_MS = 650;

export interface HeroIdeaInputHandle {
  focus: () => void;
}

interface HeroIdeaInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onFirstFocus?: () => void;
  mode: HeroMode;
  onModeChange: (mode: HeroMode) => void;
  busy?: boolean;
  disabled?: boolean;
  /** Rendered under the field while it is empty. */
  emptyExtras?: ReactNode;
  /** Rendered in the bottom bar, after the mode switch. */
  barExtras?: ReactNode;
}

/**
 * The single hero input that replaces "Define ideal customer" / "Launch a live
 * demo".
 *
 * Composed like the /build chat card: one surface holding the field, a hairline
 * divider, and a footer bar carrying the mode toggle on the left and the submit
 * pill on the right. Submit lives inside the card so the standalone button
 * below the field could be removed without making Enter the only way to submit,
 * which would be undiscoverable and unreachable by keyboard-only users.
 *
 * The two modes map to the two tools: Idea -> ICP Builder, Product -> Demo
 * Studio. Unlike the old two-CTA hero, picking a mode is optional - Idea is
 * preselected and the field is usable without touching the toggle.
 *
 * Dependency-free and part of the eager hero bundle: it must be visible and
 * typable before the generation island loads. It does not autofocus - that
 * scroll-jumps on mobile and would move the LCP element.
 */
export const HeroIdeaInput = forwardRef<HeroIdeaInputHandle, HeroIdeaInputProps>(function HeroIdeaInput(
  { value, onChange, onSubmit, onFirstFocus, mode, onModeChange, busy = false, disabled = false, emptyExtras, barExtras },
  ref,
) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const hasFocusedRef = useRef(false);
  const [nudge, setNudge] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [launching, setLaunching] = useState(false);
  const config = HERO_MODES[mode];

  // Paused once the field is focused or has content, so the animation never
  // competes with what someone is actually typing.
  const hasValue = value.length > 0;
  const typedPlaceholder = useTypingCarousel(config.placeholders, isFocused || hasValue);
  const showPlaceholder = !hasValue;

  useImperativeHandle(ref, () => ({
    focus: () => textareaRef.current?.focus(),
  }));

  // Auto-grow from 1 row up to MAX_ROWS. Runs in a layout effect so the height
  // is correct before paint and typing never flashes a scrollbar.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    // Empty, the CSS already makes it one row with no scrollbar. Measuring here
    // forced a layout of the whole homepage before its first paint.
    if (!value) {
      el.style.height = "";
      el.style.overflowY = "";
      return;
    }
    el.style.height = "auto";
    const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight) || 30;
    const maxHeight = lineHeight * MAX_ROWS;
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [value]);

  const canSubmit = value.trim().length >= MIN_CHARS && !busy && !disabled;

  /**
   * The CTA is never disabled. A greyed-out button below an empty field reads
   * as broken, and it wastes the click of someone who arrived ready to act -
   * which is the first real intent signal in the funnel.
   *
   * With nothing typed, clicking focuses the field and pulses the card. That
   * focus fires the textarea's onFocus, so `hero_input_focused` - the top of
   * the activation funnel - is recorded from the click itself. No request is
   * sent until there is something to send.
   */
  const handleSubmit = useCallback(() => {
    if (canSubmit) {
      // The button turns into a short progress pill first, so sending reads
      // as one motion into the next page. Reduced motion skips the pause.
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        onSubmit();
        return;
      }
      setLaunching(true);
      window.setTimeout(() => {
        onSubmit();
        setLaunching(false);
      }, LAUNCH_MS);
      return;
    }
    setNudge(true);
    textareaRef.current?.focus();
  }, [canSubmit, onSubmit]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      handleSubmit();
    }
  };

  const handleFocus = () => {
    setIsFocused(true);
    if (hasFocusedRef.current) return;
    hasFocusedRef.current = true;
    onFirstFocus?.();
  };

  // Left/Right arrows move between tabs, per the WAI-ARIA tabs pattern.
  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const current = MODE_ORDER.indexOf(mode);
    const next = event.key === "ArrowRight"
      ? (current + 1) % MODE_ORDER.length
      : (current - 1 + MODE_ORDER.length) % MODE_ORDER.length;
    onModeChange(MODE_ORDER[next]);
  };

  return (
    // data-mode colours the card per mode; data-ready lights the button once
    // there is something to send (approved design A, 2026-12-24).
    <div className="ct-hero__idea" data-mode={mode} data-ready={canSubmit || busy ? "" : undefined}
      data-launching={launching ? "" : undefined}>
      {/* Clicking anywhere on the card focuses the field, as on /build. */}
      <div
        className={`ct-hero__idea-card${nudge ? " is-nudged" : ""}`}
        data-ph-no-capture
        onClick={() => textareaRef.current?.focus()}
        onAnimationEnd={() => setNudge(false)}
      >
        <label className="ct-hero__idea-label" htmlFor="hero-idea-input">
          {config.question}
        </label>

        {/*
          The animated placeholder is an overlay rather than the native
          `placeholder` attribute: a real placeholder cannot render the blinking
          caret that makes the effect read as typing. It is aria-hidden and
          pointer-events:none, so the textarea keeps its own accessible name
          from the label and stays the only thing you can click or focus.
        */}
        <div className="ct-hero__idea-fieldwrap">
          <textarea
            id="hero-idea-input"
            ref={textareaRef}
            className="ct-hero__idea-textarea"
            data-ph-no-capture
            rows={1}
            maxLength={5000}
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={handleFocus}
            onBlur={() => setIsFocused(false)}
          />
          {showPlaceholder ? (
            <div className="ct-hero__idea-ghost" aria-hidden="true">
              {typedPlaceholder}
              {!isFocused ? <span className="ct-hero__idea-caret" /> : null}
            </div>
          ) : null}
        </div>

        {emptyExtras && !hasValue ? emptyExtras : null}

        <div className="ct-hero__idea-bar">
          <div className="ct-hero__idea-modes" role="tablist" aria-label="What stage are you at?">
            {MODE_ORDER.map((option) => (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={mode === option}
                tabIndex={mode === option ? 0 : -1}
                className={`ct-hero__idea-mode${mode === option ? " is-on" : ""}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onModeChange(option);
                }}
                onKeyDown={handleTabKeyDown}
              >
                {HERO_MODES[option].label}
              </button>
            ))}
          </div>

          {barExtras}

          <button
            type="button"
            className="ct-hero__idea-send"
            onClick={(event) => {
              event.stopPropagation();
              handleSubmit();
            }}
            disabled={busy || disabled || launching}
          >
            {launching ? (
              <>
                <BrandLogo size={20} alt="" className="ct-hero__idea-send-logo" />
                <span className="ct-hero__idea-send-label">{mode === "idea" ? "Assessing…" : "Building…"}</span>
              </>
            ) : (
              <>
                <span className="ct-hero__idea-send-label">{busy ? "Working…" : config.cta}</span>
                <svg
                  className="ct-hero__idea-send-arrow"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  aria-hidden="true"
                >
                  <line x1="5" y1="12" x2="18" y2="12" />
                  <polyline points="12 6 18 12 12 18" />
                </svg>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
});

export default HeroIdeaInput;

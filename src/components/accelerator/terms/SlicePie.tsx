import type { CSSProperties } from 'react';
import type { EquitySlice } from '@/data/acceleratorTermsPage';

const RADIUS = 48;

/** A wedge of the 100×100 pie, between two percentages, clockwise from the top. */
const wedge = (from: number, to: number) => {
  const point = (percent: number) => {
    const angle = (percent / 100) * 2 * Math.PI;
    return `${(50 + RADIUS * Math.sin(angle)).toFixed(2)} ${(50 - RADIUS * Math.cos(angle)).toFixed(2)}`;
  };
  return `M50 50L${point(from)}A${RADIUS} ${RADIUS} 0 ${to - from > 50 ? 1 : 0} 1 ${point(to)}Z`;
};

/**
 * One company as a pie, with the published share cut out. Whole when the
 * program takes no equity, dashed when it publishes no percentage. Decorative:
 * the figure is always written next to it.
 */
export function SlicePie({ slice, whole = false, className }: { slice: EquitySlice | null; whole?: boolean; className?: string }) {
  const middle = slice ? (slice.high / 100) * Math.PI : 0;
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <circle className={slice || whole ? 'slice-pie-full' : 'slice-pie-unknown'} cx="50" cy="50" r={RADIUS} />
      {slice && (
        <g
          className="slice-pie-cut"
          style={{ '--pull-x': `${(8 * Math.sin(middle)).toFixed(1)}px`, '--pull-y': `${(-8 * Math.cos(middle)).toFixed(1)}px` } as CSSProperties}
        >
          {slice.high > slice.low && <path className="slice-pie-range" d={wedge(slice.low, slice.high)} />}
          <path className="slice-pie-share" d={wedge(0, slice.low)} />
        </g>
      )}
    </svg>
  );
}

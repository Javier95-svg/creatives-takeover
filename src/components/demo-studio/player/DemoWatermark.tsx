import logo44 from '@/assets/ct-logo-small-44.webp';
import logo88 from '@/assets/ct-logo-small-88.webp';
import { cn } from '@/lib/utils';

/**
 * The brand mark on every demo: logo and name, like the ICP draft's. Only
 * Rising and Pro owners can hide it, and the database decides that
 * (demo_show_watermark_v1); this component only draws it. It always sits on its
 * own dark plate, so it uses the logo made for dark surfaces in both themes.
 *
 * The site-wide 44px touch rule would make it cover a phone-sized demo, so the
 * badge opts out and an invisible margin (after:) keeps it easy to tap.
 */
export default function DemoWatermark({ className }: { className?: string }) {
  return (
    <a
      href="https://creatives-takeover.com/demo-studio"
      target="_blank"
      rel="noopener noreferrer"
      data-demo-watermark
      aria-label="Made with Creatives Takeover"
      className={cn(
        "absolute z-10 inline-flex !min-h-0 !min-w-0 items-center gap-1 rounded-full bg-slate-950/75 py-0.5 pl-1 pr-2 text-white/90 shadow-lg after:absolute after:-inset-2.5 after:content-[''] sm:gap-2 sm:py-1 sm:pl-1.5 sm:pr-3 backdrop-blur transition hover:bg-slate-950/90 hover:text-white",
        className,
      )}
    >
      <img src={logo44} srcSet={`${logo44} 1x, ${logo88} 2x`} alt="" width={22} height={22} draggable={false} className="h-4 w-4 shrink-0 sm:h-[22px] sm:w-[22px]" />
      <span className="whitespace-nowrap text-[10px] font-semibold leading-4 sm:text-xs">Creatives Takeover</span>
    </a>
  );
}

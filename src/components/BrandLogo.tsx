import ctLogoDark44 from "@/assets/ct-logo-small-44.webp";
import ctLogoDark88 from "@/assets/ct-logo-small-88.webp";
import ctLogoDark132 from "@/assets/ct-logo-small-132.webp";
import ctLogoLight44 from "@/assets/ct-logo-small-44-light.webp";
import ctLogoLight88 from "@/assets/ct-logo-small-88-light.webp";
import ctLogoLight132 from "@/assets/ct-logo-small-132-light.webp";
import { cn } from "@/lib/utils";

type BrandLogoProps = {
  className?: string;
  /** Displayed size in CSS pixels; the files cover it up to 3x. */
  size?: number;
  alt?: string;
};

/**
 * The knot logo with its rim matched to the theme: a dark rim on light pages,
 * a silver rim on dark ones (Javier, 2026-12-17). Both images are tiny and only
 * the one for the current theme is displayed. The files come from
 * scripts/generate-brand-logo.mjs.
 */
export function BrandLogo({ className, size = 44, alt = "Creatives Takeover" }: BrandLogoProps) {
  return (
    <>
      <img
        src={ctLogoLight44}
        srcSet={`${ctLogoLight44} 1x, ${ctLogoLight88} 2x, ${ctLogoLight132} 3x`}
        alt={alt}
        width={size}
        height={size}
        decoding="async"
        className={cn(className, "dark:hidden")}
      />
      <img
        src={ctLogoDark44}
        srcSet={`${ctLogoDark44} 1x, ${ctLogoDark88} 2x, ${ctLogoDark132} 3x`}
        alt={alt}
        width={size}
        height={size}
        decoding="async"
        className={cn(className, "hidden dark:block")}
      />
    </>
  );
}

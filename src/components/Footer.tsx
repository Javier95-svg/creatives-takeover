import { Link } from "react-router-dom";
import { Mail, Linkedin, Instagram, Youtube } from "lucide-react";
import { useWorkspaceFrame } from '@/contexts/WorkspaceFrameContext';
import { openCookieSettings } from '@/lib/consent';

// Mirrored by FOOTER_PRODUCT_LINKS in scripts/generate-prerendered-pages.mjs.
const PRODUCT_LINKS = [
  { href: "/enterprise/applicant-acquisition", label: "Applicant Acquisition Loop" },
  { href: "/enterprise/cohort-tracking", label: "Cohort Tracking System" },
  { href: "/demo", label: "Pulse Workspace" },
  { href: "/founder-id", label: "Founder ID" },
  { href: "/mentorship", label: "Mentor Network" },
] as const;

const Footer = () => {
  const workspace = useWorkspaceFrame();
  const year = new Date().getFullYear();
  if (workspace) return null;

  return (
    <footer className="relative bg-background border-t border-border/60">
      <div className="container mx-auto px-4 sm:px-6 py-8 sm:py-12 relative">
        <div className="grid gap-6 sm:gap-8 grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1.35fr_1.15fr_0.9fr_1.35fr]">
          <section aria-labelledby="footer-address">
            <p className="text-sm text-muted-foreground">
              Creatives Takeover Ltd is a company registered in England and Wales (Company No. 16741912).
            </p>
            <h2 id="footer-address" className="mt-4 text-sm font-semibold font-space-grotesk tracking-wide text-foreground">Registered Office</h2>
            <address className="mt-3 text-sm text-muted-foreground not-italic">
              71-75, Shelton Street<br />
              Covent Garden<br />
              London, WC2H 9JQ<br />
              United Kingdom
            </address>
          </section>

          <section aria-labelledby="footer-contact">
            <h2 id="footer-contact" className="text-sm font-semibold font-space-grotesk tracking-wide text-foreground">Contact</h2>
            <p className="mt-3 text-sm text-muted-foreground">Questions or feedback? We’d love to hear from you.</p>
            <a
              href="mailto:javier@creatives-takeover.com"
              className="mt-4 inline-flex items-center gap-2 text-sm min-h-[44px] py-2 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm transition-colors"
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
              javier@creatives-takeover.com
            </a>
            <a
              href="mailto:admin@creatives-takeover.com"
              className="mt-2 inline-flex items-center gap-2 text-sm min-h-[44px] py-2 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm transition-colors"
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
              admin@creatives-takeover.com
            </a>
          </section>

          {/* The main product pages, as real sitewide links: the navbar's
              dropdowns only exist once opened, so without this Google saw no
              link to them on most pages and offered About and Co-Founder as
              the brand result's sitelinks instead. */}
          <nav aria-labelledby="footer-product">
            <h2 id="footer-product" className="text-sm font-semibold font-space-grotesk tracking-wide text-foreground">Product</h2>
            <ul className="mt-3 space-y-0 text-sm">
              {PRODUCT_LINKS.map((item) => (
                <li key={item.href}>
                  <Link className="inline-flex items-center min-h-[40px] py-1.5 hover:underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm transition-colors" to={item.href}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-labelledby="footer-legal">
            <h2 id="footer-legal" className="text-sm font-semibold font-space-grotesk tracking-wide text-foreground">Legal</h2>
            <ul className="mt-3 space-y-0 text-sm">
              <li>
                <Link className="inline-flex items-center min-h-[40px] py-1.5 hover:underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm transition-colors" to="/privacy-policy">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link className="inline-flex items-center min-h-[40px] py-1.5 hover:underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm transition-colors" to="/data-privacy">
                  Data Privacy
                </Link>
              </li>
              <li>
                <Link className="inline-flex items-center min-h-[40px] py-1.5 hover:underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm transition-colors" to="/terms">
                  Terms of Service
                </Link>
              </li>
              <li>
                <button type="button" onClick={openCookieSettings} className="inline-flex items-center min-h-[40px] py-1.5 hover:underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm transition-colors">
                  Cookie settings
                </button>
              </li>
            </ul>
          </nav>

          <nav aria-labelledby="footer-social" className="text-center">
            <h2 id="footer-social" className="text-sm font-semibold font-space-grotesk tracking-wide text-foreground">Follow Us</h2>
            <ul className="mt-3 flex flex-wrap items-center justify-center gap-1">
              {/* Instagram */}
              <li className="flex items-center">
                <a
                  href="https://www.instagram.com/creativestakeover.official/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  className="flex items-center justify-center p-2 min-h-[44px] min-w-[44px] rounded-lg hover:bg-muted/50 hover:scale-105 transition-all touch-manipulation"
                >
                  <Instagram className="h-5 w-5 text-pink-500 hover:text-pink-400 transition-colors" />
                </a>
              </li>
              
              {/* TikTok */}
              <li>
                <a
                  href="https://www.tiktok.com/@creatives_rule"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="TikTok"
                  className="flex items-center justify-center p-2 min-h-[44px] min-w-[44px] rounded-lg hover:bg-muted/50 hover:scale-105 transition-all touch-manipulation"
                >
                  <svg className="h-5 w-5 text-foreground hover:text-muted-foreground transition-colors" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"/>
                  </svg>
                </a>
              </li>
              
              {/* LinkedIn */}
              <li className="flex items-center">
                <a
                  href="https://www.linkedin.com/company/creatives-takeover"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="LinkedIn"
                  className="flex items-center justify-center p-2 min-h-[44px] min-w-[44px] rounded-lg hover:bg-muted/50 hover:scale-105 transition-all touch-manipulation"
                >
                  <Linkedin className="h-5 w-5 text-planning hover:text-planning/80 transition-colors" />
                </a>
              </li>
              
              {/* X */}
              <li className="flex items-center">
                <a
                  href="https://x.com/Creatives_Rule"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="X"
                  className="flex items-center justify-center p-2 min-h-[44px] min-w-[44px] rounded-lg hover:bg-muted/50 hover:scale-105 transition-all touch-manipulation"
                >
                  <svg className="h-5 w-5 text-foreground hover:text-muted-foreground transition-colors" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                  </svg>
                </a>
              </li>
              
              {/* YouTube */}
              <li className="flex items-center">
                <a
                  href="https://www.youtube.com/@CreativesTakeover"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="YouTube"
                  className="flex items-center justify-center p-2 min-h-[44px] min-w-[44px] rounded-lg hover:bg-muted/50 hover:scale-105 transition-all touch-manipulation"
                >
                  <Youtube className="h-5 w-5 text-action hover:text-action/80 transition-colors" />
                </a>
              </li>
            </ul>
            <div className="mt-4 flex justify-center">
              <a href="https://appboard.pro/product/creatives-takeover/" target="_blank" rel="noopener">
                <img
                  src="https://api.appboard.pro/api/product/name/creatives-takeover/badge.svg?style=race&period=day&key=2026-12-16&layout=full&theme=light"
                  alt="Creatives Takeover — Product of the Day (Dec 16, 2026) on AppBoard"
                  width={413}
                  height={72}
                  loading="lazy"
                  decoding="async"
                  style={{ maxWidth: "100%", height: "auto" }}
                />
              </a>
            </div>
          </nav>
        </div>

        {/* RGB gradient divider */}
        <div className="mt-8 pt-8 border-t border-border/40" />
        <div className="mt-6 text-xs text-muted-foreground text-center">
          <span className="font-semibold">&copy; {year} Creatives Takeover Ltd.</span> All rights reserved.
        </div>
      </div>
    </footer>
  );
};

export default Footer;

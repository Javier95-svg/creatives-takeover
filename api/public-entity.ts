import {
  DEFAULT_IMAGE,
  SITE_NAME,
  SITE_ORIGIN,
  breadcrumb,
  escapeHtml,
  generateSlug,
  renderSeoDocument,
  type PublicSeoDocument,
} from './_seo';
import { fetchLaunchProject, launchDocument, launchUrlFor } from './_launch';

export const config = { runtime: 'edge' };

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'https://rcjlaybjnozqbsoxzboa.supabase.co';
const SUPABASE_KEY = process.env.VITE_SUPABASE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
const apiHeaders = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' };

type EntityType = 'marketplace' | 'service' | 'mentor' | 'cofounder' | 'profile' | 'launch' | 'launches' | 'demo' | 'score' | 'shared';

async function getJson(path: string): Promise<any> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: apiHeaders });
  if (!response.ok) return null;
  return response.json();
}

async function postRpc(name: string, body: object): Promise<any> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: apiHeaders,
    body: JSON.stringify(body),
  });
  if (!response.ok) return null;
  return response.json();
}

function organizationRef() {
  return { '@id': `${SITE_ORIGIN}/#organization` };
}

function marketplaceDocument(services: any[]): PublicSeoDocument {
  const canonical = `${SITE_ORIGIN}/marketplace`;
  const items = services.map((service, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    item: {
      '@type': 'Service',
      '@id': `${SITE_ORIGIN}/marketplace/${service.slug}#service`,
      name: service.name,
      description: service.description,
      url: `${SITE_ORIGIN}/marketplace/${service.slug}`,
      serviceType: service.category,
      provider: service.delivered_by_name ? { '@type': 'Person', name: service.delivered_by_name } : organizationRef(),
    },
  }));
  return {
    title: 'Founder Service Marketplace | Creatives Takeover',
    description: 'Browse founder-ready services for sales, marketing, operations, automation, and technical support from specialists who understand early-stage companies.',
    canonical,
    schema: [
      breadcrumb([{ name: 'Home', url: '/' }, { name: 'Founder Service Marketplace', url: '/marketplace' }]),
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        '@id': `${canonical}#collection`,
        name: 'Founder Service Marketplace',
        description: 'Curated startup services for early-stage founders.',
        url: canonical,
        isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
        mainEntity: { '@type': 'ItemList', '@id': `${canonical}#items`, numberOfItems: items.length, itemListElement: items },
      },
    ],
    fallbackHtml: `<header><p>${SITE_NAME}</p></header><article><h1>Founder services that move the business forward</h1><p>Compare curated startup services and contact specialists for practical execution support.</p><section><h2>Active founder services</h2><ul>${services.map((service) => `<li><a href="/marketplace/${escapeHtml(service.slug)}">${escapeHtml(service.name)}</a> — ${escapeHtml(service.description)}</li>`).join('')}</ul></section></article>`,
  };
}

function serviceDocument(service: any): PublicSeoDocument {
  const path = `/marketplace/${service.slug}`;
  const canonical = `${SITE_ORIGIN}${path}`;
  const description = String(service.description || `${service.name} on the Creatives Takeover founder service marketplace.`);
  return {
    title: `${service.name} | Founder Service Marketplace`,
    description,
    canonical,
    image: service.banner_url,
    schema: [
      breadcrumb([{ name: 'Home', url: '/' }, { name: 'Marketplace', url: '/marketplace' }, { name: service.name, url: path }]),
      {
        '@context': 'https://schema.org', '@type': 'Service', '@id': `${canonical}#service`, name: service.name,
        description, url: canonical, image: service.banner_url || DEFAULT_IMAGE, serviceType: service.category, areaServed: 'Worldwide',
        provider: service.delivered_by_name ? { '@type': 'Person', name: service.delivered_by_name } : organizationRef(),
      },
    ],
    fallbackHtml: `<article><p><a href="/marketplace">Founder Service Marketplace</a></p><h1>${escapeHtml(service.name)}</h1>${service.delivered_by_name ? `<p>Delivered by ${escapeHtml(service.delivered_by_name)}</p>` : ''}<p>${escapeHtml(description)}</p><h2>Service category</h2><p>${escapeHtml(service.category)}</p></article>`,
  };
}

function mentorDocument(mentor: any): PublicSeoDocument {
  const slug = generateSlug(mentor.name);
  const path = `/mentorship/${slug}`;
  const canonical = `${SITE_ORIGIN}${path}`;
  const description = String(mentor.bio || `${mentor.name} is a startup mentor on Creatives Takeover.`);
  const sameAs = [mentor.linkedin_url, mentor.twitter_x_url, mentor.website_url].filter(Boolean);
  const person = {
    '@context': 'https://schema.org', '@type': 'Person', '@id': `${canonical}#person`, name: mentor.name,
    description, url: canonical, image: mentor.picture || DEFAULT_IMAGE, jobTitle: 'Startup Mentor', sameAs,
    knowsAbout: Array.isArray(mentor.expertise) ? mentor.expertise : [],
  };
  return {
    title: `${mentor.name} | Startup Mentor`, description, canonical, image: mentor.picture,
    schema: [breadcrumb([{ name: 'Home', url: '/' }, { name: 'Mentorship', url: '/mentorship' }, { name: mentor.name, url: path }]), person, {
      '@context': 'https://schema.org', '@type': 'ProfilePage', '@id': `${canonical}#webpage`, name: `${mentor.name} — Startup Mentor`,
      description, url: canonical, mainEntity: { '@id': `${canonical}#person` }, isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
    }],
    fallbackHtml: `<article><p><a href="/mentorship">Startup Mentor Marketplace</a></p><h1>${escapeHtml(mentor.name)}</h1><p>${escapeHtml(description)}</p>${Array.isArray(mentor.expertise) && mentor.expertise.length ? `<h2>Areas of expertise</h2><ul>${mentor.expertise.map((item: string) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : ''}</article>`,
  };
}

function profileDocument(profile: any): PublicSeoDocument {
  const path = `/profile/${profile.username}`;
  const canonical = `${SITE_ORIGIN}${path}`;
  const name = profile.full_name || profile.username;
  const description = String(profile.positioning_line || profile.bio || `${name} is a founder on Creatives Takeover.`);
  // The card served by api/og-profile.tsx; robots.txt keeps scrapers out of /api/.
  const shareImage = `${SITE_ORIGIN}/og/profile/${encodeURIComponent(profile.username)}?v=4`;
  // Founder and builder profiles are Founder IDs (src/lib/founderId.ts).
  const noun = !profile.user_type || profile.user_type === 'founder' || profile.user_type === 'builder' ? 'Founder ID' : 'Profile';
  const person = {
    '@context': 'https://schema.org', '@type': 'Person', '@id': `${canonical}#person`, name, description,
    url: canonical, image: profile.avatar_url || DEFAULT_IMAGE,
    sameAs: [profile.website_url, profile.linkedin_url, profile.twitter_url, profile.github_url].filter(Boolean),
    ...(profile.startup_name ? { worksFor: { '@type': 'Organization', name: profile.startup_name } } : {}),
  };
  return {
    title: `${name} | ${noun}`, description, canonical, image: shareImage, imageWidth: 1200, imageHeight: 630, indexable: profile.seo_indexable === true,
    schema: [breadcrumb([{ name: 'Home', url: '/' }, { name, url: path }]), person, {
      '@context': 'https://schema.org', '@type': 'ProfilePage', '@id': `${canonical}#webpage`, name: `${name} — ${noun}`,
      description, url: canonical, mainEntity: { '@id': `${canonical}#person` }, isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
    }],
    fallbackHtml: `<article><h1>${escapeHtml(name)}</h1>${profile.positioning_line ? `<p>${escapeHtml(profile.positioning_line)}</p>` : ''}${profile.bio ? `<h2>About</h2><p>${escapeHtml(profile.bio)}</p>` : ''}${profile.startup_name ? `<h2>Building</h2><p>${escapeHtml(profile.startup_name)}${profile.startup_tagline ? ` — ${escapeHtml(profile.startup_tagline)}` : ''}</p>` : ''}${profile.startup_description ? `<p>${escapeHtml(profile.startup_description)}</p>` : ''}</article>`,
  };
}

function cofounderDocument(listing: any): PublicSeoDocument {
  const path = `/co-founder/listing/${listing.id}`;
  const canonical = `${SITE_ORIGIN}${path}`;
  const description = String(listing.summary || listing.headline);
  return {
    title: `${listing.headline} | Co-Founder Marketplace`, description, canonical,
    schema: [breadcrumb([{ name: 'Home', url: '/' }, { name: 'Co-Founder Marketplace', url: '/co-founder' }, { name: listing.headline, url: path }]), {
      '@context': 'https://schema.org', '@type': 'WebPage', '@id': `${canonical}#webpage`, name: listing.headline,
      description, url: canonical, datePublished: listing.publishedAt, dateModified: listing.updatedAt,
      about: listing.startupName ? { '@type': 'Organization', name: listing.startupName } : { '@type': 'Thing', name: 'Co-founder opportunity' },
      isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
    }],
    fallbackHtml: `<article><p><a href="/co-founder">Co-Founder Marketplace</a></p><h1>${escapeHtml(listing.headline)}</h1>${listing.startupName ? `<p>${escapeHtml(listing.startupName)}</p>` : ''}<p>${escapeHtml(description)}</p>${Array.isArray(listing.skillsOffered) ? `<h2>Skills offered</h2><ul>${listing.skillsOffered.map((item: string) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : ''}${Array.isArray(listing.skillsSought) ? `<h2>Skills sought</h2><ul>${listing.skillsSought.map((item: string) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : ''}</article>`,
  };
}

// Minimum listed launches before /launches is worth indexing. A three-card
// gallery is thin content that also advertises that nobody uses the product.
// Mirrored in src/pages/demo-studio/LaunchGalleryPage.tsx — the edge runtime
// cannot import from src/, so keep the two in sync by hand.
const MIN_GALLERY_SIZE = 12;


function launchesDocument(projects: any[]): PublicSeoDocument {
  const canonical = `${SITE_ORIGIN}/launches`;
  const description = 'Real products founders are validating right now on Creatives Takeover. Each launch page carries an interactive demo, a founder pitch, and an early access list.';
  const items = projects.map((project, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    item: {
      '@type': 'WebPage',
      '@id': `${launchUrlFor(project.slug)}#webpage`,
      name: project.name,
      description: project.tagline || project.name,
      url: launchUrlFor(project.slug),
    },
  }));
  return {
    title: 'Founder Launches | Creatives Takeover',
    description,
    canonical,
    // Below the threshold the page renders a "be one of the first" state, which
    // is not worth indexing.
    indexable: projects.length >= MIN_GALLERY_SIZE,
    schema: [
      breadcrumb([{ name: 'Home', url: '/' }, { name: 'Founder Launches', url: '/launches' }]),
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        '@id': `${canonical}#collection`,
        name: 'Founder Launches',
        description,
        url: canonical,
        isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
        mainEntity: { '@type': 'ItemList', '@id': `${canonical}#items`, numberOfItems: items.length, itemListElement: items },
      },
    ],
    fallbackHtml: `<header><p>${SITE_NAME}</p></header><article><h1>Founder launches</h1><p>${escapeHtml(description)}</p>${projects.length ? `<section><h2>Live launches</h2><ul>${projects.map((project) => `<li><a href="${launchUrlFor(project.slug)}">${escapeHtml(project.name)}</a>${project.tagline ? ` — ${escapeHtml(project.tagline)}` : ''}</li>`).join('')}</ul></section>` : ''}<p><a href="/demo-studio">Build your own launch page free</a></p></article>`,
  };
}

/**
 * Usernames keep their capitals (108 Founder IDs had some on 2026-10-18), and
 * links arrive in whatever case they were typed, so the lookup ignores case.
 * Exact match first; the case-insensitive match only accepts characters a
 * username can hold, with LIKE's _ escaped, so it can never act as a pattern.
 */
async function findPublicProfile(username: string): Promise<any | null> {
  if (!/^[A-Za-z0-9_]{1,64}$/.test(username)) return null;
  const exact = await getJson(`public_profiles?username=eq.${encodeURIComponent(username)}&select=*&limit=1`);
  if (Array.isArray(exact) && exact[0]) return exact[0];
  const pattern = encodeURIComponent(username.replace(/_/g, '\\_'));
  const loose = await getJson(`public_profiles?username=ilike.${pattern}&select=*&limit=1`);
  return Array.isArray(loose) && loose[0] ? loose[0] : null;
}

const clip = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

const sharedPage = (path: string, title: string, description: string, image?: string): PublicSeoDocument => ({
  title, description, canonical: `${SITE_ORIGIN}${path}`, indexable: false,
  ...(image ? { image, imageWidth: 1200, imageHeight: 630 } : {}),
  schema: { '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: `${SITE_ORIGIN}${path}` },
  fallbackHtml: `<article><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p></article>`,
});

/**
 * An idea score someone chose to share. Guests' scores come from the edge
 * function and members' from the shared-results lookup; both hand over the card
 * only. If neither store answers, the page still opens with a plain preview:
 * a hiccup must not turn a link someone posted into "Page not found".
 */
async function scoreDocument(slug: string): Promise<PublicSeoDocument | null> {
  const path = `/idea/${slug}`;
  const unavailable = sharedPage(path, 'A startup idea score', 'See how this startup idea scored on Creatives Takeover.');
  let card: any = null;
  try {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/guest-activation-artifacts`, {
      method: 'POST', headers: apiHeaders, body: JSON.stringify({ operation: 'read_score', shareSlug: slug }),
    });
    if (response.status >= 500 || response.status === 429) return unavailable;
    if (response.ok) card = (await response.json())?.scoreCard ?? null;
  } catch { return unavailable; }
  if (!card) {
    const shared = await postRpc('get_shared_output_v1', { p_slug: slug });
    if (shared?.source_type === 'icp_score') card = shared.snapshot?.scoreCard ?? null;
  }
  if (!card || typeof card.displayScore !== 'number') return null;
  const about = clip(card.idea || card.roleLine, 110);
  return sharedPage(path, `This startup idea scored ${card.displayScore}/100`,
    [about, clip(card.verdictLabel, 40)].filter(Boolean).join(' · ') || 'Score your own idea free.',
    `${SITE_ORIGIN}/og/idea/${slug}`);
}

/** A PMF Lab or GTM Strategist result shared by link. Always out of search. */
async function sharedDocument(slug: string): Promise<PublicSeoDocument | null> {
  const shared = await postRpc('get_shared_output_v1', { p_slug: slug });
  if (!shared || shared.source_type === 'icp_score') return null;
  return sharedPage(`/share/${slug}`, clip(shared.title, 90), clip(shared.summary, 160));
}

/** A shared demo gets its own title and preview card, and stays out of search: it is a founder's draft, not our content. */
async function demoDocument(publicId: string): Promise<PublicSeoDocument | null> {
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(publicId)) return null;
  const rows = await getJson(`demo_studio_demos?public_id=eq.${encodeURIComponent(publicId)}&status=eq.published&select=*&limit=1`);
  const demo = Array.isArray(rows) ? rows[0] : null;
  if (!demo) return null;
  const name = String(demo.prototype?.productName || demo.title || 'Product').slice(0, 80);
  const description = String(demo.prototype?.tagline || `Click through a short demo of ${name}.`).slice(0, 160);
  const canonical = `${SITE_ORIGIN}/demo/${publicId}`;
  return {
    title: `${name}, a demo you can click through`, description, canonical,
    // The version makes networks fetch a fresh card after the founder edits the demo.
    image: `${SITE_ORIGIN}/og/demo/${publicId}?v=${Date.parse(demo.updated_at) || 0}`, imageWidth: 1200, imageHeight: 630,
    indexable: false,
    schema: { '@context': 'https://schema.org', '@type': 'WebPage', name, description, url: canonical },
    fallbackHtml: `<article><h1>${escapeHtml(name)}</h1><p>${escapeHtml(description)}</p></article>`,
  };
}

async function loadDocument(type: EntityType, slug: string, rawSlug: string = slug): Promise<PublicSeoDocument | null> {
  if (type === 'marketplace') {
    const services = await getJson('services?is_active=eq.true&select=slug,name,description,category,delivered_by_name,banner_url&order=is_featured.desc,name.asc');
    return marketplaceDocument(Array.isArray(services) ? services : []);
  }
  if (type === 'launches') {
    const projects = await getJson('demo_studio_projects?launch_published=eq.true&launch_listed=eq.true&search_approved=eq.true&select=slug,name,tagline,logo_url,category,updated_at&order=updated_at.desc&limit=60');
    return launchesDocument(Array.isArray(projects) ? projects : []);
  }
  if (!slug) return null;
  if (type === 'launch') {
    const project = await fetchLaunchProject(slug);
    return project ? launchDocument(project) : null;
  }
  if (type === 'demo') return demoDocument(rawSlug);
  if (type === 'score') return scoreDocument(slug);
  if (type === 'shared') return sharedDocument(slug);
  if (type === 'service') {
    // Column grants on services (Nov 2026): select=* is denied for anon, so name the columns serviceDocument reads.
    const rows = await getJson(`services?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=slug,name,description,category,delivered_by_name,banner_url&limit=1`);
    return Array.isArray(rows) && rows[0] ? serviceDocument(rows[0]) : null;
  }
  if (type === 'mentor') {
    const rows = await getJson('mentors?is_active=eq.true&select=id,name,picture,bio,expertise,linkedin_url,twitter_x_url,website_url,updated_at');
    const mentor = Array.isArray(rows) ? rows.find((item) => generateSlug(item.name) === slug) : null;
    return mentor ? mentorDocument(mentor) : null;
  }
  if (type === 'profile') {
    const profile = await findPublicProfile(rawSlug);
    return profile ? profileDocument(profile) : null;
  }
  const result = await postRpc('browse_cofounder_listings_v1', { p_filters: { listingId: slug, includeOwn: true }, p_limit: 1, p_cursor: null });
  const listing = result && Array.isArray(result.items) ? result.items[0] : null;
  return listing ? cofounderDocument(listing) : null;
}

export default async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const type = (url.searchParams.get('type') || '') as EntityType;
  const rawSlug = (url.searchParams.get('slug') || '').trim();
  const slug = rawSlug.toLowerCase();
  const shellResponse = await fetch(`${url.origin}/index.html`, { headers: { 'x-public-entity': '1' } });
  const shell = await shellResponse.text();
  if (!SUPABASE_KEY || !['marketplace', 'service', 'mentor', 'cofounder', 'profile', 'launch', 'launches', 'demo', 'score', 'shared'].includes(type)) {
    return new Response(shell, { status: 500, headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex' } });
  }
  const document = await loadDocument(type, slug, rawSlug);
  if (!document) {
    const notFound = renderSeoDocument(shell, {
      title: `Page not found | ${SITE_NAME}`,
      description: 'The requested public profile or listing is unavailable.',
      canonical: `${SITE_ORIGIN}${url.pathname}`,
      indexable: false,
      schema: { '@context': 'https://schema.org', '@type': 'WebPage', name: 'Page not found' },
      fallbackHtml: '<article><h1>Page not found</h1><p>This public profile or listing is unavailable.</p></article>',
    });
    return new Response(notFound, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, s-maxage=60', 'x-robots-tag': 'noindex,follow' } });
  }
  if (type === 'profile' && url.searchParams.get('card') === '4') {
    // Keep the new share URL distinct from X's cached previous preview.
    // Search engines still receive the normal, unversioned canonical URL.
    document.shareUrl = `${document.canonical}?card=4`;
  }
  const html = renderSeoDocument(shell, document);
  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // A link its owner turned off should stop previewing within a minute.
      'cache-control': type === 'score' || type === 'shared' ? 'public, s-maxage=60' : 'public, s-maxage=300, stale-while-revalidate=3600',
      'x-robots-tag': document.indexable === false ? 'noindex,follow' : 'index,follow',
    },
  });
}

import { Helmet } from 'react-helmet-async';

interface SEOProps {
  title: string;
  description: string;
  keywords?: string;
  image?: string;
  imageWidth?: number;
  imageHeight?: number;
  url?: string;
  type?: 'website' | 'article' | 'product';
  author?: string;
  publishedTime?: string;
  modifiedTime?: string;
  canonical?: string;
  noindex?: boolean;
  structuredData?: object | object[];
  googleSiteVerification?: string;
}

/**
 * Reusable SEO component for consistent meta tags across all pages
 * Automatically generates: meta tags, Open Graph, Twitter cards, canonical URLs, structured data
 */
const SEO = ({
  title,
  description,
  keywords,
  image = 'https://creatives-takeover.com/og-founders-compass-2026-09.png',
  imageWidth = 1200,
  imageHeight = 630,
  url,
  type = 'website',
  author,
  publishedTime,
  modifiedTime,
  canonical,
  noindex = false,
  structuredData,
  googleSiteVerification,
}: SEOProps) => {
  // Retained in the public interface for backwards compatibility. Search
  // engines do not use meta keywords, so the component deliberately omits it.
  void keywords;
  const baseUrl = 'https://creatives-takeover.com';
  const pathname = url ?? (typeof window === 'undefined' ? '/' : window.location.pathname);
  const fullUrl = `${baseUrl}${pathname}`;
  const canonicalUrl = canonical || fullUrl;
  const fullImageUrl = image.startsWith('http') ? image : `${baseUrl}${image}`;

  // Ensure title is optimized length (50-60 chars)
  const optimizedTitle = title.length > 60 ? `${title.substring(0, 57)}...` : title;
  
  // Ensure description is optimized length (150-160 chars)
  const optimizedDescription = description.length > 160 
    ? `${description.substring(0, 157)}...` 
    : description;

  return (
    <Helmet>
      {/* Basic Meta Tags */}
      <title>{optimizedTitle}</title>
      <meta name="description" content={optimizedDescription} />
      {/* `keywords` remains an input for schema/editorial consumers, but modern
          search engines ignore the obsolete meta-keywords tag. */}
      {author && <meta name="author" content={author} />}
      {noindex && <meta name="robots" content="noindex,nofollow" />}
      {googleSiteVerification && <meta name="google-site-verification" content={googleSiteVerification} />}
      
      {/* Canonical URL */}
      <link rel="canonical" href={canonicalUrl} />
      
      {/* Open Graph Tags */}
      <meta property="og:title" content={optimizedTitle} />
      <meta property="og:description" content={optimizedDescription} />
      <meta property="og:type" content={type} />
      <meta property="og:url" content={fullUrl} />
      <meta property="og:image" content={fullImageUrl} />
      <meta property="og:image:secure_url" content={fullImageUrl} />
      <meta property="og:image:width" content={String(imageWidth)} />
      <meta property="og:image:height" content={String(imageHeight)} />
      <meta property="og:image:alt" content={optimizedTitle} />
      <meta property="og:locale" content="en_US" />
      <meta property="og:site_name" content="Creatives Takeover" />
      {publishedTime && <meta property="article:published_time" content={publishedTime} />}
      {modifiedTime && <meta property="article:modified_time" content={modifiedTime} />}
      {author && type === 'article' && <meta property="article:author" content={author} />}
      
      {/* Twitter Card Tags */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={optimizedTitle} />
      <meta name="twitter:description" content={optimizedDescription} />
      <meta name="twitter:image" content={fullImageUrl} />
      <meta name="twitter:image:alt" content={optimizedTitle} />
      <meta name="twitter:site" content="@Creatives_Rule" />
      <meta name="twitter:creator" content="@Creatives_Rule" />
      
      {/* Structured Data (JSON-LD) */}
      {structuredData && (
        <script type="application/ld+json">
          {JSON.stringify(Array.isArray(structuredData) ? structuredData : [structuredData])}
        </script>
      )}
    </Helmet>
  );
};

export default SEO;

// The founder's own profiles, so engines can tie the byline to one verifiable person.
// Mirrors the About page (MeetTheTeam.tsx).
export const FOUNDER_SAME_AS = [
  "https://www.linkedin.com/in/javier-digital-marketing/",
  "https://x.com/JavierForge",
];

// Helper function to create Organization schema
export const createOrganizationSchema = () => ({
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": "https://creatives-takeover.com/#organization",
  "name": "Creatives Takeover",
  "url": "https://creatives-takeover.com",
  "logo": "https://creatives-takeover.com/favicon-192x192.png",
  "description": "Creatives Takeover is a startup development platform for first-time founders, connecting customer clarity, validation, MVP building, go-to-market execution, traction, and fundraising preparation.",
  "founder": {
    "@type": "Person",
    "@id": "https://creatives-takeover.com/about#founder",
    "name": "Javier Alonso",
    "jobTitle": "Founder and CEO",
    "url": "https://creatives-takeover.com/about#founder",
    "sameAs": FOUNDER_SAME_AS
  },
  "sameAs": [
    "https://x.com/Creatives_Rule",
    "https://www.linkedin.com/company/creatives-takeover",
    "https://www.instagram.com/creativestakeover.official/",
    "https://www.youtube.com/@CreativesTakeover",
    "https://www.tiktok.com/@creatives_rule"
  ],
  "contactPoint": {
    "@type": "ContactPoint",
    "contactType": "Customer Support",
    "email": "support@creatives-takeover.com"
  }
});

// Helper function to create WebSite schema with search
export const createWebSiteSchema = () => ({
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": "https://creatives-takeover.com/#website",
  "name": "Creatives Takeover",
  "alternateName": "creatives-takeover.com",
  "url": "https://creatives-takeover.com/",
  "potentialAction": {
    "@type": "SearchAction",
    "target": { "@type": "EntryPoint", "urlTemplate": "https://creatives-takeover.com/startup-pedia?q={search_term_string}" },
    "query-input": "required name=search_term_string"
  }
});

// Helper function to create Breadcrumb schema
export const createBreadcrumbSchema = (items: Array<{ name: string; url: string }>) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": items.map((item, index) => ({
    "@type": "ListItem",
    "position": index + 1,
    "name": item.name,
    "item": `https://creatives-takeover.com${item.url}`
  }))
});

export const createWebPageSchema = (page: {
  name: string;
  description: string;
  url: string;
  type?: "WebPage" | "CollectionPage" | "ProfilePage";
  mainEntity?: object;
  mainEntityId?: string;
}) => ({
  "@context": "https://schema.org",
  "@type": page.type || "WebPage",
  "@id": `https://creatives-takeover.com${page.url}#webpage`,
  name: page.name,
  description: page.description,
  url: `https://creatives-takeover.com${page.url}`,
  isPartOf: { "@id": "https://creatives-takeover.com/#website" },
  ...(page.mainEntity ? { mainEntity: page.mainEntity } : {}),
  ...(page.mainEntityId ? { mainEntity: { "@id": page.mainEntityId } } : {}),
});

export const createPersonSchema = (person: {
  name: string;
  url: string;
  description?: string;
  image?: string | null;
  jobTitle?: string | null;
  sameAs?: Array<string | null | undefined>;
}) => ({
  "@context": "https://schema.org",
  "@type": "Person",
  "@id": `https://creatives-takeover.com${person.url}#person`,
  name: person.name,
  url: `https://creatives-takeover.com${person.url}`,
  ...(person.description ? { description: person.description } : {}),
  ...(person.image ? { image: person.image } : {}),
  ...(person.jobTitle ? { jobTitle: person.jobTitle } : {}),
  ...(person.sameAs?.filter(Boolean).length ? { sameAs: person.sameAs.filter(Boolean) } : {}),
});

export const createCollectionSchema = (collection: {
  name: string;
  description: string;
  url: string;
  items: Array<{ name: string; url: string; type?: string }>;
}) => ({
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  "@id": `https://creatives-takeover.com${collection.url}#collection`,
  name: collection.name,
  description: collection.description,
  url: `https://creatives-takeover.com${collection.url}`,
  isPartOf: { "@id": "https://creatives-takeover.com/#website" },
  mainEntity: {
    "@type": "ItemList",
    "@id": `https://creatives-takeover.com${collection.url}#items`,
    numberOfItems: collection.items.length,
    itemListElement: collection.items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: {
        "@type": item.type || "Thing",
        name: item.name,
        url: `https://creatives-takeover.com${item.url}`,
      },
    })),
  },
});

export const createIndividualServiceSchema = (service: {
  name: string;
  description: string;
  url: string;
  category?: string;
  providerName?: string | null;
  image?: string | null;
}) => ({
  "@context": "https://schema.org",
  "@type": "Service",
  "@id": `https://creatives-takeover.com${service.url}#service`,
  name: service.name,
  description: service.description,
  url: `https://creatives-takeover.com${service.url}`,
  areaServed: "Worldwide",
  ...(service.category ? { serviceType: service.category } : {}),
  ...(service.image ? { image: service.image } : {}),
  provider: service.providerName
    ? { "@type": "Person", name: service.providerName }
    : { "@id": "https://creatives-takeover.com/#organization" },
});

// Helper function to create Article schema
export const createArticleSchema = (article: {
  title: string;
  description: string;
  image?: string;
  author: string;
  publishedTime: string;
  modifiedTime?: string;
  url: string;
  keywords?: string[];
  articleSection?: string;
}) => {
  const schema: any = {
    "@context": "https://schema.org",
    "@type": "Article",
    "headline": article.title,
    "description": article.description,
    "image": article.image || "https://creatives-takeover.com/og-founders-compass-2026-09.png",
    "author": {
      "@type": "Person",
      "name": article.author
    },
    "publisher": {
      "@type": "Organization",
      "name": "Creatives Takeover",
      "logo": {
        "@type": "ImageObject",
        "url": "https://creatives-takeover.com/favicon-192x192.png"
      }
    },
    "datePublished": article.publishedTime,
    "dateModified": article.modifiedTime || article.publishedTime,
    "mainEntityOfPage": {
      "@type": "WebPage",
      "@id": `https://creatives-takeover.com${article.url}`
    }
  };

  // Add keywords if provided (formatted without # prefix)
  if (article.keywords && article.keywords.length > 0) {
    schema.keywords = article.keywords.map(k => k.replace('#', '')).join(', ');
  }

  // Add articleSection if provided
  if (article.articleSection) {
    schema.articleSection = article.articleSection;
  }

  return schema;
};

// Helper function to describe step-by-step content with schema.org HowTo markup.
export const createHowToSchema = (params: {
  name: string;
  description: string;
  steps: Array<{ title: string; description: string }>;
  url: string;
}) => ({
  "@context": "https://schema.org",
  "@type": "HowTo",
  "name": params.name,
  "description": params.description,
  "url": `https://creatives-takeover.com${params.url}`,
  "publisher": {
    "@type": "Organization",
    "name": "Creatives Takeover",
    "url": "https://creatives-takeover.com"
  },
  "step": params.steps.map((step, index) => ({
    "@type": "HowToStep",
    "position": index + 1,
    "name": step.title,
    "text": step.description,
    "url": `https://creatives-takeover.com${params.url}#step-${index + 1}`
  }))
});

// Helper function to create FAQPage schema
export const createFAQSchema = (faqs: Array<{ question: string; answer: string }>) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": faqs.map(faq => ({
    "@type": "Question",
    "name": faq.question,
    "acceptedAnswer": {
      "@type": "Answer",
      "text": faq.answer
    }
  }))
});

// Helper function to create Product schema
export const createProductSchema = (product: {
  name: string;
  description: string;
  price: number;
  currency?: string;
  image?: string;
}) => ({
  "@context": "https://schema.org",
  "@type": "Product",
  "name": product.name,
  "description": product.description,
  "image": product.image || "https://creatives-takeover.com/og-founders-compass-2026-09.png",
  "offers": {
    "@type": "Offer",
    "price": product.price,
    "priceCurrency": product.currency || "USD",
    "availability": "https://schema.org/InStock"
  }
});

// Helper function to create SoftwareApplication schema
export const createSoftwareSchema = () => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "name": "Creatives Takeover Dream2Plan",
  "applicationCategory": "BusinessApplication",
  "description": "AI-powered business planning tool that helps creative entrepreneurs go from scattered ideas to profitable launch in 30 days.",
  "operatingSystem": "Web",
  "offers": {
    "@type": "Offer",
    "price": "0",
    "priceCurrency": "USD",
    "availability": "https://schema.org/InStock"
  }
  // NOTE: aggregateRating intentionally omitted. Fabricated review ratings in
  // structured data violate Google's guidelines and risk a manual action.
  // Re-add only when backed by real, on-page user reviews.
});

// Helper function to create SoftwareApplication schema for specific tools
export const createSoftwareApplicationSchema = (app: {
  name: string;
  description: string;
  url: string;
  applicationCategory?: string;
  featureList?: string[];
  price?: string;
  priceCurrency?: string;
}) => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  "name": app.name,
  "applicationCategory": app.applicationCategory || "BusinessApplication",
  "description": app.description,
  "operatingSystem": "Web",
  "url": `https://creatives-takeover.com${app.url}`,
  ...(app.featureList && app.featureList.length > 0
    ? { "featureList": app.featureList }
    : {}),
  "offers": {
    "@type": "Offer",
    "price": app.price || "0",
    "priceCurrency": app.priceCurrency || "USD",
    "availability": "https://schema.org/InStock"
  }
});

// Helper function to create AboutPage schema
export const createAboutPageSchema = () => ({
  "@context": "https://schema.org",
  "@type": "AboutPage",
  "name": "About Creatives Takeover",
  "description": "Meet the team behind Creatives Takeover and learn how our mission, principles, and founder-first approach shape the platform we are building.",
  "url": "https://creatives-takeover.com/about",
  "mainEntity": {
    "@type": "Organization",
    "name": "Creatives Takeover",
    "url": "https://creatives-takeover.com",
    "logo": "https://creatives-takeover.com/favicon-192x192.png",
    "description": "Creatives Takeover is a startup development platform for first-time founders, connecting customer clarity, validation, MVP building, go-to-market execution, traction, and fundraising preparation.",
    "founder": {
      "@type": "Person",
      "@id": "https://creatives-takeover.com/about#founder",
      "name": "Javier Alonso",
      "jobTitle": "Founder and CEO",
      "url": "https://creatives-takeover.com/about#founder",
      "sameAs": FOUNDER_SAME_AS
    },
    "sameAs": [
      "https://x.com/Creatives_Rule",
      "https://www.linkedin.com/company/creatives-takeover",
      "https://www.instagram.com/creativestakeover.official/",
      "https://www.youtube.com/@CreativesTakeover",
      "https://www.tiktok.com/@creatives_rule"
    ],
    "contactPoint": {
      "@type": "ContactPoint",
      "contactType": "Customer Support",
      "email": "admin@creatives-takeover.com"
    },
    "address": {
      "@type": "PostalAddress",
      "streetAddress": "71-75, Shelton Street",
      "addressLocality": "Covent Garden",
      "addressRegion": "London",
      "postalCode": "WC2H 9JQ",
      "addressCountry": "GB"
    }
  }
});

// Helper function to create Service/ServiceList schema
export const createServiceSchema = (services?: Array<{ name: string; description: string }>) => {
  if (services && services.length > 0) {
    return {
      "@context": "https://schema.org",
      "@type": "Service",
      "serviceType": "Creative Subscription Service",
      "name": "Creatives Takeover Services",
      "description": "Transform your creative workflow with our creative subscription service. Unlimited design access, AI-powered tools, and premium features for modern creatives.",
      "provider": {
        "@type": "Organization",
        "name": "Creatives Takeover",
        "url": "https://creatives-takeover.com"
      },
      "areaServed": "Worldwide",
      "availableChannel": {
        "@type": "ServiceChannel",
        "serviceUrl": "https://creatives-takeover.com/services"
      },
      "hasOfferCatalog": {
        "@type": "OfferCatalog",
        "name": "Creative Services",
        "itemListElement": services.map((service, index) => ({
          "@type": "OfferCatalogItem",
          "position": index + 1,
          "itemOffered": {
            "@type": "Service",
            "name": service.name,
            "description": service.description
          }
        }))
      }
    };
  }
  
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "serviceType": "Creative Subscription Service",
    "name": "Creatives Takeover Services",
    "description": "Transform your creative workflow with our creative subscription service. Unlimited design access, AI-powered tools, and premium features for modern creatives.",
    "provider": {
      "@type": "Organization",
      "name": "Creatives Takeover",
      "url": "https://creatives-takeover.com"
    },
    "areaServed": "Worldwide",
    "availableChannel": {
      "@type": "ServiceChannel",
      "serviceUrl": "https://creatives-takeover.com/services"
    }
  };
};

// Helper function to create LocalBusiness/ContactPage schema
export const createLocalBusinessSchema = () => ({
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  "name": "Creatives Takeover",
  "image": "https://creatives-takeover.com/og-founders-compass-2026-09.png",
  "url": "https://creatives-takeover.com",
  "telephone": "",
  "email": "admin@creatives-takeover.com",
  "address": {
    "@type": "PostalAddress",
    "streetAddress": "71-75, Shelton Street",
    "addressLocality": "Covent Garden",
    "addressRegion": "London",
    "postalCode": "WC2H 9JQ",
    "addressCountry": "GB"
  },
  "geo": {
    "@type": "GeoCoordinates",
    "latitude": "51.5134",
    "longitude": "-0.1236"
  },
  "openingHoursSpecification": {
    "@type": "OpeningHoursSpecification",
    "dayOfWeek": [
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday"
    ],
    "opens": "09:00",
    "closes": "17:00"
  },
  "sameAs": [
    "https://x.com/Creatives_Rule",
    "https://www.linkedin.com/company/creatives-takeover",
    "https://www.instagram.com/creativestakeover.official/",
    "https://www.youtube.com/@CreativesTakeover",
    "https://www.tiktok.com/@creatives_rule"
  ]
});

// Helper function to create ContactPage schema
export const createContactPageSchema = () => ({
  "@context": "https://schema.org",
  "@type": "ContactPage",
  "name": "Contact Creatives Takeover",
  "description": "Contact Creatives Takeover. We're here to help with product questions, partnerships, and support.",
  "url": "https://creatives-takeover.com/contact",
  "mainEntity": createLocalBusinessSchema()
});

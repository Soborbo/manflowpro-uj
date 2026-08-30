/**
 * schema.ts — JSON-LD generators derived from siteConfig
 *
 * Every function imports the same config. No hardcoded business data.
 * Follows schema-audit SKILL.md entity architecture:
 * - One entity, one @id
 * - Full URLs + hash fragments (never bare #fragments)
 * - @graph wrapper for multi-entity pages
 * - Homepage declares full business entity, all other pages reference via @id
 *
 * Every URL in the graph is built from `routes` below. A slug is never
 * concatenated into a path anywhere else in this file — the entity graph must
 * resolve against pages that actually exist.
 */

import { isConfigured, type SiteConfig } from './site.schema';
import { t } from '../i18n/utils';
import { ogImagePath } from '../lib/og-paths';

// ── ROUTES ──────────────────────────────────────

/**
 * Where each entity type lives. Mirrors src/pages/**; astro.config.mjs sets
 * trailingSlash: 'always', so every path here ends in a slash.
 */
export const routes = {
  home:     () => '/',
  about:    () => '/rolunk/',
  contact:  () => '/kapcsolat/',
  /**
   * Pillar service pages sit at the ROOT, not under /services/ (brief §3).
   * The slug is the keyword the page is trying to win — /lezeres-szortelenites/
   * rather than /services/lezeres-szortelenites/ — and there is no services
   * index page to be the parent of anything.
   */
  service:  (slug: string) => `/${slug}/`,
  /** A pillar's child page: /lezeres-szortelenites/hat-vall/. */
  subService: (parent: string, slug: string) => `/${parent}/${slug}/`,
  areas:    () => '/areas/',
  area:     (slug: string) => `/areas/${slug}/`,
  author:   (slug: string) => `/author/${slug}/`,
  blog:     () => '/blog/',
  post:     (slug: string) => `/blog/${slug}/`,
  /** Standalone top-level page (quote funnel, tools). */
  page:     (slug: string) => `/${slug}/`,
} as const;

/**
 * Breadcrumb labels. Google requires JSON-LD breadcrumbs to agree with the ones
 * rendered on the page. Routed through t() (nav.* keys) — these feed BOTH the
 * BreadcrumbList markup and the visible trail, so hardcoded English here put
 * "Home / Areas" into every non-English site's UI and SERP breadcrumb line.
 */
const CRUMB = {
  home:     t('nav.home'),
  areas:    t('nav.areas'),
  services: t('nav.services'),
  blog:     t('nav.blog'),
  about:    t('nav.about'),
  contact:  t('nav.contact'),
} as const;

export interface Crumb {
  name: string;
  path: string;
}

/**
 * Every crumb trail on the site, in ONE place.
 *
 * Both consumers read from here: `breadcrumbSchema()` below turns a trail into
 * a BreadcrumbList, and components/navigation/Breadcrumbs.astro renders the
 * same array as the visible nav. Marking up a trail the reader cannot see is
 * what the structured-data general guidelines forbid, so a page emits either
 * both or neither — never markup alone.
 */
const HOME: Crumb = { name: CRUMB.home, path: routes.home() };

export const trail = {
  /** Pillar pages hang straight off the homepage — there is no services index. */
  service:  (name: string, slug: string): Crumb[] =>
    [HOME, { name, path: routes.service(slug) }],
  /** Child page: Home / <pillar> / <this page>. */
  subService: (
    parentName: string,
    parentSlug: string,
    name: string,
    slug: string,
  ): Crumb[] => [
    ...trail.service(parentName, parentSlug),
    { name, path: routes.subService(parentSlug, slug) },
  ],
  areas:    (): Crumb[] => [HOME, { name: CRUMB.areas, path: routes.areas() }],
  area:     (name: string, slug: string): Crumb[] =>
    [...trail.areas(), { name, path: routes.area(slug) }],
  blog:     (): Crumb[] => [HOME, { name: CRUMB.blog, path: routes.blog() }],
  post:     (headline: string, slug: string): Crumb[] =>
    [...trail.blog(), { name: headline, path: routes.post(slug) }],
  about:    (): Crumb[] => [HOME, { name: CRUMB.about, path: routes.about() }],
  contact:  (): Crumb[] => [HOME, { name: CRUMB.contact, path: routes.contact() }],
  author:   (name: string, slug: string): Crumb[] =>
    [HOME, { name, path: routes.author(slug) }],
  /** Standalone top-level page (the quote funnel, tools). */
  page:     (name: string, slug: string): Crumb[] => [HOME, { name, path: routes.page(slug) }],
} as const;

// ── HELPERS ─────────────────────────────────────

/**
 * The one origin the whole graph is built on. @id and url must never resolve
 * against different hosts, or every cross-reference silently breaks the moment
 * canonicalBase is set to a www variant.
 */
function origin(config: SiteConfig): string {
  return (config.seo?.canonicalBase || config.url).replace(/\/$/, '');
}

/** Full URL from a route path. */
function fullUrl(config: SiteConfig, path: string): string {
  return `${origin(config)}${path}`;
}

/** Entity @id — the page's own URL plus a hash fragment. */
function id(config: SiteConfig, path: string, fragment: string): string {
  return `${fullUrl(config, path)}#${fragment}`;
}

/**
 * A `sameAs` edge is a claim that this entity IS the thing at that URL. A
 * template placeholder ('.../officers/XXXXXXX/appointments', a company number
 * nobody filled in) points the entity graph at a 404, on the exact markup that
 * exists to establish identity. Same placeholder test that gates GTM/Turnstile.
 */
function realUrls(urls: string[]): string[] {
  return urls.filter((url) => isConfigured(url));
}

/** Build sameAs array from social links + googleMapsCid + Companies House */
function buildSameAs(config: SiteConfig): string[] {
  const urls: string[] = [];

  // Google Maps CID first (highest priority for UK local)
  if (config.googleMapsCid) urls.push(config.googleMapsCid);

  // Social profiles
  const s = config.social;
  if (s.facebook)  urls.push(s.facebook);
  if (s.linkedin)  urls.push(s.linkedin);
  if (s.youtube)   urls.push(s.youtube);
  if (s.instagram) urls.push(s.instagram);
  if (s.tiktok)    urls.push(s.tiktok);

  // Trustpilot from reviews
  const trustpilot = config.reviews.find(r => r.platform === 'Trustpilot');
  if (trustpilot) urls.push(trustpilot.url);

  // Companies House
  if (config.legal.companyNumber) {
    urls.push(
      `https://find-and-update.company-information.service.gov.uk/company/${config.legal.companyNumber}`,
    );
  }

  // Yell from reviews
  const yell = config.reviews.find(r => r.platform === 'Yell');
  if (yell) urls.push(yell.url);

  return realUrls(urls);
}

/**
 * No aggregateRating is emitted anywhere in this graph.
 * Google ignores self-serving ratings on LocalBusiness/Organization and its
 * review-snippet guidelines prohibit ratings aggregated from third-party
 * platforms — only first-party reviews collected on this site would qualify.
 * config.reviews stays available for the visible UI (Hero, QuoteResult).
 */

/** PostalAddress */
function buildAddress(config: SiteConfig) {
  return {
    '@type': 'PostalAddress',
    streetAddress: config.address.street,
    addressLocality: config.address.city,
    addressRegion: config.address.region,
    postalCode: config.address.postcode,
    addressCountry: config.address.country,
  };
}

/** GeoCoordinates if available */
function buildGeo(config: SiteConfig) {
  if (!config.address.geo) return undefined;
  return {
    '@type': 'GeoCoordinates',
    latitude: config.address.geo.lat,
    longitude: config.address.geo.lng,
  };
}

/** OpeningHoursSpecification — full day names as required */
function buildHours(config: SiteConfig) {
  return config.hours.map(h => ({
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: h.days,
    opens: h.opens,
    closes: h.closes,
  }));
}

/** Logo as ImageObject */
function buildLogo(config: SiteConfig) {
  return {
    '@type': 'ImageObject',
    url: fullUrl(config, config.assets.logo),
  };
}

/** OG image as ImageObject with dimensions */
function buildImage(config: SiteConfig) {
  return {
    '@type': 'ImageObject',
    url: fullUrl(config, config.assets.ogImage),
    width: config.assets.ogWidth,
    height: config.assets.ogHeight,
  };
}

/**
 * The three aspect ratios Google's Article/LocalBusiness guidance asks for
 * (16:9, 4:3, 1:1). `npm run images` already generates exactly these for every
 * page hero — they were sitting unused in public/images/og.
 */
function buildImageVariants(config: SiteConfig, ogSlug: string): string[] {
  return [
    fullUrl(config, ogImagePath(ogSlug, 'schema-16')),
    fullUrl(config, ogImagePath(ogSlug, 'schema-4')),
    fullUrl(config, ogImagePath(ogSlug, 'schema-1')),
  ];
}

/** knowsAbout derived from services — no manual config needed */
function buildKnowsAbout(config: SiteConfig): string[] {
  return config.services.map(s => s.serviceType || s.name);
}

/** Map country code to country name for schema.org */
const COUNTRY_NAMES: Record<string, string> = {
  GB: 'United Kingdom', US: 'United States', HU: 'Hungary',
  DE: 'Germany', FR: 'France', IE: 'Ireland', AU: 'Australia',
  CA: 'Canada', NZ: 'New Zealand', NL: 'Netherlands',
};

function countryName(config: SiteConfig): string {
  return COUNTRY_NAMES[config.address.country] || config.address.country;
}

/**
 * areaServed for homepage: featured cities + country only.
 * Area pages handle local specificity.
 */
function buildAreaServed(config: SiteConfig) {
  const areas: object[] = [];

  config.areas
    .filter(a => a.featured)
    .forEach(a => {
      areas.push({
        '@type': 'City',
        name: a.county ? `${a.name}, ${a.county}` : a.name,
      });
    });

  areas.push({ '@type': 'Country', name: countryName(config) });

  // GeoCircle from serviceArea config (radius-based coverage)
  if (config.serviceArea && config.address.geo) {
    const unitMap = { mi: 'https://schema.org/Mile', km: 'https://schema.org/Kilometer' };
    areas.push({
      '@type': 'GeoCircle',
      geoMidpoint: {
        '@type': 'GeoCoordinates',
        latitude: config.address.geo.lat,
        longitude: config.address.geo.lng,
      },
      geoRadius: {
        '@type': 'Distance',
        value: config.serviceArea.radius.toString(),
        unitCode: unitMap[config.serviceArea.unit] || unitMap.mi,
      },
    });
  }

  return areas;
}

/** hasOfferCatalog — links to the service @ids declared by /services/{slug}/ */
function buildOfferCatalog(config: SiteConfig) {
  return {
    '@type': 'OfferCatalog',
    name: t('nav.services'),
    itemListElement: config.services.map(s => ({
      '@type': 'Offer',
      itemOffered: {
        '@type': 'Service',
        '@id': id(config, routes.service(s.slug), 'service'),
        name: s.name,
      },
    })),
  };
}

// ── MAIN SCHEMA GENERATORS ──────────────────────

/**
 * Homepage — full LocalBusiness + WebSite
 * ONLY place the full business entity is declared.
 */
export function homepageSchema(config: SiteConfig) {
  const businessId = id(config, routes.home(), 'business');
  const websiteId = id(config, routes.home(), 'website');
  const homeUrl = fullUrl(config, routes.home());
  const geo = buildGeo(config);
  const featuredPerson = config.people.find(p => p.featured);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': config.schemaType,
        '@id': businessId,
        name: config.name,
        legalName: config.legalName,
        description: config.description,
        slogan: config.tagline,
        url: homeUrl,
        telephone: config.contact.phone,
        email: config.contact.email,
        foundingDate: config.foundedYear.toString(),
        currenciesAccepted: config.currency,
        paymentAccepted: config.paymentAccepted,
        priceRange: config.priceRange,
        address: buildAddress(config),
        ...(geo && { geo }),
        ...(config.googleMapsCid && { hasMap: config.googleMapsCid }),
        logo: buildLogo(config),
        // 16:9 / 4:3 / 1:1 variants (Google's recommendation), falling back to
        // the OG master as the last entry.
        image: [...buildImageVariants(config, 'home'), buildImage(config)],
        ...(config.assets.heroImage && {
          photo: { '@type': 'ImageObject', url: fullUrl(config, config.assets.heroImage) },
        }),
        openingHoursSpecification: buildHours(config),
        sameAs: buildSameAs(config),
        areaServed: buildAreaServed(config),
        hasOfferCatalog: buildOfferCatalog(config),
        knowsAbout: buildKnowsAbout(config),
        knowsLanguage: [config.locale.split('-')[0]],
        ...(config.contact.bookingUrl && {
          potentialAction: {
            '@type': 'ReserveAction',
            name: 'Book Online',
            target: {
              '@type': 'EntryPoint',
              urlTemplate: config.contact.bookingUrl,
              actionPlatform: [
                'https://schema.org/DesktopWebPlatform',
                'https://schema.org/MobileWebPlatform',
              ],
            },
          },
        }),
        ...(featuredPerson && {
          // Minimal inline stub, not a bare @id reference: Google parses per
          // page, and the full Person entity only exists on /author/{slug}/ —
          // a reference alone is an empty node here.
          founder: {
            '@type': 'Person',
            '@id': id(config, routes.author(featuredPerson.slug), 'person'),
            name: featuredPerson.name,
            url: fullUrl(config, routes.author(featuredPerson.slug)),
          },
        }),
      },
      {
        '@type': 'WebSite',
        '@id': websiteId,
        name: config.name,
        url: homeUrl,
        publisher: { '@id': businessId },
      },
    ],
  };
}

/**
 * Person — for the author profile page at /author/{slug}/
 * Declares full Person entity with @id.
 * knowsAbout derived from services, not manual input.
 */
export function personSchema(config: SiteConfig, personSlug: string) {
  const person = config.people.find(p => p.slug === personSlug);
  if (!person) throw new Error(`Person "${personSlug}" not found in config`);

  const authorPath = routes.author(person.slug);
  const personId = id(config, authorPath, 'person');
  const businessId = id(config, routes.home(), 'business');
  const websiteId = id(config, routes.home(), 'website');
  const profilePageId = id(config, authorPath, 'webpage');

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ProfilePage',
        '@id': profilePageId,
        url: fullUrl(config, authorPath),
        mainEntity: { '@id': personId },
        isPartOf: { '@id': websiteId },
      },
      {
        '@type': 'Person',
        '@id': personId,
        name: person.name,
        url: fullUrl(config, authorPath),
        ...(person.jobTitle && { jobTitle: person.jobTitle }),
        ...(person.bio && { description: person.bio }),
        ...(person.image && {
          image: { '@type': 'ImageObject', url: fullUrl(config, person.image) },
        }),
        worksFor: { '@id': businessId },
        ...(person.jobTitle && {
          hasOccupation: {
            '@type': 'Occupation',
            name: person.jobTitle,
            ...(person.role && { description: person.role }),
          },
        }),
        knowsAbout: buildKnowsAbout(config),
        ...(person.credentials.length > 0 && {
          hasCredential: person.credentials.map(name => ({
            '@type': 'EducationalOccupationalCredential',
            name,
          })),
        }),
        ...(realUrls(person.sameAs).length > 0 && { sameAs: realUrls(person.sameAs) }),
      },
    ],
  };
}

/**
 * One priced item on a service page. Built from pricing.json by the page, so
 * an Offer can never quote a number the visible price table does not.
 */
export interface ServiceOffer {
  name: string;
  /** Integer, minor-unit-free (HUF has no subunit in practice). */
  price: number;
}

/**
 * `offers` on a Service, or nothing at all.
 *
 * A single Offer for one price, an AggregateOffer with low/high for a range.
 * An empty list emits NOTHING: the tattoo and barber pages have no price sheet
 * yet (brief §1.8), and an Offer with a missing or invented price is worse
 * than no Offer.
 */
function buildOffers(config: SiteConfig, offers: ServiceOffer[], url: string) {
  if (offers.length === 0) return undefined;

  const build = (offer: ServiceOffer) => ({
    '@type': 'Offer',
    name: offer.name,
    price: offer.price,
    priceCurrency: config.currency,
    availability: 'https://schema.org/InStock',
    url,
  });

  if (offers.length === 1) return build(offers[0]);

  const prices = offers.map(o => o.price);
  return {
    '@type': 'AggregateOffer',
    priceCurrency: config.currency,
    lowPrice: Math.min(...prices),
    highPrice: Math.max(...prices),
    offerCount: offers.length,
    offers: offers.map(build),
  };
}

/**
 * Service page — declares Service with @id at the page's own URL.
 *
 * `areaServed` is the city, not the country: this is one walk-in salon in
 * Budapest XIII, and claiming Hungary as the service area is the kind of
 * overreach that makes the rest of the graph less trustworthy.
 *
 * NOTE: no aggregateRating, here or anywhere else. The salon opens 2026-09-14
 * with no reviews yet (brief §1.10), and a rating with nothing behind it is
 * both a fabricated claim and a manual-action risk.
 */
export function serviceSchema(
  config: SiteConfig,
  serviceSlug: string,
  options: {
    /** Overrides the config blurb where the page says it better. */
    description?: string;
    /** Prices from pricing.json. Omit for a page with no published prices. */
    offers?: ServiceOffer[];
    /**
     * Child page — the Service lives at this URL and points back at the pillar.
     *
     * `name` is the BREADCRUMB label and must be the same string the visible
     * trail renders: a BreadcrumbList that disagrees with the crumbs on the
     * page is the one structured-data rule Google states outright. The Service
     * node's own name comes from `serviceName`, because an h1 written as a pain
     * point ("Erről a területről a legnehezebb kérdezni") is a headline, not
     * the name of a service.
     */
    subPage?: { name: string; slug: string; description?: string; serviceName?: string };
  } = {},
) {
  const service = config.services.find(s => s.slug === serviceSlug);
  if (!service) throw new Error(`Service "${serviceSlug}" not found in config`);

  const { description, offers = [], subPage } = options;

  const servicePath = subPage
    ? routes.subService(service.slug, subPage.slug)
    : routes.service(service.slug);
  const serviceId = id(config, servicePath, 'service');
  const businessId = id(config, routes.home(), 'business');
  const serviceUrl = fullUrl(config, servicePath);

  const crumbs = subPage
    ? trail.subService(service.name, service.slug, subPage.name, subPage.slug)
    : trail.service(service.name, service.slug);

  const city = config.areas[0]?.name || config.address.city;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Service',
        '@id': serviceId,
        name: subPage ? subPage.serviceName || subPage.name : service.name,
        ...(service.serviceType && { serviceType: service.serviceType }),
        description: subPage?.description || description || service.shortDescription,
        url: serviceUrl,
        provider: { '@id': businessId },
        areaServed: { '@type': 'City', name: city },
        // A child page is a narrower version of the pillar, not a rival entity.
        ...(subPage && {
          isPartOf: { '@id': id(config, routes.service(service.slug), 'service') },
        }),
        ...(buildOffers(config, offers, serviceUrl) && {
          offers: buildOffers(config, offers, serviceUrl),
        }),
      },
      breadcrumbSchema(config, crumbs),
    ],
  };
}

/**
 * Area page — the primary service scoped to one area, living at /areas/{slug}/.
 * The breadcrumb mirrors the visible trail rendered by NeighbourhoodLayout.
 */
export function areaServiceSchema(
  config: SiteConfig,
  serviceSlug: string,
  areaSlug: string,
) {
  const service = config.services.find(s => s.slug === serviceSlug);
  const area = config.areas.find(a => a.slug === areaSlug);
  if (!service) throw new Error(`Service "${serviceSlug}" not found in config`);
  if (!area) throw new Error(`Area "${areaSlug}" not found in config`);

  const areaPath = routes.area(area.slug);
  const areaServiceId = id(config, areaPath, 'service');
  const businessId = id(config, routes.home(), 'business');

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Service',
        '@id': areaServiceId,
        name: `${service.name} in ${area.name}`,
        ...(service.serviceType && { serviceType: service.serviceType }),
        description: service.shortDescription,
        url: fullUrl(config, areaPath),
        provider: { '@id': businessId },
        isSimilarTo: { '@id': id(config, routes.service(service.slug), 'service') },
        areaServed: {
          '@type': 'Place',
          name: area.county ? `${area.name}, ${area.county}` : area.name,
          ...(area.county && {
            containedInPlace: { '@type': 'AdministrativeArea', name: area.county },
          }),
        },
      },
      breadcrumbSchema(config, trail.area(area.name, area.slug)),
    ],
  };
}

/**
 * About page — AboutPage with mainEntity → business
 */
export function aboutPageSchema(config: SiteConfig) {
  const businessId = id(config, routes.home(), 'business');
  const websiteId = id(config, routes.home(), 'website');

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'AboutPage',
        '@id': id(config, routes.about(), 'webpage'),
        url: fullUrl(config, routes.about()),
        mainEntity: { '@id': businessId },
        isPartOf: { '@id': websiteId },
      },
      breadcrumbSchema(config, trail.about()),
    ],
  };
}

/**
 * Contact page — ContactPage with mainEntity → business
 */
export function contactPageSchema(config: SiteConfig) {
  const businessId = id(config, routes.home(), 'business');
  const websiteId = id(config, routes.home(), 'website');

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ContactPage',
        '@id': id(config, routes.contact(), 'webpage'),
        url: fullUrl(config, routes.contact()),
        mainEntity: { '@id': businessId },
        isPartOf: { '@id': websiteId },
      },
      breadcrumbSchema(config, trail.contact()),
    ],
  };
}

/**
 * Collection page — for service hub / area hub pages
 * Lists services or areas as an ItemList.
 */
export function collectionPageSchema(
  config: SiteConfig,
  page: {
    name: string;
    path: string;
    items: Array<{ name: string; url: string }>;
    /** The SAME trail the page renders through <Breadcrumbs>. */
    crumbs: Crumb[];
  },
) {
  const websiteId = id(config, routes.home(), 'website');

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': id(config, page.path, 'webpage'),
        name: page.name,
        url: fullUrl(config, page.path),
        isPartOf: { '@id': websiteId },
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: page.items.map((item, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: item.name,
            url: fullUrl(config, item.url),
          })),
        },
      },
      breadcrumbSchema(config, page.crumbs),
    ],
  };
}

/**
 * FAQ — only use if FAQ is visible on page.
 * Questions and answers MUST match visible content word-for-word.
 * No rich results since Jan 2026 but significantly increases AI search visibility.
 */
export function faqSchema(faqs: Array<{ question: string; answer: string }>) {
  return {
    '@type': 'FAQPage',
    mainEntity: faqs.map(faq => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

/**
 * BreadcrumbList — reusable, pass array of {name, path} crumbs.
 * Crumbs must match the breadcrumb trail the page renders.
 */
export function breadcrumbSchema(
  config: SiteConfig,
  items: Array<{ name: string; path: string }>,
) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: fullUrl(config, item.path),
    })),
  };
}

/**
 * Article / BlogPosting — configurable type
 * author → Person @id at /author/{slug}/, publisher → business @id
 */
export function articleSchema(
  config: SiteConfig,
  article: {
    headline: string;
    slug: string;
    datePublished: string;
    dateModified: string;
    authorSlug: string;
    description?: string;
    image?: string;
    /** OG-pipeline slug (e.g. `blog-<slug>`) — emits the 16:9/4:3/1:1 array. */
    ogSlug?: string;
    type?: 'Article' | 'BlogPosting' | 'NewsArticle';
  },
) {
  const person = config.people.find(p => p.slug === article.authorSlug);
  if (!person) throw new Error(`Author "${article.authorSlug}" not found in config`);

  const postPath = routes.post(article.slug);
  const businessId = id(config, routes.home(), 'business');
  const websiteId = id(config, routes.home(), 'website');
  const personId = id(config, routes.author(person.slug), 'person');
  const articleType = article.type || 'Article';

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': articleType,
        '@id': id(config, postPath, 'article'),
        headline: article.headline,
        url: fullUrl(config, postPath),
        datePublished: article.datePublished,
        dateModified: article.dateModified,
        ...(article.description && { description: article.description }),
        ...(article.ogSlug
          ? { image: buildImageVariants(config, article.ogSlug) }
          : article.image && {
              image: { '@type': 'ImageObject', url: fullUrl(config, article.image) },
            }),
        author: { '@id': personId },
        publisher: { '@id': businessId },
        isPartOf: { '@id': websiteId },
        mainEntityOfPage: { '@type': 'WebPage', '@id': fullUrl(config, postPath) },
      },
      breadcrumbSchema(config, trail.post(article.headline, article.slug)),
    ],
  };
}

/**
 * VideoObject — for pages with embedded video.
 * Can trigger video carousels in SERP — high value.
 * Add to @graph alongside the page's main schema.
 */
export function videoSchema(
  config: SiteConfig,
  video: {
    name: string;
    description: string;
    thumbnailUrl: string;
    uploadDate: string;
    contentUrl?: string;
    embedUrl?: string;
    duration?: string; // ISO 8601: "PT5M30S"
  },
) {
  const businessId = id(config, routes.home(), 'business');

  return {
    '@type': 'VideoObject',
    name: video.name,
    description: video.description,
    thumbnailUrl: video.thumbnailUrl.startsWith('http')
      ? video.thumbnailUrl
      : fullUrl(config, video.thumbnailUrl),
    uploadDate: video.uploadDate,
    ...(video.contentUrl && { contentUrl: video.contentUrl }),
    ...(video.embedUrl && { embedUrl: video.embedUrl }),
    ...(video.duration && { duration: video.duration }),
    publisher: { '@id': businessId },
  };
}

/**
 * Calculator / Tool page — WebApplication.
 * `slug` is a top-level route: pass 'quote' for config.forms.quotePath.
 */
export function calculatorSchema(
  config: SiteConfig,
  tool: { name: string; slug: string; description: string },
) {
  const toolPath = routes.page(tool.slug);
  const businessId = id(config, routes.home(), 'business');
  const websiteId = id(config, routes.home(), 'website');

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        '@id': id(config, toolPath, 'webapp'),
        name: tool.name,
        url: fullUrl(config, toolPath),
        description: tool.description,
        provider: { '@id': businessId },
        isPartOf: { '@id': websiteId },
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: config.currency,
        },
      },
      breadcrumbSchema(config, trail.page(tool.name, tool.slug)),
    ],
  };
}

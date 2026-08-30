/**
 * The price list, typed.
 *
 * `pricing.json` is THE source (brief §5): every price on the site is read
 * from it and nowhere else. This module only adds types, formatting and the
 * few filters the pages need, so a price can never be retyped into a
 * component and then drift.
 *
 * Prices are integers in HUF. Formatting happens here, once — the salon
 * writes "25 000 Ft", so that is what `formatHuf` produces.
 *
 * TWO RULES THIS MODULE ENFORCES, because they are legal exposure and not
 * taste (brief §1.2, §1.5, §1.6, §10):
 *
 *   1. No percentage discount is ever derived for display. The published
 *      "-20%" is really 16-19% on five of six packages, so the site shows the
 *      two prices and no maths. `PackageCard` can compute a badge, but its
 *      prop defaults to off and nothing turns it on.
 *   2. A struck-through price the site's OWN laser table contradicts is not
 *      published. Those rows carry `listPriceDisputed: true` and the card
 *      renders one price. Flip the flag in the JSON once the owner confirms
 *      the number and the struck price comes back with no code change.
 */
import data from './pricing.json';

// ── TYPES ───────────────────────────────────────

export interface LaserArea {
  area: string;
  /** Anatomical grouping, used to build the per-subpage tables. */
  group: string;
  /** Which /lezeres-szortelenites/ sub-pages list this area. */
  pages: string[];
  one: number;
  three: number;
  six: number;
  ten: number;
}

export interface LaserColumn {
  key: 'one' | 'three' | 'six' | 'ten';
  label: string;
  /**
   * The two supplied sources disagree on the multi-session discount (brief
   * §1.4), so the percentage is recorded but never rendered. The prices in
   * the table are the deliverable; the percentage is a claim about them.
   */
  disputedDiscount?: string;
}

export interface LaserPackage {
  id: string;
  name: string;
  tier: string;
  contents: string[];
  bonus?: string;
  price: number;
  listPrice: number;
  listPriceDisputed: boolean;
  disputeNote?: string;
  featured?: boolean;
  /** false keeps a row in the data but off every page (ATHLETE, brief §1.3). */
  publish: boolean;
}

export interface WaxItem {
  group: string;
  treatment: string;
  price: number;
}

export interface CosmeticItem {
  category: string;
  categoryLabel: string;
  treatment: string;
  price: number;
  /** Minutes. */
  duration: number;
  description: string;
  seasonal?: string;
  featured?: boolean;
  disputed?: boolean;
  disputeNote?: string;
}

export interface ExtraItem {
  treatment: string;
  price: number;
}

export interface PricingMeta {
  valid_from: string;
  currency: string;
  source: string;
  unresolved: string[];
}

// ── THE DATA ────────────────────────────────────

export const meta: PricingMeta = data.meta;

// Built rather than cast: TypeScript widens the JSON's `key` to `string`, and
// the column key is what indexes a row in PriceTable. Narrowing it once here
// keeps `row[column.key]` type-safe at every call site.
export const laserColumns: LaserColumn[] = data.laser.columns.map((c) => ({
  key: c.key as LaserColumn['key'],
  label: c.label,
  disputedDiscount: 'disputedDiscount' in c ? c.disputedDiscount : undefined,
}));

export const laserAreas = data.laser.areas as LaserArea[];
export const packages = data.packages as LaserPackage[];
export const waxItems = data.wax as WaxItem[];
export const cosmeticItems = data.cosmetic as CosmeticItem[];
export const extras = data.extras as ExtraItem[];

/** Empty until the owner supplies a sheet (brief §1.8). Pages self-gate on it. */
export const tattooPricing = data.tattoo as ExtraItem[];
export const barberPricing = data.barber as ExtraItem[];

// ── FORMATTING ──────────────────────────────────

/**
 * "25 000 Ft", with non-breaking spaces throughout so a price never wraps
 * across two lines in a table cell.
 *
 * Grouped by hand rather than through `toLocaleString('hu-HU')`: Intl takes the
 * separator from whatever ICU build is running, and current Node returns a
 * NARROW no-break space (U+202F) where older builds returned U+00A0. That made
 * the rendered price depend on the machine doing the build. Three lines of
 * grouping is a fair price for a number that looks the same everywhere.
 */
const NBSP = '\u00A0';

export function formatHuf(amount: number): string {
  const grouped = Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${grouped}${NBSP}Ft`;
}

/** "30.000 Ft-tól" for a hero or a card. */
export function formatFrom(amount: number): string {
  return `${formatHuf(amount)}-tól`;
}

/** "75 perc". */
export function formatDuration(minutes: number): string {
  return `${minutes} perc`;
}

// ── FILTERS ─────────────────────────────────────

/** The laser rows one sub-page lists, in table order. */
export function laserAreasForPage(page: string): LaserArea[] {
  return laserAreas.filter((a) => a.pages.includes(page));
}

/** Everything the site is allowed to show. ATHLETE is excluded here, once. */
export const publishedPackages: LaserPackage[] = packages.filter((p) => p.publish);

/** Packages grouped into the salon's three tiers, empty tiers dropped. */
export function packagesByTier(): Array<{ tier: string; items: LaserPackage[] }> {
  const order = ['Basic', 'Advanced', 'Premium'];
  return order
    .map((tier) => ({ tier, items: publishedPackages.filter((p) => p.tier === tier) }))
    .filter((group) => group.items.length > 0);
}

export function cosmeticByCategory(category: string): CosmeticItem[] {
  return cosmeticItems.filter((c) => c.category === category);
}

/** Wax rows under one heading ("Arc", "Test"). */
export function waxByGroup(group: string): WaxItem[] {
  return waxItems.filter((w) => w.group === group);
}

export const waxGroups: string[] = [...new Set(waxItems.map((w) => w.group))];

/**
 * The lowest single-session laser price on the site. The homepage and the
 * laser pillar both quote it above the fold, so it is derived rather than
 * retyped: change a price in the JSON and the hero follows.
 */
export const laserEntryPrice: number = Math.min(...laserAreas.map((a) => a.one));

/** Cheapest published cosmetic treatment, same reasoning. */
export const cosmeticEntryPrice: number = Math.min(...cosmeticItems.map((c) => c.price));

/** Cheapest wax item. */
export const waxEntryPrice: number = Math.min(...waxItems.map((w) => w.price));

/**
 * Price validity, rendered on /arlista/ and every price table (brief §8).
 * TODO(owner): the sheets say "2026. 09.01-től" but the salon opens 09-14
 * (brief §1.9) — confirm which date is the one customers are held to.
 */
export const priceValidity = `Az árak ${meta.valid_from.replace(/-/g, '. ')}-től érvényesek. A változtatás jogát fenntartjuk.`;

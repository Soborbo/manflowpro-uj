import { describe, it, expect } from 'vitest';
import {
  laserAreas,
  laserColumns,
  packages,
  publishedPackages,
  waxItems,
  cosmeticItems,
  extras,
  meta,
  formatHuf,
  laserEntryPrice,
  laserAreasForPage,
  packagesByTier,
} from '../src/data/pricing';

/**
 * These are not tests of arithmetic. They are the brief's §1 decisions written
 * down somewhere a future edit has to trip over them, because every one of them
 * is a claim the salon could be held to.
 */

describe('the sheet was transcribed completely', () => {
  it('has every row from the supplied price list', () => {
    expect(laserAreas).toHaveLength(26);
    expect(waxItems).toHaveLength(18);
    expect(cosmeticItems).toHaveLength(11);
    expect(extras).toHaveLength(10);
    expect(packages).toHaveLength(10);
  });

  it('prices are integers in HUF, formatted only for display', () => {
    for (const row of laserAreas) {
      for (const col of laserColumns) {
        expect(Number.isInteger(row[col.key])).toBe(true);
      }
    }
    expect(meta.currency).toBe('HUF');
    // Hungarian formatting, with a non-breaking space before the unit so a
    // price never wraps across two lines in a table cell.
    expect(formatHuf(25000)).toBe('25 000 Ft');
  });
});

describe('multi-session pricing (brief §1.4)', () => {
  it('every bundle really is cheaper than N single sessions', () => {
    // The site tells visitors the multi-session prices are lower. That sentence
    // is only safe while this holds for EVERY row.
    const counts = { three: 3, six: 6, ten: 10 } as const;
    for (const row of laserAreas) {
      for (const [key, n] of Object.entries(counts) as Array<[keyof typeof counts, number]>) {
        expect(row[key]).toBeLessThan(row.one * n);
      }
    }
  });

  it('records the disputed discount without letting it become a published number', () => {
    // Two supplied sources disagree: the package sheet says -5/-10/-20, the
    // laser table header says -10/-15/-20. The percentage is kept as a note for
    // whoever resolves it, and PriceTable's showDiscounts prop defaults to off.
    const multi = laserColumns.filter((c) => c.key !== 'one');
    expect(multi.every((c) => typeof c.disputedDiscount === 'string')).toBe(true);
  });
});

describe('packages (brief §1.2, §1.3, §1.5, §1.6)', () => {
  it('never publishes ATHLETE', () => {
    // Its contents are word-for-word BACK CLEAN's at 30 000 Ft more, and its
    // list price falls out of no combination of areas.
    const athlete = packages.find((p) => p.id === 'athlete');
    expect(athlete?.publish).toBe(false);
    expect(publishedPackages.map((p) => p.id)).not.toContain('athlete');
    expect(packagesByTier().flatMap((g) => g.items.map((i) => i.id))).not.toContain('athlete');
  });

  it('flags every struck price the laser table contradicts', () => {
    // These are the rows where the "previous price" is not supported by the
    // site's own area prices. PackageCard renders one price for them.
    const disputed = packages.filter((p) => p.listPriceDisputed).map((p) => p.id).sort();
    expect(disputed).toEqual(['alpha', 'athlete', 'beach-ready', 'elite', 'gym', 'intimate']);

    for (const pkg of packages.filter((p) => p.listPriceDisputed)) {
      expect(pkg.disputeNote, `${pkg.name} needs a note saying why`).toBeTruthy();
    }
  });

  it('keeps a struck price only where the area prices add up to it', () => {
    // The four undisputed rows: their list price IS the sum of the areas at
    // single-session rates, so it is a defensible previous price.
    const alias: Record<string, string> = {
      'Váll': 'Vállak',
      'Teljes hát': 'Teljes hát (tarkóval)',
      'Felkar': 'Felkar (válltól könyökig)',
      'Farpofák között': 'Farpofák + farpofák között',
    };
    const single = (name: string) =>
      laserAreas.find((a) => a.area === (alias[name] ?? name))?.one ?? NaN;

    for (const pkg of packages.filter((p) => !p.listPriceDisputed)) {
      const sum = pkg.contents.reduce((total, name) => total + single(name), 0);
      expect(sum, `${pkg.name} struck price should equal the sum of its areas`).toBe(pkg.listPrice);
      expect(pkg.price).toBeLessThan(pkg.listPrice);
    }
  });

  it('stores no percentage anywhere in the package data', () => {
    // Brief §10: no percentage discount goes on the site until §1.2 is settled.
    // PackageCard can derive one, but nothing may hand it a pre-baked figure.
    for (const pkg of packages) {
      expect(Object.keys(pkg)).not.toContain('discountPercent');
      expect(Object.keys(pkg)).not.toContain('savingPercent');
    }
  });
});

describe('per-page slices', () => {
  it('gives every laser sub-page a non-empty table', () => {
    for (const page of ['hat-vall', 'mellkas-has', 'intim', 'nyak-tarko']) {
      expect(laserAreasForPage(page).length, `${page} has no rows`).toBeGreaterThan(0);
    }
  });

  it('derives the entry price rather than trusting a typed-in figure', () => {
    expect(laserEntryPrice).toBe(Math.min(...laserAreas.map((a) => a.one)));
  });
});

describe('what is still missing (brief §1.8)', () => {
  it('names the unresolved items in the data itself', () => {
    // So the gaps travel with the price list rather than living only in a doc.
    expect(meta.unresolved.length).toBeGreaterThan(0);
    expect(meta.unresolved.join(' ')).toMatch(/ATHLETE/);
    expect(meta.unresolved.join(' ')).toMatch(/tetoválás/i);
    expect(meta.unresolved.join(' ')).toMatch(/barber/i);
  });
});

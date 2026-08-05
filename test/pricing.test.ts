import { describe, it, expect, afterEach } from 'vitest';
import {
  calculatePrice,
  calculatePriceRange,
  formatPrice,
  isWeekendAnswer,
  parseAnswerDate,
} from '../src/features/calculator/lib/pricing';
import type { CalculatorConfig, CalculatorStep } from '../src/features/calculator/types';

// 2026-08-08 is a Saturday; 2026-08-07 a Friday.
const SATURDAY = '2026-08-08';
const FRIDAY = '2026-08-07';

const sizeStep: CalculatorStep = {
  id: 'size',
  type: 'single-select',
  title: 'Size',
  options: [
    { value: 'small', label: 'Small', multiplier: 1 },
    { value: 'large', label: 'Large', multiplier: 2 },
    { value: 'tiny', label: 'Tiny', multiplier: 0.9 },
  ],
};

const extrasStep: CalculatorStep = {
  id: 'extras',
  type: 'multi-select',
  title: 'Extras',
  options: [
    { value: 'packing', label: 'Packing', price: 10_000 },
    { value: 'voucher', label: 'Voucher', price: -5_000 },
    { value: 'fragile', label: 'Fragile', multiplier: 1.1 },
  ],
};

const floorsStep: CalculatorStep = {
  id: 'floors',
  type: 'number',
  title: 'Floors',
  pricing: { perUnit: 1_000 },
};

const dateStep: CalculatorStep = {
  id: 'date',
  type: 'date',
  title: 'Date',
  weekendPricing: 1.2,
};

function makeConfig(
  steps: CalculatorStep[],
  pricing: CalculatorConfig['pricing'] = { base: 100_000 }
): CalculatorConfig {
  return { id: 'test', title: 'Test', currency: 'GBP', locale: 'en-GB', steps, pricing };
}

const originalTz = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTz;
});

describe('date handling', () => {
  it('reads a bare ISO date in the visitor timezone, not UTC', () => {
    // UTC midnight for a Saturday is still Friday evening here, which is how
    // Saturday bookings silently lost the weekend surcharge.
    process.env.TZ = 'America/Los_Angeles';
    expect(new Date(SATURDAY).getDay()).toBe(5); // the old, wrong parse
    expect(parseAnswerDate(SATURDAY)?.getDay()).toBe(6);
    expect(isWeekendAnswer(SATURDAY)).toBe(true);
  });

  it('classifies a Saturday as weekend east of UTC too', () => {
    process.env.TZ = 'Asia/Tokyo';
    expect(isWeekendAnswer(SATURDAY)).toBe(true);
    expect(isWeekendAnswer(FRIDAY)).toBe(false);
  });

  it('returns null for junk instead of an Invalid Date', () => {
    expect(parseAnswerDate('not-a-date')).toBeNull();
    expect(parseAnswerDate('')).toBeNull();
    expect(parseAnswerDate(undefined)).toBeNull();
    expect(isWeekendAnswer(null)).toBe(false);
  });
});

describe('weekend surcharge', () => {
  it('applies to the whole additive subtotal', () => {
    const config = makeConfig([sizeStep, extrasStep, floorsStep, dateStep]);
    const answers = { size: 'large', extras: ['packing'], floors: 2, date: SATURDAY };

    // base 100k + multiplier 100k + packing 10k + 2 floors 2k = 212k, +20% = 254.4k
    const result = calculatePrice(config, answers);
    expect(result.total).toBe(254_400);
    const weekend = result.breakdown.find((i) => i.key === 'date_weekend');
    expect(weekend?.amount).toBe(42_400);
  });

  it('does not depend on where the date step sits in the config', () => {
    const answers = { size: 'large', extras: ['packing'], floors: 2, date: SATURDAY };

    const dateLast = calculatePrice(makeConfig([sizeStep, extrasStep, floorsStep, dateStep]), answers);
    const dateFirst = calculatePrice(makeConfig([dateStep, sizeStep, extrasStep, floorsStep]), answers);
    const dateMiddle = calculatePrice(makeConfig([sizeStep, dateStep, extrasStep, floorsStep]), answers);

    expect(dateFirst.total).toBe(dateLast.total);
    expect(dateMiddle.total).toBe(dateLast.total);
  });

  it('is skipped on a weekday', () => {
    const config = makeConfig([sizeStep, dateStep]);
    const result = calculatePrice(config, { size: 'small', date: FRIDAY });
    expect(result.breakdown.some((i) => i.key === 'date_weekend')).toBe(false);
    expect(result.total).toBe(100_000);
  });
});

describe('discounts', () => {
  it('types a sub-1 multiplier as a discount, not a negative surcharge', () => {
    const result = calculatePrice(makeConfig([sizeStep]), { size: 'tiny' });
    const line = result.breakdown.find((i) => i.key === 'size_multiplier');
    expect(line?.amount).toBe(-10_000);
    expect(line?.type).toBe('discount');
    expect(result.total).toBe(90_000);
  });

  it('types a negative option price as a discount', () => {
    const result = calculatePrice(makeConfig([extrasStep]), { extras: ['voucher'] });
    const line = result.breakdown.find((i) => i.key === 'extras_voucher');
    expect(line?.amount).toBe(-5_000);
    expect(line?.type).toBe('discount');
  });

  it('applies multipliers set on multi-select options', () => {
    const result = calculatePrice(makeConfig([extrasStep]), { extras: ['fragile'] });
    expect(result.total).toBe(110_000);
  });
});

describe('numeric robustness', () => {
  it('never produces NaN when the config has no pricing block', () => {
    const config: CalculatorConfig = {
      id: 'test',
      title: 'Test',
      currency: 'GBP',
      locale: 'en-GB',
      steps: [sizeStep],
    };

    const range = calculatePriceRange(config, { size: 'large' });
    expect(Number.isFinite(range.min)).toBe(true);
    expect(Number.isFinite(range.max)).toBe(true);
    expect(range.formatted).not.toContain('NaN');

    const price = calculatePrice(config, { size: 'large' });
    expect(price.total).toBe(0);
    expect(price.formatted).not.toContain('NaN');
  });

  it('survives a non-numeric base', () => {
    const config = makeConfig([sizeStep], { base: undefined as unknown as number });
    const result = calculatePrice(config, { size: 'large' });
    expect(Number.isFinite(result.total)).toBe(true);
    expect(result.formatted).not.toContain('NaN');
  });

  it('accepts number answers that came back from storage as strings', () => {
    const result = calculatePrice(makeConfig([floorsStep]), { floors: '3' });
    expect(result.total).toBe(103_000);
  });

  it('ignores unparseable number answers instead of charging for NaN units', () => {
    const result = calculatePrice(makeConfig([floorsStep]), { floors: 'abc' });
    expect(result.total).toBe(100_000);
  });

  it('formats a non-ISO currency code instead of throwing', () => {
    expect(() => formatPrice(1234, 'Ft', 'hu-HU')).not.toThrow();
    expect(formatPrice(1234, 'Ft', 'hu-HU')).toContain('Ft');
    expect(formatPrice(NaN, 'GBP', 'en-GB')).not.toContain('NaN');
  });
});

describe('range', () => {
  it('spreads the total by the configured variance', () => {
    const config = makeConfig([sizeStep], { base: 100_000, variance: 0.15 });
    const result = calculatePrice(config, { size: 'small' });
    expect(result.range).toEqual({
      min: 85_000,
      max: 115_000,
      formatted: expect.stringContaining('-'),
    });
  });
});

describe('labels', () => {
  it('uses the labels supplied by the site, not a hardcoded language', () => {
    const config = makeConfig([sizeStep, dateStep], {
      base: 100_000,
      labels: { base: 'Alapár', weekend: 'Hétvégi felár' },
    });

    const result = calculatePrice(config, { size: 'small', date: SATURDAY });
    expect(result.breakdown[0].label).toBe('Alapár');
    expect(result.breakdown.find((i) => i.key === 'date_weekend')?.label).toBe('Hétvégi felár');
  });

  it('defaults to English rather than Hungarian', () => {
    const result = calculatePrice(makeConfig([sizeStep]), { size: 'small' });
    expect(result.breakdown[0].label).toBe('Base price');
  });
});

/**
 * @leadgen/calculator - Pricing Engine
 *
 * Calculate prices from calculator answers.
 *
 * Two invariants this engine guarantees:
 *   1. ORDER INDEPENDENCE — reordering `config.steps` never changes the total.
 *      Percentage surcharges are applied to the additive subtotal, not to
 *      whatever the running total happened to be at that point in step order.
 *   2. NO NaN REACHES THE UI — a config without pricing, a non-numeric answer
 *      or an unknown currency code degrades to a formatted zero, never to
 *      "NaN Ft" on the result page.
 */

import type {
  CalculatorConfig,
  CalculatorStep,
  PriceResult,
  PriceBreakdownItem,
  PricingData,
  PricingLabels,
  StepAnswer,
  SingleSelectStep,
  MultiSelectStep,
  NumberStep,
  RangeStep,
  DateStep,
} from '../types';

/** Fallbacks when a calculator config omits currency/locale. */
const DEFAULT_CURRENCY = 'GBP';
const DEFAULT_LOCALE = 'en-GB';

/** English fallbacks — pass translated strings via `pricing.labels`. */
const DEFAULT_LABELS: Required<PricingLabels> = {
  base: 'Base price',
  weekend: 'Weekend surcharge',
  total: 'Total',
};

// =============================================================================
// Numbers
// =============================================================================

/** Coerce a stored answer to a finite number; `null` when it is not one. */
function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** A line that reduces the price is a discount, whatever produced it. */
function lineType(
  amount: number,
  positiveType: PriceBreakdownItem['type']
): PriceBreakdownItem['type'] {
  return amount < 0 ? 'discount' : positiveType;
}

// =============================================================================
// Price Formatting
// =============================================================================

/**
 * Format price for display. Falls back to a plain grouped number when the
 * currency code is not an ISO 4217 code (Intl throws a RangeError on e.g.
 * 'Ft'), so a mislabelled currency degrades instead of blanking the result.
 */
export function formatPrice(
  amount: number,
  currency: string = DEFAULT_CURRENCY,
  locale: string = DEFAULT_LOCALE
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(safeAmount);
  } catch {
    try {
      return `${new Intl.NumberFormat(locale, {
        maximumFractionDigits: 0,
      }).format(safeAmount)} ${currency}`.trim();
    } catch {
      return `${Math.round(safeAmount)} ${currency}`.trim();
    }
  }
}

// =============================================================================
// Step Answer Processing
// =============================================================================

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parse a date answer in the VISITOR's timezone.
 *
 * `new Date('2026-08-08')` is UTC midnight, which is still Friday evening in
 * every UTC-negative zone — Saturday bookings would silently lose the weekend
 * surcharge. Anchoring a bare date at local noon is immune to both DST and
 * offset. Matches DatePicker.astro.
 */
export function parseAnswerDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== 'string') return null;

  const raw = value.trim();
  if (!raw) return null;

  const date = new Date(ISO_DATE.test(raw) ? `${raw}T12:00:00` : raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Is this answer a Saturday or Sunday in the visitor's timezone? */
export function isWeekendAnswer(value: unknown): boolean {
  const date = parseAnswerDate(value);
  if (!date) return false;
  const day = date.getDay();
  return day === 0 || day === 6;
}

/**
 * Get step answer with metadata
 */
function getStepAnswer(step: CalculatorStep, answer: unknown): StepAnswer {
  const result: StepAnswer = { value: answer };

  // Single select - find selected option
  if (step.type === 'single-select') {
    const selectStep = step as SingleSelectStep;
    const option = selectStep.options.find((o) => o.value === answer);
    if (option) {
      result.option = option;
      result.multiplier = option.multiplier;
      result.price = option.price;
    }
  }

  // Dropdown - same option shape as single select
  if (step.type === 'dropdown') {
    const option = step.options.find((o) => o.value === answer);
    if (option) {
      result.option = option;
      result.multiplier = option.multiplier;
      result.price = option.price;
    }
  }

  // Multi select - find all selected options
  if (step.type === 'multi-select' && Array.isArray(answer)) {
    const multiStep = step as MultiSelectStep;
    result.options = multiStep.options.filter((o) => answer.includes(o.value));
    result.price = result.options.reduce((sum, o) => sum + (o.price || 0), 0);
  }

  // Number / range input - include pricing config
  if (step.type === 'number') {
    result.pricing = (step as NumberStep).pricing;
  }
  if (step.type === 'range') {
    result.pricing = (step as RangeStep).pricing;
  }

  // Date - check if weekend
  if (step.type === 'date' && answer) {
    result.isWeekend = isWeekendAnswer(answer);
  }

  return result;
}

// =============================================================================
// Price Calculation
// =============================================================================

/**
 * Calculate price from answers
 */
export function calculatePrice(
  config: CalculatorConfig,
  answers: Record<string, unknown>
): PriceResult {
  const currency = config.currency || DEFAULT_CURRENCY;
  const locale = config.locale || DEFAULT_LOCALE;
  const pricing = config.pricing;

  if (!pricing) {
    return {
      total: 0,
      currency,
      breakdown: [],
      formatted: formatPrice(0, currency, locale),
    };
  }

  const labels = { ...DEFAULT_LABELS, ...pricing.labels };
  const base = toFiniteNumber(pricing.base) ?? 0;
  const breakdown: PriceBreakdownItem[] = [];

  // Build step answers with metadata
  const stepAnswers: Record<string, StepAnswer> = {};
  config.steps.forEach((step) => {
    if (answers[step.id] !== undefined && answers[step.id] !== null) {
      stepAnswers[step.id] = getStepAnswer(step, answers[step.id]);
    }
  });

  // If custom formula provided, use it
  if (pricing.formula) {
    const pricingData: PricingData = {
      base,
      currency,
      distancePerKm: toFiniteNumber(pricing.distancePerKm) ?? 0,
      steps: stepAnswers,
      answers,
    };
    const total = toFiniteNumber(pricing.formula(pricingData)) ?? 0;
    return {
      total,
      currency,
      breakdown: [{ key: 'total', label: labels.total, amount: total, type: 'base' }],
      formatted: formatPrice(total, currency, locale),
      ...(pricing.variance ? { range: buildRange(total, pricing.variance, currency, locale) } : {}),
    };
  }

  // 1. Base price
  breakdown.push({ key: 'base', label: labels.base, amount: base, type: 'base' });

  // 2. Additive pass — every line is derived from the base or from the answer
  //    itself, so it does not matter which order the steps are declared in.
  const surcharges: Array<{ key: string; label: string; factor: number }> = [];

  config.steps.forEach((step) => {
    const stepAnswer = stepAnswers[step.id];
    if (!stepAnswer) return;

    // Multiplier from single select / dropdown
    if (stepAnswer.multiplier !== undefined && stepAnswer.multiplier !== 1) {
      const multiplier = toFiniteNumber(stepAnswer.multiplier);
      if (multiplier !== null) {
        const amount = Math.round(base * (multiplier - 1));
        if (amount !== 0) {
          breakdown.push({
            key: `${step.id}_multiplier`,
            label: `${step.title} (×${multiplier})`,
            amount,
            type: lineType(amount, 'multiplier'),
          });
        }
      }
    }

    // Fixed price from single select / dropdown
    if (stepAnswer.option?.price) {
      const amount = toFiniteNumber(stepAnswer.option.price) ?? 0;
      if (amount !== 0) {
        breakdown.push({
          key: step.id,
          label: stepAnswer.option.label,
          amount,
          type: lineType(amount, 'addon'),
        });
      }
    }

    // Multi-select prices and multipliers
    stepAnswer.options?.forEach((opt) => {
      const price = toFiniteNumber(opt.price) ?? 0;
      if (price !== 0) {
        breakdown.push({
          key: `${step.id}_${opt.value}`,
          label: opt.label,
          amount: price,
          type: lineType(price, 'addon'),
        });
      }

      const multiplier = toFiniteNumber(opt.multiplier);
      if (multiplier !== null && multiplier !== 1) {
        const amount = Math.round(base * (multiplier - 1));
        if (amount !== 0) {
          breakdown.push({
            key: `${step.id}_${opt.value}_multiplier`,
            label: `${opt.label} (×${multiplier})`,
            amount,
            type: lineType(amount, 'multiplier'),
          });
        }
      }
    });

    // Number / range input with per-unit pricing
    const perUnit = toFiniteNumber(stepAnswer.pricing?.perUnit);
    const units = toFiniteNumber(stepAnswer.value);
    if (perUnit !== null && units !== null) {
      const amount = Math.round(units * perUnit);
      if (amount !== 0) {
        breakdown.push({
          key: `${step.id}_units`,
          label: `${step.title} (${units}×)`,
          amount,
          type: lineType(amount, 'addon'),
        });
      }
    }

    // Weekend pricing is a PERCENTAGE — collected here, applied after the
    // additive pass so step order cannot change the total.
    if (step.type === 'date' && stepAnswer.isWeekend) {
      const weekendPricing = toFiniteNumber((step as DateStep).weekendPricing);
      if (weekendPricing !== null && weekendPricing !== 1) {
        surcharges.push({
          key: `${step.id}_weekend`,
          label: labels.weekend,
          factor: weekendPricing - 1,
        });
      }
    }
  });

  // 3. Percentage pass — every surcharge sees the same additive subtotal.
  const additiveSubtotal = breakdown.reduce((sum, item) => sum + item.amount, 0);
  surcharges.forEach(({ key, label, factor }) => {
    const amount = Math.round(additiveSubtotal * factor);
    if (amount !== 0) {
      breakdown.push({ key, label, amount, type: lineType(amount, 'multiplier') });
    }
  });

  // 4. Total
  const total = breakdown.reduce((sum, item) => sum + item.amount, 0);

  const result: PriceResult = {
    total,
    currency,
    breakdown,
    formatted: formatPrice(total, currency, locale),
  };

  // 5. Add range if variance specified
  const variance = toFiniteNumber(pricing.variance);
  if (variance) {
    result.range = buildRange(total, variance, currency, locale);
  }

  return result;
}

function buildRange(
  total: number,
  variance: number,
  currency: string,
  locale: string
): NonNullable<PriceResult['range']> {
  const spread = Math.abs(variance);
  const min = Math.round(total * (1 - spread));
  const max = Math.round(total * (1 + spread));
  return {
    min,
    max,
    formatted: `${formatPrice(min, currency, locale)} - ${formatPrice(max, currency, locale)}`,
  };
}

/**
 * Calculate price range (shorthand)
 */
export function calculatePriceRange(
  config: CalculatorConfig,
  answers: Record<string, unknown>,
  variance: number = 0.15
): { min: number; max: number; formatted: string } {
  // A config without `pricing` has no base to spread — spreading `undefined`
  // used to hand the result page a NaN range.
  const result = config.pricing
    ? calculatePrice({ ...config, pricing: { ...config.pricing, variance } }, answers)
    : calculatePrice(config, answers);

  return (
    result.range || {
      min: result.total,
      max: result.total,
      formatted: result.formatted,
    }
  );
}

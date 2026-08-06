/**
 * @leadgen/calculator - Type Definitions
 *
 * Config-driven multi-step calculator types.
 */

// =============================================================================
// Step Types
// =============================================================================

/**
 * Data-only visibility condition — the whole calculator config is serialised
 * to JSON for the client (see quote.astro), so this must never be a function.
 *
 * The step is visible while the condition holds. An UNANSWERED controlling
 * step counts as visible: the machine cannot judge a branch the visitor has
 * not reached, and hiding it would make the progress bar lie about the road
 * ahead.
 */
export interface StepCondition {
  /** Step id whose answer is tested */
  step: string;
  /** Visible when the answer is one of these values */
  in?: string[];
  /** Visible unless the answer is one of these values */
  notIn?: string[];
}

/** Base step configuration */
export interface BaseStep {
  /** Unique step identifier */
  id: string;
  /** Step title/question */
  title: string;
  /** Short title for progress bar (falls back to title) */
  shortTitle?: string;
  /** Optional subtitle/description */
  subtitle?: string;
  /** Optional description (alias for subtitle) */
  description?: string;
  /** Is this step required? */
  required?: boolean;
  /** Is this step optional (can be skipped)? */
  optional?: boolean;
  /** Auto-advance to next step after selection */
  autoNext?: boolean;
  /** Step icon (emoji or icon name) */
  icon?: string;
  /** Custom validation function name */
  validation?: string;
  /**
   * Branching: the step only exists on paths where this condition holds.
   * The machine skips it, hides its progress circle, and CLEARS its answer
   * when the controlling answer changes — an invisible step must never price.
   */
  visibleWhen?: StepCondition;
  /**
   * One line of social proof shown under the step, matched to the objection
   * THIS question raises ("No deposit needed", "We deliver within a week").
   * Site copy, not UI chrome — write it per-site next to the step definition.
   */
  socialProof?: string;
}

/** Single-select step (radio buttons/cards) */
export interface SingleSelectStep extends BaseStep {
  type: 'single-select';
  options: SelectOption[];
  /** Layout: 'grid' (default) or 'list' */
  layout?: 'grid' | 'list';
  /** Grid columns (2, 3, or 4) */
  columns?: 2 | 3 | 4;
}

/** Multi-select step (checkboxes) */
export interface MultiSelectStep extends BaseStep {
  type: 'multi-select';
  options: SelectOption[];
  /** Minimum selections required */
  minSelect?: number;
  /** Maximum selections allowed */
  maxSelect?: number;
  layout?: 'grid' | 'list';
  columns?: 2 | 3 | 4;
}

/** Number input step */
export interface NumberStep extends BaseStep {
  type: 'number';
  min?: number;
  max?: number;
  default?: number;
  step?: number;
  /** Suffix text (e.g., 'm²', 'db') */
  suffix?: string;
  /** Prefix text (e.g., 'kb.') */
  prefix?: string;
  /** Show +/- buttons */
  showButtons?: boolean;
  /** Pricing per unit */
  pricing?: { perUnit: number };
}

/**
 * A named point on a range slider: as the thumb passes `value`, the slider
 * shows this level's label/description/chips ("Average — 2 vans · 2 movers"),
 * so an abstract number gets a concrete meaning.
 */
export interface RangeLevel {
  /** The level applies from this slider value upwards (until the next level) */
  value: number;
  label: string;
  description?: string;
  /** Short consequence chips, e.g. ['2 vans', '2 movers'] */
  chips?: string[];
}

/** Range slider step */
export interface RangeStep extends BaseStep {
  type: 'range';
  min: number;
  max: number;
  default?: number;
  step?: number;
  suffix?: string;
  /** Show value labels */
  showLabels?: boolean;
  /** Custom label formatter */
  labelFormat?: string;
  /** Live "what this means" feedback per value band */
  levels?: RangeLevel[];
  /** Pricing per unit */
  pricing?: { perUnit: number };
}

/** Text input step */
export interface TextStep extends BaseStep {
  type: 'text';
  placeholder?: string;
  /** Input type: text, email, tel */
  inputType?: 'text' | 'email' | 'tel';
  /** Minimum length */
  minLength?: number;
  /** Maximum length */
  maxLength?: number;
  /** Regex pattern */
  pattern?: string;
}

/** Address/postcode step with city autofill */
export interface AddressStep extends BaseStep {
  type: 'address';
  /** Show city field (autofilled from postcode) */
  showCity?: boolean;
  /** Country code for postcode lookup */
  countryCode?: string;
  /** Placeholder for postcode */
  postcodePlaceholder?: string;
  /** Placeholder for city */
  cityPlaceholder?: string;
}

/** Date picker step */
export interface DateStep extends BaseStep {
  type: 'date';
  /** Minimum date ('today', 'today+N', or ISO date) */
  minDate?: string;
  /** Maximum date */
  maxDate?: string;
  /** Disable weekends */
  disableWeekends?: boolean;
  /** Weekend pricing multiplier */
  weekendPricing?: number;
  /** Disabled dates (ISO strings) */
  disabledDates?: string[];
}

/** Contact form step (always final) */
export interface ContactStep extends BaseStep {
  type: 'contact';
  /** Fields to show */
  fields: Array<'name' | 'email' | 'phone' | 'company' | 'message'>;
  /** Privacy policy URL */
  privacyUrl: string;
  /** Terms URL (optional) */
  termsUrl?: string;
  /** GDPR consent text */
  consentText?: string;
  /** Submit button text */
  submitText?: string;
}

/** Dropdown select step */
export interface DropdownStep extends BaseStep {
  type: 'dropdown';
  options: SelectOption[];
  placeholder?: string;
}

/** All step types union */
export type CalculatorStep =
  | SingleSelectStep
  | MultiSelectStep
  | NumberStep
  | RangeStep
  | TextStep
  | AddressStep
  | DateStep
  | ContactStep
  | DropdownStep;

// =============================================================================
// Options
// =============================================================================

/** Option for single/multi select */
export interface SelectOption {
  /** Option value (stored in answers) */
  value: string;
  /** Display label */
  label: string;
  /** Optional icon/emoji */
  icon?: string;
  /** Optional image URL */
  image?: string;
  /** Optional description */
  description?: string;
  /** Price to add */
  price?: number;
  /** Multiplier for base price */
  multiplier?: number;
  /** Is this option disabled? */
  disabled?: boolean;
}

// =============================================================================
// Pricing
// =============================================================================

/**
 * Price breakdown line item.
 *
 * `amount` is signed: anything that reduces the price is NEGATIVE and typed
 * 'discount', so a renderer never has to infer intent from the sign alone.
 */
export interface PriceBreakdownItem {
  key: string;
  label: string;
  amount: number;
  type: 'base' | 'multiplier' | 'addon' | 'discount' | 'distance';
}

/** Price calculation result */
export interface PriceResult {
  total: number;
  currency: string;
  breakdown: PriceBreakdownItem[];
  formatted: string;
  /** Min/max range if using variance */
  range?: {
    min: number;
    max: number;
    formatted: string;
  };
}

/** Labels for the engine-generated breakdown lines */
export interface PricingLabels {
  /** Base price line (default: 'Base price') */
  base?: string;
  /** Weekend surcharge line (default: 'Weekend surcharge') */
  weekend?: string;
  /** Single total line emitted by a custom formula (default: 'Total') */
  total?: string;
}

/** Pricing configuration */
export interface PricingConfig {
  /** Base price */
  base: number;
  /** Currency code */
  currency?: string;
  /** Price per km (for distance calculations) */
  distancePerKm?: number;
  /** Variance for price range (e.g., 0.15 = ±15%) */
  variance?: number;
  /** Breakdown line labels — pass translated strings from the page */
  labels?: PricingLabels;
  /** Custom formula function */
  formula?: (data: PricingData) => number;
}

/** Data passed to pricing formula */
export interface PricingData {
  base: number;
  currency: string;
  distancePerKm: number;
  distance?: number;
  steps: Record<string, StepAnswer>;
  answers: Record<string, unknown>;
}

/** Answer for a step (including metadata) */
export interface StepAnswer {
  value: unknown;
  option?: SelectOption;
  options?: SelectOption[];
  multiplier?: number;
  price?: number;
  pricing?: { perUnit: number };
  isWeekend?: boolean;
}

// =============================================================================
// Result Configuration
// =============================================================================

/** Result page configuration */
export interface ResultConfig {
  /** Show price breakdown */
  showBreakdown?: boolean;
  /** Show "from X" pricing instead of exact */
  showRange?: boolean;
  /** CTA button text */
  ctaText?: string;
  /** CTA button URL */
  ctaUrl?: string;
  /** Secondary CTA text */
  secondaryCtaText?: string;
  /** Secondary CTA URL */
  secondaryCtaUrl?: string;
  /** Disclaimer text */
  disclaimer?: string;
  /** Show social proof on result */
  showSocialProof?: boolean;
}

// =============================================================================
// Calculator Configuration
// =============================================================================

/** Complete calculator configuration */
export interface CalculatorConfig {
  /** Unique calculator ID */
  id: string;
  /** Calculator title */
  title: string;
  /** Calculator description */
  description?: string;
  /** Currency code (default: HUF) */
  currency?: string;
  /** Locale for formatting (default: hu-HU) */
  locale?: string;
  /** Steps configuration */
  steps: CalculatorStep[];
  /** Pricing configuration */
  pricing?: PricingConfig;
  /** Result page configuration */
  result?: ResultConfig;
  /** Form submission endpoint */
  submitEndpoint?: string;
  /** Thank you page URL */
  thankYouUrl?: string;
  /** Enable debug mode */
  debug?: boolean;

  // ==========================================================================
  // Navigation & UX Options
  // ==========================================================================

  /** Auto-advance on single select (radio) - default: true */
  autoNextOnSingleSelect?: boolean;
  /** Auto-advance when all checkboxes in a step are selected - default: false */
  autoNextOnAllSelected?: boolean;
  /** Allow backward navigation via progress bar clicks - default: true */
  allowBackwardNavigation?: boolean;
  /** Allow forward navigation via progress bar clicks - default: false */
  allowForwardNavigation?: boolean;

  // ==========================================================================
  // Progress Bar Options
  // ==========================================================================

  /** Show step numbers in progress bar - default: true */
  showProgressNumbers?: boolean;
  /** Center current step in progress bar when it overflows - default: true */
  centerCurrentStep?: boolean;
  /** Result page is NOT counted as a step in progress bar - default: true */
  resultIsNotStep?: boolean;

  // ==========================================================================
  // Result Page Options
  // ==========================================================================

  /** Enable hash-based URLs for shareable result pages - default: false */
  hashableResultUrl?: boolean;
  /** Show callback request option on result page - default: false */
  showCallbackRequest?: boolean;
  /** Callback request thank you URL */
  callbackThankYouUrl?: string;

  // ==========================================================================
  // Email Options
  // ==========================================================================

  /** Delay before sending admin email (ms) - default: 120000 (2 min) */
  adminEmailDelayMs?: number;
  /** Primary email provider */
  primaryEmailProvider?: 'resend' | 'brevo';
  /** Fallback email provider */
  fallbackEmailProvider?: 'resend' | 'brevo' | 'none';
}

// =============================================================================
// State
// =============================================================================

/**
 * Calculator runtime state.
 *
 * Persisted to localStorage, so anything read back from it is untrusted input:
 * `state.ts` validates the shape and resets rather than trusting it.
 * NEVER hold contact details here — the contact step posts straight to the API.
 */
export interface CalculatorState {
  /** Current step index */
  currentStep: number;
  /** All answers keyed by step ID */
  answers: Record<string, unknown>;
  /** Calculated price (if pricing enabled) */
  price?: PriceResult;
  /** Generated quote ID */
  quoteId?: string;
  /** Timestamp when started */
  startedAt: number;
  /** Timestamp of the last write — drives the staleness reset */
  updatedAt?: number;
  /**
   * Furthest step index the visitor has actually seen. Progress circles are
   * clickable forward up to here — someone who stepped back to change an
   * answer must be able to jump forward again instead of re-walking the funnel.
   */
  highestStep?: number;
  /** Is submitting */
  isSubmitting?: boolean;
  /** Submission error */
  error?: string;
}

// =============================================================================
// Events
// =============================================================================
//
// Event names and payload shapes live in src/lib/tracking/events.ts — the one
// module allowed to name a dataLayer event. The calculator's wrapper is
// client/events.ts. Nothing to declare here, and deliberately no type that
// could carry an email or a phone number into the dataLayer.

// =============================================================================
// Validation
// =============================================================================

/** Validation result */
export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

/** Validation limits from skill */
export const CALCULATOR_LIMITS = {
  maxSteps: 7,
  maxFieldsPerStep: 4,
  maxOptionsPerQuestion: 6,
} as const;

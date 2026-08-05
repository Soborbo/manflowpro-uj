/**
 * @leadgen/calculator - Funnel Events
 *
 * A thin wrapper over src/lib/tracking/events.ts, which is the ONLY place in
 * the app that names a dataLayer event. Nothing here pushes: this file adds
 * exactly two things the shared library cannot know about — the calculator's
 * once-per-session dedup rules, and the mapping from a calculator id to a
 * form id.
 *
 * EVENT METADATA ONLY. No function here takes an email, a phone number, a name
 * or an address, so a caller cannot reintroduce the PII leak that used to ride
 * along with the submit event. Advanced Matching happens on the SERVER leg,
 * keyed by the shared event_id.
 */

import {
  trackCalculatorStart,
  trackCalculatorStep,
  trackCalculatorOption,
  trackAttributionSelected,
  trackAttributionSkipped,
  pushLeadConversion,
} from '../../../lib/tracking/events';

// =============================================================================
// Funnel
// =============================================================================

/** Fires once per calculator per page — repeat calls are ignored. */
const openedCalculators = new Set<string>();

/**
 * Track calculator start (first render of the funnel)
 */
export function trackStart(calculatorId: string): void {
  if (openedCalculators.has(calculatorId)) return;
  openedCalculators.add(calculatorId);
  trackCalculatorStart(calculatorId);
}

/** One completion per step, however many times the machine passes through. */
const completedSteps = new Set<string>();

/**
 * Track a step the visitor has FINISHED.
 *
 * Fired when leaving a step forwards — never on entry, never on back, and at
 * most once per step, or a GTM funnel counts refreshes and re-visits as
 * completions and the drop-off between steps becomes meaningless.
 */
export function trackStepCompleted(
  calculatorId: string,
  stepId: string,
  stepIndex: number
): void {
  const dedupKey = `${calculatorId}:${stepId}`;
  if (completedSteps.has(dedupKey)) return;
  completedSteps.add(dedupKey);

  trackCalculatorStep(calculatorId, stepId, stepIndex);
}

/**
 * Track option selection. `value` is an option value from the calculator
 * config — never free text a visitor typed.
 */
export function trackOptionSelect(
  calculatorId: string,
  stepId: string,
  value: string
): void {
  trackCalculatorOption(calculatorId, stepId, value);
}

/**
 * Track the conversion.
 *
 * `eventId` MUST be the server-returned UUID from the submit response — it is
 * the dedup key the CAPI leg replays. A locally generated quote id
 * (`Q-<ts>-<rand>`) differs on each leg and double-counts every conversion.
 */
export function trackSubmit(opts: {
  calculatorId: string;
  eventId: string;
  value?: number;
  currency?: string;
}): void {
  pushLeadConversion({
    eventId: opts.eventId,
    formId: opts.calculatorId,
    calculatorName: opts.calculatorId,
    value: opts.value,
    currency: opts.currency,
  });
}

/**
 * Attribution answer from the quote-loading interstitial.
 *
 * At most ONE attribution event per page load. A failed submit tears the
 * overlay down and the retry builds a brand-new interstitial, whose own
 * "exactly one event" guarantee is per-instance — so without this a visitor who
 * fumbles a phone number is counted twice in the attribution report.
 */
let attributionEmitted = false;

export function trackAttribution(source: string | null): void {
  if (attributionEmitted) return;
  attributionEmitted = true;

  if (source) {
    trackAttributionSelected(source);
  } else {
    trackAttributionSkipped();
  }
}

// =============================================================================
// Debug
// =============================================================================

/** Event names this feature is responsible for. */
const CALCULATOR_EVENT_PREFIXES = ['quote_calculator_', 'attribution_'];

/**
 * Get all calculator events from dataLayer
 */
export function getCalculatorEvents(): Record<string, unknown>[] {
  if (typeof window === 'undefined' || !window.dataLayer) return [];

  return window.dataLayer.filter((entry) => {
    const eventName = entry.event;
    return (
      typeof eventName === 'string' &&
      CALCULATOR_EVENT_PREFIXES.some((prefix) => eventName.startsWith(prefix))
    );
  });
}

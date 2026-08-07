/**
 * @leadgen/calculator/client
 *
 * Client-side calculator functionality. One page, one step machine.
 */

// =============================================================================
// Re-exports
// =============================================================================

// State management
export {
  getState,
  setState,
  setAnswer,
  clearAnswer,
  getAnswer,
  getAnswers,
  clearState,
  setCurrentStep,
  getCurrentStep,
  markStepReached,
  getHighestStep,
  isValidState,
  generateQuoteId,
  setQuoteId,
  getQuoteId,
} from './state';

// Navigation
export {
  initNavigation,
  destroyNavigation,
  navigateToNextStep,
  navigateToPrevStep,
  navigateToStep,
  skipStep,
  getCurrentStepInfo,
  getNavigationState,
  isFirstStep,
  isLastStep,
  getTotalSteps,
  initRadioAutoAdvance,
  initCheckboxHandler,
  initDropdownAutoAdvance,
  initNumberInput,
  initRangeInput,
  initDateInput,
  initTextInput,
  initAddressInput,
  // Result page navigation
  navigateToResult,
  encodeAnswersToHash,
  decodeAnswersFromHash,
  initResultFromHash,
  // Progress bar navigation
  canNavigateToStep,
  navigateViaProgressBar,
} from './navigation';

export type { NavigationConfig, NavigationStep } from './navigation';

// Events
export {
  trackStart,
  trackStepCompleted,
  trackOptionSelect,
  trackSubmit,
  trackAttribution,
  getCalculatorEvents,
} from './events';

// Quote-loading interstitial
export { startLoadingInterstitial, runLoadingInterstitial } from './interstitial';
export type { InterstitialOptions, InterstitialHandle } from './interstitial';

// =============================================================================
// Main Initialization
// =============================================================================

import type { CalculatorConfig } from '../types';
import {
  initNavigation,
  initRadioAutoAdvance,
  initCheckboxHandler,
  initDropdownAutoAdvance,
  initNumberInput,
  initRangeInput,
  initDateInput,
  initTextInput,
  initAddressInput,
} from './navigation';
import { trackStart } from './events';
import { getState } from './state';

export interface InitOptions {
  config: CalculatorConfig;
  /** Calculator root. Resolved from [data-calculator] when omitted. */
  root?: HTMLElement | null;
  onStepChange?: (stepIndex: number, stepId: string) => void;
  /** Auto-advance on single select (radio) - default: true */
  autoNextOnSingleSelect?: boolean;
  /** Auto-advance when all checkboxes are selected - default: false */
  autoNextOnAllSelected?: boolean;
  /** Allow backward navigation via progress bar - default: true */
  allowBackwardNavigation?: boolean;
  /** Allow forward navigation via progress bar - default: false */
  allowForwardNavigation?: boolean;
  /** Enable hash-based URLs for a separate result page - default: false */
  hashableResultUrl?: boolean;
  /** Mirror the current step in the URL hash - default: true */
  reflectHash?: boolean;
}

/**
 * Initialize a calculator: step machine, answer capture, funnel events.
 *
 * Re-entrant — calling it again rebinds with the NEW options instead of
 * silently keeping the first caller's.
 */
export function initCalculator(options: InitOptions): void {
  if (typeof document === 'undefined') return;

  const {
    config,
    root,
    onStepChange,
    autoNextOnSingleSelect = true,
    autoNextOnAllSelected = false,
    allowBackwardNavigation = true,
    allowForwardNavigation = false,
    hashableResultUrl = false,
    reflectHash = true,
  } = options;

  const container =
    root ?? document.querySelector<HTMLElement>(`[data-calculator="${config.id}"]`);

  initNavigation({
    calculatorId: config.id,
    steps: config.steps.map((s) => ({
      id: s.id,
      optional: s.optional,
      required: s.required,
      title: s.title,
      description: s.description ?? s.subtitle,
      visibleWhen: s.visibleWhen,
    })),
    root: container,
    onStepChange,
    autoNextOnSingleSelect,
    autoNextOnAllSelected,
    allowBackwardNavigation,
    allowForwardNavigation,
    hashableResultUrl,
    reflectHash,
  });

  initStepComponents(container);
  trackStart(config.id);

  if (config.debug) {
    console.log('[Calculator] Initialized:', config.id, getState(config.id));
  }
}

/**
 * Wire every step input to the state. Idempotent: elements are bound once, so
 * Astro re-running page scripts after a view transition cannot double-bind and
 * double-count.
 *
 * Contact fields are deliberately absent — name, email and phone go straight
 * to the API and must never sit in localStorage or in a shareable hash.
 */
export function initStepComponents(root?: HTMLElement | null): void {
  if (typeof document === 'undefined') return;
  const scope: Document | HTMLElement = root ?? document;

  scope.querySelectorAll<HTMLElement>('[data-auto-advance]').forEach((container) => {
    if (container instanceof HTMLSelectElement) return;
    initRadioAutoAdvance(container);
  });

  scope.querySelectorAll<HTMLElement>('[data-min-select]').forEach((container) => {
    initCheckboxHandler(container);
  });

  scope.querySelectorAll<HTMLElement>('select[data-calculator-select]').forEach((select) => {
    initDropdownAutoAdvance(select as unknown as HTMLSelectElement);
  });

  scope.querySelectorAll<HTMLElement>('[data-number-input]').forEach((container) => {
    initNumberInput(container);
  });

  scope.querySelectorAll<HTMLInputElement>('[data-range-input]').forEach((input) => {
    initRangeInput(input);
  });

  scope.querySelectorAll<HTMLInputElement>('[data-date-input]').forEach((input) => {
    initDateInput(input);
  });

  scope.querySelectorAll<HTMLElement>('[data-address-input]').forEach((container) => {
    initAddressInput(container);
  });

  scope
    .querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-calculator-text]')
    .forEach((input) => {
      initTextInput(input);
    });
}

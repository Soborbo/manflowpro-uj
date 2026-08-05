/**
 * @leadgen/calculator/client
 *
 * Client-side calculator functionality.
 * CLIENT-ONLY - Do not import in server context.
 */

// Browser guard
if (typeof window === 'undefined') {
  throw new Error('@leadgen/calculator/client can only be used in browser');
}

// =============================================================================
// Re-exports
// =============================================================================

// State management
export {
  getState,
  setState,
  setAnswer,
  getAnswer,
  getAnswers,
  clearState,
  setCurrentStep,
  getCurrentStep,
  generateQuoteId,
  setQuoteId,
  getQuoteId,
} from './state';

// Navigation
export {
  initNavigation,
  navigateToNextStep,
  navigateToPrevStep,
  navigateToStep,
  getCurrentStepInfo,
  isFirstStep,
  isLastStep,
  getTotalSteps,
  initRadioAutoAdvance,
  initCheckboxHandler,
  initDropdownAutoAdvance,
  initNumberInput,
  prefetchNextStep,
  initPrefetch,
  // Result page navigation
  navigateToResult,
  encodeAnswersToHash,
  decodeAnswersFromHash,
  initResultFromHash,
  // Progress bar navigation
  canNavigateToStep,
  navigateViaProgressBar,
} from './navigation';

// Events
export {
  trackStart,
  trackStepView,
  trackOptionSelect,
  trackSubmit,
  trackValue,
  trackComplete,
  trackConversion,
  getCalculatorEvents,
} from './events';

// Async Step Loading
export {
  initAsyncLoader,
  loadStep,
  preloadNextSteps,
  renderStep,
  clearStepCache,
  isStepCached,
  getCacheStats,
} from './async-loader';

// =============================================================================
// Main Initialization
// =============================================================================

import type { CalculatorConfig } from '../types';
import {
  initNavigation,
  initPrefetch,
  initRadioAutoAdvance,
  initCheckboxHandler,
  initDropdownAutoAdvance,
  initNumberInput,
} from './navigation';
import { trackStart } from './events';
import { getState } from './state';

interface InitOptions {
  config: CalculatorConfig;
  onStepChange?: (stepIndex: number, stepId: string) => void;
  basePath?: string;
  /** Auto-advance on single select (radio) - default: true */
  autoNextOnSingleSelect?: boolean;
  /** Auto-advance when all checkboxes are selected - default: false */
  autoNextOnAllSelected?: boolean;
  /** Allow backward navigation via progress bar - default: true */
  allowBackwardNavigation?: boolean;
  /** Allow forward navigation via progress bar - default: false */
  allowForwardNavigation?: boolean;
  /** Enable hash-based URLs for result page - default: false */
  hashableResultUrl?: boolean;
}

/**
 * Initialize calculator with all client-side functionality
 */
export function initCalculator(options: InitOptions): void {
  const {
    config,
    onStepChange,
    basePath,
    autoNextOnSingleSelect = true,
    autoNextOnAllSelected = false,
    allowBackwardNavigation = true,
    allowForwardNavigation = false,
    hashableResultUrl = false,
  } = options;

  // Initialize navigation
  initNavigation({
    calculatorId: config.id,
    steps: config.steps.map((s) => s.id),
    onStepChange,
    basePath,
    autoNextOnSingleSelect,
    autoNextOnAllSelected,
    allowBackwardNavigation,
    allowForwardNavigation,
    hashableResultUrl,
  });

  // Track start if first interaction
  const state = getState(config.id);
  if (Object.keys(state.answers).length === 0) {
    trackStart(config.id);
  }

  // Initialize prefetching
  initPrefetch();

  // Listen for step changes to re-init components
  window.addEventListener('calculator:step-change', () => {
    initPrefetch();
  });

  // Debug mode
  if (config.debug) {
    console.log('[Calculator] Initialized:', config.id);
    console.log('[Calculator] State:', state);
  }
}

/**
 * Auto-initialize all step components on current page
 */
export function initStepComponents(): void {
  // Radio cards with auto-advance
  document.querySelectorAll<HTMLElement>('[data-auto-advance]').forEach((container) => {
    initRadioAutoAdvance(container);
  });

  // Checkbox groups
  document.querySelectorAll<HTMLElement>('[data-min-select]').forEach((container) => {
    initCheckboxHandler(container);
  });

  // Dropdowns
  document.querySelectorAll('select[data-calculator-select]').forEach((select) => {
    initDropdownAutoAdvance(select as unknown as HTMLSelectElement);
  });

  // Number inputs
  document.querySelectorAll<HTMLElement>('[data-number-input]').forEach((container) => {
    initNumberInput(container);
  });
}

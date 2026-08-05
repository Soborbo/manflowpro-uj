/**
 * @leadgen/calculator - Navigation
 *
 * Step navigation, history handling, and auto-advance.
 * CLIENT-ONLY - Do not import in server context.
 */

import { setCurrentStep, getCurrentStep, setAnswer, getAnswers } from './state';
import { trackStepView, trackOptionSelect } from './events';

// Browser guard
if (typeof window === 'undefined') {
  throw new Error('@leadgen/calculator/client/navigation can only be used in browser');
}

// =============================================================================
// Types
// =============================================================================

interface NavigationConfig {
  calculatorId: string;
  steps: string[];
  onStepChange?: (stepIndex: number, stepId: string) => void;
  basePath?: string;
  /** Auto-advance on single select (radio) */
  autoNextOnSingleSelect?: boolean;
  /** Auto-advance when all checkboxes in a step are selected */
  autoNextOnAllSelected?: boolean;
  /** Allow backward navigation via progress bar clicks */
  allowBackwardNavigation?: boolean;
  /** Allow forward navigation via progress bar clicks (should be false) */
  allowForwardNavigation?: boolean;
  /** Use hash-based URLs for result page */
  hashableResultUrl?: boolean;
}

// =============================================================================
// State
// =============================================================================

let config: NavigationConfig | null = null;
let initialized = false;

// =============================================================================
// Initialization
// =============================================================================

/**
 * Initialize navigation for calculator
 */
export function initNavigation(navConfig: NavigationConfig): void {
  if (initialized) return;

  config = navConfig;
  initialized = true;

  // Initialize history state
  initHistoryHandler();

  // Track initial step view
  const currentStep = getCurrentStep(config.calculatorId);
  const stepId = config.steps[currentStep];
  if (stepId) {
    trackStepView(config.calculatorId, stepId, currentStep);
  }
}

/**
 * Initialize browser history handler
 */
function initHistoryHandler(): void {
  if (!config) return;

  // Replace current state
  const currentStep = getCurrentStep(config.calculatorId);
  const stepId = config.steps[currentStep];

  history.replaceState(
    { calculatorStep: currentStep, stepId },
    '',
    window.location.href
  );

  // Listen for back/forward
  window.addEventListener('popstate', (event) => {
    if (event.state?.calculatorStep !== undefined) {
      navigateToStep(event.state.calculatorStep, false);
    }
  });
}

// =============================================================================
// Navigation Functions
// =============================================================================

/**
 * Navigate to next step
 */
export function navigateToNextStep(): void {
  if (!config) return;

  const currentStep = getCurrentStep(config.calculatorId);
  if (currentStep < config.steps.length - 1) {
    navigateToStep(currentStep + 1);
  }
}

/**
 * Navigate to previous step
 */
export function navigateToPrevStep(): void {
  if (!config) return;

  const currentStep = getCurrentStep(config.calculatorId);
  if (currentStep > 0) {
    history.back();
  }
}

/**
 * Navigate to specific step
 */
export function navigateToStep(stepIndex: number, pushState = true): void {
  if (!config) return;
  if (stepIndex < 0 || stepIndex >= config.steps.length) return;

  const stepId = config.steps[stepIndex];

  // Update state
  setCurrentStep(config.calculatorId, stepIndex);

  // Push history state
  if (pushState) {
    const url = config.basePath
      ? `${config.basePath}/${stepId}`
      : `#step-${stepIndex}`;

    history.pushState(
      { calculatorStep: stepIndex, stepId },
      '',
      url
    );
  }

  // Track step view
  trackStepView(config.calculatorId, stepId, stepIndex);

  // Callback
  if (config.onStepChange) {
    config.onStepChange(stepIndex, stepId);
  }

  // Dispatch custom event
  window.dispatchEvent(
    new CustomEvent('calculator:step-change', {
      detail: { stepIndex, stepId, calculatorId: config.calculatorId },
    })
  );
}

/**
 * Get current step info
 */
export function getCurrentStepInfo(): { index: number; id: string } | null {
  if (!config) return null;

  const index = getCurrentStep(config.calculatorId);
  const id = config.steps[index];

  return { index, id };
}

/**
 * Check if on first step
 */
export function isFirstStep(): boolean {
  if (!config) return true;
  return getCurrentStep(config.calculatorId) === 0;
}

/**
 * Check if on last step
 */
export function isLastStep(): boolean {
  if (!config) return false;
  return getCurrentStep(config.calculatorId) === config.steps.length - 1;
}

/**
 * Get total steps count
 */
export function getTotalSteps(): number {
  return config?.steps.length || 0;
}

// =============================================================================
// Auto-Advance
// =============================================================================

/** Auto-advance delay for radio buttons (ms) */
const AUTO_ADVANCE_DELAY = 200;

/**
 * Initialize auto-advance for radio buttons
 * Respects autoNextOnSingleSelect config option
 */
export function initRadioAutoAdvance(container: HTMLElement): void {
  if (!config) return;

  const delay = parseInt(container.dataset.autoAdvance || '') || AUTO_ADVANCE_DELAY;
  // Check if auto-advance is explicitly disabled on container or globally
  const containerDisabled = container.dataset.autoAdvance === 'false';
  const shouldAutoAdvance = !containerDisabled && (config.autoNextOnSingleSelect !== false);

  container.querySelectorAll<HTMLInputElement>('input[type="radio"]').forEach((radio) => {
    radio.addEventListener('change', (e) => {
      const target = e.target as HTMLInputElement;

      // Save answer
      setAnswer(config!.calculatorId, target.name, target.value);

      // Track selection
      trackOptionSelect(config!.calculatorId, target.name, target.value);

      // Auto-advance after delay (if enabled)
      if (shouldAutoAdvance) {
        setTimeout(() => {
          navigateToNextStep();
        }, delay);
      }
    });
  });
}

/**
 * Initialize auto-advance for checkboxes (with min selection)
 * Supports auto-next when all checkboxes are selected (configurable)
 */
export function initCheckboxHandler(container: HTMLElement): void {
  if (!config) return;

  const minSelect = parseInt(container.dataset.minSelect || '1');
  const maxSelect = parseInt(container.dataset.maxSelect || '0'); // 0 = unlimited
  const checkboxes = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
  const nextButton = container.querySelector<HTMLButtonElement>('[data-next-step]');
  const totalCheckboxes = checkboxes.length;

  const updateState = () => {
    const checked = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked');
    const values = Array.from(checked).map((el) => el.value);

    // Get step name from first checkbox
    const name = checkboxes[0]?.name;
    if (name) {
      setAnswer(config!.calculatorId, name, values);
    }

    // Enable/disable next button
    if (nextButton) {
      nextButton.disabled = checked.length < minSelect;
    }

    // Auto-advance when all checkboxes are selected (if enabled)
    if (config!.autoNextOnAllSelected) {
      const targetCount = maxSelect > 0 ? maxSelect : totalCheckboxes;
      if (checked.length >= targetCount && checked.length >= minSelect) {
        // Small delay for visual feedback
        setTimeout(() => {
          navigateToNextStep();
        }, 300);
      }
    }
  };

  checkboxes.forEach((checkbox) => {
    checkbox.addEventListener('change', (e) => {
      const target = e.target as HTMLInputElement;

      // Enforce max selection
      if (maxSelect > 0 && target.checked) {
        const checked = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked');
        if (checked.length > maxSelect) {
          target.checked = false;
          return;
        }
      }

      updateState();
    });
  });

  // Handle next button click
  if (nextButton) {
    nextButton.addEventListener('click', () => {
      navigateToNextStep();
    });
  }
}

/**
 * Initialize auto-advance for dropdowns
 */
export function initDropdownAutoAdvance(select: HTMLSelectElement): void {
  if (!config) return;

  select.addEventListener('change', (e) => {
    const target = e.target as HTMLSelectElement;

    if (target.value) {
      setAnswer(config!.calculatorId, target.name, target.value);
      trackOptionSelect(config!.calculatorId, target.name, target.value);

      if (select.dataset.autoAdvance !== 'false') {
        navigateToNextStep();
      }
    }
  });
}

/**
 * Initialize number input
 */
export function initNumberInput(container: HTMLElement): void {
  if (!config) return;

  const input = container.querySelector<HTMLInputElement>('input[type="number"]');
  const minusBtn = container.querySelector<HTMLButtonElement>('[data-minus]');
  const plusBtn = container.querySelector<HTMLButtonElement>('[data-plus]');

  if (!input) return;

  const min = parseFloat(input.min) || 0;
  const max = parseFloat(input.max) || Infinity;
  const step = parseFloat(input.step) || 1;

  const updateValue = (delta: number) => {
    const currentValue = parseFloat(input.value) || 0;
    const newValue = Math.max(min, Math.min(max, currentValue + delta));
    input.value = newValue.toString();
    setAnswer(config!.calculatorId, input.name, newValue);

    // Update button states
    if (minusBtn) minusBtn.disabled = newValue <= min;
    if (plusBtn) plusBtn.disabled = newValue >= max;
  };

  minusBtn?.addEventListener('click', () => updateValue(-step));
  plusBtn?.addEventListener('click', () => updateValue(step));

  input.addEventListener('change', () => {
    const value = parseFloat(input.value) || 0;
    setAnswer(config!.calculatorId, input.name, value);
  });
}

// =============================================================================
// Prefetching
// =============================================================================

/**
 * Prefetch next step
 */
export function prefetchNextStep(): void {
  if (!config) return;

  const currentStep = getCurrentStep(config.calculatorId);
  if (currentStep < config.steps.length - 1) {
    const nextStepId = config.steps[currentStep + 1];
    const url = config.basePath
      ? `${config.basePath}/${nextStepId}`
      : undefined;

    if (url) {
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = url;
      document.head.appendChild(link);
    }
  }
}

/**
 * Initialize prefetching (using requestIdleCallback)
 */
export function initPrefetch(): void {
  if ('requestIdleCallback' in window) {
    (window as any).requestIdleCallback(() => prefetchNextStep());
  } else {
    setTimeout(() => prefetchNextStep(), 100);
  }
}

// =============================================================================
// Result Page Navigation
// =============================================================================

/** Redirect delay to allow tracking events to fire (ms) */
const REDIRECT_DELAY = 300;

/**
 * Navigate to result page with hash-based URL
 * Encodes calculator answers in URL hash for shareability
 * Uses setTimeout to allow tracking events to fire before redirect
 */
export function navigateToResult(resultUrl: string): void {
  if (!config) return;

  const answers = getAnswers(config.calculatorId);

  // Delay redirect to allow tracking events to fire
  setTimeout(() => {
    if (config!.hashableResultUrl) {
      // Encode answers in hash for shareable URL
      const encodedAnswers = encodeAnswersToHash(answers);
      const separator = resultUrl.includes('#') ? '&' : '#';
      window.location.href = `${resultUrl}${separator}data=${encodedAnswers}`;
    } else {
      // Just navigate without hash
      window.location.href = resultUrl;
    }
  }, REDIRECT_DELAY);
}

/**
 * Encode answers to base64 hash (URL-safe)
 */
export function encodeAnswersToHash(answers: Record<string, unknown>): string {
  try {
    const json = JSON.stringify(answers);
    // Use btoa for base64, replace unsafe chars
    return btoa(json)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  } catch {
    console.error('[Calculator] Failed to encode answers');
    return '';
  }
}

/**
 * Decode answers from URL hash
 */
export function decodeAnswersFromHash(hash: string): Record<string, unknown> | null {
  try {
    // Extract data param from hash
    const params = new URLSearchParams(hash.replace(/^#/, ''));
    const data = params.get('data');

    if (!data) return null;

    // Restore base64 padding and decode
    const padded = data
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(data.length + (4 - data.length % 4) % 4, '=');

    const json = atob(padded);
    return JSON.parse(json);
  } catch {
    console.error('[Calculator] Failed to decode answers from hash');
    return null;
  }
}

/**
 * Initialize result page from URL hash
 * Call this on result page to restore calculator state from shared URL
 */
export function initResultFromHash(calculatorId: string): Record<string, unknown> | null {
  const hash = window.location.hash;
  if (!hash) return null;

  const answers = decodeAnswersFromHash(hash);
  if (answers) {
    // Restore answers to state
    Object.entries(answers).forEach(([key, value]) => {
      setAnswer(calculatorId, key, value);
    });
  }

  return answers;
}

// =============================================================================
// Progress Bar Navigation
// =============================================================================

/**
 * Check if navigation to a step is allowed
 */
export function canNavigateToStep(targetStep: number): boolean {
  if (!config) return false;

  const currentStep = getCurrentStep(config.calculatorId);

  // Always allow current step
  if (targetStep === currentStep) return true;

  // Backward navigation
  if (targetStep < currentStep) {
    return config.allowBackwardNavigation !== false; // Default: true
  }

  // Forward navigation (should typically be false)
  return config.allowForwardNavigation === true; // Default: false
}

/**
 * Navigate via progress bar click
 */
export function navigateViaProgressBar(targetStep: number): void {
  if (!canNavigateToStep(targetStep)) return;

  navigateToStep(targetStep);
}

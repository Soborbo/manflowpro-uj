/**
 * @leadgen/calculator - Step Machine
 *
 * ONE page, one state, one view. Every step panel is rendered up front and the
 * machine shows exactly the one the state points at — there is no per-step
 * document, no pushState-to-a-path that renders nothing, and no full page load
 * between steps.
 *
 * History contract:
 *   - Each forward move pushes ONE entry carrying `{ calculatorStep, depth }`.
 *     The browser/OS back gesture therefore lands on the previous STEP, which
 *     is what a mobile visitor expects, instead of leaving the funnel.
 *   - The in-page Back button calls history.back() ONLY when this machine
 *     pushed the entry it would land on (depth > 0), with a timer that falls
 *     back to a direct move. On a step reached by a fresh page load the
 *     previous entry is the referrer, so Back moves the machine directly and
 *     can never throw the visitor out to the search results they came from.
 *   - The hash mirrors the visible step so a refresh or a shared URL restores
 *     it, but only as far as the visitor has actually got — a hash cannot deep
 *     link past unanswered steps.
 *
 * DOM contract (all optional — the machine degrades to state-only):
 *   [data-calculator="<id>"]        root
 *   [data-step-panel="<stepId>"]    one per step, hidden when not current
 *   [data-step-title] [data-step-description]   shell header, retitled per step
 *   [data-prev-step] [data-next-step] [data-skip-step]   delegated clicks
 *   [data-goto-step="<index>"]      progress-bar jump (0-based)
 *   [data-progress-step="<n>"]      progress-bar jump (1-based, ProgressBar.astro)
 *   [data-progress-fill] / .progress-bar-fill   width = completion percentage
 *   [data-step-counter][data-template="Step {current} of {total}"]
 *   [data-step-indicator][data-step-index="<index>"]  gets data-state
 *   .step-item[data-step="<n>"]     ProgressBar.astro's own item/circle classes
 */

import {
  setCurrentStep,
  getState,
  setAnswer,
  clearAnswer,
  getAnswers,
  markStepReached,
  getHighestStep,
} from './state';
import { trackStepCompleted, trackOptionSelect } from './events';
import type { StepCondition } from '../types';

// =============================================================================
// Types
// =============================================================================

/** A step as far as navigation cares: an id, its heading, how it may be left. */
export interface NavigationStep {
  id: string;
  /** May be skipped without an answer */
  optional?: boolean;
  /** Cannot be left until it HAS an answer (enforced by the machine, not by
   *  the `required` attribute — see AddressInput for why that breaks submit) */
  required?: boolean;
  /** Written into [data-step-title] when the shell renders one header */
  title?: string;
  /** Written into [data-step-description] */
  description?: string;
  /** Branching: the step exists only while this condition holds (types.ts) */
  visibleWhen?: StepCondition;
}

export interface NavigationConfig {
  calculatorId: string;
  steps: Array<string | NavigationStep>;
  /** Calculator root. Resolved from [data-calculator] when omitted. */
  root?: HTMLElement | null;
  onStepChange?: (stepIndex: number, stepId: string) => void;
  /** Auto-advance on single select (radio) */
  autoNextOnSingleSelect?: boolean;
  /** Auto-advance when all checkboxes in a step are selected */
  autoNextOnAllSelected?: boolean;
  /** Allow backward navigation via progress bar clicks */
  allowBackwardNavigation?: boolean;
  /** Allow forward navigation via progress bar clicks (should be false) */
  allowForwardNavigation?: boolean;
  /** Use hash-based URLs for the result page */
  hashableResultUrl?: boolean;
  /** Mirror the current step in the URL hash - default: true */
  reflectHash?: boolean;
}

interface NavigateOptions {
  /** How to record the move in browser history - default: 'push' */
  history?: 'push' | 'replace' | 'none';
  /** Move focus to the new panel - default: true */
  focus?: boolean;
  /** Emit quote_calculator_step_completed for the step being left */
  complete?: boolean;
}

// =============================================================================
// State
// =============================================================================

let config: NavigationConfig | null = null;
let steps: NavigationStep[] = [];
let root: HTMLElement | null = null;
let currentIndex = 0;
/** History entries this machine pushed on top of the entry it started on. */
let pushDepth = 0;
let backTimer: number | undefined;
let teardown: Array<() => void> = [];

const HISTORY_KEY = 'leadgenCalculator';
/** Back must feel instant; if popstate has not landed by now, move directly. */
const BACK_FALLBACK_MS = 250;

// =============================================================================
// Helpers
// =============================================================================

function normalizeSteps(input: Array<string | NavigationStep>): NavigationStep[] {
  return input
    .map((step) => (typeof step === 'string' ? { id: step } : step))
    .filter((step): step is NavigationStep => Boolean(step && step.id));
}

function clampIndex(index: number): number {
  if (!Number.isFinite(index)) return 0;
  return Math.min(Math.max(Math.trunc(index), 0), Math.max(steps.length - 1, 0));
}

function stepIdAt(index: number): string {
  return steps[index]?.id ?? '';
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** The Workers runtime types also define `Element`/`ParentNode`, so DOM query
 *  roots are typed explicitly rather than through the ambient names. */
type QueryRoot = Document | HTMLElement;

function scope(): QueryRoot {
  return root ?? document;
}

/**
 * The `hidden` attribute loses to any `display` rule, and every panel and
 * button here is a Tailwind flex/grid box — so visibility is toggled with both.
 */
function setVisible(el: HTMLElement, visible: boolean): void {
  el.hidden = !visible;
  el.style.display = visible ? '' : 'none';
}

/** The step a control belongs to: its panel wins over the input's name. */
function stepIdFor(el: HTMLElement, fallback?: string): string {
  const panel = el.closest<HTMLElement>('[data-step-panel]');
  const panelId = panel?.dataset.stepPanel;
  if (panelId && steps.some((s) => s.id === panelId)) return panelId;
  return fallback || panelId || '';
}

/**
 * A short selection tick on devices that support it. Never on iOS (no API),
 * never a pattern — one 10ms pulse, the cheapest possible "felt" feedback.
 */
function buzz(): void {
  try {
    navigator.vibrate?.(10);
  } catch {
    // Some embedded webviews throw on vibrate — feedback is optional.
  }
}

// =============================================================================
// Branching (visibleWhen)
// =============================================================================

function conditionValues(answer: unknown): string[] {
  if (answer === undefined || answer === null || answer === '') return [];
  return (Array.isArray(answer) ? answer : [answer]).map(String);
}

/**
 * Whether a step exists on the current path. An unanswered controlling step
 * counts as visible — the machine cannot judge a branch the visitor has not
 * reached, and hiding it would make the progress bar lie about the road ahead.
 */
function isStepActive(index: number): boolean {
  const cond = steps[index]?.visibleWhen;
  if (!cond || !config) return true;

  const values = conditionValues(getAnswers(config.calculatorId)[cond.step]);
  if (values.length === 0) return true;

  if (cond.in && !values.some((v) => cond.in!.includes(v))) return false;
  if (cond.notIn && values.some((v) => cond.notIn!.includes(v))) return false;
  return true;
}

/** Indexes of the steps that exist on the current path, in order. */
function activeIndexes(): number[] {
  return steps.map((_, i) => i).filter((i) => isStepActive(i));
}

/** First active index strictly after `from`, or -1. */
function nextActive(from: number): number {
  for (let i = from + 1; i < steps.length; i++) if (isStepActive(i)) return i;
  return -1;
}

/** Last active index strictly before `from`, or -1. */
function prevActive(from: number): number {
  for (let i = from - 1; i >= 0; i--) if (isStepActive(i)) return i;
  return -1;
}

/** Last active index of the whole funnel. */
function lastActiveIndex(): number {
  for (let i = steps.length - 1; i >= 0; i--) if (isStepActive(i)) return i;
  return Math.max(steps.length - 1, 0);
}

/**
 * An answer given on a branch the visitor has since left must not survive:
 * a hidden step that still prices is the "asked for a roof, got a fence
 * quote" class of bug. Clearing one answer can deactivate further steps, so
 * the sweep repeats until stable (bounded by the step count).
 */
function pruneInactiveAnswers(): void {
  if (!config) return;

  for (let pass = 0; pass < steps.length; pass++) {
    let cleared = false;

    steps.forEach((step, index) => {
      if (isStepActive(index)) return;
      if (getAnswers(config!.calculatorId)[step.id] === undefined) return;

      clearAnswer(config!.calculatorId, step.id);
      cleared = true;

      // Reset the panel's controls too, or the stale selection re-stores
      // itself the moment the branch becomes active again.
      const panel = scope().querySelector<HTMLElement>(
        `[data-step-panel="${CSS.escape(step.id)}"]`,
      );
      panel
        ?.querySelectorAll<HTMLInputElement>('input[type="radio"], input[type="checkbox"]')
        .forEach((box) => {
          box.checked = false;
        });
    });

    if (!cleared) return;
  }
}

/**
 * Start fetching the NEXT step's lazy images while the visitor reads the
 * current question. Panels are display:none, so `loading="lazy"` images in
 * them never load until shown — flipping them to eager warms the cache and
 * the next step paints instantly. The current step's images are untouched:
 * they load with the panel anyway.
 */
function warmStepImages(index: number): void {
  if (index < 0) return;
  const panel = scope().querySelector<HTMLElement>(
    `[data-step-panel="${CSS.escape(stepIdAt(index))}"]`,
  );
  panel?.querySelectorAll<HTMLImageElement>('img[loading="lazy"]').forEach((img) => {
    img.loading = 'eager';
  });
}

// =============================================================================
// Initialization
// =============================================================================

/**
 * Initialize navigation for a calculator. Safe to call again: the previous
 * bindings are torn down first, so the LAST caller's options win rather than
 * the first caller silently swallowing them.
 */
export function initNavigation(navConfig: NavigationConfig): void {
  if (typeof document === 'undefined') return;

  destroyNavigation();

  // A calculator with no steps stays uninitialized rather than half-alive:
  // every navigation function then no-ops instead of pretending to be on step 0.
  const normalized = normalizeSteps(navConfig.steps);
  if (normalized.length === 0) return;

  config = navConfig;
  steps = normalized;
  root =
    navConfig.root ??
    document.querySelector<HTMLElement>(`[data-calculator="${navConfig.calculatorId}"]`);

  currentIndex = resolveInitialStep();
  hydrateAnswers();
  bindDelegatedControls();
  bindHistory();

  applyStep(currentIndex, { history: 'replace', focus: false });
}

/**
 * Write the stored answers back into the controls.
 *
 * Restoring only the step INDEX is the view-vs-state split this machine exists
 * to remove: the visitor reopens at step 5 looking at empty fields, assumes
 * nothing was saved, and the CRM receives an address they never saw. Runs
 * before the step components bind, so they read the restored values rather than
 * the markup's server-rendered defaults.
 *
 * Contact fields are deliberately not covered — state.ts never stores them.
 */
function hydrateAnswers(): void {
  if (!config) return;
  const answers = getAnswers(config.calculatorId);
  const dateInputs: HTMLInputElement[] = [];

  for (const step of steps) {
    const value = answers[step.id];
    if (value === undefined || value === null) continue;

    const panel = scope().querySelector<HTMLElement>(
      `[data-step-panel="${CSS.escape(step.id)}"]`,
    );
    if (!panel) continue;

    // An address answer is an object of sub-fields, not one control.
    if (typeof value === 'object' && !Array.isArray(value)) {
      const parts = value as Record<string, unknown>;
      const postcode = panel.querySelector<HTMLInputElement>('[data-postcode]');
      const city = panel.querySelector<HTMLInputElement>('[data-city]');
      if (postcode && typeof parts.postcode === 'string') postcode.value = parts.postcode;
      if (city && typeof parts.city === 'string') city.value = parts.city;
      continue;
    }

    const wanted = (Array.isArray(value) ? value : [value]).map(String);
    const boxes = panel.querySelectorAll<HTMLInputElement>(
      'input[type="radio"], input[type="checkbox"]',
    );

    if (boxes.length > 0) {
      boxes.forEach((box) => {
        box.checked = wanted.includes(box.value);
      });
      continue;
    }

    // The Workers runtime types shadow the DOM ones for Select/TextArea, so the
    // value carrier is reached through a structural type rather than a union.
    const field = panel.querySelector<HTMLInputElement>(
      'input:not([type="hidden"]), textarea, select',
    ) as (HTMLElement & { value?: string; type?: string }) | null;
    if (!field) continue;
    field.value = wanted[0] ?? '';
    if (field.type === 'date' && field instanceof HTMLInputElement) dateInputs.push(field);
  }

  // Only date inputs are told about it, and only after the components have
  // bound: DatePicker recomputes its weekend indicator on `change`. Firing the
  // event on a radio would trip auto-advance and jump the funnel.
  if (dateInputs.length > 0) {
    window.setTimeout(() => {
      dateInputs.forEach((input) => input.dispatchEvent(new Event('change', { bubbles: true })));
    }, 0);
  }
}

/** Remove every listener this module added. */
export function destroyNavigation(): void {
  teardown.forEach((fn) => fn());
  teardown = [];
  if (typeof window !== 'undefined') window.clearTimeout(backTimer);
  backTimer = undefined;
  config = null;
  steps = [];
  root = null;
  currentIndex = 0;
  pushDepth = 0;
}

/**
 * Where to open: the furthest step the visitor actually reached, optionally
 * refined by the hash. A hash pointing further ahead is ignored so a shared
 * link cannot jump the funnel.
 */
function resolveInitialStep(): number {
  if (!config) return 0;

  const state = getState(config.calculatorId);
  let index = clampIndex(state.currentStep);

  // A stored step with nothing answered is stale bookkeeping, not progress.
  if (index > 0 && Object.keys(state.answers).length === 0) index = 0;

  const hashId = decodeURIComponent(window.location.hash.replace(/^#/, ''));
  if (hashId) {
    const hashIndex = steps.findIndex((s) => s.id === hashId);
    if (hashIndex >= 0 && hashIndex <= index) index = hashIndex;
  }

  // A restored step that no longer exists on this path (the controlling
  // answer says so) opens at the nearest earlier step that does.
  if (!isStepActive(index)) {
    const fallback = prevActive(index);
    index = fallback >= 0 ? fallback : 0;
  }

  return index;
}

function bindHistory(): void {
  const onPopState = (event: PopStateEvent) => {
    const state = event.state as
      | { [HISTORY_KEY]?: { calculatorId: string; step: number; depth: number } }
      | null;
    const entry = state?.[HISTORY_KEY];
    if (!entry || !config || entry.calculatorId !== config.calculatorId) return;

    pushDepth = Math.max(0, entry.depth);
    // The entry may point at a step whose branch has since been switched
    // away — land on the nearest step that still exists on this path.
    let index = clampIndex(entry.step);
    if (!isStepActive(index)) {
      const fallback = prevActive(index);
      index = fallback >= 0 ? fallback : 0;
    }
    applyStep(index, { history: 'none' });
  };

  window.addEventListener('popstate', onPopState);
  teardown.push(() => window.removeEventListener('popstate', onPopState));
}

function bindDelegatedControls(): void {
  const target = root ?? document;

  const onClick = (event: Event) => {
    const el = event.target as HTMLElement | null;
    if (!el || typeof el.closest !== 'function') return;

    const goto = el.closest<HTMLElement>('[data-goto-step]');
    if (goto) {
      event.preventDefault();
      navigateViaProgressBar(Number(goto.dataset.gotoStep));
      return;
    }

    // ProgressBar.astro numbers its buttons from 1. `aria-disabled` (not
    // `disabled`, which would hide the step from screen readers) marks the ones
    // the machine will refuse anyway.
    const progressStep = el.closest<HTMLElement>('[data-progress-step]');
    if (progressStep) {
      event.preventDefault();
      if (progressStep.getAttribute('aria-disabled') === 'true') return;
      navigateViaProgressBar(Number(progressStep.dataset.progressStep) - 1);
      return;
    }

    if (el.closest('[data-next-step]')) {
      event.preventDefault();
      navigateToNextStep();
      return;
    }

    if (el.closest('[data-prev-step]')) {
      event.preventDefault();
      navigateToPrevStep();
      return;
    }

    if (el.closest('[data-skip-step]')) {
      event.preventDefault();
      skipStep();
    }
  };

  target.addEventListener('click', onClick);
  teardown.push(() => target.removeEventListener('click', onClick));
}

// =============================================================================
// Navigation Functions
// =============================================================================

/**
 * Whether a `required` step has been answered. A control inside a hidden
 * panel cannot carry the native `required` attribute (the browser refuses to
 * submit a form holding an invalid control it cannot focus), so the gate lives
 * here — at the only door out of the step.
 */
function isStepSatisfied(index: number): boolean {
  if (!config) return true;
  const step = steps[index];
  if (!step?.required) return true;

  const value = getAnswers(config.calculatorId)[step.id];
  if (value === undefined || value === null || value === '') return false;
  if (Array.isArray(value) && value.length === 0) return false;
  // An address answer is an object; an empty one is not an answer.
  if (typeof value === 'object' && Object.keys(value as object).length === 0) return false;
  return true;
}

/** Show the panel's own error line and put the cursor where the gap is. */
function reportStepInvalid(index: number): void {
  const panel = scope().querySelector<HTMLElement>(
    `[data-step-panel="${CSS.escape(stepIdAt(index))}"]`,
  );
  if (!panel) return;

  const error = panel.querySelector<HTMLElement>('[data-step-error]');
  if (error) setVisible(error, true);

  panel
    .querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select')
    ?.focus({ preventScroll: false });
}

/** Hide a previously shown error once the step is answered. */
function clearStepError(index: number): void {
  const panel = scope().querySelector<HTMLElement>(
    `[data-step-panel="${CSS.escape(stepIdAt(index))}"]`,
  );
  const error = panel?.querySelector<HTMLElement>('[data-step-error]');
  if (error) setVisible(error, false);
}

/**
 * Navigate to the next step that exists on the current path.
 */
export function navigateToNextStep(): void {
  if (!config) return;

  if (!isStepSatisfied(currentIndex)) {
    reportStepInvalid(currentIndex);
    return;
  }
  clearStepError(currentIndex);

  const target = nextActive(currentIndex);
  if (target === -1) return;
  navigateToStep(target, { complete: true });
}

/**
 * Navigate to the previous step. NEVER a blind history.back(): on a step
 * reached by a fresh page load that would leave the site.
 */
export function navigateToPrevStep(): void {
  if (!config) return;
  if (currentIndex <= 0) return;

  const target = prevActive(currentIndex);
  if (target === -1) return;

  if (pushDepth > 0) {
    const before = currentIndex;
    history.back();
    // popstate is async and can be swallowed (extensions, restored sessions),
    // and a Back button that does nothing costs the lead.
    window.clearTimeout(backTimer);
    backTimer = window.setTimeout(() => {
      if (currentIndex === before) applyStep(target, { history: 'replace' });
    }, BACK_FALLBACK_MS);
    return;
  }

  navigateToStep(target, { history: 'replace' });
}

/**
 * Leave an optional step without answering it. Not a completion.
 */
export function skipStep(): void {
  if (!config) return;
  const target = nextActive(currentIndex);
  if (target === -1) return;
  navigateToStep(target);
}

/**
 * Navigate to a specific step and render it.
 */
export function navigateToStep(stepIndex: number, options: NavigateOptions = {}): void {
  if (!config) return;
  if (stepIndex < 0 || stepIndex >= steps.length) return;
  if (stepIndex === currentIndex) return;
  // A step that does not exist on this path cannot be shown.
  if (!isStepActive(stepIndex)) return;

  if (options.complete && stepIndex > currentIndex) {
    trackStepCompleted(config.calculatorId, stepIdAt(currentIndex), currentIndex);
  }

  applyStep(stepIndex, options);
}

/**
 * Show a step: state, DOM, history, focus, listeners. The single place the
 * view is derived from the state.
 */
function applyStep(stepIndex: number, options: NavigateOptions = {}): void {
  if (!config) return;

  const index = clampIndex(stepIndex);
  const stepId = stepIdAt(index);
  const previousIndex = currentIndex;

  currentIndex = index;
  setCurrentStep(config.calculatorId, index);
  markStepReached(config.calculatorId, index);

  // Answers left behind on abandoned branches are dropped BEFORE the view
  // renders — progress, nav and pricing must all see the same path.
  pruneInactiveAnswers();

  renderPanels(index, stepId);
  renderHeader(index);
  renderProgress(index);
  renderNav(index);
  writeHistory(index, stepId, options.history ?? 'push');

  // While the visitor reads this question, quietly fetch the next step's
  // images so the panel swap never waits on the network.
  warmStepImages(nextActive(index));

  if (options.focus !== false) focusPanel(stepId);

  config.onStepChange?.(index, stepId);

  window.dispatchEvent(
    new CustomEvent('calculator:step-change', {
      detail: {
        calculatorId: config.calculatorId,
        stepIndex: index,
        stepId,
        previousIndex,
        direction: index >= previousIndex ? 'forward' : 'back',
      },
    })
  );
}

function writeHistory(index: number, stepId: string, mode: NonNullable<NavigateOptions['history']>): void {
  if (!config || mode === 'none') return;

  const depth = mode === 'push' ? pushDepth + 1 : pushDepth;
  const state = {
    [HISTORY_KEY]: { calculatorId: config.calculatorId, step: index, depth },
  };
  const url =
    config.reflectHash === false
      ? `${window.location.pathname}${window.location.search}`
      : `${window.location.pathname}${window.location.search}#${encodeURIComponent(stepId)}`;

  try {
    if (mode === 'push') {
      history.pushState(state, '', url);
      pushDepth = depth;
    } else {
      history.replaceState(state, '', url);
    }
  } catch {
    // Sandboxed/file:// contexts reject history writes — the machine is
    // state-driven, so losing the URL mirror costs nothing.
  }
}

// =============================================================================
// View
// =============================================================================

function renderPanels(index: number, stepId: string): void {
  const panels = scope().querySelectorAll<HTMLElement>('[data-step-panel]');
  panels.forEach((panel) => {
    const panelId = panel.dataset.stepPanel ?? '';
    const isCurrent = panelId === stepId || panelId === String(index);
    setVisible(panel, isCurrent);
  });

  if (root) {
    root.dataset.currentStep = String(index);
    // data-total-steps is the shell's own count (it may include the result
    // screen), so it is left alone.
    root.dataset.stepCount = String(steps.length);
  }
}

/**
 * Keep a shell-level header in step with the panel. Without this the visitor
 * reads step 1's question above step 3's answers.
 */
function renderHeader(index: number): void {
  const step = steps[index];
  if (!step) return;

  if (step.title !== undefined) {
    scope().querySelectorAll<HTMLElement>('[data-step-title]').forEach((el) => {
      el.textContent = step.title as string;
    });
  }

  scope().querySelectorAll<HTMLElement>('[data-step-description]').forEach((el) => {
    el.textContent = step.description ?? '';
    setVisible(el, Boolean(step.description));
  });
}

function renderProgress(index: number): void {
  // Everything the visitor sees counts only the steps that exist on THEIR
  // path (painless-style `applicableSteps`): a branch with 4 steps reads
  // "Step 2 of 4", never "Step 2 of 6 (two of which you will never see)".
  const actives = activeIndexes();
  const position = Math.max(actives.indexOf(index), 0) + 1;
  const total = Math.max(actives.length, 1);
  const percentage = Math.round((position / total) * 100);

  scope()
    .querySelectorAll<HTMLElement>('[data-progress-fill], .progress-bar-fill')
    .forEach((fill) => {
      fill.style.width = `${percentage}%`;
    });

  scope().querySelectorAll<HTMLElement>('[role="progressbar"]').forEach((bar) => {
    bar.setAttribute('aria-valuenow', String(position));
    bar.setAttribute('aria-valuemin', '1');
    bar.setAttribute('aria-valuemax', String(total));
  });

  // The counter needs a translated template from the server — this module
  // stays out of i18n so the site config never reaches the client bundle.
  scope()
    .querySelectorAll<HTMLElement>('[data-step-counter], .step-counter')
    .forEach((counter) => {
      const template = counter.dataset.template;
      if (!template) return;
      counter.textContent = template
        .replaceAll('{current}', String(position))
        .replaceAll('{total}', String(total));
    });

  scope().querySelectorAll<HTMLElement>('[data-step-indicator]').forEach((indicator) => {
    const target = Number(indicator.dataset.stepIndex);
    if (!Number.isFinite(target)) return;

    setVisible(indicator, isStepActive(target));
    const state = target < index ? 'complete' : target === index ? 'current' : 'upcoming';
    indicator.dataset.state = state;
    if (state === 'current') {
      indicator.setAttribute('aria-current', 'step');
    } else {
      indicator.removeAttribute('aria-current');
    }
  });

  scope().querySelectorAll<HTMLElement>('[data-goto-step]').forEach((control) => {
    const target = Number(control.dataset.gotoStep);
    const allowed = Number.isFinite(target) && canNavigateToStep(target);
    control.setAttribute('aria-disabled', allowed ? 'false' : 'true');
    control.tabIndex = allowed ? 0 : -1;
  });

  // ProgressBar.astro emits every circle as a button because at server-render
  // time it cannot know the live step. Which of them are reachable is decided
  // here, on every move.
  scope().querySelectorAll<HTMLElement>('[data-progress-step]').forEach((control) => {
    const target = Number(control.dataset.progressStep) - 1;
    const allowed = Number.isFinite(target) && canNavigateToStep(target) && target !== index;
    control.setAttribute('aria-disabled', allowed ? 'false' : 'true');
    control.tabIndex = allowed ? 0 : -1;
  });

  // ProgressBar.astro renders its own item/circle classes server-side. On one
  // page they would otherwise freeze at whichever step was rendered. Items on
  // skipped branches are hidden and the remaining circles are RENUMBERED so
  // the strip never reads 1·2·4.
  scope().querySelectorAll<HTMLElement>('.step-item[data-step]').forEach((item) => {
    const stepIdx = Number(item.dataset.step) - 1;
    if (!Number.isFinite(stepIdx)) return;

    const active = isStepActive(stepIdx);
    setVisible(item, active);
    if (!active) return;

    const displayNumber = actives.indexOf(stepIdx) + 1;
    const isCurrent = stepIdx === index;
    const isCompleted = displayNumber < position;
    item.classList.toggle('is-current', isCurrent);
    item.classList.toggle('is-complete', isCompleted);
    // The connector reaches BACK to the previous circle, so the first visible
    // item must not draw one. Branching moves which item that is.
    item.classList.toggle('is-first', displayNumber === 1);

    const circle = item.querySelector<HTMLElement>('.step-circle');
    if (!circle) return;
    const num = circle.querySelector<HTMLElement>('.step-num');
    if (num) num.textContent = String(displayNumber);
    circle.classList.toggle('step-current', isCurrent);
    circle.classList.toggle('step-completed', isCompleted);
    circle.classList.toggle('step-pending', !isCurrent && !isCompleted);
    if (isCurrent) {
      circle.setAttribute('aria-current', 'step');
    } else {
      circle.removeAttribute('aria-current');
    }

    const label = item.querySelector<HTMLElement>('.step-label');
    label?.classList.toggle('step-label-current', isCurrent);
    label?.classList.toggle('step-label-completed', isCompleted);
  });
}

function renderNav(index: number): void {
  const isLast = index === lastActiveIndex();

  scope().querySelectorAll<HTMLElement>('[data-prev-step]').forEach((el) => {
    setVisible(el, index > 0);
  });

  scope().querySelectorAll<HTMLElement>('[data-next-step]').forEach((el) => {
    setVisible(el, !isLast);
  });

  scope().querySelectorAll<HTMLElement>('[data-skip-step]').forEach((el) => {
    setVisible(el, !isLast && steps[index]?.optional === true);
  });
}

/**
 * Move focus into the new panel. Without this the visitor's focus stays on a
 * button that is now hidden and a screen reader never learns the question
 * changed.
 */
function focusPanel(stepId: string): void {
  const panel = scope().querySelector<HTMLElement>(`[data-step-panel="${CSS.escape(stepId)}"]`);
  if (!panel) return;

  const heading = panel.querySelector<HTMLElement>('h1, h2, h3, [data-step-heading]');
  const focusTarget = heading ?? panel;
  if (!focusTarget.hasAttribute('tabindex')) focusTarget.tabIndex = -1;
  focusTarget.focus({ preventScroll: true });

  (root ?? panel).scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  });
}

// =============================================================================
// Queries
// =============================================================================

/**
 * Get current step info
 */
export function getCurrentStepInfo(): { index: number; id: string } | null {
  if (!config) return null;
  return { index: currentIndex, id: stepIdAt(currentIndex) };
}

/**
 * Check if on first step
 */
export function isFirstStep(): boolean {
  if (!config) return true;
  return currentIndex === 0;
}

/**
 * Check if on the last step of the current path
 */
export function isLastStep(): boolean {
  if (!config) return false;
  return currentIndex === lastActiveIndex();
}

/**
 * Get total steps count
 */
export function getTotalSteps(): number {
  return steps.length;
}

// =============================================================================
// Answer Capture
// =============================================================================

/** Bound once per element — Astro re-runs page scripts on view transitions. */
const bound = new WeakSet<object>();

function claim(el: object): boolean {
  if (bound.has(el)) return false;
  bound.add(el);
  return true;
}

/** Auto-advance delay for radio buttons (ms) */
const AUTO_ADVANCE_DELAY = 200;

/** Writes during a drag or while typing are debounced to one per idle beat. */
const DEBOUNCE_MS = 150;

function debounce<T extends (...args: never[]) => void>(fn: T, ms = DEBOUNCE_MS): T {
  let timer: number | undefined;
  return ((...args: Parameters<T>) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...(args as never[])), ms);
  }) as T;
}

/**
 * Initialize auto-advance for radio buttons.
 * `data-auto-advance` carries the delay in ms; 'false' or '0' disables it.
 */
export function initRadioAutoAdvance(container: HTMLElement): void {
  if (!config) return;
  if (!claim(container)) return;

  const raw = container.dataset.autoAdvance;
  const parsed = Number(raw);
  const containerDisabled = raw === 'false' || parsed === 0;
  const delay = Number.isFinite(parsed) && parsed > 0 ? parsed : AUTO_ADVANCE_DELAY;
  const shouldAutoAdvance = !containerDisabled && config.autoNextOnSingleSelect !== false;

  container.querySelectorAll<HTMLInputElement>('input[type="radio"]').forEach((radio) => {
    radio.addEventListener('change', (e) => {
      if (!config) return;
      const target = e.target as HTMLInputElement;
      const stepId = stepIdFor(target, target.name);

      setAnswer(config.calculatorId, stepId, target.value);
      trackOptionSelect(config.calculatorId, stepId, target.value);
      buzz();

      if (shouldAutoAdvance) {
        window.setTimeout(() => navigateToNextStep(), delay);
      }
    });
  });
}

/**
 * Initialize checkbox groups (min/max selection + optional auto-advance)
 */
export function initCheckboxHandler(container: HTMLElement): void {
  if (!config) return;
  if (!claim(container)) return;

  const minSelect = parseInt(container.dataset.minSelect || '1', 10) || 0;
  const maxSelect = parseInt(container.dataset.maxSelect || '0', 10) || 0; // 0 = unlimited
  const checkboxes = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
  const totalCheckboxes = checkboxes.length;
  const panel = container.closest<HTMLElement>('[data-step-panel]');
  const nextButton =
    container.querySelector<HTMLButtonElement>('[data-next-step]') ??
    panel?.querySelector<HTMLButtonElement>('[data-next-step]') ??
    null;

  const updateState = (persist: boolean) => {
    if (!config) return;
    const checked = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked');
    const values = Array.from(checked).map((el) => el.value);

    // An untouched group must not write an empty answer — a state whose only
    // entry is `[]` would look like progress on the next visit.
    const stepId = stepIdFor(container, checkboxes[0]?.name);
    if (persist && stepId) setAnswer(config.calculatorId, stepId, values);

    if (nextButton) nextButton.disabled = checked.length < minSelect;

    if (persist && config.autoNextOnAllSelected) {
      const targetCount = maxSelect > 0 ? maxSelect : totalCheckboxes;
      if (checked.length >= targetCount && checked.length >= minSelect) {
        window.setTimeout(() => navigateToNextStep(), 300);
      }
    }
  };

  checkboxes.forEach((checkbox) => {
    checkbox.addEventListener('change', (e) => {
      const target = e.target as HTMLInputElement;

      // Enforce max selection
      if (maxSelect > 0 && target.checked) {
        const checked = container.querySelectorAll<HTMLInputElement>(
          'input[type="checkbox"]:checked'
        );
        if (checked.length > maxSelect) {
          target.checked = false;
          return;
        }
      }

      buzz();
      updateState(true);
    });
  });

  updateState(false);
}

/**
 * Initialize auto-advance for dropdowns
 */
export function initDropdownAutoAdvance(select: HTMLSelectElement): void {
  if (!config) return;
  if (!claim(select)) return;

  select.addEventListener('change', () => {
    if (!config || !select.value) return;

    const stepId = stepIdFor(select as unknown as HTMLElement, select.name);
    setAnswer(config.calculatorId, stepId, select.value);
    trackOptionSelect(config.calculatorId, stepId, select.value);

    if (select.dataset.autoAdvance !== 'false' && config.autoNextOnSingleSelect !== false) {
      navigateToNextStep();
    }
  });
}

/**
 * Initialize number input (+/- buttons AND typed values obey min/max)
 */
export function initNumberInput(container: HTMLElement): void {
  if (!config) return;
  if (!claim(container)) return;

  const input = container.querySelector<HTMLInputElement>('input[type="number"]');
  if (!input) return;

  const min = Number.isFinite(parseFloat(input.min)) ? parseFloat(input.min) : 0;
  const max = Number.isFinite(parseFloat(input.max)) ? parseFloat(input.max) : Infinity;
  const step = Number.isFinite(parseFloat(input.step)) && parseFloat(input.step) > 0
    ? parseFloat(input.step)
    : 1;
  const minusBtn = container.querySelector<HTMLButtonElement>('[data-minus]');
  const plusBtn = container.querySelector<HTMLButtonElement>('[data-plus]');
  const stepId = stepIdFor(container, input.name);

  const clamp = (value: number) => Math.min(Math.max(value, min), max);

  const store = (value: number) => {
    if (!config) return;
    setAnswer(config.calculatorId, stepId, value);
    if (minusBtn) minusBtn.disabled = value <= min;
    if (plusBtn) plusBtn.disabled = value >= max;
  };

  const nudge = (delta: number) => {
    const current = parseFloat(input.value);
    const base = Number.isFinite(current) ? current : min;
    const next = clamp(base + delta);
    input.value = String(next);
    store(next);
  };

  minusBtn?.addEventListener('click', () => nudge(-step));
  plusBtn?.addEventListener('click', () => nudge(step));

  // Typing: store what is valid, but never rewrite the field mid-keystroke —
  // clamping "1" up to a min of 5 while the visitor is typing "12" is friction.
  input.addEventListener('input', () => {
    if (!config) return;
    const raw = input.value.trim();
    if (raw === '') {
      clearAnswer(config.calculatorId, stepId);
      return;
    }
    const value = parseFloat(raw);
    if (Number.isFinite(value)) store(value);
  });

  // Commit: now the value is final, so clamp it into range and show the result.
  input.addEventListener('change', () => {
    if (!config) return;
    const raw = input.value.trim();
    if (raw === '') {
      clearAnswer(config.calculatorId, stepId);
      return;
    }
    const value = parseFloat(raw);
    if (!Number.isFinite(value)) {
      // Unparseable input is not a zero — keep the last good answer.
      const stored = getAnswers(config.calculatorId)[stepId];
      input.value = typeof stored === 'number' ? String(stored) : '';
      return;
    }
    const clamped = clamp(value);
    input.value = String(clamped);
    store(clamped);
  });

  // Seed the state from the markup ONLY when the step has no answer yet. The
  // panel is static, so `input.value` is the component's default — writing it
  // back unconditionally would overwrite a restored answer with it and bill the
  // visitor for a number they never chose.
  const initial = parseFloat(input.value);
  if (getAnswers(config.calculatorId)[stepId] === undefined && Number.isFinite(initial)) {
    store(clamp(initial));
  }
}

/**
 * Initialize range slider capture
 */
export function initRangeInput(input: HTMLInputElement): void {
  if (!config) return;
  if (!claim(input)) return;

  const stepId = stepIdFor(input, input.name);

  const store = debounce(() => {
    if (!config) return;
    const value = parseFloat(input.value);
    if (Number.isFinite(value)) setAnswer(config.calculatorId, stepId, value);
  });

  input.addEventListener('input', store);
  input.addEventListener('change', store);

  // Same rule as initNumberInput: the slider's server-rendered default must
  // never overwrite an answer the visitor already gave.
  const initial = parseFloat(input.value);
  if (getAnswers(config.calculatorId)[stepId] === undefined && Number.isFinite(initial)) {
    setAnswer(config.calculatorId, stepId, initial);
  }
}

/**
 * Initialize date capture. The raw ISO value is stored — the pricing engine
 * parses it at local noon so a Saturday stays a Saturday.
 */
export function initDateInput(input: HTMLInputElement): void {
  if (!config) return;
  if (!claim(input)) return;

  const stepId = stepIdFor(input, input.name);

  const store = () => {
    if (!config) return;
    if (input.value) {
      setAnswer(config.calculatorId, stepId, input.value);
    } else {
      clearAnswer(config.calculatorId, stepId);
    }
  };

  input.addEventListener('change', store);
  if (input.value) store();
}

/**
 * Initialize free-text capture. Never called for contact fields: name, email
 * and phone must not sit in localStorage or in a shareable hash.
 */
export function initTextInput(input: HTMLInputElement | HTMLTextAreaElement): void {
  if (!config) return;
  if (!claim(input)) return;

  const stepId = stepIdFor(input, input.name);

  const store = debounce(() => {
    if (!config) return;
    const value = input.value.trim();
    if (value) {
      setAnswer(config.calculatorId, stepId, value);
    } else {
      clearAnswer(config.calculatorId, stepId);
    }
  });

  input.addEventListener('input', store);
  input.addEventListener('change', store);
}

/**
 * Initialize address capture (postcode + city as one answer object)
 */
export function initAddressInput(container: HTMLElement): void {
  if (!config) return;
  if (!claim(container)) return;

  const postcode = container.querySelector<HTMLInputElement>('[data-postcode]');
  const city = container.querySelector<HTMLInputElement>('[data-city]');
  if (!postcode) return;

  const stepId = stepIdFor(container, postcode.name.replace(/_postcode$/, ''));

  const store = debounce(() => {
    if (!config) return;
    const value = {
      postcode: postcode.value.trim(),
      ...(city?.value.trim() ? { city: city.value.trim() } : {}),
    };
    if (value.postcode) {
      setAnswer(config.calculatorId, stepId, value);
    } else {
      clearAnswer(config.calculatorId, stepId);
    }
  });

  postcode.addEventListener('input', store);
  postcode.addEventListener('change', store);
  city?.addEventListener('change', store);
}

// =============================================================================
// Result Page Navigation
// =============================================================================

/** Redirect delay to allow tracking events to fire (ms) */
const REDIRECT_DELAY = 300;

/**
 * Navigate to a result page that lives on its own URL. Steps do NOT use this —
 * they are panels on one page.
 */
export function navigateToResult(resultUrl: string): void {
  if (!config) return;

  const answers = getAnswers(config.calculatorId);

  setTimeout(() => {
    if (config?.hashableResultUrl) {
      const encodedAnswers = encodeAnswersToHash(answers);
      const separator = resultUrl.includes('#') ? '&' : '#';
      window.location.href = encodedAnswers
        ? `${resultUrl}${separator}data=${encodedAnswers}`
        : resultUrl;
    } else {
      window.location.href = resultUrl;
    }
  }, REDIRECT_DELAY);
}

/**
 * Encode answers to URL-safe base64.
 *
 * btoa() throws on any code point above U+00FF, so a single accented answer
 * used to produce an empty hash and a result page with no data. The payload is
 * UTF-8 encoded first.
 */
export function encodeAnswersToHash(answers: Record<string, unknown>): string {
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(answers));
    let binary = '';
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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
    const params = new URLSearchParams(hash.replace(/^#/, ''));
    const data = params.get('data');
    if (!data) return null;

    const padded = data
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(data.length + ((4 - (data.length % 4)) % 4), '=');

    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));

    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    console.error('[Calculator] Failed to decode answers from hash');
    return null;
  }
}

/**
 * Restore calculator answers from a shared result URL
 */
export function initResultFromHash(calculatorId: string): Record<string, unknown> | null {
  const hash = window.location.hash;
  if (!hash) return null;

  const answers = decodeAnswersFromHash(hash);
  if (answers) {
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
 * Check if navigation to a step is allowed.
 *
 * Backward: allowed by default. Forward: allowed up to the furthest step the
 * visitor has actually SEEN — someone who stepped back to change an answer can
 * jump forward again instead of re-walking the funnel. Unvisited territory
 * stays locked unless `allowForwardNavigation` opts the whole bar open.
 */
export function canNavigateToStep(targetStep: number): boolean {
  if (!config) return false;
  if (!Number.isFinite(targetStep) || targetStep < 0 || targetStep >= steps.length) return false;
  if (!isStepActive(targetStep)) return false;
  if (targetStep === currentIndex) return true;

  if (targetStep < currentIndex) {
    return config.allowBackwardNavigation !== false; // Default: true
  }

  if (config.allowForwardNavigation === true) return true;
  return targetStep <= getHighestStep(config.calculatorId);
}

/**
 * Navigate via progress bar click
 */
export function navigateViaProgressBar(targetStep: number): void {
  if (!canNavigateToStep(targetStep)) return;
  // Jumping FORWARD past an unanswered required step is the same door as
  // Continue — going back to fix something is always allowed.
  if (targetStep > currentIndex && !isStepSatisfied(currentIndex)) {
    reportStepInvalid(currentIndex);
    return;
  }
  navigateToStep(targetStep);
}

/**
 * Read-only view of the machine, for debugging and for callers that need the
 * current position without touching storage.
 */
export function getNavigationState(): {
  calculatorId: string;
  stepIndex: number;
  stepId: string;
  totalSteps: number;
} | null {
  if (!config) return null;
  return {
    calculatorId: config.calculatorId,
    stepIndex: currentIndex,
    stepId: stepIdAt(currentIndex),
    totalSteps: steps.length,
  };
}

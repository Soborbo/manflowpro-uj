import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * The calculator state machine only touches `window`/`document`/`history` at
 * call time, so a hand-rolled stub is enough — no jsdom, matching the existing
 * server-leg tests. The stub is deliberately DOM-free: the machine must drive
 * the funnel even when it finds no panels to show.
 */

type Store = Map<string, string>;

interface FakeHistoryEntry {
  state: unknown;
  url: string;
}

function stubStorage(store: Store, throwing = false) {
  return {
    getItem: (key: string) => {
      if (throwing) throw new DOMException('denied');
      return store.has(key) ? store.get(key)! : null;
    },
    setItem: (key: string, value: string) => {
      if (throwing) throw new DOMException('quota');
      store.set(key, value);
    },
    removeItem: (key: string) => {
      if (throwing) throw new DOMException('denied');
      store.delete(key);
    },
  };
}

function stubDom() {
  const entries: FakeHistoryEntry[] = [{ state: null, url: '/quote/' }];
  let index = 0;
  const popListeners: Array<(event: { state: unknown }) => void> = [];

  const emptyList = { forEach: () => {} };

  const doc = {
    visibilityState: 'visible',
    querySelector: () => null,
    querySelectorAll: () => emptyList,
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  const win = {
    location: { pathname: '/quote/', search: '', hash: '' },
    dataLayer: [] as Record<string, unknown>[],
    matchMedia: () => ({ matches: false }),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    dispatchEvent: () => true,
    addEventListener: (type: string, handler: (event: { state: unknown }) => void) => {
      if (type === 'popstate') popListeners.push(handler);
    },
    removeEventListener: (type: string, handler: (event: { state: unknown }) => void) => {
      if (type !== 'popstate') return;
      const at = popListeners.indexOf(handler);
      if (at >= 0) popListeners.splice(at, 1);
    },
  };

  const history = {
    get state() {
      return entries[index].state;
    },
    pushState: (state: unknown, _title: string, url: string) => {
      entries.splice(index + 1);
      entries.push({ state, url });
      index = entries.length - 1;
      win.location.hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
    },
    replaceState: (state: unknown, _title: string, url: string) => {
      entries[index] = { state, url };
      win.location.hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
    },
    back: () => {
      if (index === 0) return;
      index -= 1;
      const entry = entries[index];
      win.location.hash = entry.url.includes('#') ? entry.url.slice(entry.url.indexOf('#')) : '';
      popListeners.forEach((fn) => fn({ state: entry.state }));
    },
  };

  Object.assign(globalThis, {
    window: win,
    document: doc,
    history,
    location: win.location,
    CSS: { escape: (value: string) => value },
  });

  return { win, doc, history, entries: () => entries, depth: () => index };
}

async function loadModules(store: Store, options: { throwing?: boolean } = {}) {
  vi.resetModules();
  const dom = stubDom();
  Object.assign(globalThis, { localStorage: stubStorage(store, options.throwing) });

  const state = await import('../src/features/calculator/client/state');
  const navigation = await import('../src/features/calculator/client/navigation');
  return { state, navigation, dom };
}

const STEPS = ['size', 'extras', 'date', 'contact'];
const KEY = 'calc_quote_v1';

let store: Store;
beforeEach(() => {
  store = new Map();
});

// =============================================================================
// Storage
// =============================================================================

describe('state storage', () => {
  it('round-trips answers and the current step', async () => {
    const { state } = await loadModules(store);

    state.setAnswer('quote', 'size', 'large');
    state.setCurrentStep('quote', 2);

    expect(state.getAnswer('quote', 'size')).toBe('large');
    expect(state.getCurrentStep('quote')).toBe(2);
    expect(store.has(KEY)).toBe(true);
  });

  it('clears an answer when it is set back to undefined', async () => {
    const { state } = await loadModules(store);

    state.setAnswer('quote', 'size', 'large');
    state.setAnswer('quote', 'size', undefined);

    expect(state.getAnswer('quote', 'size')).toBeUndefined();
    expect('size' in state.getAnswers('quote')).toBe(false);
  });

  it('resets on corrupt JSON instead of throwing', async () => {
    store.set(KEY, '{"currentStep":2,"answers":{');
    const { state } = await loadModules(store);

    expect(state.getState('quote')).toMatchObject({ currentStep: 0, answers: {} });
    expect(store.has(KEY)).toBe(false);
  });

  it('rejects a state whose shape belongs to another schema', async () => {
    store.set(
      KEY,
      JSON.stringify({ currentStep: 'three', answers: ['large'], startedAt: Date.now() })
    );
    const { state } = await loadModules(store);

    expect(state.getState('quote').currentStep).toBe(0);
    expect(state.getState('quote').answers).toEqual({});
  });

  it('rejects a negative or fractional step index', async () => {
    store.set(KEY, JSON.stringify({ currentStep: -4, answers: {}, startedAt: Date.now() }));
    const { state } = await loadModules(store);
    expect(state.getState('quote').currentStep).toBe(0);
  });

  it('drops state that is weeks old', async () => {
    const monthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    store.set(
      KEY,
      JSON.stringify({
        currentStep: 2,
        answers: { size: 'large' },
        startedAt: monthAgo,
        updatedAt: monthAgo,
      })
    );
    const { state } = await loadModules(store);

    expect(state.getState('quote')).toMatchObject({ currentStep: 0, answers: {} });
  });

  it('keeps working when localStorage throws (private mode)', async () => {
    const { state } = await loadModules(store, { throwing: true });

    state.setAnswer('quote', 'size', 'large');
    state.setCurrentStep('quote', 3);

    // Without the in-memory fallback the funnel cannot advance at all here.
    expect(state.getAnswer('quote', 'size')).toBe('large');
    expect(state.getCurrentStep('quote')).toBe(3);
  });

  it('does not leak state between calculators', async () => {
    const { state } = await loadModules(store);

    state.setAnswer('quote', 'size', 'large');
    expect(state.getAnswer('other', 'size')).toBeUndefined();
  });
});

// =============================================================================
// Step machine
// =============================================================================

describe('step machine', () => {
  it('starts at the first step and reports its position', async () => {
    const { navigation } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    expect(navigation.getCurrentStepInfo()).toEqual({ index: 0, id: 'size' });
    expect(navigation.isFirstStep()).toBe(true);
    expect(navigation.getTotalSteps()).toBe(4);
  });

  it('advances and persists the position', async () => {
    const { navigation, state } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    navigation.navigateToNextStep();
    expect(navigation.getCurrentStepInfo()).toEqual({ index: 1, id: 'extras' });
    expect(state.getCurrentStep('quote')).toBe(1);
  });

  it('does not run off the end of the funnel', async () => {
    const { navigation } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    for (let i = 0; i < 10; i++) navigation.navigateToNextStep();

    expect(navigation.getCurrentStepInfo()?.index).toBe(3);
    expect(navigation.isLastStep()).toBe(true);
  });

  it('moves Back to the previous step — never out of the page', async () => {
    const { navigation, dom } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    navigation.navigateToNextStep();
    navigation.navigateToNextStep();
    expect(navigation.getCurrentStepInfo()?.index).toBe(2);

    navigation.navigateToPrevStep();
    expect(navigation.getCurrentStepInfo()?.index).toBe(1);
    // It walked its own pushed entry, so the referrer entry is untouched.
    expect(dom.depth()).toBe(1);

    navigation.navigateToPrevStep();
    expect(navigation.getCurrentStepInfo()?.index).toBe(0);
    expect(navigation.isFirstStep()).toBe(true);
  });

  it('moves Back directly when the previous history entry is the referrer', async () => {
    store.set(
      KEY,
      JSON.stringify({
        currentStep: 2,
        answers: { size: 'large' },
        startedAt: Date.now(),
        updatedAt: Date.now(),
      })
    );
    const { navigation, dom } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    // Restored on a fresh load: nothing of ours is on the stack.
    expect(dom.depth()).toBe(0);
    navigation.navigateToPrevStep();

    expect(navigation.getCurrentStepInfo()?.index).toBe(1);
    expect(dom.depth()).toBe(0);
  });

  it('stays put when Back is pressed on the first step', async () => {
    const { navigation } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    navigation.navigateToPrevStep();
    expect(navigation.getCurrentStepInfo()?.index).toBe(0);
  });

  it('follows the browser back/forward gesture', async () => {
    const { navigation, dom } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    navigation.navigateToNextStep();
    navigation.navigateToNextStep();
    dom.history.back();

    expect(navigation.getCurrentStepInfo()?.index).toBe(1);
  });

  it('restores the step a returning visitor reached', async () => {
    store.set(
      KEY,
      JSON.stringify({
        currentStep: 2,
        answers: { size: 'large', extras: [] },
        startedAt: Date.now(),
        updatedAt: Date.now(),
      })
    );
    const { navigation } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    expect(navigation.getCurrentStepInfo()).toEqual({ index: 2, id: 'date' });
  });

  it('starts over when storage claims progress with no answers', async () => {
    store.set(
      KEY,
      JSON.stringify({ currentStep: 3, answers: {}, startedAt: Date.now(), updatedAt: Date.now() })
    );
    const { navigation } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    expect(navigation.getCurrentStepInfo()?.index).toBe(0);
  });

  it('starts over when storage is corrupt', async () => {
    store.set(KEY, 'not json at all');
    const { navigation } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    expect(navigation.getCurrentStepInfo()?.index).toBe(0);
  });

  it('clamps a stored step that no longer exists in the config', async () => {
    store.set(
      KEY,
      JSON.stringify({
        currentStep: 9,
        answers: { size: 'large' },
        startedAt: Date.now(),
        updatedAt: Date.now(),
      })
    );
    const { navigation } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    expect(navigation.getCurrentStepInfo()?.index).toBe(3);
  });

  it('lets a later init replace the first one instead of ignoring it', async () => {
    const { navigation } = await loadModules(store);

    navigation.initNavigation({ calculatorId: 'quote', steps: ['a', 'b'] });
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    expect(navigation.getTotalSteps()).toBe(4);
    expect(navigation.getCurrentStepInfo()?.id).toBe('size');
  });

  it('refuses forward jumps from the progress bar but allows backward ones', async () => {
    const { navigation } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    navigation.navigateToNextStep();
    expect(navigation.canNavigateToStep(3)).toBe(false);
    navigation.navigateViaProgressBar(3);
    expect(navigation.getCurrentStepInfo()?.index).toBe(1);

    expect(navigation.canNavigateToStep(0)).toBe(true);
    navigation.navigateViaProgressBar(0);
    expect(navigation.getCurrentStepInfo()?.index).toBe(0);
  });

  it('mirrors the current step in the hash', async () => {
    const { navigation, dom } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    navigation.navigateToNextStep();
    expect(dom.win.location.hash).toBe('#extras');
  });

  it('honours a hash the visitor has already reached, and ignores one further ahead', async () => {
    const reachedStep2 = () =>
      new Map([
        [
          KEY,
          JSON.stringify({
            currentStep: 2,
            answers: { size: 'large' },
            startedAt: Date.now(),
            updatedAt: Date.now(),
          }),
        ],
      ]);

    const reached = await loadModules(reachedStep2());
    reached.dom.win.location.hash = '#extras';
    reached.navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });
    expect(reached.navigation.getCurrentStepInfo()?.id).toBe('extras');

    // A shared link cannot jump the funnel past what was actually answered.
    const ahead = await loadModules(reachedStep2());
    ahead.dom.win.location.hash = '#contact';
    ahead.navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });
    expect(ahead.navigation.getCurrentStepInfo()?.id).toBe('date');
  });

  it('does nothing when it has no steps rather than pretending to navigate', async () => {
    const { navigation } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: [] });

    expect(navigation.getCurrentStepInfo()).toBeNull();
    expect(() => navigation.navigateToNextStep()).not.toThrow();
  });
});

// =============================================================================
// Funnel events
// =============================================================================

describe('funnel events', () => {
  it('emits one step_completed per step, on the way forward only', async () => {
    const { navigation, dom } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    navigation.navigateToNextStep();
    navigation.navigateToNextStep();
    navigation.navigateToPrevStep();
    navigation.navigateToNextStep();

    const completed = dom.win.dataLayer.filter(
      (e) => e.event === 'quote_calculator_step_completed'
    );
    expect(completed.map((e) => e.step)).toEqual(['size', 'extras']);
  });

  it('emits nothing on the initial render — entering step 1 is not a completion', async () => {
    const { navigation, dom } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });

    expect(dom.win.dataLayer).toHaveLength(0);
  });

  it('never puts PII on the dataLayer', async () => {
    const { navigation, dom } = await loadModules(store);
    navigation.initNavigation({ calculatorId: 'quote', steps: STEPS });
    navigation.navigateToNextStep();

    const json = JSON.stringify(dom.win.dataLayer);
    for (const forbidden of ['user_email', 'user_phone', '@', 'postcode']) {
      expect(json).not.toContain(forbidden);
    }
  });
});

// =============================================================================
// Shareable answers
// =============================================================================

describe('answer hash', () => {
  it('round-trips answers containing non-Latin1 characters', async () => {
    const { navigation } = await loadModules(store);

    const answers = { city: 'Székesfehérvár', notes: 'nagy szekrény — 3. emelet' };
    const encoded = navigation.encodeAnswersToHash(answers);

    expect(encoded).not.toBe('');
    expect(navigation.decodeAnswersFromHash(`#data=${encoded}`)).toEqual(answers);
  });

  it('produces a URL-safe payload', async () => {
    const { navigation } = await loadModules(store);
    const encoded = navigation.encodeAnswersToHash({ a: 'ÁÉÍÓÖŐÚÜŰ'.repeat(4) });

    expect(encoded).not.toMatch(/[+/=]/);
  });

  it('returns null for a hash with no payload', async () => {
    const { navigation } = await loadModules(store);
    expect(navigation.decodeAnswersFromHash('#step-2')).toBeNull();
    expect(navigation.decodeAnswersFromHash('#data=@@@')).toBeNull();
  });
});

/**
 * @leadgen/calculator - State Management
 *
 * The single source of truth for the funnel: the view is always derived from
 * this, never the other way round.
 *
 * Storage rules:
 *   - localStorage is best-effort. Safari private mode and "block cookies"
 *     throw on setItem; a funnel that loses its state there cannot advance at
 *     all, so an in-memory store takes over and the session still completes.
 *   - Anything read back is untrusted input (stale schema from a previous
 *     build, another tab, a user editing devtools) and is validated before use.
 *   - NEVER persist contact details here. The contact step posts straight to
 *     the API; localStorage survives the session and the shareable hash would
 *     carry it into a URL.
 */

import type { CalculatorState } from '../types';

// =============================================================================
// Constants
// =============================================================================

const STORAGE_PREFIX = 'calc_';
const STATE_VERSION = 1;

/** Older state is dropped: a half-finished funnel from last month is noise. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// =============================================================================
// Storage Helpers
// =============================================================================

/** Fallback store for browsers that refuse localStorage entirely. */
const memoryStore = new Map<string, string>();
let useMemoryStore = false;

function getStorageKey(calculatorId: string): string {
  return `${STORAGE_PREFIX}${calculatorId}_v${STATE_VERSION}`;
}

function safeGetItem(key: string): string | null {
  if (!useMemoryStore) {
    try {
      return localStorage.getItem(key);
    } catch {
      useMemoryStore = true;
    }
  }
  return memoryStore.get(key) ?? null;
}

function safeSetItem(key: string, value: string): boolean {
  if (!useMemoryStore) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      useMemoryStore = true;
    }
  }
  memoryStore.set(key, value);
  return true;
}

function safeRemoveItem(key: string): boolean {
  memoryStore.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    return false;
  }
  return true;
}

// =============================================================================
// Validation
// =============================================================================

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Accept only a state that this build can actually drive. A shape mismatch
 * means a previous version of the site (or a corrupted write) and is reset
 * rather than half-trusted.
 */
export function isValidState(value: unknown): value is CalculatorState {
  if (!isPlainObject(value)) return false;
  if (typeof value.currentStep !== 'number' || !Number.isInteger(value.currentStep)) return false;
  if (value.currentStep < 0) return false;
  if (!isPlainObject(value.answers)) return false;
  if (typeof value.startedAt !== 'number' || !Number.isFinite(value.startedAt)) return false;
  if (value.quoteId !== undefined && typeof value.quoteId !== 'string') return false;
  if (value.updatedAt !== undefined && typeof value.updatedAt !== 'number') return false;
  if (value.highestStep !== undefined && typeof value.highestStep !== 'number') return false;
  return true;
}

function freshState(): CalculatorState {
  const now = Date.now();
  return { currentStep: 0, answers: {}, startedAt: now, updatedAt: now };
}

function isStale(state: CalculatorState): boolean {
  const touched = state.updatedAt ?? state.startedAt;
  return !Number.isFinite(touched) || Date.now() - touched > MAX_AGE_MS;
}

// =============================================================================
// State Management
// =============================================================================

/**
 * Get calculator state. Always returns a usable state: corrupt, foreign or
 * stale storage resets instead of poisoning the funnel.
 */
export function getState(calculatorId: string): CalculatorState {
  const key = getStorageKey(calculatorId);
  const stored = safeGetItem(key);

  if (stored) {
    try {
      const parsed: unknown = JSON.parse(stored);
      if (isValidState(parsed) && !isStale(parsed)) {
        return parsed;
      }
    } catch {
      // Invalid JSON — fall through to a fresh state.
    }
    safeRemoveItem(key);
  }

  return freshState();
}

/**
 * Save calculator state to storage
 */
export function setState(calculatorId: string, state: Partial<CalculatorState>): void {
  const key = getStorageKey(calculatorId);
  const current = getState(calculatorId);

  const newState: CalculatorState = {
    ...current,
    ...state,
    updatedAt: Date.now(),
  };

  safeSetItem(key, JSON.stringify(newState));
}

/**
 * Set a single answer. `undefined` clears it, so an emptied field does not
 * persist as a stale value.
 */
export function setAnswer(calculatorId: string, stepId: string, value: unknown): void {
  if (!stepId) return;

  const answers = { ...getState(calculatorId).answers };
  if (value === undefined) {
    delete answers[stepId];
  } else {
    answers[stepId] = value;
  }

  setState(calculatorId, { answers });
}

/**
 * Remove a single answer
 */
export function clearAnswer(calculatorId: string, stepId: string): void {
  setAnswer(calculatorId, stepId, undefined);
}

/**
 * Get a single answer
 */
export function getAnswer(calculatorId: string, stepId: string): unknown {
  return getState(calculatorId).answers[stepId];
}

/**
 * Get all answers
 */
export function getAnswers(calculatorId: string): Record<string, unknown> {
  return getState(calculatorId).answers;
}

/**
 * Clear calculator state
 */
export function clearState(calculatorId: string): void {
  safeRemoveItem(getStorageKey(calculatorId));
}

/**
 * Set current step
 */
export function setCurrentStep(calculatorId: string, stepIndex: number): void {
  const safeIndex = Number.isInteger(stepIndex) && stepIndex > 0 ? stepIndex : 0;
  setState(calculatorId, { currentStep: safeIndex });
}

/**
 * Get current step
 */
export function getCurrentStep(calculatorId: string): number {
  return getState(calculatorId).currentStep;
}

/**
 * Record the furthest step the visitor has seen. Monotonic — moving back
 * never lowers it, so progress circles stay clickable forward again.
 */
export function markStepReached(calculatorId: string, stepIndex: number): void {
  if (!Number.isInteger(stepIndex) || stepIndex < 0) return;
  const current = getState(calculatorId).highestStep ?? 0;
  if (stepIndex > current) setState(calculatorId, { highestStep: stepIndex });
}

/**
 * Furthest step the visitor has actually seen (0 on a fresh funnel).
 */
export function getHighestStep(calculatorId: string): number {
  const state = getState(calculatorId);
  return Math.max(state.highestStep ?? 0, state.currentStep);
}

/**
 * Generate quote ID — a human-quotable reference, NOT a tracking event_id.
 * The dedup key for the Pixel/CAPI legs is the server-returned UUID.
 */
export function generateQuoteId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return `Q-${timestamp}-${random}`.toUpperCase();
}

/**
 * Set quote ID
 */
export function setQuoteId(calculatorId: string, quoteId: string): void {
  setState(calculatorId, { quoteId });
}

/**
 * Get quote ID (generate if not exists)
 */
export function getQuoteId(calculatorId: string): string {
  const state = getState(calculatorId);
  if (!state.quoteId) {
    const quoteId = generateQuoteId();
    setQuoteId(calculatorId, quoteId);
    return quoteId;
  }
  return state.quoteId;
}

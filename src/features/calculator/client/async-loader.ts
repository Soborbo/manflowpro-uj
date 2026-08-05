/**
 * @leadgen/calculator - Async Step Loader
 *
 * Handles lazy loading of calculator steps for improved initial load time.
 * Only the first step loads immediately, subsequent steps load async.
 * CLIENT-ONLY - Do not import in server context.
 */

// Browser guard
if (typeof window === 'undefined') {
  throw new Error('@leadgen/calculator/client/async-loader can only be used in browser');
}

// =============================================================================
// Types
// =============================================================================

interface AsyncLoaderConfig {
  /** Calculator container element */
  container: HTMLElement;
  /** Base URL for step pages */
  basePath: string;
  /** Step IDs in order */
  stepIds: string[];
  /** Callback when step is loaded */
  onStepLoaded?: (stepIndex: number, stepId: string) => void;
  /** Callback when loading fails */
  onLoadError?: (stepIndex: number, error: Error) => void;
  /** Preload next N steps ahead */
  preloadAhead?: number;
}

interface LoadedStep {
  html: string;
  loadedAt: number;
}

// =============================================================================
// State
// =============================================================================

const loadedSteps: Map<string, LoadedStep> = new Map();
const loadingPromises: Map<string, Promise<string>> = new Map();
let loaderConfig: AsyncLoaderConfig | null = null;

// =============================================================================
// Initialization
// =============================================================================

/**
 * Initialize async step loader
 */
export function initAsyncLoader(config: AsyncLoaderConfig): void {
  loaderConfig = {
    preloadAhead: 1,
    ...config,
  };

  // Start preloading next steps
  preloadNextSteps(0);

  // Listen for step changes to preload ahead
  window.addEventListener('calculator:step-change', (e: Event) => {
    const customEvent = e as CustomEvent;
    const { stepIndex } = customEvent.detail;
    preloadNextSteps(stepIndex);
  });
}

// =============================================================================
// Loading Functions
// =============================================================================

/**
 * Load a step's HTML content
 */
export async function loadStep(stepId: string): Promise<string> {
  if (!loaderConfig) {
    throw new Error('Async loader not initialized');
  }

  // Return cached content if available
  const cached = loadedSteps.get(stepId);
  if (cached) {
    return cached.html;
  }

  // Return existing loading promise if in progress
  const existing = loadingPromises.get(stepId);
  if (existing) {
    return existing;
  }

  // Start new fetch
  const promise = fetchStepContent(stepId);
  loadingPromises.set(stepId, promise);

  try {
    const html = await promise;
    loadedSteps.set(stepId, {
      html,
      loadedAt: Date.now(),
    });
    loadingPromises.delete(stepId);
    return html;
  } catch (error) {
    loadingPromises.delete(stepId);
    throw error;
  }
}

/**
 * Fetch step content from server
 */
async function fetchStepContent(stepId: string): Promise<string> {
  if (!loaderConfig) {
    throw new Error('Async loader not initialized');
  }

  const url = `${loaderConfig.basePath}/${stepId}`;

  const response = await fetch(url, {
    headers: {
      'X-Requested-With': 'calculator-async',
      'Accept': 'text/html',
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to load step: ${response.status}`);
  }

  const html = await response.text();

  // Extract just the step content (between markers if present)
  return extractStepContent(html);
}

/**
 * Extract step content from full HTML response
 */
function extractStepContent(html: string): string {
  // Look for step content markers
  const startMarker = '<!-- calculator-step-start -->';
  const endMarker = '<!-- calculator-step-end -->';

  const startIndex = html.indexOf(startMarker);
  const endIndex = html.indexOf(endMarker);

  if (startIndex !== -1 && endIndex !== -1) {
    return html.slice(startIndex + startMarker.length, endIndex).trim();
  }

  // Try to extract main content area
  const contentMatch = html.match(/<div[^>]*data-step-content[^>]*>([\s\S]*?)<\/div>/);
  if (contentMatch) {
    return contentMatch[1].trim();
  }

  // Return full HTML as fallback
  return html;
}

/**
 * Preload next N steps ahead of current
 */
export function preloadNextSteps(currentIndex: number): void {
  if (!loaderConfig) return;

  const { stepIds, preloadAhead = 1 } = loaderConfig;

  // Preload next N steps
  for (let i = 1; i <= preloadAhead; i++) {
    const nextIndex = currentIndex + i;
    if (nextIndex < stepIds.length) {
      const stepId = stepIds[nextIndex];

      // Skip if already loaded or loading
      if (loadedSteps.has(stepId) || loadingPromises.has(stepId)) {
        continue;
      }

      // Use requestIdleCallback for non-urgent preloading
      if ('requestIdleCallback' in window) {
        (window as any).requestIdleCallback(() => {
          loadStep(stepId).catch(() => {
            // Silently fail preload - will retry when actually needed
          });
        });
      } else {
        setTimeout(() => {
          loadStep(stepId).catch(() => {});
        }, 100 * i);
      }
    }
  }
}

// =============================================================================
// Rendering Functions
// =============================================================================

/**
 * Render a step into the container
 */
export async function renderStep(stepIndex: number): Promise<void> {
  if (!loaderConfig) {
    throw new Error('Async loader not initialized');
  }

  const { container, stepIds, onStepLoaded, onLoadError } = loaderConfig;
  const stepId = stepIds[stepIndex];

  if (!stepId) {
    throw new Error(`Invalid step index: ${stepIndex}`);
  }

  // Show loading state
  const contentEl = container.querySelector<HTMLElement>('[data-step-content]');
  if (contentEl) {
    contentEl.classList.add('is-loading');
    contentEl.setAttribute('aria-busy', 'true');
  }

  try {
    const html = await loadStep(stepId);

    // Render content
    if (contentEl) {
      contentEl.innerHTML = html;
      contentEl.classList.remove('is-loading');
      contentEl.setAttribute('aria-busy', 'false');

      // Re-initialize any scripts in the new content
      initStepScripts(contentEl);
    }

    // Callback
    if (onStepLoaded) {
      onStepLoaded(stepIndex, stepId);
    }

    // Preload next steps
    preloadNextSteps(stepIndex);
  } catch (error) {
    if (contentEl) {
      contentEl.classList.remove('is-loading');
      contentEl.classList.add('has-error');
      contentEl.innerHTML = `
        <div class="step-error">
          <p>Hiba történt a betöltés közben.</p>
          <button type="button" data-retry-step="${stepIndex}">Újrapróbálás</button>
        </div>
      `;
    }

    if (onLoadError) {
      onLoadError(stepIndex, error as Error);
    }
  }
}

/**
 * Initialize scripts within newly loaded step content
 */
function initStepScripts(container: HTMLElement): void {
  // Find and execute inline scripts
  const scripts = container.querySelectorAll<HTMLScriptElement>('script');
  scripts.forEach((script) => {
    const newScript = document.createElement('script');

    // Copy attributes
    Array.from(script.attributes).forEach((attr) => {
      newScript.setAttribute(attr.name, attr.value);
    });

    // Copy content
    newScript.textContent = script.textContent;

    // Replace original with new (triggers execution)
    script.parentNode?.replaceChild(newScript, script);
  });

  // Dispatch event for other initializers
  container.dispatchEvent(
    new CustomEvent('calculator:step-rendered', {
      bubbles: true,
      detail: { container },
    })
  );
}

// =============================================================================
// Cache Management
// =============================================================================

/**
 * Clear cached steps (useful for development or after config changes)
 */
export function clearStepCache(): void {
  loadedSteps.clear();
  loadingPromises.clear();
}

/**
 * Check if a step is cached
 */
export function isStepCached(stepId: string): boolean {
  return loadedSteps.has(stepId);
}

/**
 * Get cache stats
 */
export function getCacheStats(): { cached: number; loading: number } {
  return {
    cached: loadedSteps.size,
    loading: loadingPromises.size,
  };
}

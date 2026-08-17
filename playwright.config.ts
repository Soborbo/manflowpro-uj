import { defineConfig, devices } from '@playwright/test';

// Overridable: 4321 is Astro's default, so on a machine running another Astro
// project the preview server silently lands on a different port and every test
// 404s against this one. CI leaves it unset.
const PORT = Number(process.env.E2E_PORT ?? 4321);

/**
 * End-to-end specs live in e2e/ and are deliberately outside the vitest glob
 * (`test/**\/*.test.ts`), so `npm test` stays a fast unit run and `npm run
 * test:e2e` is the browser pass.
 *
 * The suite runs against `astro preview` — the built Worker, not the dev
 * server. Two reasons: `astro dev` detaches itself, so Playwright supervises a
 * process that has already exited ("webServer exited early"), and the built
 * artifact is what actually ships. Run `npm run build` first, or let CI do it.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run preview -- --port ${PORT}`,
    url: `http://localhost:${PORT}/quote/`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});

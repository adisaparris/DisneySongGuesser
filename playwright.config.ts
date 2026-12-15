import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke tests against the production build, served the way GitHub Pages
 * serves it: from /DisneySongGuesser/, not the root. Run `npm run build` first.
 *
 * Clips stream from Apple's preview servers, so these tests need the network.
 */
const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/DisneySongGuesser/`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/DisneySongGuesser/`,
    reuseExistingServer: !process.env.CI,
  },
});

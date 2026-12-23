import { defineConfig, devices } from '@playwright/test';

const PORT = 3000;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  // The dev server compiles each route on its first visit, which under several
  // workers at once can outlast the default five seconds.
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: baseURL,
    // A dev server already on this port is reused, which is the common local
    // case. Next refuses to run a second dev server from one directory, so
    // starting an isolated one is not an option.
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

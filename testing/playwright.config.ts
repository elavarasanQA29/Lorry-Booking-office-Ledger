import { defineConfig, devices } from '@playwright/test';

// Two copies of the app are started from the project root:
//  - APP_PORT: the app as it runs on the office phone with no cloud backup set up
//  - SYNC_PORT: the same app built with a (fake) Supabase URL, so the API tests can
//    watch and answer every request the app makes to the cloud backup
const APP_PORT = 5181;
const SYNC_PORT = 5182;
export const MOCK_SUPABASE_URL = 'http://supabase.mock';

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],

  use: {
    // The office is in Trichy: business dates and the 5 AM day change are Indian time
    timezoneId: 'Asia/Kolkata',
    locale: 'en-IN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    {
      // Smoke, exploratory, EP and BVA run on a phone-sized screen, like the office phone
      name: 'mobile-chrome',
      testIgnore: /api.*\.spec\.ts/,
      use: { ...devices['Pixel 7'], baseURL: `http://localhost:${APP_PORT}` },
    },
    {
      name: 'api-sync',
      testMatch: /api-sync\.spec\.ts/,
      use: { ...devices['Pixel 7'], baseURL: `http://localhost:${SYNC_PORT}` },
    },
    {
      // Talks to a real Supabase project. Skipped unless SUPABASE_URL and SUPABASE_KEY are set.
      name: 'api-live',
      testMatch: /api-live\.spec\.ts/,
    },
  ],

  webServer: [
    {
      command: `npx vite --port ${APP_PORT} --strictPort`,
      cwd: '..',
      url: `http://localhost:${APP_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      // Never let a developer's own .env point the plain app at the real backup
      env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '', VITE_SUPABASE_ANON_KEY: '' },
    },
    {
      command: `npx vite --config testing/vite.sync-mock.config.ts --port ${SYNC_PORT} --strictPort`,
      cwd: '..',
      url: `http://localhost:${SYNC_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        VITE_SUPABASE_URL: MOCK_SUPABASE_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_playwright_test_key',
      },
    },
  ],
});

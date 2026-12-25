import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/** The working demo in all three browser engines: npx playwright test -c playwright.engines.config.ts */
export default defineConfig({
  ...base,
  testMatch: /working-demo(-try|-saved)?\.spec\.ts/,
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});

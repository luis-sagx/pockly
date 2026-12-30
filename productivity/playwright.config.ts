import { defineConfig, devices } from '@playwright/test';

const external = process.env.POCKLY_TEST_URL;
const port = 4311;
const baseURL = external ?? `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './dist/playwright-results',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  webServer: external ? undefined : {
    command: `pnpm start --host 127.0.0.1 --port ${port}`,
    url: baseURL,
    timeout: 120_000,
  },
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{
    name: 'chromium',
    use: {
      ...devices['Desktop Chrome'],
      channel: process.env.POCKLY_CHROME_CHANNEL || undefined,
    },
  }],
});

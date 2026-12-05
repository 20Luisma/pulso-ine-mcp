import { defineConfig, devices } from '@playwright/test';

const TEST_PORT = Number(process.env.PLAYWRIGHT_PORT ?? 4181);
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `PORT=${TEST_PORT} INE_DATA_MODE=stub npm run dev`,
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});

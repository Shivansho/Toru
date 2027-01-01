import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  timeout: 60000,
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: process.env.E2E_LOCAL_TLS ? 'https://localhost:8443' : 'http://localhost:3000',
    ignoreHTTPSErrors: !!process.env.E2E_LOCAL_TLS,
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  reporter: 'list',
});

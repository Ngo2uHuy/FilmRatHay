import { defineConfig, devices } from '@playwright/test';

// PORT riêng cho phép chạy nhiều phần của bộ test song song trên các server độc lập.
const port = Number(process.env.PORT ?? 4173);
const baseURL = `http://127.0.0.1:${port}`;
const output = process.env.TEST_OUTPUT ?? 'test-results';

export default defineConfig({
  outputDir: `${output}/artifacts`,
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  timeout: 30000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['json', { outputFile: `${output}/results.json` }]],
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], defaultBrowserType: 'chromium' } },
  ],
  webServer: { command: 'node scripts/serve.mjs', url: baseURL, reuseExistingServer: !process.env.CI, timeout: 15000 },
});

import { defineConfig } from '@playwright/test';

// Override when port 8000 is taken by another local service.
const apiPort = process.env.E2E_API_PORT ?? '8000';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4189',
    // E2E_CHANNEL=chromium uses Playwright's bundled browser when Edge is not installed.
    channel: process.env.E2E_CHANNEL || 'msedge',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 1000 } } },
    {
      name: 'mobile',
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: [
    {
      command: `pnpm db:migrate && pnpm db:seed && python -m uvicorn backend.main:app --host 127.0.0.1 --port ${apiPort}`,
      url: `http://127.0.0.1:${apiPort}/api/v1/catalog`,
      reuseExistingServer: !process.env.CI,
      env: {
        APP_ENV: 'test',
        DATABASE_URL: 'sqlite:///./panganbantu-e2e.sqlite',
        JWT_SECRET: 'e2e-only-secret-at-least-32-characters-long',
        API_PORT: apiPort,
      },
    },
    {
      command: 'pnpm exec vite preview --host 127.0.0.1 --port 4189 --strictPort',
      url: 'http://127.0.0.1:4189',
      reuseExistingServer: !process.env.CI,
      env: { API_PORT: apiPort },
    },
  ],
});

import { defineConfig, devices } from '@playwright/test';

// Browser tests run against the production build, served by `vite preview`, at a phone size.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // CI renders WebGL on the CPU: one worker keeps two scenes from sharing it.
  ...(process.env.CI ? { workers: 1 } : {}),
  timeout: process.env.CI ? 120_000 : 30_000,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:4187' },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4187 --strictPort',
    url: 'http://localhost:4187',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

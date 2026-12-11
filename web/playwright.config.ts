import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173/',
    trace: 'off',
  },
  projects: [
    { name: 'chromium', use: { ...devices['iPhone 15'], browserName: 'chromium' } },
    // Safari's engine, as on iPhone.
    { name: 'webkit', use: { ...devices['iPhone 15'] } },
  ],
  // The production build, so the service worker runs as it will when deployed.
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/',
    reuseExistingServer: !process.env.CI,
  },
})

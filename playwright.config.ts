import { defineConfig, devices } from '@playwright/test'

const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const calm = { contextOptions: { reducedMotion: 'reduce' as const } }

/** Plays the built game in a real browser, from a sub-path like the one on GitHub Pages. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 2,
  reporter: 'list',
  // CI draws the 3D without a graphics card, which is many times slower. These are only waiting limits.
  timeout: 60_000,
  expect: { timeout: 20_000 },
  use: { baseURL: 'http://localhost:4173/virtual-condition/', // Saving the game for offline use in every test would only slow them down. offline.spec.ts turns it on.
    serviceWorkers: 'block', launchOptions: { args }, ...calm },
  webServer: { command: 'npx vite preview --port 4173 --strictPort --base /virtual-condition/', url: 'http://localhost:4173/virtual-condition/', reuseExistingServer: false },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, ...calm } },
    { name: 'tablet', use: { ...devices['Desktop Chrome'], viewport: { width: 820, height: 1180 }, hasTouch: true, ...calm } },
    { name: 'phone', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, ...calm } },
  ],
})

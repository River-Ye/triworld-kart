import { defineConfig } from '@playwright/test'

// Setting KART_PORT targets an already running Compose service.
const port = process.env.KART_PORT
const baseURL = `http://127.0.0.1:${port || 4872}`

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 25_000 },
  reporter: 'list',
  use: {
    browserName: 'chromium',
    channel: 'chrome',
    baseURL,
    locale: 'zh-TW',
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: port
    ? undefined
    : {
        command: 'npm run preview -- --port 4872 --strictPort',
        url: baseURL,
        reuseExistingServer: false,
      },
})

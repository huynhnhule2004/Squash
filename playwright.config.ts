import { defineConfig, devices } from '@playwright/test'

// E2E chạy với app dev (dùng lại server nếu đang chạy). Viewport 1366×768 theo SPEC §5.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3000',
    // D39: rate limit đăng ký 5 lần/giờ theo IP — mỗi lượt chạy E2E dùng một IP giả riêng để không tự chặn mình
    extraHTTPHeaders: { 'X-Forwarded-For': `192.0.2.${Math.floor(Math.random() * 250) + 1}` },
    locale: 'vi-VN',
    viewport: { width: 1366, height: 768 },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } } }],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000/login',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})

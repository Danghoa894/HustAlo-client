// playwright.config.ts — E2E trên hustalo-server thật. Chạy backend trước (cổng 5000, MongoDB) hoặc để Playwright tự
// khởi động: HUSTALO_SERVER_DIR trỏ tới thư mục hustalo-server (mặc định ../hustalo-server).
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const serverDir = process.env.HUSTALO_SERVER_DIR ?? fileURLToPath(new URL('../hustalo-server', import.meta.url));

export default defineConfig({
  testDir: './e2e',
  timeout: 180_000, // gồm tối đa 60 s chờ giới hạn /auth của server (e2e/fixtures.ts)
  expect: { timeout: 10_000 },
  fullyParallel: false, // server giới hạn số request theo IP
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
        permissions: ['camera', 'microphone'],
      },
    },
  ],
  ...(process.env.E2E_BASE_URL
    ? {}
    : {
        webServer: [
          {
            command: 'npx tsx src/server.ts',
            cwd: serverDir,
            url: 'http://localhost:5000/api/health',
            reuseExistingServer: true,
            timeout: 60_000,
          },
          {
            command: 'npm run dev',
            url: 'http://localhost:5173',
            reuseExistingServer: true,
            timeout: 60_000,
          },
        ],
      }),
});

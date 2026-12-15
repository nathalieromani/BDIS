import { defineConfig } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const BROWSER_PASSWORD = 'browser-test-password-1';
const port = 3197;
export default defineConfig({
  testDir: 'test/browser',
  timeout: 180_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${port}`, browserName: 'chromium', channel: process.env.PW_CHANNEL || 'chrome' },
  webServer: {
    command: 'node --disable-warning=ExperimentalWarning src/server.js',
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
    env: { PORT: String(port), RESEARCHER_PASSWORD: BROWSER_PASSWORD, BDIS_ENV_FILE: '/nonexistent', BDIS_DB: join(tmpdir(), `bdis-browser-${Date.now()}.db`) },
  },
});

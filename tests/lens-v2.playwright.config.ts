import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: ['lens-v2.spec.ts'],
  workers: 1,
  timeout: 90_000,
  use: {
    baseURL: 'http://127.0.0.1:3155',
    headless: true,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    },
  },
  webServer: [
    {
      cwd: new URL('..', import.meta.url).pathname,
      command:
        'rm -rf /tmp/nl2-pw-vault && IDENTIFY_HOST=127.0.0.1 IDENTIFY_PORT=8797 LENS_VAULT_DIR=/tmp/nl2-pw-vault IDENTIFY_LEDGER_PATH=/tmp/nl2-pw-vault/ledger.sqlite IDENTIFY_ALLOWED_ORIGINS=http://127.0.0.1:3155 LENS_DEMO_IDENTIFY=true LENS_GUEST_AUTH_ENABLED=true node server/start.mjs',
      url: 'http://127.0.0.1:8797/health',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      cwd: new URL('..', import.meta.url).pathname,
      command:
        'NATURE_LENS_DIST_DIR=.next-lens-v2-test NEXT_PUBLIC_LENS_API_URL=http://127.0.0.1:8797 NEXT_PUBLIC_IDENTIFY_URL=http://127.0.0.1:8797 NEXT_PUBLIC_SUPABASE_URL=https://mock.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test_abcdefghijklmnop NEXT_PUBLIC_TAXON_INFO=off npx next dev --hostname 127.0.0.1 --port 3155',
      url: 'http://127.0.0.1:3155/lens/',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
  reporter: 'list',
});

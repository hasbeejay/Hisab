import { defineConfig, devices } from "@playwright/test";

const port = 3100;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 75_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "iphone",
      testMatch: /mobile-install.spec.ts/,
      use: {
        ...devices["iPhone 13"],
        browserName: "webkit",
        channel: undefined,
      },
    },
    {
      name: "mobile",
      use: {
        ...devices["Pixel 7"],
        channel: process.env.CI ? undefined : "chrome",
      },
    },
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.CI ? undefined : "chrome",
        viewport: { width: 1280, height: 900 },
      },
    },
  ],
  webServer: {
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "https://hisab-test.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-only",
      SUPABASE_SERVICE_ROLE_KEY: "",
      PUSH_WEBHOOK_SECRET: "",
      VAPID_PRIVATE_KEY: "",
    },
    command: `HISAB_DIST_DIR=.next-e2e npm run build && HISAB_DIST_DIR=.next-e2e npm run start -- -p ${port}`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
    timeout: 240_000,
  },
});

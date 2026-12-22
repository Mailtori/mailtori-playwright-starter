import { defineConfig, devices } from "@playwright/test";
try {
  process.loadEnvFile();
} catch (error) {
  console.error(error);
}
const PORT = Number(process.env.PORT ?? 4000);
const BASE_URL = process.env.APP_BASE_URL ?? `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  webServer: {
    command: "bun run demo-app.ts",
    url: `${BASE_URL}/signup`,
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
    stdout: "pipe",
    stderr: "pipe",
  },
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
  ],
});

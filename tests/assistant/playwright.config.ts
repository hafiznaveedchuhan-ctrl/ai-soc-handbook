// Mocked end-to-end tests for the SOC Analyst Assistant (Feature 07).
// Builds the site with TEST-ONLY public values (nothing real: *.test.invalid hosts
// never resolve) and mocks Auth0 + the soc-worker gateway with page.route().
// Offline, no paid call. Run from the repo root: npm run test:assistant
// NOTE: the build writes system/site/out — run the normal `npm run build` again
// before deploying from this checkout.
import { defineConfig, devices } from "@playwright/test";

export const PORT = 4174;
export const ORIGIN = `http://127.0.0.1:${PORT}`;
export const AUTH = "https://auth.test.invalid";
export const API = "http://api.test.invalid";

export default defineConfig({
  testDir: ".",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"]] : "list",
  use: { baseURL: ORIGIN },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: process.env.ASSISTANT_SKIP_BUILD
      ? "node system/site/preview.mjs"
      : "npm run build && node system/site/preview.mjs",
    cwd: "../..",
    env: {
      PORT: String(PORT),
      NEXT_PUBLIC_KSOR_SSO_URL: `${AUTH}/`,
      NEXT_PUBLIC_KSOR_OAUTH_CLIENT_ID: "test-spa-client",
      NEXT_PUBLIC_KSOR_OAUTH_REDIRECT_URI: `${ORIGIN}/auth/callback/`,
      NEXT_PUBLIC_KSOR_OAUTH_AUDIENCE: "https://soc-worker-api",
      NEXT_PUBLIC_SOC_API_URL: API,
    },
    url: `${ORIGIN}/`,
    reuseExistingServer: false,
    timeout: 600_000,
  },
});

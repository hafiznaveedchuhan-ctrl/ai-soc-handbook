// Screenshots for specs/07-soc-assistant/VERIFY.md — run only on demand:
//   SCREENS=1 ASSISTANT_SKIP_BUILD=1 npx playwright test -c tests/assistant screens
// Same mocks as assistant.spec.ts (offline, no paid call).
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { mockApi } from "./mock";

test.skip(!process.env.SCREENS, "screenshots are generated on demand only");

const OUT = path.join(import.meta.dirname, "../../specs/07-soc-assistant/screens");
const DOC = "/docs/windows-events/event-4625/";

async function setup(page: Page, theme: "dark" | "light", signedIn: boolean): Promise<void> {
  
  await mockApi(page);
  await page.addInitScript(
    ([t, s]) => {
      localStorage.setItem("theme", t as string);
      if (s) sessionStorage.setItem("ksor.session", JSON.stringify({ subject: "auth0|test-analyst", name: "Test Analyst", email: "analyst@example.test", accessToken: "test-access-token", expiresAt: Date.now() + 3_600_000 }));
    },
    [theme, signedIn] as const,
  );
}

test("screens", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await setup(page, "dark", false);
  await page.goto(DOC);
  await page.screenshot({ path: `${OUT}/01-launcher-dark.png` });
  await page.getByTestId("assistant-launcher").click();
  await expect(page.getByText("Sign in to ask the SOC assistant")).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/02-signed-out-dark.png` });

  const p2 = await page.context().newPage();
  await p2.setViewportSize({ width: 1280, height: 860 });
  await setup(p2, "dark", true);
  await p2.goto(DOC);
  await p2.getByTestId("assistant-launcher").click();
  await p2.getByLabel("Your question").fill("What does 0xC000006A mean?");
  await p2.getByLabel("Your question").press("Enter");
  await expect(p2.getByTestId("ask-answer")).toBeVisible();
  await p2.waitForTimeout(300);
  await p2.screenshot({ path: `${OUT}/03-ask-answer-dark.png` });
  await p2.getByRole("tab", { name: "Triage" }).click();
  await p2.getByLabel("Alert id").fill("EV-A001");
  await p2.getByRole("button", { name: "Run triage" }).click();
  await expect(p2.getByTestId("triage-note")).toBeVisible();
  await p2.getByTestId("triage-note").getByRole("button", { name: "Approve" }).click();
  await expect(p2.getByTestId("triage-decision")).toBeVisible();
  await p2.screenshot({ path: `${OUT}/04-triage-decision-dark.png` });

  const p3 = await page.context().newPage();
  await p3.setViewportSize({ width: 390, height: 844 });
  await setup(p3, "light", true);
  await p3.goto(DOC);
  await p3.getByTestId("assistant-launcher").click();
  await p3.getByLabel("Your question").fill("What does 0xC000006A mean?");
  await p3.getByLabel("Your question").press("Enter");
  await expect(p3.getByTestId("ask-answer")).toBeVisible();
  await p3.waitForTimeout(300);
  await p3.screenshot({ path: `${OUT}/05-ask-mobile-light.png` });
});

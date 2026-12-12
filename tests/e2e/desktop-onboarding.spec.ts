import { test, expect, type Page } from "@playwright/test";
import { createTestUser, cleanupTestUser, TEST_PASSWORD, testEmail } from "./helpers";

async function setup(page: Page) {
  await page.goto("/setup");
  const next = page.getByRole("button", { name: "Weiter", exact: true });
  await page.getByRole("button", { name: /ja, ich erfasse/i }).click();
  await next.click();
  await page.getByLabel("Firmenname").fill("Musterstudio");
  await page.getByLabel("Bundesland").click();
  await page.getByRole("option", { name: "Berlin", exact: true }).click();
  await next.click();
  await next.click();
  await page.getByRole("button", { name: /einrichtung abschließen/i }).click();
  await expect(page.getByRole("heading", { name: "Alles eingerichtet!" })).toBeVisible({ timeout: 15000 });
}

// Use a real same-origin fixture for the browser download, including in CI
// where the website build has no signed release directory.
const file = "/desktop-clock.png";
test.use({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/145.0.0.0" });
for (const path of ["download", "skip", "during-save", "unavailable"]) {
  test("desktop recommendation after setup: " + path, async ({ page }) => {
    test.setTimeout(60_000);
    const email = testEmail("setup-desktop");
    await createTestUser({
      email,
      password: TEST_PASSWORD,
      firstName: "Eva",
      lastName: "Muster",
      companyName: "Musterstudio",
      bundesland: "berlin",
      setupComplete: false,
    });
    try {
      const events: string[] = [];
      await page.route("**/api/site-analytics/collect", (route) => {
        const metric = route.request().postDataJSON();
        if (metric.source === "setup") events.push(metric.desktopEvent);
        return route.fulfill({ status: 204 });
      });
      const saving =
        path === "during-save" &&
        page.waitForRequest(
          (request) => request.url().endsWith("/api/v1/auth/register") && request.method() === "POST",
        );
      await page.route("**/api/desktop", async (route) => {
        if (path === "unavailable") return route.abort();
        // Make the package list arrive while the final form is being saved.
        if (path === "during-save" && new URL(page.url()).pathname === "/setup") await saving;
        return route.fulfill({
          json: {
            version: "1.2.3",
            downloads: [{ platform: "windows-x86_64", extension: ".exe", href: file, size: 6 }],
          },
        });
      });
      await page.goto("/login");
      await page.getByLabel("E-Mail").fill(email);
      await page.getByLabel("Passwort").fill(TEST_PASSWORD);
      await page.getByRole("button", { name: /anmelden/i }).click();
      await expect(page).toHaveURL(/\/(app\/dashboard|setup)/);
      await setup(page);
      const cta = page.getByRole("link", { name: "Für Windows herunterladen" });
      if (path === "unavailable") {
        await expect(cta).toHaveCount(0);
      } else {
        await expect(page.getByText(/noch keine Herausgebersignatur/)).toBeVisible();
        await expect(cta).toHaveAttribute("href", file + "?source=setup");
        await expect.poll(() => events).toEqual(["shown"]);
        if (path === "download") {
          const download = page.waitForEvent("download");
          await cta.click();
          expect(await (await download).failure()).toBeNull();
          await expect(page.getByText("Verbinde die App mit deinem Konto")).toBeVisible();
          await expect(page.getByRole("link", { name: "Erneut herunterladen" })).toHaveAttribute(
            "href",
            file + "?source=setup",
          );
        } else {
          await expect(page.getByRole("button", { name: /Im Browser zur Stempeluhr/ })).toBeVisible();
        }
      }
      await page.getByRole("button", { name: /zur stempeluhr/i }).click();
      await expect(page).toHaveURL(/\/app\/clock/);
      if (path !== "unavailable") {
        await expect.poll(() => events).toEqual(["shown", path === "download" ? "click" : "skip"]);
        expect(await page.evaluate(() => localStorage.getItem("quoska:desktop-invitation:v1"))).toBe("1");
        await expect(page.getByRole("link", { name: "Desktop-App herunterladen" })).toHaveAttribute(
          "href",
          file + "?source=sidebar",
        );
      } else expect(events).toEqual([]);
      await expect(page.getByRole("dialog", { name: /Direkt am PC/ })).toHaveCount(0);
    } finally {
      await cleanupTestUser(email);
    }
  });
}

import { expect, test } from "@playwright/test";

const offer = {
  version: "1.2.3",
  downloads: [
    { platform: "windows-x86_64", extension: ".exe", href: "/api/desktop/download/example.exe", size: 512 },
  ],
};

test.describe("Desktop download invitation", () => {
  test.use({
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/145.0.0.0",
    viewport: { width: 1366, height: 900 },
  });
  test("one invitation, then a persistent link on the website", async ({ page }) => {
    await page.route("**/api/desktop", (route) => route.fulfill({ json: offer }));
    await page.goto("/");
    const popup = page.getByRole("dialog", { name: /Direkt am PC/ });
    await expect(popup.getByRole("link", { name: "Für Windows herunterladen" })).toHaveAttribute(
      "href",
      offer.downloads[0].href + "?source=popup",
      { timeout: 10000 },
    );
    await popup.getByRole("button", { name: "Download-Hinweis schließen" }).click();
    await expect(popup).toHaveCount(0);
    await page.reload();
    await page.waitForTimeout(3000);
    await expect(popup).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Download", exact: true })).toHaveAttribute(
      "href",
      offer.downloads[0].href + "?source=navigation",
    );
    await page.getByRole("link", { name: /Über die Desktop-App und alle Downloads/ }).click();
    await expect(page.getByRole("heading", { name: "Wähle dein Betriebssystem" })).toBeVisible();
  });

  test("privacy signals preserve the direct download without tracking its origin", async ({ page }) => {
    const metrics: unknown[] = [];
    await page.addInitScript(() => Object.defineProperty(navigator, "globalPrivacyControl", { value: true }));
    await page.route("**/api/desktop", (route) => route.fulfill({ json: offer }));
    await page.route("**/api/site-analytics/collect", (route) => {
      if (route.request().postDataJSON().desktopEvent) metrics.push(route.request().postDataJSON());
      return route.fulfill({ status: 204 });
    });
    await page.goto("/");
    const popup = page.getByRole("dialog", { name: /Direkt am PC/ });
    await expect(popup.getByRole("link", { name: /Für Windows/ })).toHaveAttribute(
      "href",
      offer.downloads[0].href,
      { timeout: 10000 },
    );
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    expect(metrics).toEqual([]);
  });
});

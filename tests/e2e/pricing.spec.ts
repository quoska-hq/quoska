import { test, expect } from "@playwright/test";

test("pricing communicates the capped Founder offer and standard prices", async ({ page }) => {
  await page.goto("/preise");
  const businessCard = page.locator("article").filter({
    has: page.getByRole("heading", { name: "Business", exact: true }),
  });
  const enterpriseCard = page.locator("article").filter({
    has: page.getByRole("heading", { name: "Enterprise", exact: true }),
  });
  await expect(page.getByText("Founder-Preis", { exact: true })).toHaveCount(3);
  await expect(page.getByText(/statt 19 € · erste 100 Unternehmen/)).toBeVisible();
  const plusCard = page.locator("#preise article").filter({
    has: page.getByRole("heading", { name: "Team Plus", exact: true }),
  });
  await expect(plusCard).toContainText("29 €");
  await expect(plusCard).toContainText("Bis 25 Mitarbeitende");
  await expect(plusCard).toContainText("Founder-Preis");
  await expect(plusCard).toContainText("statt 39 € · erste 100 Unternehmen");
  await expect(plusCard.getByRole("link", { name: "Team Plus wählen" })).toHaveAttribute("href", "/register");
  await expect(businessCard).toContainText("59 €");
  await expect(businessCard).toContainText("69 €");
  await expect(enterpriseCard).toContainText("Auf Anfrage");
  await expect(enterpriseCard).toContainText("Feature Requests");
  await expect(enterpriseCard.getByRole("link", { name: "Enterprise anfragen" })).toHaveAttribute("href", /^mailto:.*subject=Enterprise/);
  await expect(page.getByRole("heading", { name: "Pro", exact: true })).toHaveCount(0);
  await expect(page.getByText("Zeiterfassung und Pausen", { exact: true })).toHaveCount(4);

  await page.setViewportSize({ width: 390, height: 844 });
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
});

test("the small business cost example uses Team Plus for 25 people", async ({ page }) => {
  await page.goto("/zeiterfassung-kleinbetriebe");
  const row = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "25", exact: true }) });
  await expect(row.getByRole("cell")).toHaveText(["Team Plus", "39 €", "29 €"]);
});

test("the homepage lists the standard and Founder prices for Team Plus", async ({ page }) => {
  await page.goto("/");
  const structured = await page.locator('script[type="application/ld+json"]').allTextContents();
  const offers = structured.flatMap((text) => JSON.parse(text)["@graph"] ?? [])
    .flatMap((node) => node.offers ?? []);
  expect(offers.filter((offer) => offer.name.startsWith("Team Plus"))).toEqual([
    expect.objectContaining({ name: "Team Plus Founder", price: "29", priceCurrency: "EUR" }),
    expect.objectContaining({ name: "Team Plus", price: "39", priceCurrency: "EUR", description: "Bis 25 aktive Personen" }),
  ]);
});

import { test, expect } from "@playwright/test";
import { testEmail, TEST_PASSWORD, cleanupTestUser } from "./helpers";

test.describe("Swiss onboarding", () => {
  const email = testEmail("setup-ch");
  test.afterEach(async () => { await cleanupTestUser(email); });

  test("sets up a Swiss team with a Zurich half day and persists the work rules", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("E-Mail").fill(email);
    await page.getByLabel("Passwort").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: /weiter zur einrichtung/i }).click();
    await expect(page).toHaveURL(/\/setup/, { timeout: 15_000 });
    await page.getByLabel("Vorname").fill("Andrea");
    await page.getByLabel("Nachname").fill("Beispiel");
    await page.getByLabel("Eintrittsdatum").fill("01.01.2026");
    const next = page.getByRole("button", { name: "Weiter", exact: true });
    await next.click();
    await page.getByLabel("Firmenname").fill("Testbetrieb CH");
    await page.getByRole("radio", { name: "Schweiz" }).check();
    await expect(page.getByLabel("Kanton", { exact: true })).toContainText("Zürich");
    await expect(page.getByText("9 gesetzliche Feiertage automatisch")).toBeVisible();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByText("Eigenen freien Tag hinzufügen").click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await page.getByLabel("Datum des freien Tages").fill("11.03.2026");
    await page.getByLabel("Bezeichnung", { exact: true }).fill("Freier Nachmittag");
    await page.getByLabel("Art des freien Tages").selectOption("half");
    await page.getByRole("button", { name: "Hinzufügen", exact: true }).click();
    const canton = page.getByLabel("Kanton", { exact: true });
    await canton.click();
    await page.getByRole("option", { name: "Aargau" }).click();
    await expect(page.getByText("5 gesetzliche Feiertage automatisch")).toBeVisible();
    await page.getByLabel("Arbeitsort im Kanton").selectOption("CH-AG-aarau");
    await expect(page.getByText("9 gesetzliche Feiertage automatisch")).toBeVisible();
    await expect(page.getByText("Freier Nachmittag", { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await canton.click();
    await page.getByRole("option", { name: "Zürich" }).click();
    await expect(page.getByLabel("Freier Nachmittag Umfang")).toHaveValue("half");
    await page.getByRole("radio", { name: "4–10 Personen", exact: true }).check();
    await next.click();
    await expect(page.getByRole("heading", { name: "Deine Arbeitswoche" })).toBeVisible();
    await page.getByRole("button", { name: "42 Std. · 5 Tage" }).click();
    await expect(page.getByText("42 Std./Woche")).toBeVisible();
    await next.click();
    await expect(page.getByText("Schweiz", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText("Zürich", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /einrichtung abschließen/i }).click();
    await expect(page.getByRole("heading", { name: "Alles eingerichtet!" })).toBeVisible({ timeout: 15_000 });
    const settings = await (await page.request.get("/api/v1/settings/time-tracking")).json();
    expect(settings.data).toMatchObject({
      country: "CH", region: "CH-ZH", automaticBreaksEnabled: false,
      swissRules: { weeklyLimit: 45, days: [{ date: "2026-03-11", kind: "half" }] },
    });
    const week = await (await page.request.get("/api/v1/reports/weekly?weekStart=2026-03-09")).json();
    expect(week.data.employees[0].days[2].isHalfDay).toBe(true);
    expect(week.data.employees[0].days[2].holidayName).toContain("Freier Nachmittag");
    expect(week.data.employees[0].weeklyLimitMinutes).toBe(2700);
    const easter = await (await page.request.get("/api/v1/reports/weekly?weekStart=2026-03-30")).json();
    expect(easter.data.employees[0].days[4].holidayName).toBe("Karfreitag");
    expect(easter.data.employees[0].weeklyLimitMinutes).toBe(2160);
    const clock = await (await page.request.get("/api/v1/clock/status")).json();
    expect(clock.data.weekSummary.weeklyLimitMinutes).toBeDefined();
    await page.goto("/app/settings");
    await expect(page.getByText("Schweiz · Feiertage und Arbeitszeit")).toBeVisible();
    await expect(page.getByRole("switch", { name: "Automatische Pausen" })).toHaveCount(0);
    await page.getByLabel("Höchstarbeitszeit pro Woche").selectOption("50");
    await page.getByText("Eigenen freien Tag hinzufügen").click();
    await page.getByLabel("Datum des freien Tages").fill("12.03.2026");
    await page.getByLabel("Bezeichnung", { exact: true }).fill("Betrieb frei");
    await page.getByRole("button", { name: "Hinzufügen", exact: true }).click();
    await page.getByRole("button", { name: "Änderungen speichern", exact: true }).click();
    await expect.poll(async () => (await (await page.request.get("/api/v1/settings/time-tracking")).json()).data.swissRules.weeklyLimit).toBe(50);
    const manual = await page.request.post("/api/v1/time-entries", {
      data: { date: "2026-03-11", start_time: "08:00", end_time: "15:00", break_minutes: 0,
        apply_automatic_break: true, reason: "Dokumentierter Test" },
    });
    expect(manual.ok()).toBe(true);
    const csv = await page.request.get("/api/v1/reports/export/csv?startDate=2026-03-11&endDate=2026-03-11");
    expect(await csv.text()).toContain("Pausenzeiten (Ortszeit)");
    const after = await (await page.request.get("/api/v1/reports/weekly?weekStart=2026-03-09")).json();
    expect(after.data.employees[0].totalNetMinutes).toBe(420);
    expect(after.data.employees[0].weeklyLimitMinutes).toBe(3000);
    expect(after.data.employees[0].days[3].holidayName).toBe("Betrieb frei");
    expect(after.data.employees[0].days[2].holidayName).toContain("halber Tag");
    const invalid = await page.request.patch("/api/v1/settings/time-tracking", {
      data: { automaticBreaksEnabled: true },
    });
    expect(invalid.status()).toBe(400);
    const leave = await page.request.post("/api/v1/leave-requests", {
      data: { start_date: "2026-03-11", end_date: "2026-03-12", type: "urlaub" },
    });
    expect((await leave.json()).data.work_days_count).toBe(0.5);
  });
});

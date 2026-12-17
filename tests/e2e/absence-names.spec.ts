import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { adminClient, cleanupTestUser, createTestUser, testEmail, TEST_PASSWORD } from "./helpers";
import { loginAs } from "./project-assignment-fixtures";

test("a crowded calendar keeps both absence types and every full name accessible", async ({ page }) => {
  const email = testEmail("busy-calendar");
  const { tenantId } = await createTestUser({
    email, password: TEST_PASSWORD, firstName: "Nora", lastName: "Fischer",
    companyName: "Teamkalender Test", bundesland: "bayern",
  });

  try {
    await adminClient.from("tenants").update({ plan: "business" }).eq("id", tenantId).throwOnError();
    const first = ["Ben", "Clara", "David", "Fatima", "Klara", "Lou", "Mia", "Noah", "Pia", "Simon"];
    const last = ["Baumann", "Huber", "Keller", "Moser", "Roth"];
    const names = first.flatMap(given => last.map(family => [given, family]));
    names[0] = ["Anna", "Meier"];
    names[1] = ["Anna", "Müller"];
    names[2] = ["Henriette-Louise", "Winterberg-Schneider"];
    const people = names.map(([given, family], i) => ({
      id: randomUUID(), tenant_id: tenantId, user_id: randomUUID(), first_name: given, last_name: family,
      email: testEmail(`calendar-${i}`), role: "employee",
    }));
    await adminClient.from("employees").insert(people).throwOnError();

    const month = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date()).slice(0, 7);
    const entries = people.map(person => ({
      tenant_id: tenantId, employee_id: person.id, start_date: month + "-16", end_date: month + "-16",
      work_days_count: 1,
    }));
    await adminClient.from("leave_requests").insert([
      ...entries.slice(0, 47), ...entries.slice(0, 12).map(row => ({
        ...row, start_date: month + "-14", end_date: month + "-14",
      })),
    ].map(row => ({ ...row, type: "urlaub", status: "approved" }))).throwOnError();
    await adminClient.from("sick_entries").insert(entries.slice(47).map(row => ({
      ...row, created_by: row.employee_id,
    }))).throwOnError();

    await loginAs(page, email);
    await page.goto("/app/vacation");
    await page.getByRole("tab", { name: "Kalender" }).click();
    const mixed = page.getByRole("gridcell", { name: /^16\./ }).getByRole("button");
    const vacation = page.getByRole("gridcell", { name: /^14\./ }).getByRole("button");
    await expect(mixed).toHaveAccessibleName(/Anna Meier.*Urlaub[\s\S]*Simon Keller.*Krank.*48 weitere/);
    await expect(vacation.getByText("+10")).toBeVisible();
    const dialog = page.getByRole("dialog");
    for (const width of [1366, 320]) {
      await page.setViewportSize({ width, height: 900 });
      if (width === 320) {
        await expect(vacation.getByText("Mei", { exact: true })).toBeVisible();
        await expect(vacation.getByText("Mül", { exact: true })).toBeVisible();
      }
      await expect(mixed.getByText("+48")).toBeVisible();
      await mixed.click();
      await expect(dialog.locator("li")).toHaveCount(50);
      await expect(dialog.getByRole("heading", { name: /Krank\s*3/ })).toBeVisible();
      await expect(dialog.getByRole("heading", { name: /Urlaub\s*47/ })).toBeVisible();
      const lastRow = dialog.locator("li").last();
      await lastRow.scrollIntoViewIfNeeded();
      await expect(lastRow).toBeInViewport();
      await dialog.getByRole("searchbox").fill("winterberg");
      await expect(dialog.locator("li")).toHaveCount(1);
      await expect(dialog.getByText("Henriette-Louise Winterberg-Schneider")).toBeVisible();
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
    await page.getByRole("button", { name: "Alle Namen" }).click();
    const day = page.getByRole("region", { name: /^16\./ });
    await expect(day.locator("li")).toHaveCount(50);
    await page.getByRole("searchbox").fill("Simon Keller");
    await expect(day.locator("li")).toHaveCount(1);
    await expect(day.getByText("Simon Keller")).toBeVisible();
  } finally {
    for (const table of ["sick_entries", "leave_requests", "notifications"]) {
      await adminClient.from(table).delete().eq("tenant_id", tenantId);
    }
    await adminClient.from("employees").delete().eq("tenant_id", tenantId).neq("email", email);
    await cleanupTestUser(email);
  }
});

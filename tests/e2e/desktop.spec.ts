import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { adminClient, cleanupTestUser, createTestUser, testEmail, TEST_PASSWORD } from "./helpers";

test("Desktop authorization, clock, interruption, correction and revocation", async ({ page }) => {
  test.setTimeout(75_000);
  const email = testEmail("desktop");
  const { tenantId } = await createTestUser({
    email,
    password: TEST_PASSWORD,
    firstName: "Local",
    lastName: "Desktop",
    companyName: "Desktop Test",
    role: "employee",
  });
  try {
    const { data: worker } = await adminClient
      .from("employees")
      .select("id")
      .eq("tenant_id", tenantId)
      .single();
    const employeeId = worker!.id;
    const redirectUri = "http://127.0.0.1:49157/connected";
    const codeVerifier = randomBytes(32).toString("base64url");
    const state = randomBytes(32).toString("base64url");
    const form = {
      redirect_uri: redirectUri,
      state,
      code_challenge: createHash("sha256").update(codeVerifier).digest("base64url"),
    };
    await page.goto("/app/desktop/connect?" + new URLSearchParams(form));
    await page.getByLabel("E-Mail").fill(email);
    await page.getByLabel("Passwort").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: /anmelden/i }).click();
    await expect(page.getByRole("button", { name: "Desktop verbinden" })).toBeVisible({ timeout: 15000 });
    const headers = { Origin: new URL(page.url()).origin };
    const endpoint = "/api/v1/browser-extension";
    const invalid = await page.request.post(endpoint + "/authorize", { headers, form, maxRedirects: 0 });
    expect(invalid.status()).toBe(400);
    const auth = await page.request.post(endpoint + "/authorize?client=desktop", {
      headers,
      form,
      maxRedirects: 0,
    });
    expect(auth.status()).toBe(303);
    const url = new URL(auth.headers().location);
    expect(url.searchParams.get("state")).toBe(state);
    const data = { codeVerifier, code: url.searchParams.get("code"), redirectUri };
    const exchange = await page.request.post(endpoint + "/token?client=desktop", { data });
    expect(exchange.status()).toBe(201);
    const bearer = { Authorization: "Bearer " + (await exchange.json()).data.accessToken };
    const post = (body: object) =>
      page.request.post("/api/v1/desktop/clock", { data: body, headers: bearer });
    async function clock(action: string, fields: object = {}) {
      const result = await post({ action, ...fields });
      expect(result.status(), (await result.json()).error).toBe(200);
      return (await result.json()).data;
    }
    const { activeEntry } = await clock("clock-in");
    const entryId = activeEntry.id;
    expect((await clock("sync")).question).toBeNull();
    expect((await clock("pause", { entryId })).activeEntry.status).toBe("paused");
    expect((await clock("resume", { entryId })).activeEntry.status).toBe("running");
    expect((await post({ action: "finish", questionId: entryId, clockOut: "2026-01-01" })).status()).toBe(
      400,
    );
    expect((await post({ action: "finish", questionId: entryId })).status()).toBe(409);
    expect((await clock("clock-out", { entryId })).activeEntry).toBeNull();

    const next = await clock("clock-in");
    // Simulate elapsed server time only on our freshly created test records.
    const now = Date.parse(next.serverNow);
    const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
    const changed = await adminClient
      .from("time_entries")
      .update({ clock_in: ago(450) })
      .eq("id", next.activeEntry.id)
      .select("updated_at")
      .single();
    expect(changed.error).toBeNull();
    const gap = async (minutes: number) => {
      const result = await adminClient
        .from("desktop_clock_contacts")
        .update({ last_contact: ago(minutes), entry_version: changed.data!.updated_at })
        .eq("employee_id", employeeId);
      expect(result.error).toBeNull();
    };
    await gap(4);
    expect((await clock("sync")).question).toBeNull();
    await gap(16);
    const pending = (await clock("sync")).question;
    expect((await clock("clock-out", { entryId: next.activeEntry.id })).question).toEqual(pending);
    const continued = await clock("continue", { questionId: pending.id });
    expect(continued.question).toBeNull();
    expect(continued.activeEntry.id).toBe(next.activeEntry.id);
    await gap(25);
    const question = (await clock("sync")).question;
    expect(question.id).not.toBe(pending.id);
    expect((await post({ action: "finish", questionId: pending.id })).status()).toBe(409);
    expect((await clock("finish", { questionId: question.id })).activeEntry).toBeNull();
    const { data: completed } = await adminClient
      .from("time_entries")
      .select("clock_out")
      .eq("id", next.activeEntry.id)
      .single();
    expect(Date.parse(completed!.clock_out)).toBe(Date.parse(ago(25)));
    expect((await post({ action: "finish", questionId: question.id })).status()).toBe(409);
    expect((await page.request.delete(endpoint + "/token", { headers: bearer })).status()).toBe(204);
    expect((await post({ action: "sync" })).status()).toBe(401);
  } finally {
    await cleanupTestUser(email);
  }
});

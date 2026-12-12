import { test, expect, type Page } from "@playwright/test";

async function open(page: Page, mode: string) {
  await page.addInitScript((mode) => {
    const status = {
      employeeName: "Alex Sommer",
      serverNow: "2026-07-07T10:35:12Z",
      activeEntry:
        mode === "idle"
          ? null
          : { id: "entry", clockIn: "2026-07-07T06:00:00Z", status: "running", projectId: "one" },
      todayWorkedSeconds: 16512,
      todayTargetMinutes: 480,
      weekWorkedSeconds: 45315,
      activeBreak: null,
      projects: [
        { id: "one", name: "Website-Relaunch" },
        { id: "two", name: "Service" },
      ],
      question:
        mode === "question"
          ? { id: "question", entryId: "entry", lastContact: "2026-07-06T15:15:00Z" }
          : null,
    };
    if (mode === "paused" && status.activeEntry) status.activeEntry.status = "paused";
    const view = { origin: "https://example.test", offline: mode === "offline", autostart: true, status };
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        transformCallback: () => 1,
        invoke: async (
          method: string,
          args: { download?: boolean; input?: { action: string }; enabled?: boolean },
        ) => {
          if (method === "update_info")
            return { version: "0.1.1", enabled: ["idle", "paused"].includes(mode) };
          if (method === "check_update") return { version: "0.1.2", ready: !!args.download };
          if (method === "install_update") document.body.dataset.installed = "true";
          if (method === "initialize" && mode === "connect") return { origin: null };
          if (method === "set_autostart") view.autostart = !!args.enabled;
          if (method === "clock_action") {
            document.body.dataset.last = JSON.stringify(args.input);
            if (args.input?.action === "continue") status.question = null;
            if (status.activeEntry && args.input?.action === "pause") status.activeEntry.status = "paused";
          }
          return structuredClone(view);
        },
      },
    });
  }, mode);
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

test("first connection offers automatic startup", async ({ page }) => {
  await open(page, "connect");
  await expect(page.getByRole("checkbox")).toBeChecked();
  await page.getByRole("button", { name: "Mit Quoska verbinden" }).click();
  await page.getByRole("button", { name: "Einstellungen" }).click();
  await page.getByRole("checkbox").uncheck();
  await expect(page.getByRole("checkbox")).not.toBeChecked();
});

test("project and pause apply to the displayed entry", async ({ page }, info) => {
  await open(page, "running");
  await expect(page.getByText("Eingestempelt", { exact: false })).toBeVisible();
  await expect(page.getByRole("combobox")).toHaveValue("one");
  await page.screenshot({ path: info.outputPath("clock.png") });
  await page.getByRole("combobox").selectOption("two");
  await page.getByRole("button", { name: "Projekt wechseln" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-last", /"projectId":"two"/);
  await page.getByText("Abbrechen").click();
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-last", /"entryId":"entry"/);
  await page.getByRole("button", { name: "Weiterarbeiten" }).click();
  await expect(page.getByText(/Unter 15 Minuten/)).toBeVisible();
  await page.getByRole("button", { name: "Fortsetzen" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-last", /resume/);
});

test("recovery requires a decision and shows German dates", async ({ page }, info) => {
  await open(page, "question");
  await expect(page.getByText("06.07.2026, 17:15 Uhr")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ausstempeln" })).toHaveCount(0);
  await expect(page.locator("body")).not.toHaveAttribute("data-last", /finish/);
  await page.screenshot({ path: info.outputPath("review.png") });
  await page.getByRole("button", { name: /weiterlaufen/i }).click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-last",
    '{"action":"continue","questionId":"question"}',
  );
  await expect(page.getByText(/Eingestempelt/)).toBeVisible();
});

test("offline actions stay disabled", async ({ page }) => {
  await open(page, "offline");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ausstempeln" })).toBeDisabled();
});

test("downloads in the background but never restarts during a break", async ({ page }) => {
  await open(page, "paused");
  await page.getByText("Update 0.1.2 bereit").click();
  await expect(page.getByText("Installieren und neu starten")).toBeDisabled();
  await expect(page.locator("body")).not.toHaveAttribute("data-installed");
});

test("downloads can be deferred and only a click installs an update", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("quoska:download-updates", "off"));
  await open(page, "idle");
  await page.getByText("Update 0.1.2 verfügbar").click();
  await expect(page.getByLabel("Automatisch herunterladen")).not.toBeChecked();
  await page.getByText("Update herunterladen").click();
  await expect(page.locator("body")).not.toHaveAttribute("data-installed");
  await page.getByText("Installieren und neu starten").click();
  await expect(page.locator("body")).toHaveAttribute("data-installed", "true");
});

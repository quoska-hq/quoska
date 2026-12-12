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
    const view = {
      origin: "https://example.test",
      offline: mode === "offline",
      autostart: true,
      windowsTray: ["automatic", "question", "offline"].includes(mode),
      autoClock: mode === "existing" ? null : true,
      autoStartedEntry: mode === "automatic" ? "entry" : null,
      status,
    };
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        transformCallback: () => 1,
        invoke: async (
          method: string,
          args: {
            download?: boolean;
            input?: { action: string };
            enabled?: boolean;
            autoClock?: boolean;
            autostart?: boolean;
          },
        ) => {
          if (method === "disconnect") return { origin: null, autostart: view.autostart };
          if (method === "connect") {
            view.autoClock = !!args.autoClock;
            view.autostart = !!args.autostart;
            document.body.dataset.autoClock = String(view.autoClock);
          }
          if (method === "set_auto_clock") view.autoClock = !!args.enabled;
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

test("launch and clock-in are independent on first connection and in settings", async ({ page }, info) => {
  await open(page, "connect");
  const launch = page.getByLabel("Beim Anmelden automatisch öffnen");
  const clock = page.getByLabel("Beim Verbinden und beim App-Start einstempeln");
  await expect(launch).toBeChecked();
  await expect(clock).toBeChecked();
  await page.screenshot({ path: info.outputPath("connect.png") });
  await clock.uncheck();
  await page.getByRole("button", { name: "Mit Quoska verbinden" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-auto-clock", "false");
  await page.getByRole("button", { name: "Einstellungen" }).click();
  const automatic = page.getByLabel("Beim App-Start automatisch einstempeln");
  await expect(automatic).not.toBeChecked();
  await expect(launch).toBeChecked();
  await launch.uncheck();
  await automatic.check();
  await expect(automatic).toBeChecked();
  await expect(launch).not.toBeChecked();
  await expect(page.locator("body")).not.toHaveAttribute("data-last", /clock-in/);
});

test("existing connections choose once before a future launch", async ({ page }) => {
  await open(page, "existing");
  await page.getByRole("button", { name: "Nein, danke" }).click();
  await expect(page.getByText("Beim App-Start automatisch einstempeln?")).toHaveCount(0);
  await page.getByRole("button", { name: "Einstellungen" }).click();
  await expect(page.getByLabel("Beim App-Start automatisch einstempeln")).not.toBeChecked();
});

test("the Windows tray tip appears once and stays accessible under settings", async ({ page }, info) => {
  await open(page, "automatic");
  const hint = page.getByText(/Pfeil neben der Uhr/);
  await expect(hint).toBeVisible();
  await expect(page.getByText(/Automatisch eingestempelt/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("automatic.png") });
  await page.getByLabel("Hinweis schließen").click();
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(/Automatisch eingestempelt/)).toBeVisible();
  await expect(hint).toHaveCount(0);
  await page.getByRole("button", { name: "Einstellungen" }).click();
  await expect(hint).toBeVisible();
  await page.screenshot({ path: info.outputPath("settings.png"), fullPage: true });
});

test("without a Windows tray the settings only show the general legend", async ({ page }) => {
  await open(page, "running");
  await expect(page.getByText(/Pfeil neben der Uhr/)).toHaveCount(0);
  await page.getByRole("button", { name: "Einstellungen" }).click();
  await expect(page.getByText("Status am Quoska-Symbol")).toBeVisible();
  await expect(page.getByText(/Pfeil neben der Uhr/)).toHaveCount(0);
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
  await expect(page.getByText(/Pfeil neben der Uhr/)).toHaveCount(0);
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
  await expect(page.getByText(/Pfeil neben der Uhr/)).toHaveCount(0);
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

async function loginNotice(page: Page, automatic: boolean) {
  await page.setViewportSize({ width: 368, height: 120 });
  await page.clock.install();
  await page.addInitScript((automatic) => {
    Object.assign(window, {
      __QUOSKA_LOGIN__: { automatic, since: "2026-07-07T06:00:00Z" },
      __TAURI_INTERNALS__: {
        invoke: async (method: string, args: { open?: boolean }) => {
          document.body.dataset.called = (document.body.dataset.called || "") + method + "-" + args.open;
        },
      },
    });
  }, automatic);
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByText(/Seit 08:00 Uhr/)).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollHeight)).toBe(120);
}

test("login confirmation has no second clock and quietly closes after eight seconds", async ({
  page,
}, info) => {
  await loginNotice(page, true);
  await expect(page.getByRole("status")).toHaveText("Automatisch eingestempelt");
  await page.screenshot({ path: info.outputPath("login.png") });
  await page.clock.fastForward(6000);
  await expect(page.locator("body")).not.toHaveAttribute("data-called");
  await page.clock.fastForward(2100);
  await expect(page.locator("body")).toHaveAttribute("data-called", "finish_login-false");
});

test("a running clock is described accurately and can be opened", async ({ page }) => {
  await loginNotice(page, false);
  await expect(page.getByRole("status")).toHaveText("Arbeitszeit läuft bereits");
  await page.getByRole("button", { name: /Stempeluhr öffnen/ }).click();
  await expect(page.locator("body")).toHaveAttribute("data-called", "finish_login-true");
});

test("closing the notice leaves tracking untouched", async ({ page }) => {
  await loginNotice(page, true);
  await page.getByLabel("Hinweis schließen").click();
  await expect(page.locator("body")).toHaveAttribute("data-called", "finish_login-false");
});

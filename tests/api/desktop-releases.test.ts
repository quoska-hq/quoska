import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as analytics from "@/services/desktopAnalyticsService";
import { GET as catalog } from "@/app/api/desktop/route";
import { GET as update } from "@/app/api/desktop/update/route";
import { GET as download } from "@/app/api/desktop/download/[file]/route";

const installer = "Quoska-1.2.3-windows-x86_64.exe";
const get = (file: string) =>
  download(new Request("https://example.test/"), { params: Promise.resolve({ file }) });
let root: string;
let folder: string;

describe("Desktop release selection", () => {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "quoska-test-"));
    folder = join(root, "1.2.3");
    await mkdir(folder);
    await writeFile(join(root, "current.txt"), "1.2.3\n");
    vi.stubEnv("QUOSKA_RELEASE_DIR", root);
    vi.stubEnv("QUOSKA_RELEASE_URL", "https://example.test");
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  });
  it("only lists the active installer with a matching version in the signature", async () => {
    const file = join(folder, installer);
    await writeFile(file, "sample");
    expect((await update()).status).toBe(204);
    await writeFile(file + ".sig", Buffer.from("version:1.2.2").toString("base64"));
    expect((await get(installer)).status).toBe(404);
    const signature = Buffer.from("trusted comment: timestamp:123\tversion:1.2.3\n").toString("base64");
    await writeFile(file + ".sig", signature);
    const release = await (await update()).json();
    expect(release.platforms).toEqual({
      "windows-x86_64": { signature, url: "https://example.test/api/desktop/download/" + installer },
    });
    const data = await (await catalog()).json();
    expect(data.downloads).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain(root);
    const result = await get(installer);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(result.headers.get("content-disposition")).toContain(installer);
    expect(await result.text()).toBe("sample");
    for (const name of [
      installer + ".sig",
      "current.txt",
      "../test.key",
      "Quoska-1.2.2-windows-x86_64.exe",
    ]) {
      expect((await get(name)).status).toBe(404);
    }
  });
  it("only counts complete transfers from recognized UI placements", async () => {
    const file = "Quoska-1.2.3-linux-x86_64.deb";
    const bytes = Buffer.alloc(1024 * 1024);
    await writeFile(join(folder, file), bytes);
    const count = vi.spyOn(analytics, "countDesktopEvent").mockImplementation(() => {});
    const request = (query: string, init?: RequestInit) =>
      download(new Request("https://example.test/" + query, init), { params: Promise.resolve({ file }) });
    for (const url of ["", "?source=other"]) await (await request(url)).arrayBuffer();
    await (await request("?source=setup", { method: "HEAD" })).body?.cancel();
    const aborted = new AbortController();
    const result = await request("?source=page", { signal: aborted.signal });
    const reader = result.body!.getReader();
    await reader.read();
    aborted.abort();
    await reader.cancel();
    expect(count).not.toHaveBeenCalled();
    const complete = await request("?source=page");
    expect((await complete.arrayBuffer()).byteLength).toBe(bytes.length);
    expect(count).toHaveBeenCalledTimes(1);
    expect(count).toHaveBeenCalledWith(expect.any(Headers), {
      source: "page",
      platform: "Linux",
      event: "sent",
    });
  });
  it("rejects links, insecure public origins and invalid version paths", async () => {
    const name = "Quoska-1.2.3-linux-x86_64.deb";
    if (process.platform !== "win32") {
      await symlink(join(root, "current.txt"), join(folder, name));
      expect((await get(name)).status).toBe(404);
    }
    vi.stubEnv("QUOSKA_RELEASE_URL", "http://example.test");
    expect(await (await catalog()).json()).toBeNull();
    vi.stubEnv("QUOSKA_RELEASE_URL", "http://127.0.0.1:3000");
    await writeFile(join(root, "current.txt"), "../other");
    expect(await (await catalog()).json()).toBeNull();
  });
});

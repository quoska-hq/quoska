import { formats as outputs } from "./formats.mjs";
// Build only. Switching the release served by the site is a separate step.
import { execFileSync } from "node:child_process";
import { existsSync, copyFileSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const { QUOSKA_RELEASE_DIR: root, QUOSKA_RELEASE_URL: origin, TAURI_SIGNING_PRIVATE_KEY: key } = process.env;
const detached = !key && Boolean(process.env.QUOSKA_SIGNING_PUBLIC_KEY);
if (!root || !origin || !(key || detached))
  throw Error("Set QUOSKA_RELEASE_DIR, QUOSKA_RELEASE_URL and a signing key");
const server = new URL(origin);
const local = server.protocol === "http:" && server.hostname === "127.0.0.1";
if (server.origin !== origin || (!local && server.protocol !== "https:"))
  throw Error("Expected an HTTPS origin or local 127.0.0.1");
const version = process.argv[2] ?? createRequire(import.meta.url)("../package.json").version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error("Expected major.minor.patch");
const target = process.argv[3];
const triple = target || execFileSync("rustc", ["-vV"], { encoding: "utf8" }).match(/^host: (.*)$/m)[1];
const arch = triple.split("-")[0];
const os = triple.includes("windows") ? "windows" : triple.includes("darwin") ? "darwin" : "linux";
const platform = os + "-" + arch;
const activeFile = join(root, "current.txt");
if (existsSync(activeFile) && readFileSync(activeFile, "utf8").trim() === version) {
  throw Error("The selected release cannot be overwritten. Increase the version first.");
}
const formats = outputs[platform];
if (!formats) throw Error("Unsupported platform " + platform);
const config = {
  version,
  bundle: {
    createUpdaterArtifacts: !detached,
    ...(os === "darwin" && !process.env.APPLE_SIGNING_IDENTITY && { macOS: { signingIdentity: "-" } }),
  },
  plugins: {
    updater: {
      pubkey: readFileSync(process.env.QUOSKA_SIGNING_PUBLIC_KEY || key + ".pub", "utf8").trim(),
      endpoints: [origin + "/api/desktop/update"],
      requireSignedVersion: true,
      ...(local && { dangerousInsecureTransportProtocol: true }),
    },
  },
};
const args = [
  "build",
  "--ci",
  ...(process.env.QUOSKA_VERBOSE ? ["--verbose"] : []),
  "--config",
  JSON.stringify(config),
  "--bundles",
  formats.map(([f]) => (f === "macos" ? "app" : f)).join(","),
];
if (target) args.push("--target", target);
execFileSync(process.execPath, ["node_modules/@tauri-apps/cli/tauri.js", ...args], {
  env: { ...process.env, VITE_QUOSKA_URL: origin },
  stdio: "inherit",
});
const dir = resolve(root, version);
mkdirSync(dir, { recursive: true });
const out = resolve(process.env.CARGO_TARGET_DIR || "src-tauri/target", target || "", "release/bundle");
if (detached && os === "darwin") {
  // Match Tauri's updater archive layout when signing on a separate machine.
  execFileSync("tar", ["-czf", "Quoska.app.tar.gz", "Quoska.app"], {
    cwd: join(out, "macos"),
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  });
}
for (const [format, extension] of formats) {
  const folder = join(out, format);
  const files = readdirSync(folder).filter(
    (file) => file.endsWith(extension) && (file.includes(version) || format === "macos"),
  );
  if (files.length !== 1) throw Error("Ambiguous output for " + format);
  const from = join(folder, files[0]);
  const dest = join(dir, "Quoska-" + version + "-" + platform + extension);
  if (!detached && format === formats[0][0]) {
    const signature = readFileSync(from + ".sig", "utf8");
    if (
      !Buffer.from(signature, "base64")
        .toString()
        .split(/\s/)
        .includes("version:" + version)
    )
      throw Error("Missing signed version");
    copyFileSync(from + ".sig", dest + ".sig");
  }
  copyFileSync(from, dest);
}
console.log(detached ? "Pending local update signatures in" : "Packages ready in", dir);

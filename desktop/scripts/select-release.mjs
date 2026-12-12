// Signing and selecting are separate local steps. Neither uploads any files.
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { formats } from "./formats.mjs";
import { verifyPackage } from "./verify.mjs";

const version = process.argv[2];
const sign = process.argv[3] === "--sign-only";
const { QUOSKA_RELEASE_DIR: root, QUOSKA_RELEASE_URL: origin, TAURI_SIGNING_PRIVATE_KEY: key } = process.env;
if (!root || !origin || !/^\d+\.\d+\.\d+$/.test(version))
  throw Error("Set QUOSKA_RELEASE_DIR and QUOSKA_RELEASE_URL and pass major.minor.patch");
const url = new URL(origin);
const local = url.protocol === "http:" && url.hostname === "127.0.0.1";
if (url.origin !== origin || (!local && url.protocol !== "https:")) throw Error("Invalid origin");
const publicKey = readFileSync(
  process.env.QUOSKA_SIGNING_PUBLIC_KEY || (key ? key + ".pub" : "release.pub"),
  "utf8",
).trim();
if (origin === "https://quoska.de" && publicKey !== readFileSync("release.pub", "utf8").trim())
  throw Error("Unexpected production update key");
const current = join(root, "current.txt");
const previous = existsSync(current) ? readFileSync(current, "utf8").trim() : "";
if (sign && (!key || previous === version)) throw Error("Signing requires a key and an inactive version");
const pathFor = (v, target, suffix) => join(root, v, "Quoska-" + v + "-" + target + suffix);
const pending = [];
for (const [platform, outputs] of Object.entries(formats)) {
  const has = (v) => outputs.some(([, extension]) => existsSync(pathFor(v, platform, extension)));
  if (local && !has(version) && !(previous && has(previous))) continue;
  for (const [, extension] of outputs) {
    const file = pathFor(version, platform, extension);
    const stat = lstatSync(file);
    if (!stat.isFile() || !stat.size) throw Error("Invalid package " + file);
    if (!local || extension === outputs[0][1]) pending.push(file);
  }
}
if (!pending.length) throw Error("No packages found");
for (const file of pending) {
  if (sign) {
    if (existsSync(file + ".sig") && !lstatSync(file + ".sig").isFile())
      throw Error("Invalid signature path");
    execFileSync(
      process.execPath,
      ["node_modules/@tauri-apps/cli/tauri.js", "signer", "sign", "--app-version", version, file],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          TAURI_SIGNING_PRIVATE_KEY: undefined,
          TAURI_SIGNING_PRIVATE_KEY_PATH: key,
        },
      },
    );
  }
  verifyPackage(file, version, publicKey);
}
if (!sign) {
  const staging = current + "." + process.pid;
  writeFileSync(staging, version + "\n", { flag: "wx" });
  renameSync(staging, current);
}
console.log(sign ? "Signed" : "Selected", version, "after verifying", pending.length, "signatures");

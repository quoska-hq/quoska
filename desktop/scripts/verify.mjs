import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";

// Tauri writes base64-wrapped Minisign signatures. Check both the file and
// the signed version in the trusted comment, using an independent public key.
export function verifyPackage(file, version, publicKey) {
  const decoded = (text) => Buffer.from(text, "base64").toString("utf8").trimEnd().split(/\r?\n/);
  const key = Buffer.from(decoded(publicKey)[1], "base64");
  const [, data, comment, global] = decoded(readFileSync(file + ".sig", "utf8"));
  const packet = Buffer.from(data, "base64");
  if (
    key.length !== 42 ||
    packet.length !== 74 ||
    packet.toString("ascii", 0, 2) !== "ED" ||
    !packet.subarray(2, 10).equals(key.subarray(2, 10)) ||
    !comment.startsWith("trusted comment: ") ||
    !comment.endsWith("\tversion:" + version)
  )
    throw Error("Unexpected update key or version for " + file);
  const signer = createPublicKey({
    key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), key.subarray(10)]),
    format: "der",
    type: "spki",
  });
  const signature = packet.subarray(10);
  const message = Buffer.concat([signature, Buffer.from(comment.slice("trusted comment: ".length))]);
  if (
    !verify(null, message, signer, Buffer.from(global, "base64")) ||
    !verify(null, createHash("blake2b512").update(readFileSync(file)).digest(), signer, signature)
  )
    throw Error("Invalid package signature for " + file);
}

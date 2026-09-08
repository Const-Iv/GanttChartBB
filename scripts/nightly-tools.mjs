import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";

export const toolManifest = JSON.parse(fs.readFileSync(new URL("./nightly-tools.json", import.meta.url), "utf8"));
export const sha256 = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

export function checkArchive(bytes, tool) {
  if (sha256(bytes) !== tool.sha256) throw new Error(`Pinned archive checksum mismatch: ${tool.name}`);
}

// Archives are cached; executables are always extracted into a new run directory.
export async function provisionTools(cache) {
  fs.mkdirSync(cache, { recursive: true });
  for (const tool of toolManifest.tools) {
    const archive = path.join(cache, `${tool.sha256}.tar.gz`);
    if (fs.existsSync(archive)) {
      checkArchive(fs.readFileSync(archive), tool);
      continue;
    }
    const response = await fetch(tool.url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`Download failed: ${tool.name} HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    checkArchive(bytes, tool);
    fs.writeFileSync(archive, bytes, { flag: "wx", mode: 0o600 });
  }
}

export function extractTools(cache, bin) {
  if (`${process.platform}-${process.arch}` !== toolManifest.platform) {
    throw new Error(`Pinned tools support ${toolManifest.platform} only`);
  }
  fs.mkdirSync(bin);
  for (const tool of toolManifest.tools) {
    const archive = path.join(cache, `${tool.sha256}.tar.gz`);
    if (!fs.existsSync(archive)) throw new Error(`Missing ${tool.name}; run qa:nightly:local -- --provision-tools in the approved task`);
    checkArchive(fs.readFileSync(archive), tool);
    const result = spawnSync("tar", ["-xzOf", archive, tool.member], { maxBuffer: 100 * 1024 * 1024 });
    if (result.status !== 0 || result.error) throw new Error(`Cannot extract ${tool.name}`);
    fs.writeFileSync(path.join(bin, tool.name), result.stdout, { flag: "wx", mode: 0o700 });
  }
}

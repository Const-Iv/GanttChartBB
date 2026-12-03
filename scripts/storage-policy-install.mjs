#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolveConfig } from "./deploy-agent.mjs";
import { buildRemoteShellCommand } from "./remote-shell.mjs";
import { redactSensitiveText } from "./release-bundle.mjs";

const checksum = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const LIBRARIES = ["release-agent.mjs", "release-bundle.mjs", "release-production-adapter.mjs", "remote-shell.mjs", "storage-policy.mjs"];
const REQUIRED = ["runner.py", "install.py", "release_retention.mjs", "policy.json", "bb-storage-check.service", "bb-storage-check.timer", "bb-storage-backup.service", "bb-storage-backup.timer", "bb-storage-versions.service", "bb-storage-cache.service", "bb-storage-events.service"];

export const buildStoragePackage = (repoRoot) => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "bb-storage-policy-"));
  const payload = path.join(temporary, "payload");
  fs.mkdirSync(path.join(payload, "lib"), { recursive: true });
  const source = path.join(repoRoot, "scripts", "storage-policy");
  const names = REQUIRED;
  for (const name of names) if (!fs.statSync(path.join(source, name)).isFile()) throw new Error(`Required policy file is missing: ${name}`);
  for (const name of names) fs.copyFileSync(path.join(source, name), path.join(payload, name));
  for (const name of LIBRARIES) fs.copyFileSync(path.join(repoRoot, "scripts", name), path.join(payload, "lib", name));
  const files = Object.fromEntries([...names, ...LIBRARIES.map((name) => `lib/${name}`)].sort().map((name) => [name, checksum(path.join(payload, name))]));
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8" });
  if (head.status !== 0) throw new Error("Cannot bind package to source repository");
  const manifest = { schemaVersion: "bb-storage-package/v1", sourceCommit: head.stdout.trim(), sourceTreeSha256: crypto.createHash("sha256").update(JSON.stringify(files)).digest("hex"), files };
  fs.writeFileSync(path.join(payload, "package-manifest.json"), JSON.stringify(manifest, null, 2));
  const archive = path.join(temporary, "policy.tar.gz");
  const packed = spawnSync("tar", ["-czf", archive, "-C", payload, "."], { encoding: "utf8", env: { ...process.env, COPYFILE_DISABLE: "1" } });
  if (packed.status !== 0) throw new Error("Cannot create policy artifact");
  return { archive, payload, sha256: checksum(archive), manifest };
};

export const installStoragePackage = ({ artifact, config }) => {
  const archiveData = fs.readFileSync(artifact.archive).toString("base64");
  const installer = fs.readFileSync(path.join(artifact.payload, "install.py")).toString("base64");
  const remoteCommand = `sudo -n python3 - <<'PY'\nimport base64,hashlib,os,subprocess\nfrom pathlib import Path\nroot=Path('/var/lib/bb-storage-policy-install')\nroot.mkdir(mode=0o700,exist_ok=True)\narchive=root/'${artifact.sha256}.tar.gz'\ncontent=base64.b64decode('${archiveData}')\nassert hashlib.sha256(content).hexdigest()=='${artifact.sha256}'\nif archive.exists():\n assert not archive.is_symlink() and hashlib.sha256(archive.read_bytes()).hexdigest()=='${artifact.sha256}'\nelse:\n fd=os.open(archive,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)\n with os.fdopen(fd,'wb') as f:f.write(content)\ncode=base64.b64decode('${installer}')\np=subprocess.run(['/usr/bin/python3','-',str(archive),'${artifact.sha256}'],input=code,check=False)\nraise SystemExit(p.returncode)\nPY`;
  const invocation = buildRemoteShellCommand({ ...config, remoteCommand });
  const result = spawnSync(invocation.command, ["-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-o", "StrictHostKeyChecking=yes", ...invocation.commandArgs], { input: invocation.input, encoding: "utf8", timeout: 300_000 });
  if (result.status !== 0 || result.error) throw new Error(redactSensitiveText(result.error?.message || result.stderr || "Server policy installation failed"));
  return result.stdout;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const artifact = buildStoragePackage(process.cwd());
    console.log(JSON.stringify({ archive: artifact.archive, sha256: artifact.sha256, sourceTreeSha256: artifact.manifest.sourceTreeSha256 }));
    if (process.argv.includes("--install")) console.log(installStoragePackage({ artifact, config: resolveConfig(process.env) }));
  } catch (error) {
    console.error(redactSensitiveText(error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  }
}

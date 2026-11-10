import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { buildRetentionPlan, redactSensitiveText, sha256Value } from "./lib/release-bundle.mjs";
import { applyRetentionPlan } from "./lib/release-agent.mjs";
import { createProductionReleaseAdapter } from "./lib/release-production-adapter.mjs";
import { buildRemoteShellInput } from "./lib/remote-shell.mjs";
import { applyAutomaticRetention } from "./lib/storage-policy.mjs";

const config = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const gantt = config.profiles.find((entry) => entry.name === "gantt");
const stateFile = path.join(config.state_root, "gantt-release-retention.json");
const currentPath = "/srv/gant/frontend";
const rollbackRoot = "/srv/gant/rollback";

const runRemote = ({ remoteCommand, allowFailure = false }) => {
  const result = spawnSync("runuser", ["-u", gantt.lock_owner, "--", "bash", "-s", "--"], {
    input: buildRemoteShellInput(remoteCommand), encoding: "utf8", timeout: 900_000,
  });
  if (result.error || (!allowFailure && result.status !== 0)) {
    throw new Error(redactSensitiveText(result.error?.message || result.stderr || "Native retention command failed"));
  }
  return { status: result.status, stdout: result.stdout || "", stderr: result.stderr || "" };
};

const frontendPath = fs.realpathSync(currentPath);
if (!frontendPath.startsWith("/srv/gant/releases/frontend/")) throw new Error("Active frontend escaped its managed root");
const currentReleaseId = path.basename(frontendPath);
const releaseRoot = path.join(rollbackRoot, "releases");
const inventory = fs.readdirSync(releaseRoot).sort().map((name) => {
  const root = path.join(releaseRoot, name);
  if (fs.lstatSync(root).isSymbolicLink()) throw new Error("Symlink in release inventory");
  return { name, metadata: ["manifest.json", "state.json", "preparing.json"].filter((file) => fs.existsSync(path.join(root, file))).map((file) => ({ file, sha256: sha256Value(fs.readFileSync(path.join(root, file), "utf8")) })) };
});
const backendImageId = runRemote({ remoteCommand: "sudo docker inspect --format '{{.Image}}' gantt-bb-backend" }).stdout.trim();
const currentManifest = JSON.parse(fs.readFileSync(path.join(releaseRoot, currentReleaseId, "manifest.json"), "utf8"));
if (backendImageId !== currentManifest.target.backendImageId) throw new Error("Current frontend/backend release drifted");
for (const id of [currentReleaseId, currentManifest.previous.releaseId]) {
  const manifestPath = path.join(releaseRoot, id, "manifest.json");
  if (!fs.existsSync(manifestPath) && id !== currentReleaseId) continue;
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const image = manifest.previous.backendImageId;
  if (!/^sha256:[0-9a-f]{64}$/.test(image)) throw new Error("Previous image identity is invalid");
  if (runRemote({ remoteCommand: `sudo docker image inspect --format '{{.Id}}' '${image}'` }).stdout.trim() !== image) throw new Error("A protected rollback image is unavailable");
}
const inventoryDigest = sha256Value({ currentReleaseId, frontendPath, backendImageId, inventory });

try {
  if (fs.existsSync(stateFile) && fs.lstatSync(stateFile).isSymbolicLink()) throw new Error("Symlink in retention state");
  const runtimeConfig = { backendRoot: "/srv/gant/backend", backendSubdir: "backend", backendComposeFile: "docker-compose.prod.yml", frontendRoot: currentPath, frontendReleasesRoot: "/srv/gant/releases/frontend", rollbackRoot };
  const adapter = createProductionReleaseAdapter({ runtime: { runRemote }, config: runtimeConfig });
  const bundles = adapter.listRetentionBundles();
  const current = bundles.find((bundle) => bundle.releaseId === currentReleaseId);
  if (!current?.manifest) throw new Error("Current release manifest is unavailable");
  const previousReleaseId = current.manifest.previous.releaseId;
  const rebuildPlan = (entries, context = { currentReleaseId, previousReleaseId }) => buildRetentionPlan({ bundles: entries, now: new Date(), currentReleaseId: context.currentReleaseId, previousReleaseId: context.previousReleaseId });
  const plan = rebuildPlan(bundles);
  const result = applyAutomaticRetention({ plan, apply: () => applyRetentionPlan({ adapter, plan, confirm: `prune:${plan.planSha256}`, rebuildPlan }) });
  // Recompute on the next run after a deletion; never cache a pre-delete inventory.
  const temporary = `${stateFile}.next-${process.pid}`;
  fs.writeFileSync(temporary, JSON.stringify({ inventoryDigest: plan.deleteSet.length ? null : inventoryDigest, completedAt: new Date().toISOString(), result }), { flag: "wx", mode: 0o600 });
  fs.renameSync(temporary, stateFile);
  console.log(JSON.stringify({ event: "RELEASE_RETENTION_OK", ...result }));
} catch (error) {
  console.error(JSON.stringify({ event: "RELEASE_RETENTION_FAILED", reason: redactSensitiveText(error instanceof Error ? error.message : String(error)) }));
  process.exitCode = 1;
}

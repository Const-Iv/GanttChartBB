import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildRemoteShellCommand } from "./remote-shell.mjs";
import { createRuntime as createDeployRuntime } from "./deploy-agent.mjs";
import { createRuntime as createDbRuntime } from "./db-prod-agent.mjs";

const config = { sshKey: "test-key", sshUser: "test-user", sshHost: "test-host" };
const quote = (value: string) => `'${value.replace(/'/g, `'"'"'`)}'`;
const tempDirs: string[] = [];
const makeTempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-remote-shell-"));
  tempDirs.push(dir);
  return dir;
};
const runBash = (remoteCommand: string) => {
  const { input } = buildRemoteShellCommand({ ...config, remoteCommand });
  return spawnSync("bash", ["-s", "--"], { input, encoding: "utf8", timeout: 10_000 });
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("remote shell transport", () => {
  it("keeps a large Unicode manifest byte-identical and outside SSH arguments", () => {
    const outputPath = path.join(makeTempDir(), "manifest.json");
    const manifest = `${JSON.stringify({
      files: Array.from({ length: 20_000 }, (_, index) => ({
        path: `каталог/${index}/'quoted'-$literal-\`literal\`-😀.js`,
        content: "first line\nsecond line\n",
      })),
    }, null, 2)}\n`;
    expect(Buffer.byteLength(manifest)).toBeGreaterThan(1_000_000);
    const remoteCommand = `cat > ${quote(outputPath)} <<'GANTT_MANIFEST_EOF'\n${manifest}GANTT_MANIFEST_EOF`;
    const invocation = buildRemoteShellCommand({ ...config, remoteCommand });
    expect(invocation.command).toBe("ssh");
    expect(invocation.commandArgs).toEqual(["-i", "test-key", "test-user@test-host", "bash -s --"]);
    expect(invocation.commandArgs.join(" ")).not.toContain("GANTT_MANIFEST_EOF");
    const result = runBash(remoteCommand);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(fs.readFileSync(outputPath)).toEqual(Buffer.from(manifest));
  });

  it("gives stdin-consuming children EOF without swallowing subsequent commands", () => {
    const result = runBash("cat\n# A child must not read the following commands.\nprintf 'still here\\n' | tr 'a-z' 'A-Z'\nprintf '%s\\n' 'quotes: \" $literal `literal`' # trailing comment");
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('STILL HERE\nquotes: " $literal `literal`\n');
    expect(result.stderr).toBe("");
  });

  it("preserves explicit failure output and status", () => {
    const result = runBash("printf 'out\\n'; printf 'err\\n' >&2; exit 23");
    expect(result.status).toBe(23);
    expect(result.stdout).toBe("out\n");
    expect(result.stderr).toBe("err\n");
  });

  it("does not introduce fail-fast or pipefail semantics", () => {
    const result = runBash("false\nfalse | true\nprintf 'continued\\n' # final comment");
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("continued\n");
  });
});

describe.each([
  { name: "deploy", createRuntime: createDeployRuntime },
  { name: "production DB", createRuntime: createDbRuntime },
])("$name runtime transport", ({ createRuntime }) => {
  const setup = (dryRun = false) => {
    const dir = makeTempDir();
    const argvPath = path.join(dir, "ssh-argv");
    fs.writeFileSync(path.join(dir, "ssh"), `#!/bin/bash\nprintf '%s\\n' "$@" > ${quote(argvPath)}\nexec /bin/bash -s --\n`, { mode: 0o700 });
    vi.stubEnv("PATH", `${dir}${path.delimiter}${process.env.PATH}`);
    const logs: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line: string) => logs.push(line));
    const runtime = createRuntime({ args: { dryRun }, repoRoot: dir, config, logger: (line: string) => logs.push(line) });
    return { runtime, dir, argvPath, logs };
  };

  it("streams through the real spawn boundary and leaves local stdin ignored", () => {
    const { runtime, argvPath, logs } = setup();
    const result = runtime.runRemote({ remoteCommand: "# payload-marker\ncat\nprintf 'remote\\n'\nprintf 'diagnostic\\n' >&2", mutating: true });
    expect(result).toEqual({ status: 0, stdout: "remote\n", stderr: "diagnostic\n" });
    expect(fs.readFileSync(argvPath, "utf8")).toBe("-i\ntest-key\ntest-user@test-host\nbash -s --\n");
    expect(logs.join("\n")).not.toContain("payload-marker");
    expect(runtime.runLocal({ command: "bash", commandArgs: ["-c", "cat; printf 'local\\n'"] }).stdout).toBe("local\n");
  });

  it("skips dry-run execution and still honors explicit executeInDryRun reads", () => {
    const { runtime, dir, argvPath, logs } = setup(true);
    const outputPath = path.join(dir, "must-not-exist");
    expect(runtime.runRemote({ remoteCommand: `touch ${quote(outputPath)} # payload-marker`, mutating: true })).toEqual({ status: 0, stdout: "", stderr: "" });
    expect(fs.existsSync(argvPath)).toBe(false);
    expect(fs.existsSync(outputPath)).toBe(false);
    expect(logs.join("\n")).toContain("[DRY-RUN]");
    expect(logs.join("\n")).not.toContain("payload-marker");
    expect(runtime.runRemote({ remoteCommand: "printf 'read\\n'", executeInDryRun: true }).stdout).toBe("read\n");
  });

  it("preserves failures while keeping script payload and secrets out of errors", () => {
    const { runtime } = setup();
    let message = "";
    try {
      runtime.runRemote({ remoteCommand: "# payload-marker\nprintf 'token=private-value\\n' >&2; exit 23" });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("23");
    expect(message).toContain("token=");
    expect(message).not.toContain("private-value");
    expect(message).not.toContain("payload-marker");
  });
});

it("preserves deploy allowFailure status and both output streams", () => {
  const dir = makeTempDir();
  fs.writeFileSync(path.join(dir, "ssh"), "#!/bin/bash\nexec /bin/bash -s --\n", { mode: 0o700 });
  vi.stubEnv("PATH", `${dir}${path.delimiter}${process.env.PATH}`);
  const runtime = createDeployRuntime({ args: { dryRun: false }, repoRoot: dir, config, logger: () => {} });
  expect(runtime.runRemote({ remoteCommand: "printf 'out\\n'; printf 'err\\n' >&2; exit 23", allowFailure: true })).toEqual({ status: 23, stdout: "out\n", stderr: "err\n" });
});

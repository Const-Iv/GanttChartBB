import { describe, expect, it } from "vitest";
import {
  assertArtifactOnlyRemoteCommand,
  buildBackupFilePath,
  buildCompactionPaths,
  buildRemoteDbCliCommand,
  parseArgs,
  resolveBackendImageRef,
  resolveMaintenanceImageRef,
  runCompact,
  runMigrate,
  runRestore,
  tryParseJsonLine,
  withProductionLock,
} from "./db-prod-agent.mjs";

describe("db-prod-agent helpers", () => {
  it("parses subcommand arguments", () => {
    const parsed = parseArgs([
      "migrate",
      "--label",
      "release-2.0",
      "--image",
      `ghcr.io/const-iv/ganttchartbb-backend:${"a".repeat(40)}`,
      "--dry-run",
      "--release-id",
      `20260818T120000Z-${"a".repeat(12)}`,
    ]);
    expect(parsed.command).toBe("migrate");
    expect(parsed.label).toBe("release-2.0");
    expect(parsed.dryRun).toBe(true);
    expect(parsed.image).toBe(`ghcr.io/const-iv/ganttchartbb-backend:${"a".repeat(40)}`);
    expect(parsed.releaseId).toBe(`20260818T120000Z-${"a".repeat(12)}`);
  });

  it("builds backup path with normalized label", () => {
    const path = buildBackupFilePath("release 2.0 / hotfix");
    expect(path.startsWith("/data/backups/release-2.0-hotfix-")).toBe(true);
    expect(path.endsWith(".sqlite")).toBe(true);
  });

  it("parses trailing json line from mixed output", () => {
    const parsed = tryParseJsonLine("log line\n{\"ok\":true,\"pendingCount\":0}\n");
    expect(parsed).toEqual({
      ok: true,
      pendingCount: 0,
    });
  });

  it("builds DB CLI command from an immutable image without production build or git pull", () => {
    const command = buildRemoteDbCliCommand({
      imageRef: `ghcr.io/const-iv/ganttchartbb-backend:${"b".repeat(40)}`,
      dataVolume: "gantt-bb_gantt-bb-backend-data",
      command: "status",
    });

    expect(command).toContain("docker run --rm --user 0:0 --entrypoint node");
    expect(command).toContain("'gantt-bb_gantt-bb-backend-data:/data:rw'");
    expect(command).toContain(`'ghcr.io/const-iv/ganttchartbb-backend:${"b".repeat(40)}'`);
    expect(command).toContain("src/db-cli.js status --json");
    expect(command).not.toMatch(/git pull|docker build|docker compose build|--build/);
  });

  it("uses synchronized main tooling without changing the active backend image", () => {
    const head = "a".repeat(40);
    const calls: string[] = [];
    const runtime = {
      args: { image: null },
      config: { backendImageRepository: "ghcr.io/const-iv/ganttchartbb-backend" },
      runLocal: ({ commandArgs }: { commandArgs: string[] }) => {
        calls.push(commandArgs.join(" "));
        if (commandArgs[0] === "status") return { stdout: "\n" };
        return { stdout: `${head}\n` };
      },
      runRemote: () => ({
        stdout: `ghcr.io/const-iv/ganttchartbb-backend:${"b".repeat(40)}\n`,
      }),
    };

    expect(resolveMaintenanceImageRef({ runtime })).toBe(
      `ghcr.io/const-iv/ganttchartbb-backend:${head}`,
    );
    expect(resolveBackendImageRef({ runtime })).toBe(
      `ghcr.io/const-iv/ganttchartbb-backend:${"b".repeat(40)}`,
    );
    expect(calls).toEqual([
      "status --porcelain --untracked-files=all",
      "rev-parse HEAD",
      "rev-parse origin/main",
    ]);
  });

  it("rejects dirty or unsynchronized maintenance tooling", () => {
    const runtime = {
      args: { image: null },
      config: { backendImageRepository: "ghcr.io/const-iv/ganttchartbb-backend" },
      runLocal: () => ({ stdout: " M scripts/db-prod-agent.mjs\n" }),
    };

    expect(() => resolveMaintenanceImageRef({ runtime })).toThrow(/clean local main/i);
  });

  it("fails closed when a remote production command contains a build operation", () => {
    expect(() => assertArtifactOnlyRemoteCommand("sudo docker compose run --rm --build service")).toThrow(
      /production build is forbidden/i,
    );
    expect(() => assertArtifactOnlyRemoteCommand("sudo docker build backend")).toThrow(
      /production build is forbidden/i,
    );
    expect(() => assertArtifactOnlyRemoteCommand("sudo docker compose build service")).toThrow(
      /production build is forbidden/i,
    );
  });

  it("builds separate candidate, rollback and backup paths", () => {
    const paths = buildCompactionPaths("saved state cleanup", new Date("2026-08-11T13:00:00.000Z"));
    expect(paths.backupPath).toBe("/data/backups/saved-state-cleanup-2026-08-11T13-00-00-000Z.sqlite");
    expect(paths.candidatePath).toBe("/data/maintenance/gantt-bb-compact-saved-state-cleanup-2026-08-11T13-00-00-000Z.sqlite");
    expect(paths.rollbackPath).toBe("/data/rollback/gantt-bb-before-compact-saved-state-cleanup-2026-08-11T13-00-00-000Z.sqlite");
  });

  it("runs backup, offline compact, verified swap and no-build restart in order", () => {
    const calls: string[] = [];
    const events: Array<{ eventName: string; fields: Record<string, unknown> }> = [];
    const imageRef = `ghcr.io/const-iv/ganttchartbb-backend:${"c".repeat(40)}`;
    const runtime = {
      args: { image: imageRef, dryRun: false },
      dataVolume: "gantt-bb_gantt-bb-backend-data",
      composeProject: "gantt-bb",
      repoRoot: "/repo",
      config: {
        backendRoot: "/srv/gant/backend",
        backendSubdir: "backend",
        backendComposeFile: "docker-compose.prod.yml",
        backendHealthUrl: "http://127.0.0.1:4000/api/health",
      },
      runRemote: ({ remoteCommand }: { remoteCommand: string }) => {
        calls.push(remoteCommand);
        if (remoteCommand.includes("space-status")) {
          return { status: 0, stdout: '{"command":"space-status","fileSizeBytes":1000,"reclaimableBytes":800}\n', stderr: "" };
        }
        if (remoteCommand.includes("backup")) {
          return { status: 0, stdout: '{"command":"backup","outPath":"/data/backups/test.sqlite"}\n', stderr: "" };
        }
        if (remoteCommand.includes("compact-into")) {
          return { status: 0, stdout: '{"command":"compact-into","integrity":"ok"}\n', stderr: "" };
        }
        if (remoteCommand.includes("swap-compacted")) {
          return { status: 0, stdout: '{"command":"swap-compacted","integrity":"ok"}\n', stderr: "" };
        }
        if (remoteCommand.includes("integrity-check")) {
          return { status: 0, stdout: '{"command":"integrity-check","status":"ok"}\n', stderr: "" };
        }
        return { status: 0, stdout: "", stderr: "" };
      },
    };

    runCompact({
      runtime,
      label: "test",
      confirm: "compact:test",
      now: new Date("2026-08-11T13:00:00.000Z"),
      appendEvent: (event: { eventName: string; fields: Record<string, unknown> }) => events.push(event),
      logger: () => {},
    });

    const history = calls.join("\n");
    expect(calls.findIndex((entry) => entry.includes("db-cli.js backup"))).toBeLessThan(
      calls.findIndex((entry) => entry.includes(" stop gantt-bb-backend")),
    );
    expect(calls.findIndex((entry) => entry.includes("compact-into"))).toBeLessThan(
      calls.findIndex((entry) => entry.includes("swap-compacted")),
    );
    expect(history).toContain("up -d --no-build gantt-bb-backend");
    expect(history).toContain("curl -fsS --retry 20 --retry-all-errors --retry-delay 1 --max-time 5");
    expect(history).not.toMatch(/git pull|docker build|docker compose build|--build(?!\s+gantt)/);
    expect(events.at(-1)?.eventName).toBe("DB_PROD_COMPACT");
  });

  it("requires an exact destructive confirmation before compacting", () => {
    expect(() =>
      runCompact({
        runtime: {} as never,
        label: "release",
        confirm: "yes",
        appendEvent: () => {},
        logger: () => {},
      }),
    ).toThrow(/--confirm compact:release/);
  });

  it("serializes a mutating DB operation with the exact shared lock", () => {
    const events: string[] = [];
    const result = withProductionLock({
      releaseAdapter: {
        acquireLock: () => {
          events.push("lock:acquire");
          return { operationId: "db-backup" };
        },
        releaseLock: () => events.push("lock:release"),
      },
      operation: "backup",
      now: new Date("2026-08-18T12:00:00.000Z"),
      execute: () => {
        events.push("db:mutation");
        return "done";
      },
    });
    expect(result).toBe("done");
    expect(events).toEqual(["lock:acquire", "db:mutation", "lock:release"]);
  });

  it("runs release-bound migration offline and never uses direct DB restore", () => {
    const calls: string[] = [];
    const transitions: Array<{ from: string; to: string }> = [];
    let statusCalls = 0;
    const releaseId = `20260818T120000Z-${"a".repeat(12)}`;
    const imageRef = `ghcr.io/const-iv/ganttchartbb-backend:${"a".repeat(40)}`;
    const runtime = {
      args: { image: imageRef, dryRun: false },
      repoRoot: "/repo",
      dataVolume: "gantt-bb_gantt-bb-backend-data",
      composeProject: "gantt-bb",
      config: {
        backendRoot: "/srv/gant/backend",
        backendSubdir: "backend",
        backendComposeFile: "docker-compose.prod.yml",
        backendHealthUrl: "http://127.0.0.1:4000/api/health",
      },
      runRemote: ({ remoteCommand }: { remoteCommand: string }) => {
        calls.push(remoteCommand);
        if (remoteCommand.includes("src/db-cli.js status")) {
          statusCalls += 1;
          return {
            stdout: statusCalls === 1
              ? '{"pendingCount":1,"pending":["m1"]}\n'
              : '{"pendingCount":0,"pending":[]}\n',
          };
        }
        if (remoteCommand.includes("src/db-cli.js backup")) return { stdout: '{"outPath":"/data/backups/migrate.sqlite"}\n' };
        if (remoteCommand.includes("src/db-cli.js integrity-check")) return { stdout: '{"status":"ok"}\n' };
        return { stdout: "" };
      },
    };
    const releaseAdapter = {
      getManifest: () => ({
        target: { backendImageRef: imageRef },
        database: { pendingBefore: ["m1"] },
      }),
      getState: () => "migration_required",
      transitionState: ({ expectedFrom, to }: { expectedFrom: string; to: string }) => {
        transitions.push({ from: expectedFrom, to });
      },
    };

    runMigrate({
      runtime,
      label: "release",
      releaseId,
      releaseAdapter,
      appendEvent: () => {},
      logger: () => {},
      errorLogger: () => {},
    });

    const history = calls.join("\n");
    expect(calls.findIndex((entry) => entry.includes(" stop gantt-bb-backend"))).toBeLessThan(
      calls.findIndex((entry) => entry.includes("src/db-cli.js migrate")),
    );
    expect(history).not.toContain("src/db-cli.js restore");
    expect(history).toContain("up -d --no-build gantt-bb-backend");
    expect(transitions).toEqual([{ from: "migration_required", to: "migration_ready" }]);
  });

  it("stops backend again and proves no writer when post-migration health fails", () => {
    const calls: string[] = [];
    const transitions: Array<{ from: string; to: string }> = [];
    let statusCalls = 0;
    const releaseId = `20260818T120000Z-${"a".repeat(12)}`;
    const imageRef = `ghcr.io/const-iv/ganttchartbb-backend:${"a".repeat(40)}`;
    const runtime = {
      args: { image: imageRef, dryRun: false },
      repoRoot: "/repo",
      dataVolume: "gantt-bb_gantt-bb-backend-data",
      composeProject: "gantt-bb",
      config: {
        backendRoot: "/srv/gant/backend",
        backendSubdir: "backend",
        backendComposeFile: "docker-compose.prod.yml",
        backendHealthUrl: "http://127.0.0.1:4000/api/health",
      },
      runRemote: ({ remoteCommand }: { remoteCommand: string }) => {
        calls.push(remoteCommand);
        if (remoteCommand.includes("src/db-cli.js status")) {
          statusCalls += 1;
          return {
            stdout: statusCalls === 1
              ? '{"pendingCount":1,"pending":["m1"]}\n'
              : '{"pendingCount":0,"pending":[]}\n',
          };
        }
        if (remoteCommand.includes("src/db-cli.js backup")) return { stdout: '{"outPath":"/data/backups/migrate.sqlite"}\n' };
        if (remoteCommand.includes("src/db-cli.js integrity-check")) return { stdout: '{"status":"ok"}\n' };
        if (remoteCommand.includes("curl -fsS")) throw new Error("health unavailable");
        return { stdout: "" };
      },
    };
    const releaseAdapter = {
      getManifest: () => ({
        target: { backendImageRef: imageRef },
        database: { pendingBefore: ["m1"] },
      }),
      getState: () => "migration_required",
      transitionState: ({ expectedFrom, to }: { expectedFrom: string; to: string }) => {
        transitions.push({ from: expectedFrom, to });
      },
    };

    expect(() =>
      runMigrate({
        runtime,
        label: "release",
        releaseId,
        releaseAdapter,
        appendEvent: () => {},
        logger: () => {},
        errorLogger: () => {},
      }),
    ).toThrow(/health unavailable/i);

    expect(calls.filter((entry) => entry.includes(" stop gantt-bb-backend"))).toHaveLength(2);
    expect(calls.at(-1)).toContain("docker ps --filter volume=");
    expect(transitions.at(-1)).toEqual({ from: "migration_required", to: "changed_unverified" });
  });

  it("blocks direct production DB restore in favor of confirmed full release rollback", () => {
    expect(() => runRestore({ runtime: {}, backupPath: "/data/backups/legacy.sqlite" })).toThrow(
      /deploy:rollback.*full/i,
    );
  });

  it("restores the exact pre-swap rollback file when post-swap verification fails", () => {
    const calls: string[] = [];
    const imageRef = `ghcr.io/const-iv/ganttchartbb-backend:${"d".repeat(40)}`;
    const runtime = {
      args: { image: imageRef, dryRun: false },
      dataVolume: "gantt-bb_gantt-bb-backend-data",
      composeProject: "gantt-bb",
      repoRoot: "/repo",
      config: {
        backendRoot: "/srv/gant/backend",
        backendSubdir: "backend",
        backendComposeFile: "docker-compose.prod.yml",
        backendHealthUrl: "http://127.0.0.1:4000/api/health",
      },
      runRemote: ({ remoteCommand }: { remoteCommand: string }) => {
        calls.push(remoteCommand);
        if (remoteCommand.includes("space-status")) return { stdout: '{"fileSizeBytes":1000}\n' };
        if (remoteCommand.includes("backup")) return { stdout: '{"outPath":"/data/backups/early.sqlite"}\n' };
        if (remoteCommand.includes("compact-into")) return { stdout: '{"integrity":"ok"}\n' };
        if (remoteCommand.includes("swap-compacted")) return { stdout: '{"integrity":"ok"}\n' };
        if (remoteCommand.includes("integrity-check")) return { stdout: '{"status":"failed"}\n' };
        if (remoteCommand.includes("restore")) return { stdout: '{"command":"restore"}\n' };
        return { stdout: "" };
      },
    };

    expect(() =>
      runCompact({
        runtime,
        label: "rollback",
        confirm: "compact:rollback",
        now: new Date("2026-08-11T13:00:00.000Z"),
        appendEvent: () => {},
        logger: () => {},
      }),
    ).toThrow(/Post-swap integrity/);

    const restoreCommand = calls.find((entry) => entry.includes("db-cli.js restore"));
    expect(restoreCommand).toContain("/data/rollback/gantt-bb-before-compact-rollback-");
    expect(restoreCommand).not.toContain("/data/backups/early.sqlite");
    expect(calls.filter((entry) => entry.includes("curl -fsS --retry 20")).length).toBe(2);
  });
});

import { describe, expect, it } from "vitest";
import {
  assertArtifactOnlyRemoteCommand,
  buildBackupFilePath,
  buildCompactionPaths,
  buildRemoteDbCliCommand,
  parseArgs,
  runCompact,
  tryParseJsonLine,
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
    ]);
    expect(parsed.command).toBe("migrate");
    expect(parsed.label).toBe("release-2.0");
    expect(parsed.dryRun).toBe(true);
    expect(parsed.image).toBe(`ghcr.io/const-iv/ganttchartbb-backend:${"a".repeat(40)}`);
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
      backendServicePath: "/srv/gant/backend/backend",
      composeFile: "docker-compose.prod.yml",
      imageRef: `ghcr.io/const-iv/ganttchartbb-backend:${"b".repeat(40)}`,
      command: "status",
    });

    expect(command).toContain("docker compose -f 'docker-compose.prod.yml' run --rm -T");
    expect(command).toContain(`GANTT_BB_BACKEND_IMAGE='ghcr.io/const-iv/ganttchartbb-backend:${"b".repeat(40)}'`);
    expect(command).toContain("node src/db-cli.js status --json");
    expect(command).not.toMatch(/git pull|docker build|docker compose build|--build/);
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

  it("restores the exact pre-swap rollback file when post-swap verification fails", () => {
    const calls: string[] = [];
    const imageRef = `ghcr.io/const-iv/ganttchartbb-backend:${"d".repeat(40)}`;
    const runtime = {
      args: { image: imageRef, dryRun: false },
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

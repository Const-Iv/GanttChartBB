import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildLocalDeployConfirmation,
  parseLocalDeployConfirmation,
  selectMatchingManifest,
} from "./local-backend-artifact.mjs";

describe("gantt local deploy artifact helper", () => {
  it("builds and parses an exact confirmation token", () => {
    const gitSha = "a".repeat(40);
    const archiveSha256 = "b".repeat(64);
    const token = buildLocalDeployConfirmation(gitSha, archiveSha256);

    expect(token).toBe(`deploy-local:${gitSha}:${archiveSha256}`);
    expect(parseLocalDeployConfirmation(token)).toEqual({ gitSha, archiveSha256 });
  });

  it("rejects abbreviated or malformed confirmation", () => {
    expect(() => parseLocalDeployConfirmation("deploy-local:abc:123")).toThrow(/exact confirmation/i);
    expect(() => buildLocalDeployConfirmation("abc", "b".repeat(64))).toThrow(/40-character/i);
  });

  it("selects only the newest manifest bound to both SHA and digest", () => {
    const gitSha = "a".repeat(40);
    const archiveSha256 = "b".repeat(64);
    const selected = selectMatchingManifest([
      {
        manifestPath: "/tmp/old/manifest.json",
        manifest: { gitSha, archiveSha256, preparedAt: "2026-08-24T08:00:00.000Z" },
      },
      {
        manifestPath: "/tmp/wrong/manifest.json",
        manifest: { gitSha, archiveSha256: "c".repeat(64), preparedAt: "2026-08-24T10:00:00.000Z" },
      },
      {
        manifestPath: "/tmp/new/manifest.json",
        manifest: { gitSha, archiveSha256, preparedAt: "2026-08-24T09:00:00.000Z" },
      },
    ], { gitSha, archiveSha256 });

    expect(selected?.manifestPath).toBe("/tmp/new/manifest.json");
  });
});

describe("gantt local deploy skill contract", () => {
  const skill = readFileSync(new URL("../SKILL.md", import.meta.url), "utf8");
  const agents = readFileSync(new URL("../../../../AGENTS.md", import.meta.url), "utf8");
  const deployDoc = readFileSync(new URL("../../../../DEPLOY.md", import.meta.url), "utf8");
  const codeRules = readFileSync(new URL("../../../../.memory-bank/code-rules.md", import.meta.url), "utf8");
  const evalSpec = readFileSync(
    new URL("../../../../.memory-bank/eval-specs/gantt-local-deploy-skill.md", import.meta.url),
    "utf8",
  );

  it("routes ordinary deploy requests to local build without another build-source approval", () => {
    expect(skill).toMatch(/Любой запрос на деплой[\s\S]*«сделай деплой» без слова «локально»/i);
    for (const source of [agents, codeRules]) {
      expect(source).toMatch(/deploy request[\s\S]*\$gantt-local-deploy[\s\S]*by default/i);
      expect(source).toMatch(/do not query GitHub Actions\/Artifacts or ask the owner to choose local build/i);
      expect(source).not.toMatch(/ordinary mode (uses|resolves)/i);
    }
    expect(evalSpec).toContain("12. `сделай деплой`");
    expect(skill).toContain("Простое упоминание деплоя или вопрос о нём не разрешает rollout");
  });

  it("treats a deploy request as one-run rollout authorization without owner token echo", () => {
    expect(skill).toMatch(/разовым разрешением[\s\S]*local build -> verify -> sealed prepare -> rollout -> authoritative read-back/i);
    expect(skill).toMatch(/Не проси владельца копировать или повторно присылать `deploy-local:/i);
    expect(agents).toMatch(/does not ask the owner to echo it/i);
    expect(deployDoc).toMatch(/без owner echo/i);
    expect(deployDoc).not.toMatch(/После owner confirmation/i);
    expect(evalSpec).toMatch(/0 owner token-echo pauses/i);
    expect(skill).not.toMatch(/Перед первой записью на сервер покажи владельцу точный токен/i);
  });

  it("keeps pending migrations and drift outside automatic authorization", () => {
    expect(skill).toMatch(/Останавливайся для ответа владельца только перед pending production migration либо при ошибке\/drift/i);
    expect(skill).toMatch(/разрешение не включает migration, rollback, retention, cleanup/i);
    expect(evalSpec).toMatch(/Pending migrations останавливают flow[\s\S]*отдельным решением владельца/i);
  });
});

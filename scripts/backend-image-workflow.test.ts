import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const readRepoFile = (relativePath: string) =>
  readFileSync(path.resolve(process.cwd(), relativePath), "utf8");

describe("backend immutable image delivery", () => {
  it("publishes a linux/amd64 image keyed by the full commit SHA", () => {
    const workflow = readRepoFile(".github/workflows/backend-image.yml");

    expect(workflow).toContain("packages: write");
    expect(workflow).toContain("linux/amd64");
    expect(workflow).toContain("ghcr.io/${GITHUB_REPOSITORY_OWNER,,}/ganttchartbb-backend:${GITHUB_SHA}");
    expect(workflow).toContain("org.opencontainers.image.revision=${GITHUB_SHA}");
    expect(workflow).toContain("docker push");
    expect(workflow).toContain("docker buildx imagetools inspect");
    expect(workflow).not.toContain(":latest");
    expect(workflow).not.toMatch(/^\s+paths:/m);
  });

  it("keeps production compose image-only and fail-closed", () => {
    const compose = readRepoFile("backend/docker-compose.prod.yml");

    expect(compose).toContain("image: \"${GANTT_BB_BACKEND_IMAGE:?");
    expect(compose).not.toMatch(/^\s*build:/m);
    expect(compose).toContain("gantt-bb-backend-data:/data");
  });
});

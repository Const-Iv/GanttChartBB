import { describe, expect, it } from "vitest";
import { resolveQaDevServerConfig } from "./qa-dev-server.mjs";

describe("qa-dev-server helpers", () => {
  it("resolves isolated frontend/backend ports from env", () => {
    const config = resolveQaDevServerConfig(
      {
        QA_FRONTEND_PORT: "3101",
        QA_BACKEND_PORT: "4101",
        QA_BACKEND_ORIGIN: "http://127.0.0.1:4101",
        NEXT_PUBLIC_API_URL: "http://127.0.0.1:4101",
      },
      "/tmp/gantt-bb",
    );

    expect(config.repoRoot).toBe("/tmp/gantt-bb");
    expect(config.backendCwd).toBe("/tmp/gantt-bb/backend");
    expect(config.frontendPort).toBe(3101);
    expect(config.backendPort).toBe(4101);
    expect(config.backendOrigin).toBe("http://127.0.0.1:4101");
  });

  it("falls back to default local ports", () => {
    const config = resolveQaDevServerConfig({}, "/tmp/gantt-bb");

    expect(config.frontendPort).toBe(3000);
    expect(config.backendPort).toBe(4000);
    expect(config.backendOrigin).toBe("http://127.0.0.1:4000");
  });
});

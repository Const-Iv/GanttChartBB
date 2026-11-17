import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { request } from "@playwright/test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { authenticateQaApiContext } from "../tests/e2e/helpers";

afterEach(() => vi.unstubAllEnvs());

const withAuthServer = async (
  handle: (req: IncomingMessage, res: ServerResponse) => void,
  run: () => Promise<void>,
) => {
  const server = createServer(handle);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test server port.");
  vi.stubEnv("QA_BACKEND_ORIGIN", `http://127.0.0.1:${address.port}`);
  vi.stubEnv("QA_AUTH_USERNAME", "qa-fixture");
  vi.stubEnv("QA_AUTH_PASSWORD", "qa-fixture");
  try {
    await run();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
};

describe("QA API authentication transport", () => {
  it("recovers one reset connection before authenticating", async () => {
    let attempts = 0;
    await withAuthServer((req, res) => {
      attempts += 1;
      if (attempts === 1) { req.socket.destroy(); return; }
      res.setHeader("Set-Cookie", "qa-session=fixture; Path=/");
      res.end("{}");
    }, async () => {
      const context = await request.newContext();
      try {
        await authenticateQaApiContext(context);
        expect(attempts).toBe(2);
        expect((await context.storageState()).cookies.some(cookie => cookie.name === "qa-session")).toBe(true);
      } finally { await context.dispose(); }
    });
  });

  it("does not retry an authentication rejection", async () => {
    let attempts = 0;
    await withAuthServer((_req, res) => { attempts += 1; res.statusCode = 401; res.end("{}"); }, async () => {
      const context = await request.newContext();
      try {
        await expect(authenticateQaApiContext(context)).rejects.toThrow("HTTP 401");
        expect(attempts).toBe(1);
      } finally { await context.dispose(); }
    });
  });

  it("stops after one network retry", async () => {
    let attempts = 0;
    await withAuthServer((req) => { attempts += 1; req.socket.destroy(); }, async () => {
      const context = await request.newContext();
      try {
        await expect(authenticateQaApiContext(context)).rejects.toThrow();
        expect(attempts).toBe(2);
      } finally { await context.dispose(); }
    });
  });
});

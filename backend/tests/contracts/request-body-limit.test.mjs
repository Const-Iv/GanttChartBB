import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-request-body-limit-${Date.now()}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const { createProject, initDb } = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";

before(() => {
  initDb();
  createProject("qa-large-workspace", {
    name: "Large workspace",
    startDate: new Date("2026-05-06T00:00:00.000Z"),
  });
  const app = createApp();
  server = app.listen(0);
  const address = server.address();
  assert(address && typeof address === "object" && typeof address.port === "number");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => {
  if (server) {
    server.close();
  }
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
});

describe("API request body limits", () => {
  it("accepts large workspace restore JSON before validating payload shape", async () => {
    const response = await fetch(`${baseUrl}/api/state/restore-workspace?projectId=qa-large-workspace`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payload: {
          oversizedFixture: "x".repeat(12 * 1024 * 1024),
        },
      }),
    });

    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.error, "Invalid workspace payload.");
  });
});

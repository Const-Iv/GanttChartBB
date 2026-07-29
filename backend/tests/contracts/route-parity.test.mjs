import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);

const dbPath = path.resolve(process.cwd(), "tmp", `qa-contracts-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const { initDb } = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl = "";

const normalizeJson = (value) => {
  if (Array.isArray(value)) {
    return value.map(normalizeJson);
  }
  if (!value || typeof value !== "object") {
    return value;
  }

  const normalized = {};
  Object.keys(value)
    .sort()
    .forEach((key) => {
      normalized[key] = normalizeJson(value[key]);
    });
  return normalized;
};

const fetchJson = async (route) => {
  const response = await fetch(`${baseUrl}${route}`);
  const body = await response.json();
  return {
    status: response.status,
    body,
  };
};

before(() => {
  initDb();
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

describe("API route parity (/api/* vs /gant/api/*)", () => {
  const endpointCases = [
    { name: "health", path: "/health", query: "" },
    { name: "state", path: "/state", query: "?projectId=qa-contracts" },
    { name: "saves", path: "/saves", query: "?projectId=qa-contracts" },
    { name: "scenarios", path: "/scenarios", query: "?projectId=qa-contracts" },
    { name: "plans", path: "/plans", query: "?projectId=qa-contracts" },
    { name: "period-plans", path: "/period-plans", query: "?projectId=qa-contracts&kind=week" },
    { name: "period-replans", path: "/period-replans", query: "?projectId=qa-contracts" },
    { name: "time-doctor connection", path: "/time-doctor/connection", query: "" },
  ];

  endpointCases.forEach(({ name, path: endpointPath, query }) => {
    it(`keeps response parity for ${name}`, async () => {
      const [apiResponse, gantResponse] = await Promise.all([
        fetchJson(`/api${endpointPath}${query}`),
        fetchJson(`/gant/api${endpointPath}${query}`),
      ]);

      assert.equal(apiResponse.status, gantResponse.status);
      assert.deepEqual(
        normalizeJson(apiResponse.body),
        normalizeJson(gantResponse.body),
      );
    });
  });
});

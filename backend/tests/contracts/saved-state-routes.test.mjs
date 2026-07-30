import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const dbPath = path.resolve(process.cwd(), "tmp", `qa-saved-state-routes-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const {
  initDb,
  saveProjectState,
  saveNamedState,
  setSavedStatePinned,
} = require("../../src/db");
const { createApp } = require("../../src/index");

let server;
let baseUrl;

const projectState = {
  projectName: "Saved-state route QA",
  projectStartDate: "2026-07-30T00:00:00.000Z",
  groups: [],
  roles: [],
  tasksData: [],
  taskTypes: [],
  workNorms: [],
  resources: [],
  assignments: [],
  resourceCalendars: [],
};

const fetchJson = async (route, options = {}) => {
  const response = await fetch(`${baseUrl}${route}`, {
    headers: { "content-type": "application/json" },
    ...options,
  });
  return { status: response.status, body: await response.json() };
};

before(() => {
  initDb();
  const app = createApp();
  server = app.listen(0);
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(() => {
  if (server) server.close();
  [dbPath, `${dbPath}-wal`, `${dbPath}-shm`].forEach((filePath) => {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  });
});

describe("saved-state routes", () => {
  it("keeps expected boundaries console-safe and exposes mutations on both API mounts", async () => {
    const projectId = "qa-saved-state-route-project";
    saveProjectState(projectState, projectId);
    const initial = [];
    for (let index = 0; index < 20; index += 1) {
      initial.push(saveNamedState(`Initial ${index + 1}`, undefined, projectId));
    }
    initial.slice(0, 10).forEach((item) => setSavedStatePinned(item.id, true, projectId));
    for (let index = 0; index < 10; index += 1) {
      saveNamedState(`Extra ${index + 1}`, undefined, projectId);
    }

    const target = initial[10];
    const pinBoundary = await fetchJson(
      `/api/saves/${encodeURIComponent(target.id)}/pin?projectId=${encodeURIComponent(projectId)}`,
      { method: "PATCH", body: JSON.stringify({ pinned: true }) },
    );
    assert.equal(pinBoundary.status, 200);
    assert.equal(pinBoundary.body.boundary.code, "SAVED_STATE_PIN_LIMIT");

    const staleSwap = await fetchJson(
      `/gant/api/saves/${encodeURIComponent(target.id)}/pin?projectId=${encodeURIComponent(projectId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          pinned: true,
          replaceOldestPinned: true,
          expectedOldestPinnedId: "stale-id",
        }),
      },
    );
    assert.equal(staleSwap.status, 409);
    assert.equal(staleSwap.body.code, "SAVED_STATE_RETENTION_CONFLICT");

    const swap = await fetchJson(
      `/gant/api/saves/${encodeURIComponent(target.id)}/pin?projectId=${encodeURIComponent(projectId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          pinned: true,
          replaceOldestPinned: true,
          expectedOldestPinnedId: pinBoundary.body.boundary.details.oldestPinned.id,
        }),
      },
    );
    assert.equal(swap.status, 200);
    assert.equal(swap.body.item.isPinned, true);
    assert.equal(swap.body.policy.pinnedCount, 10);

    const unpinBoundary = await fetchJson(
      `/api/saves/${encodeURIComponent(target.id)}/pin?projectId=${encodeURIComponent(projectId)}`,
      { method: "PATCH", body: JSON.stringify({ pinned: false }) },
    );
    assert.equal(unpinBoundary.status, 200);
    assert.equal(unpinBoundary.body.boundary.code, "SAVED_STATE_UNPIN_REQUIRES_DELETE");

    const catalog = await fetchJson(
      `/gant/api/saves?projectId=${encodeURIComponent(projectId)}`,
    );
    assert.equal(catalog.status, 200);
    assert.equal(catalog.body.policy.ordinaryCount, 20);
    assert.equal(catalog.body.policy.pinnedCount, 10);
    assert.equal(catalog.body.items.length, 30);
  });
});

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");
const dbPath = path.resolve(process.cwd(), "tmp", `qa-saved-state-routes-${Date.now()}.sqlite`);
process.env.DB_PATH = dbPath;
process.env.FRONTEND_ORIGIN = "*";

const {
  initDb,
  getProjectStateMetadata,
  loadProjectState,
  saveProjectState,
  saveNamedState,
  setSavedStatePinned,
  setProjectArchived,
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

const fetchRaw = async (route, options = {}) => {
  const response = await fetch(`${baseUrl}${route}`, options);
  return {
    status: response.status,
    headers: response.headers,
    body: await response.text(),
  };
};

const overwriteSavedPayload = (id, payload) => {
  const database = new Database(dbPath, { fileMustExist: true });
  try {
    database.prepare("UPDATE saved_states SET payload = ? WHERE id = ?").run(payload, id);
  } finally {
    database.close();
  }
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
  it("captures only the requesting principal view state", async () => {
    const projectId = "qa-saved-state-principal-view";
    saveProjectState(
      { state: projectState, viewState: { activeTab: "analytics", ownerMarker: "alice-only" } },
      projectId,
      "alice",
    );
    saveProjectState(
      { state: projectState, viewState: { activeTab: "budget", ownerMarker: "bob-only" } },
      projectId,
      "bob",
    );
    const authService = {
      enabled: true,
      login: (_req, res) => res.status(405).end(),
      session: (_req, res) => res.status(405).end(),
      logout: (_req, res) => res.status(405).end(),
      requireSession: (req, res, next) => {
        const username = req.headers["x-test-user"];
        if (typeof username !== "string" || !username.trim()) {
          res.status(401).json({ error: "unauthorized" });
          return;
        }
        req.auth = { username, access: { kind: "full" } };
        next();
      },
    };
    const authenticatedServer = createApp({
      authService,
      frontendOrigin: "http://127.0.0.1",
    }).listen(0);
    const address = authenticatedServer.address();
    assert(address && typeof address === "object" && typeof address.port === "number");
    const authenticatedBaseUrl = `http://127.0.0.1:${address.port}`;
    const request = (route, username, init = {}) => fetch(`${authenticatedBaseUrl}${route}`, {
      ...init,
      headers: {
        "x-test-user": username,
        origin: "http://127.0.0.1",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(init.headers || {}),
      },
    });

    try {
      const captures = [
        { mount: "/api", username: " Alice ", expectedMarker: "alice-only" },
        { mount: "/gant/api", username: "BOB", expectedMarker: "bob-only" },
      ];
      for (const capture of captures) {
        const captureId = capture.expectedMarker === "alice-only"
          ? "00000000-0000-4000-8000-00000000000a"
          : "00000000-0000-4000-8000-00000000000b";
        const createResponse = await request(
          `${capture.mount}/saves?projectId=${encodeURIComponent(projectId)}`,
          capture.username,
          {
            method: "POST",
            body: JSON.stringify({
              name: capture.expectedMarker,
              captureId,
              expectedProjectRevision: getProjectStateMetadata(projectId, capture.username).projectRevision,
            }),
          },
        );
        assert.equal(createResponse.status, 201);
        const created = await createResponse.json();
        const workspaceResponse = await request(
          `${capture.mount}/saves/${encodeURIComponent(created.item.id)}/workspace?projectId=${encodeURIComponent(projectId)}`,
          capture.username,
        );
        assert.equal(workspaceResponse.status, 200);
        const workspace = await workspaceResponse.json();
        assert.equal(workspace.viewState.ownerMarker, capture.expectedMarker);
        assert.equal(JSON.stringify(workspace.viewState).includes(
          capture.expectedMarker === "alice-only" ? "bob-only" : "alice-only",
        ), false);
      }
    } finally {
      await new Promise(resolve => authenticatedServer.close(resolve));
    }
  });

  it("returns one raw workspace body and a direct download on both API mounts", async () => {
    const projectId = "qa-saved-state-raw-project";
    saveProjectState(projectState, projectId);
    const saved = saveNamedState('Снимок /\r\n"без подвисания"', undefined, projectId);

    for (const prefix of ["/api", "/gant/api"]) {
      const workspace = await fetchRaw(
        `${prefix}/saves/${encodeURIComponent(saved.id)}/workspace?projectId=${encodeURIComponent(projectId)}`,
      );
      assert.equal(workspace.status, 200);
      assert.match(String(workspace.headers.get("content-type") || ""), /^application\/json/);
      assert.equal(workspace.headers.get("cache-control"), "private, no-store");
      const parsed = JSON.parse(workspace.body);
      assert.equal(parsed.version, 3);
      assert.equal(parsed.state.projectName, projectState.projectName);
      assert.equal(workspace.body.includes('"payload"'), false);

      const download = await fetchRaw(
        `${prefix}/saves/${encodeURIComponent(saved.id)}/download?projectId=${encodeURIComponent(projectId)}`,
      );
      assert.equal(download.status, 200);
      assert.deepEqual(JSON.parse(download.body), parsed);
      assert.match(String(download.headers.get("content-disposition") || ""), /^attachment;/);
      assert.match(String(download.headers.get("content-disposition") || ""), /filename\*=UTF-8''/);
      assert.equal(String(download.headers.get("content-disposition") || "").includes("\r"), false);
      assert.equal(String(download.headers.get("content-disposition") || "").includes("\n"), false);

      const preflight = await fetch(
        `${baseUrl}${prefix}/saves/${encodeURIComponent(saved.id)}/download?projectId=${encodeURIComponent(projectId)}`,
        { method: "HEAD" },
      );
      assert.equal(preflight.status, 204);
      assert.equal(await preflight.text(), "");
      assert.match(String(preflight.headers.get("content-disposition") || ""), /^attachment;/);
    }

    const legacy = await fetchJson(
      `/api/saves/${encodeURIComponent(saved.id)}?projectId=${encodeURIComponent(projectId)}`,
    );
    assert.equal(legacy.status, 200);
    assert.deepEqual(legacy.body.payload, legacy.body.state);
  });

  it("fails closed before sending a malformed raw saved workspace", async () => {
    const projectId = "qa-saved-state-invalid-project";
    saveProjectState(projectState, projectId);
    const saved = saveNamedState("Corrupt me", undefined, projectId);
    overwriteSavedPayload(saved.id, "{broken");

    const response = await fetchRaw(
      `/api/saves/${encodeURIComponent(saved.id)}/workspace?projectId=${encodeURIComponent(projectId)}`,
    );
    assert.equal(response.status, 500);
    const error = JSON.parse(response.body);
    assert.equal(error.code, "SAVED_STATE_PAYLOAD_INVALID");
    assert.equal(response.body.includes("{broken"), false);

    overwriteSavedPayload(saved.id, "null");
    const nonObjectResponse = await fetchRaw(
      `/api/saves/${encodeURIComponent(saved.id)}/workspace?projectId=${encodeURIComponent(projectId)}`,
    );
    assert.equal(nonObjectResponse.status, 500);
    assert.equal(JSON.parse(nonObjectResponse.body).code, "SAVED_STATE_PAYLOAD_INVALID");
  });

  it("captures the exact current server revision through a compact intent on both mounts", async () => {
    for (const [index, prefix] of ["/api", "/gant/api"].entries()) {
      const projectId = `qa-saved-state-capture-${index}`;
      saveProjectState(
        { state: { ...projectState, projectName: `Captured ${index}` }, viewState: { activeTab: "gantt" } },
        projectId,
      );
      const metadataBefore = getProjectStateMetadata(projectId);
      const response = await fetchRaw(
        `${prefix}/saves?projectId=${encodeURIComponent(projectId)}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: `Capture ${index}`,
            captureId: `00000000-0000-4000-8000-00000000001${index}`,
            expectedProjectRevision: metadataBefore.projectRevision,
          }),
        },
      );

      assert.equal(response.status, 201);
      const result = JSON.parse(response.body);
      assert.equal(result.item.name, `Capture ${index}`);
      assert.equal(result.replacedItem, null);
      assert.equal(result.policy.totalCount, 1);
      assert.deepEqual(result.capture, {
        id: `00000000-0000-4000-8000-00000000001${index}`,
        projectRevision: metadataBefore.projectRevision,
        viewRevision: metadataBefore.viewRevision,
        capturedAt: result.capture.capturedAt,
        replayed: false,
      });
      assert.deepEqual(getProjectStateMetadata(projectId), metadataBefore);

      const workspace = await fetchRaw(
        `${prefix}/saves/${encodeURIComponent(result.item.id)}/workspace?projectId=${encodeURIComponent(projectId)}`,
      );
      assert.equal(workspace.status, 200);
      const payload = JSON.parse(workspace.body);
      assert.equal(payload.state.projectName, `Captured ${index}`);
      assert.equal(payload.viewState.activeTab, "gantt");
      assert.deepEqual(payload.capture, {
        id: result.capture.id,
        projectRevision: metadataBefore.projectRevision,
        viewRevision: metadataBefore.viewRevision,
        capturedAt: result.capture.capturedAt,
      });
    }
  });

  it("rejects a stale compact capture without exporting or inserting a snapshot", async () => {
    const projectId = "qa-saved-state-stale-capture";
    saveProjectState(projectState, projectId);
    const staleRevision = getProjectStateMetadata(projectId).projectRevision;
    saveProjectState({ ...projectState, projectName: "Newer server state" }, projectId);

    const response = await fetchJson(
      `/api/saves?projectId=${encodeURIComponent(projectId)}`,
      {
        method: "POST",
        body: JSON.stringify({
          name: "Stale capture",
          captureId: "00000000-0000-4000-8000-000000000020",
          expectedProjectRevision: staleRevision,
        }),
      },
    );

    assert.equal(response.status, 409);
    assert.equal(response.body.code, "PROJECT_REVISION_CONFLICT");
    assert.deepEqual(response.body.details, {
      expectedProjectRevision: staleRevision,
      currentProjectRevision: staleRevision + 1,
    });
    assert.equal(loadProjectState(projectId).projectName, "Newer server state");
    const catalog = await fetchJson(`/api/saves?projectId=${encodeURIComponent(projectId)}`);
    assert.equal(catalog.body.items.length, 0);
  });

  it("rolls back a failed strict capture without changing live state or catalog", async () => {
    const projectId = "qa-saved-state-capture-partial";
    saveProjectState(projectState, projectId);
    const database = new Database(dbPath, { fileMustExist: true });
    try {
      database.prepare(
        "UPDATE projects SET saved_state_retention_enabled_at = NULL WHERE id = ?",
      ).run(projectId);
    } finally {
      database.close();
    }
    for (let index = 0; index < 21; index += 1) {
      saveNamedState(`Legacy ${index}`, undefined, projectId);
    }
    const activeDatabase = new Database(dbPath, { fileMustExist: true });
    try {
      activeDatabase.prepare(
        "UPDATE projects SET saved_state_retention_enabled_at = ? WHERE id = ?",
      ).run("2026-08-10T12:00:00.000Z", projectId);
    } finally {
      activeDatabase.close();
    }

    const metadataBefore = getProjectStateMetadata(projectId);
    const response = await fetchRaw(
      `/api/saves?projectId=${encodeURIComponent(projectId)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Must roll back",
          captureId: "00000000-0000-4000-8000-000000000030",
          expectedProjectRevision: metadataBefore.projectRevision,
        }),
      },
    );

    assert.equal(response.status, 409);
    const error = JSON.parse(response.body);
    assert.equal(error.code, "SAVED_STATE_RETENTION_INVARIANT");
    assert.deepEqual(getProjectStateMetadata(projectId), metadataBefore);
    assert.equal(loadProjectState(projectId).projectName, projectState.projectName);
    const catalog = await fetchJson(`/api/saves?projectId=${encodeURIComponent(projectId)}`);
    assert.equal(catalog.body.items.length, 21);
  });

  it("rejects capture for an archived project without creating a named snapshot", async () => {
    const projectId = "qa-saved-state-capture-archived";
    saveProjectState(projectState, projectId);
    setProjectArchived(projectId, true);

    const capture = await fetchJson(
      `/api/saves?projectId=${encodeURIComponent(projectId)}`,
      {
        method: "POST",
        body: JSON.stringify({
          name: "Archived capture",
          captureId: "00000000-0000-4000-8000-000000000040",
          expectedProjectRevision: getProjectStateMetadata(projectId).projectRevision,
        }),
      },
    );
    assert.equal(capture.status, 409);
    assert.equal(capture.body.error, "Project is archived.");
    assert.equal(capture.body.code, "SAVED_STATE_PROJECT_ARCHIVED");

    const catalog = await fetchJson(
      `/api/saves?projectId=${encodeURIComponent(projectId)}`,
    );
    assert.equal(catalog.status, 200);
    assert.equal(catalog.body.items.length, 0);
  });

  it("replays one capture id and rejects a conflicting reuse without a duplicate", async () => {
    const projectId = "qa-saved-state-idempotency";
    saveProjectState(projectState, projectId);
    const body = {
      name: "Stable retry",
      captureId: "00000000-0000-4000-8000-000000000050",
      expectedProjectRevision: getProjectStateMetadata(projectId).projectRevision,
    };

    const first = await fetchJson(`/api/saves?projectId=${encodeURIComponent(projectId)}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    const replay = await fetchJson(`/api/saves?projectId=${encodeURIComponent(projectId)}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    const conflict = await fetchJson(`/api/saves?projectId=${encodeURIComponent(projectId)}`, {
      method: "POST",
      body: JSON.stringify({ ...body, name: "Different name" }),
    });

    assert.equal(first.status, 201);
    assert.equal(first.body.capture.replayed, false);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.item.id, first.body.item.id);
    assert.equal(replay.body.capture.replayed, true);
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, "SAVED_STATE_IDEMPOTENCY_CONFLICT");
    const catalog = await fetchJson(`/api/saves?projectId=${encodeURIComponent(projectId)}`);
    assert.equal(catalog.body.items.length, 1);
  });

  it("rejects client workspace fields and keeps the legacy route mutation-free", async () => {
    for (const prefix of ["/api", "/gant/api"]) {
      const projectId = `qa-saved-state-legacy-${prefix.includes("gant") ? "gant" : "api"}`;
      saveProjectState(projectState, projectId);
      const metadataBefore = getProjectStateMetadata(projectId);
      const compactBody = {
        name: "Unsupported",
        captureId: "00000000-0000-4000-8000-000000000060",
        expectedProjectRevision: metadataBefore.projectRevision,
        state: { ...projectState, projectName: "Must not be written" },
      };

      const unsupported = await fetchJson(`${prefix}/saves?projectId=${encodeURIComponent(projectId)}`, {
        method: "POST",
        body: JSON.stringify(compactBody),
      });
      const legacy = await fetchJson(`${prefix}/saves/capture?projectId=${encodeURIComponent(projectId)}`, {
        method: "POST",
        body: JSON.stringify(compactBody),
      });

      assert.equal(unsupported.status, 400);
      assert.equal(unsupported.body.code, "SAVED_STATE_CLIENT_PAYLOAD_UNSUPPORTED");
      assert.equal(legacy.status, 410);
      assert.equal(legacy.body.code, "SAVED_STATE_CAPTURE_DEPRECATED");
      assert.deepEqual(getProjectStateMetadata(projectId), metadataBefore);
      assert.equal(loadProjectState(projectId).projectName, projectState.projectName);
      const catalog = await fetchJson(`${prefix}/saves?projectId=${encodeURIComponent(projectId)}`);
      assert.equal(catalog.body.items.length, 0);
    }
  });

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

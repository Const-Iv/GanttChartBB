import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const dbPath = path.resolve("tmp", `qa-project-access-${process.pid}.sqlite`);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
process.env.DB_PATH = dbPath;
const { initDb, createProject, loadProjectState, saveProjectState, getProjectStateMetadata, createPlanBaseline, saveNamedState, exportProjectWorkspace, createPeriodPlanVersion, createPmPlanDraft } = require("../../src/db");
const { createApp } = require("../../src/index");
const { createAuthService, hashPassword } = require("../../src/auth");
const { parseAccountAccess, projectVisibleSections, PROJECT_READER_SECTIONS } = require("../../src/projectAccess");
const Database = require("better-sqlite3");
const grant = (mode) => ({ kind: "projects", projects: [{ projectId: "allowed", mode, sections: ["gantt", "timeline"] }] });
const servers = [];
let base, cookies, passwordHash;
const records = {};
const readerAccess = (mode = "view") => ({ kind: "projects", projects: [{ projectId: "allowed", mode, sections: [...PROJECT_READER_SECTIONS] }] });
const start = (users) => {
  const authService = createAuthService({ env: { NODE_ENV: "test", AUTH_ENABLED: "1", AUTH_SESSION_SECRET: "test-only-project-access-session-secret-long-enough", AUTH_USERS_JSON: JSON.stringify(users) } });
  const server = createApp({ authService }).listen(0, "127.0.0.1");
  servers.push(server);
  return server;
};
const request = async (cookie, route, options = {}) => {
  const response = await fetch(base + route, { ...options, headers: { Cookie: cookie, "Content-Type": "application/json", ...options.headers } });
  return { status: response.status, body: await response.json(), headers: response.headers };
};

before(async () => {
  initDb();
  for (const id of ["allowed", "hidden"]) createProject(id, { name: id, startDate: "2026-11-04" });
  saveProjectState({ state: { ...loadProjectState("allowed"),
    resources: [{ id: "resource-finance", firstName: "Test", lastName: "Resource", roleId: null, color: "#ffd200", maxUnits: 1, hourlyRate: 250, isActive: true, aliases: ["private-alias"], telegramTag: "private-tag" }],
    resourceRates: [{ id: "rate-finance", resourceId: "resource-finance", effectiveDate: "2026-01-01", hourlyRate: 300 }],
    serviceExpenses: [{ id: "service-finance", name: "Service", date: "2026-11-04", amount: 125, kind: "plan" }],
  } }, "allowed", "owner");
  for (const id of ["allowed", "hidden"]) {
    const snapshot = loadProjectState(id);
    records[id] = {
      scenarios: null,
      saves: saveNamedState("Saved " + id, exportProjectWorkspace(id), id).id,
      plans: createPlanBaseline("Plan " + id, snapshot, id).id,
      "period-plans": createPeriodPlanVersion({ kind: "week", rangeId: "week-1", label: "Week " + id, startDate: "2026-11-02", endDate: "2026-11-08", payload: { snapshot } }, id).id,
      "pm-plans": createPmPlanDraft({ name: "PM " + id, scopeKind: "project", scopeKey: "project", snapshot }, id).id,
    };
  }
  const fixtureDb = new Database(dbPath);
  for (const id of ["allowed", "hidden"]) {
    records[id].scenarios = "scenario-" + id;
    fixtureDb.prepare("INSERT INTO scenarios (id,project_id,name,start_date,lines,created_at) VALUES (?,?,?,?,?,?)").run(records[id].scenarios, id, "Scenario " + id, "2026-11-04", "[]", "2026-11-04T00:00:00Z");
    records[id]["planning-optimization-runs"] = "run-" + id;
    fixtureDb.prepare("INSERT INTO planning_optimization_runs (project_id,run_id,input_fingerprint,project_revision,methodology_version,registry_version,policy_version,checkpoint_revision,writer_id,execution_state,validity,completeness,checkpoint_json,created_at,updated_at) VALUES (?,?,?,0,'1','1','1',1,?,'paused','valid','partial',?, ?, ?)").run(id, "run-" + id, "fingerprint", "private-writer-lease", JSON.stringify({ projectId: id, storedResult: true }), "2026-11-04", "2026-11-04");
  }
  fixtureDb.close();
  passwordHash = await hashPassword("fixture-password");
  const users = [
    { username: "owner", passwordHash, access: { kind: "full" } },
    { username: "viewer", passwordHash, access: grant("view") },
    { username: "reader", passwordHash, access: readerAccess() },
    { username: "editor", passwordHash, access: grant("edit") },
    { username: "timeline-editor", passwordHash, access: { kind: "projects", projects: [{ projectId: "allowed", mode: "edit", sections: ["timeline"] }] } },
    { username: "unconfigured", passwordHash },
  ];
  const server = start(users);
  await new Promise(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  cookies = {};
  for (const user of users) {
    const login = await fetch(base + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: user.username, password: "fixture-password" }) });
    assert.equal(login.status, 200);
    cookies[user.username] = login.headers.get("set-cookie").split(";")[0];
  }
});
after(async () => {
  for (const server of servers) await new Promise(resolve => server.close(resolve));
  for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(dbPath + suffix, { force: true });
});

describe("project authorization on both API mounts", () => {
  it("fails closed for incomplete, unknown and malformed grants", () => {
    assert.deepEqual(parseAccountAccess(undefined), { kind: "projects", projects: [] });
    for (const access of [null, { kind: "admin" }, grant("unknown"), { kind: "projects", projects: [{ projectId: "allowed", mode: "view", sections: ["budget"] }] }]) assert.throws(() => parseAccountAccess(access));
    assert.throws(() => parseAccountAccess(readerAccess("edit")));
    assert.equal(parseAccountAccess(readerAccess()).projects[0].sections.length, 6);
  });

  for (const prefix of ["/api", "/gant/api"]) {
    it(`${prefix}: project reader sees all project data but never widens the two-section viewer`, async () => {
      const before = getProjectStateMetadata("allowed", "reader");
      const reader = await request(cookies.reader, prefix + "/state?projectId=allowed");
      assert.equal(reader.status, 200);
      assert.equal(reader.body.viewState, null);
      assert.deepEqual(reader.body.state.resources[0].aliases, ["private-alias"]);
      assert.equal(reader.body.state.resources[0].telegramTag, "private-tag");
      const viewer = await request(cookies.viewer, prefix + "/state?projectId=allowed");
      assert.equal(JSON.stringify(viewer.body).includes("private-alias"), false);
      assert.deepEqual(getProjectStateMetadata("allowed", "reader"), before);
      assert.deepEqual((await request(cookies.reader, prefix + "/projects")).body.items.map(item => item.id), ["allowed"]);
    });

    it(`${prefix}: audits historical reads and checks ownership of every supplied object ID`, async () => {
      const before = fs.readFileSync(dbPath + (fs.existsSync(dbPath + "-wal") ? "-wal" : ""));
      for (const resource of ["scenarios", "saves", "plans", "period-plans", "pm-plans"]) {
        assert.equal((await request(cookies.reader, `${prefix}/${resource}?projectId=allowed`)).status, 200);
        assert.equal((await request(cookies.reader, `${prefix}/${resource}/${records.allowed[resource]}?projectId=allowed`)).status, 200, resource);
        const foreign = await request(cookies.reader, `${prefix}/${resource}/${records.hidden[resource]}?projectId=allowed`);
        assert.equal(foreign.status, 403, resource);
        assert.equal(foreign.body.code, "PROJECT_ACCESS_DENIED");
        assert.equal((await request(cookies.viewer, `${prefix}/${resource}?projectId=allowed`)).status, 403);
      }
      for (const suffix of ["workspace", "download"]) {
        assert.equal((await request(cookies.reader, `${prefix}/saves/${records.allowed.saves}/${suffix}?projectId=allowed`)).status, 200);
        assert.equal((await request(cookies.reader, `${prefix}/saves/${records.hidden.saves}/${suffix}?projectId=allowed`)).status, 403);
      }
      const run = await request(cookies.reader, `${prefix}/planning-optimization-runs/run-allowed?projectId=allowed`);
      assert.equal(run.status, 200);
      assert.equal(run.body.item.writerId, null);
      assert.equal(run.body.item.checkpoint.storedResult, true);
      assert.equal((await request(cookies.reader, `${prefix}/planning-optimization-runs/run-hidden?projectId=allowed`)).status, 403);
      for (const path of ["/pm-plans/kpi", "/period-replans", "/state/workspace"]) assert.equal((await request(cookies.reader, prefix + path + "?projectId=allowed")).status, 200, path);
      // Reading histories must not touch revisions, retention, leases or personal view rows.
      assert.deepEqual(fs.readFileSync(dbPath + (fs.existsSync(dbPath + "-wal") ? "-wal" : "")), before);
    });

    it(`${prefix}: project reader cannot write, reach integrations or guess unreviewed operations`, async () => {
      const before = loadProjectState("allowed");
      const routes = ["/state", "/projects/allowed", "/projects", "/saves", "/scenarios", "/plans", "/period-plans/generate", "/period-replans/apply", "/pm-plans/draft", "/planning-optimization-runs/run-allowed/checkpoint"];
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) for (const route of routes) assert.equal((await request(cookies.reader, prefix + route + "?projectId=allowed", { method, body: "{}" })).status, 403, method + route);
      for (const path of ["/cross-workload", "/time-doctor/connection", "/state/resource-safety/any", "/saves/any/apply", "/period-plans/generate", "/unknown", "/scenarios/any/unreviewed"]) assert.equal((await request(cookies.reader, prefix + path + "?projectId=allowed")).status, 403, path);
      for (const query of ["", "?projectId=hidden", "?projectId=allowed&projectId=hidden", "?projectId[foo]=allowed"]) assert.equal((await request(cookies.reader, prefix + "/state" + query)).status, 403);
      assert.deepEqual(loadProjectState("allowed"), before);
    });
    it(`${prefix}: filters projects and rejects foreign/default/duplicate project selectors`, async () => {
      const list = await request(cookies.viewer, prefix + "/projects/");
      assert.equal(list.status, 200);
      assert.deepEqual(list.body.items.map(item => item.id), ["allowed"]);
      assert.deepEqual((await request(cookies.unconfigured, prefix + "/projects")).body.items, []);
      for (const query of ["", "?projectId=hidden", "?projectId=allowed&projectId=hidden", "?projectId[foo]=allowed"]) {
        const response = await request(cookies.viewer, prefix + "/state" + query);
        assert.equal(response.status, 403);
        assert.equal(JSON.stringify(response.body).includes('"hidden"'), false);
      }
      assert.equal((await request(cookies.owner, prefix + "/projects")).body.items.length, 2);
    });

    it(`${prefix}: serves only the view projection without cache reuse or personal view writes`, async () => {
      const before = getProjectStateMetadata("allowed", "viewer");
      for (const query of ["?projectId=allowed", "?projectId=allowed&sections=shell,schedule,catalog,budget,reporting"]) {
        const response = await request(cookies.viewer, prefix + "/state" + query, { headers: { "If-None-Match": "*" } });
        assert.equal(response.status, 200);
        assert.match(response.headers.get("cache-control"), /no-store/);
        assert.equal(Object.hasOwn(response.body, "viewState") ? response.body.viewState : response.body.sections.shell.viewState, null);
      }
      assert.deepEqual(getProjectStateMetadata("allowed", "viewer"), before);
      const visible = (await request(cookies.viewer, prefix + "/state?projectId=allowed")).body.state;
      assert.equal(visible.resources[0].hourlyRate, 250);
      assert.equal(visible.resourceRates[0].hourlyRate, 300);
      assert.equal(visible.serviceExpenses[0].amount, 125);
      assert.equal(JSON.stringify(visible).includes("private-alias"), false);
      assert.equal(JSON.stringify(visible).includes("private-tag"), false);
    });

    it(`${prefix}: rejects every write and alternate read before data changes`, async () => {
      const before = loadProjectState("allowed");
      for (const [method, route] of [["PATCH", "/state"], ["PUT", "/state"], ["POST", "/state?_method=PATCH"], ["POST", "/state/restore-workspace"], ["POST", "/workspace-import"], ["GET", "/state/workspace"], ["GET", "/saves/any/workspace"], ["GET", "/saves/any/download"], ["GET", "/scenarios/any"], ["GET", "/cross-workload"], ["GET", "/time-doctor/connection"], ["POST", "/projects"], ["DELETE", "/projects/allowed"]]) {
        const separator = route.includes("?") ? "&" : "?";
        const response = await request(cookies.viewer, prefix + route + separator + "projectId=allowed", { method, ...(method === "GET" ? {} : { body: "{}" }) });
        assert.equal(response.status, 403, method + " " + route);
      }
      const override = await request(cookies.viewer, prefix + "/state?projectId=allowed", { method: "POST", headers: { "X-HTTP-Method-Override": "PATCH" }, body: "{}" });
      assert.equal(override.status, 403);
      assert.deepEqual(loadProjectState("allowed"), before);
    });

    it(`${prefix}: permits scoped edits and atomically rejects forbidden mixed fields`, async () => {
      const current = loadProjectState("allowed");
      const project = { name: current.projectName, startDate: current.projectStartDate };
      const body = { project, changes: { groups: { upsert: [{ id: "group-edit", name: "Scoped edit", color: "#ffd200", order: 0, isCollapsed: false }] } } };
      const attempt="manual-move-"+crypto.randomUUID();
      const close=prefix+"/state/manual-move/"+attempt+"/close?projectId=";
      for(const actor of ["reader","viewer","timeline-editor"])
        assert.equal((await request(cookies[actor],close+"allowed",{method:"POST",body:"{}"})).status,403);
      assert.equal((await request(cookies.editor,close+"other",{method:"POST",body:"{}"})).status,403);
      assert.equal((await request(cookies.editor,close+"allowed",{method:"POST",body:"{}"})).body.outcome,"closed");
      assert.equal((await request(cookies.owner,close+"allowed",{method:"POST",body:"{}"})).status,403);
      assert.equal((await request(cookies["timeline-editor"], prefix + "/state?projectId=allowed", { method: "PATCH", body: JSON.stringify(body) })).status, 403);
      assert.equal((await request(cookies.editor, prefix + "/state?projectId=allowed", { method: "PATCH", body: JSON.stringify(body) })).status, 200);
      assert.equal(loadProjectState("allowed").groups[0].name, "Scoped edit");
      const before = loadProjectState("allowed");
      for (const forbidden of [{ resourceRates: { upsert: [] } }, { resources: { delete: ["foreign-resource"] } }, { importHistory: { upsert: [] } }]) {
        const response = await request(cookies.editor, prefix + "/state?projectId=allowed", { method: "PATCH", body: JSON.stringify({ ...body, changes: { ...body.changes, ...forbidden } }) });
        assert.equal(response.status, 403);
        assert.deepEqual(loadProjectState("allowed"), before);
      }
      assert.equal(loadProjectState("hidden").groups.length, 0);
    });
  }

  it("round-trips allowed task fields while preserving hidden attribution and rejecting forged fields", async () => {
    const task = { id: "same-task-id", name: "Allowed task", groupId: "group-edit", parentId: null, startDate: "2026-11-04", duration: 1, dependencies: [], status: "todo", isParent: false, isCollapsed: false, level: 0, order: 0, work: 2, progress: 0, planningHistory: { version: 1, activeFrom: "2026-11-04" } };
    const provenance = { "2026-11-04": [{ source: "time-doctor", sourceFileName: "fixture.csv", sourceHash: "test-hash", batchId: "fixture-batch", sourceRowId: "fixture-row", importedAt: "2026-11-04T00:00:00Z", operation: "append", seconds: 3600 }] };
    const assignment = { taskId: task.id, resourceId: "resource-finance", units: 1, actualHours: 1, actualDaily: { "2026-11-04": 1 }, actualProvenance: provenance };
    const current = loadProjectState("allowed");
    const project = { name: current.projectName, startDate: current.projectStartDate };
    assert.equal((await request(cookies.owner, "/api/state?projectId=allowed", { method: "PATCH", body: JSON.stringify({ project, changes: { tasks: { upsert: [task] }, assignments: { upsert: [assignment] } } }) })).status, 200);
    saveProjectState({ state: { ...loadProjectState("hidden"), tasksData: [{ ...task, name: "Hidden task" }] } }, "hidden", "owner");
    for (const prefix of ["/api", "/gant/api"]) {
      const visible = (await request(cookies.editor, prefix + "/state?projectId=allowed")).body.state;
      assert.equal(Object.hasOwn(visible.assignments[0], "actualProvenance"), false);
      const patch = { project, changes: { tasks: { upsert: [{ ...visible.tasksData[0], name: "Edited task" }] }, assignments: { upsert: [{ ...visible.assignments[0], units: 0.5 }] } } };
      assert.equal((await request(cookies.editor, prefix + "/state?projectId=allowed", { method: "PATCH", body: JSON.stringify(patch) })).status, 200);
      const saved = loadProjectState("allowed");
      assert.deepEqual(saved.assignments[0].actualProvenance, provenance);
      assert.deepEqual(saved.tasksData[0].planningHistory, task.planningHistory);
      assert.equal(loadProjectState("hidden").tasksData[0].name, "Hidden task");
      for (const changes of [{ tasks: { upsert: [{ ...task, forbiddenField: "not allowed" }] } }, { assignments: { upsert: [{ ...assignment, actualProvenance: {} }] } }]) {
        assert.equal((await request(cookies.editor, prefix + "/state?projectId=allowed", { method: "PATCH", body: JSON.stringify({ project, changes }) })).status, 403);
        assert.deepEqual(loadProjectState("allowed"), saved);
      }
    }
  });

  it("does not expose import receipts, payments, templates or histories through section requests", () => {
    const visible = projectVisibleSections({ catalog: { roles: [], epicTemplates: [{ secret: "template" }] }, budget: { resourcePayments: [{ secret: "payment" }], importHistory: [{ secret: "receipt" }], serviceExpenses: [{ id: "service", name: "Service", amount: 20, note: "hidden note" }] }, reporting: { weeklyReportHistory: [{ secret: "history" }] } }, grant("view").projects[0]);
    assert.equal(JSON.stringify(visible).includes("secret"), false);
    assert.equal(JSON.stringify(visible).includes("hidden note"), false);
    assert.equal(visible.budget.serviceExpenses[0].amount, 20);
  });

  it("applies changed permissions to an already issued cookie without changing passwords", async () => {
    for (const username of ["owner", "editor"]) {
      const server = start([{ username, passwordHash, access: grant("view") }]);
      await new Promise(resolve => server.once("listening", resolve));
      for (const prefix of ["/api", "/gant/api"]) {
        const url = `http://127.0.0.1:${server.address().port}${prefix}`;
        const headers = { Cookie: cookies[username], "Content-Type": "application/json" };
        const session = await fetch(url + "/auth/session", { headers });
        assert.equal(session.status, 200);
        assert.deepEqual((await session.json()).access, grant("view"));
        const response = await fetch(url + "/state?projectId=allowed", { method: "PATCH", headers, body: "{}" });
        assert.equal(response.status, 403);
        assert.equal((await response.json()).code, "PROJECT_READ_ONLY");
      }
    }
  });
});

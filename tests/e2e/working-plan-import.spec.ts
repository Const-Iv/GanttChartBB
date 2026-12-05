import { test, expect, type APIRequestContext } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { isDeepStrictEqual } from "node:util";
import {
  withQaWorkspaceViaApi,
  openQaWorkspaceRoute,
  openTaskDrawerForTaskId,
  closeTaskDrawer,
  seedDrawerActionsQaState,
} from "./helpers";
import type { ProjectWorkspaceDocument } from "@/lib/api";

const digest = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const id = "task-scenario-1793721430591-84-1";
const fixture = process.env.QA_MANUAL_MOVE_FIXTURE;

async function importWorkspace(request: APIRequestContext, projectId: string, data: Buffer) {
  const url =
    process.env.QA_BACKEND_ORIGIN + "/api/workspace-import?projectId=" + encodeURIComponent(projectId);
  for (const mode of ["preflight", "apply"]) {
    const response = await request.post(url, {
      data: gzipSync(data),
      headers: {
        "content-type": "application/octet-stream",
        "content-encoding": "gzip",
        "x-workspace-import-mode": mode,
        "x-workspace-source-sha256": digest(data),
      },
    });
    expect(response.status()).toBe(200);
    expect((await response.json()).sourceHash).toBe(digest(data));
  }
}
function compareWorkspace(expected: ProjectWorkspaceDocument, actual: ProjectWorkspaceDocument) {
  // Capture identifies an export operation. Stored null and missing manual days have the same meaning.
  const normalize = (doc: ProjectWorkspaceDocument) => {
    const { capture, ...rest } = doc as ProjectWorkspaceDocument & { capture?: unknown };
    void capture;
    return {
      ...rest,
      state: {
        ...doc.state,
        tasksData: doc.state.tasksData.map((t) => ({ ...t, manualStartDay: t.manualStartDay ?? null })),
      },
    };
  };
  const a = normalize(expected),
    b = normalize(actual);
  expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
  expect(Object.keys(b.state).sort()).toEqual(Object.keys(a.state).sort());
  for (const key of Object.keys(a) as Array<keyof typeof a>) {
    if (key !== "state") expect(isDeepStrictEqual(a[key], b[key]), key).toBe(true);
  }
  for (const key of Object.keys(a.state) as Array<keyof typeof a.state>) {
    const left = a.state[key],
      right = b.state[key];
    if (key === "tasksData") {
      const byId = new Map(b.state.tasksData.map((t) => [t.id, t]));
      expect(byId.size).toBe(a.state.tasksData.length);
      for (const row of a.state.tasksData) {
        const other = byId.get(row.id);
        if (!isDeepStrictEqual(row, other))
          throw new Error(
            "state.tasksData/" +
              row.id +
              "/" +
              Object.keys(row)
                .filter((k) => !isDeepStrictEqual(Reflect.get(row, k), other && Reflect.get(other, k)))
                .join(","),
          );
      }
    } else expect(isDeepStrictEqual(left, right), "state." + key).toBe(true);
  }
}
async function revealWorkingRow(page: import("@playwright/test").Page, id: string) {
  const selector = '[data-task-row-id="' + id + '"]',
    scroller = page.locator("[data-gantt-scroll-container]").first();
  const height = await scroller.evaluate((el) => el.scrollHeight);
  for (let top = 0; !(await page.locator(selector).count()) && top < height; top += 650) {
    await scroller.evaluate((el, t) => {
      el.scrollTop = t;
    }, top);
    await page.waitForTimeout(70);
  }
  await expect(page.locator(selector).first()).toBeVisible();
}
test("full working plan survives two imports and repeated Gantt sessions", async ({ page, request }) => {
  test.skip(!fixture, "Full owner export is supplied locally.");
  test.setTimeout(300_000);
  expect(process.env.QA_E2E_DB_PATH).toContain("qa-db-runs");
  const source = readFileSync(fixture!);
  expect(digest(source)).toBe("3d036efe0fa6a20f6a1804f14cf65a4a9722abde9b7333200d1aceff0a8cd183");
  const original = JSON.parse(source.toString()) as ProjectWorkspaceDocument;
  let roundTrip = source;
  for (let pass = 0; pass < 2; pass++)
    await withQaWorkspaceViaApi(page, request, async (w) => {
      const projectId = w.projectId!;
      const target = await (
        await request.get(
          process.env.QA_BACKEND_ORIGIN + "/api/state?projectId=" + encodeURIComponent(projectId),
        )
      ).json();
      if (pass === 0) {
        await seedDrawerActionsQaState(request, w);
        await openQaWorkspaceRoute(page, w);
        const header = page.getByTestId("project-header-control-group");
        await header.getByRole("button", { name: "Загрузить", exact: true }).click();
        const dialog = page.getByTestId("load-state-dialog");
        await dialog.locator('input[type="file"][accept=".json,application/json"]').setInputFiles(fixture!);
        const confirm = page.getByTestId("pending-load-dialog");
        await expect(confirm).toContainText(digest(source).slice(0, 12), { timeout: 60_000 });
        const applied = page.waitForResponse(response =>
          response.url().includes("/api/workspace-import") &&
          response.request().headers()["x-workspace-import-mode"] === "apply",
          { timeout: 90_000 },
        );
        await confirm.getByRole("button", { name: "Продолжить", exact: true }).click();
        const receipt = await applied;
        expect(receipt.status()).toBe(200);
        expect((await receipt.json()).sourceHash).toBe(digest(source));
        await expect(confirm).toBeHidden({ timeout: 90_000 });
      } else {
        await importWorkspace(request, projectId, roundTrip);
      }
      const base = process.env.QA_BACKEND_ORIGIN + "/api/state",
        query = "?projectId=" + encodeURIComponent(projectId);
      const exported = await request.get(base + "/workspace" + query);
      expect(exported.status()).toBe(200);
      roundTrip = Buffer.from(await exported.body());
      compareWorkspace(
        { ...original, state: { ...original.state, projectName: target.state.projectName } },
        JSON.parse(roundTrip.toString()),
      );
      const payload = await (await request.get(base + query)).json();
      const row = original.state.tasksData.find((t) => t.id === id)!;
      const view = {
        ...payload.viewState,
        ganttGroupFilterImplicitAll: false,
        ganttGroupFilterIds: [row.groupId],
        ganttResourceFilterIds: [original.state.assignments.find((a) => a.taskId === id)!.resourceId],
        ganttResourceFilterImplicitAll: false,
        ganttPresentationMode: "flat",
        ganttTimelineScale: "day",
        collapsedGroupIds: [],
        collapsedTopLevelEpicIds: [],
      };
      const setView = await request.patch(base + query, {
        data: {
          project: {
            name: payload.state.projectName,
            startDate: payload.state.projectStartDate,
            viewState: view,
          },
          changes: {},
          write: {
            changeId: crypto.randomUUID(),
            baseProjectRevision: payload.revision.projectRevision,
            baseViewRevision: payload.revision.viewRevision,
          },
        },
      });
      expect(setView.ok()).toBe(true);
      const businessWrites: string[] = [];
      const observeWrite = (request: import("@playwright/test").Request) => {
        if (request.method() !== "PATCH" || !request.url().includes("/api/state?")) return;
        const body = request.postDataJSON();
        if (Object.keys(body?.changes ?? {}).length || body?.write?.businessTouched) businessWrites.push(request.url());
      };
      page.on("request", observeWrite);
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 950 });
        await openQaWorkspaceRoute(page, w);
        await expect(page.getByRole("button", {name: "Расчёт актуален", exact: true})).toBeVisible({timeout: 90_000});
        await revealWorkingRow(page, id);
        await expect(page.locator('[data-task-row-id="' + id + '"] [data-gantt-bar]').first()).toHaveAttribute("data-working-day", "2026-12-08");
        const segment = page.locator('[data-task-segment-id="' + row.segments![0].id + '"]').first();
        await expect(segment).toHaveAttribute("title", /08.12–08.12/);
        await openTaskDrawerForTaskId(page, id);
        await expect(page.getByTestId("task-drawer")).toContainText("Прогноз: 2026-11-03");
        await expect(page.getByTestId("gantt-task-start-date-input")).toContainText(/08.12/);
        await closeTaskDrawer(page);
      }
      const final = await (await request.get(base + query)).json();
      page.off("request", observeWrite);
      expect(businessWrites).toEqual([]);
      expect(final.revision.projectRevision).toBe(payload.revision.projectRevision);
      expect(final.state.tasksData.find((t: { id: string }) => t.id === id).plannedDailyHours).toEqual({
        "2026-12-08": 2.5,
      });
    });
});

test("selected links and saved hours match the full export after reopening", async ({ page, request }) => {
  test.skip(!fixture, "Full owner export is supplied locally.");
  test.setTimeout(300_000);
  expect(process.env.QA_E2E_DB_PATH).toContain("qa-db-runs");
  page.setDefaultTimeout(20_000);
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    let fail = true;
    Worker.prototype.postMessage = function (
      message,
      ...rest: [(StructuredSerializeOptions | Transferable[])?]
    ) {
      if (fail && message?.intent?.taskId) {
        fail = false;
        throw new DOMException("Test worker dispatch failure");
      }
      Reflect.apply(send, this, [message, ...rest]);
    };
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const prefix = "task-scenario-1793721430591-",
    target = prefix + "582-1",
    day = "2026-12-16";
  const bytes = readFileSync(fixture!);
  const confirmed = await withQaWorkspaceViaApi(page, request, async (w) => {
    const projectId = w.projectId!;
    await importWorkspace(request, projectId, bytes);
    const base = process.env.QA_BACKEND_ORIGIN + "/api/state",
      query = "?projectId=" + projectId;
    const read = async () => (await request.get(base + query)).json();
    const exportWorkspace = async () =>
      (await (await request.get(base + "/workspace" + query)).json()) as ProjectWorkspaceDocument;
    const current = await read(),
      doc = await exportWorkspace(),
      task = doc.state.tasksData.find((t) => t.id === target)!;
    const similar = ["89-1", "101-1", "113-1"].map(suffix =>
      doc.state.tasksData.find(t => t.id === prefix + suffix)!);
    const view = {
      ...current.viewState,
      ganttGroupFilterImplicitAll: false,
      ganttGroupFilterIds: [task.groupId],
      ganttResourceFilterIds: [doc.state.assignments.find((a) => a.taskId === target)!.resourceId],
      ganttResourceFilterImplicitAll: false,
      ganttPresentationMode: "grouped",
      ganttTimelineScale: "day",
      collapsedGroupIds: [],
      collapsedTopLevelEpicIds: similar.flatMap(t => t.parentId ? [t.parentId] : []),
    };
    expect(
      (
        await request.patch(base + query, {
          data: {
            project: { name: doc.state.projectName, startDate: doc.state.projectStartDate, viewState: view },
            changes: {},
            write: {
              changeId: crypto.randomUUID(),
              baseProjectRevision: current.revision.projectRevision,
              baseViewRevision: current.revision.viewRevision,
            },
          },
        })
      ).ok(),
    ).toBe(true);
    await page.setViewportSize({ width: 390, height: 900 });
    await openQaWorkspaceRoute(page, w);
    await revealWorkingRow(page, target);
    for (const neighbor of similar) await expect(page.locator('[data-task-row-id="' + neighbor.id + '"]')).toHaveCount(0);
    await openTaskDrawerForTaskId(page, target);
    const choose = async () => {
      await page.getByTestId("gantt-task-start-date-input").click();
      await page.locator('[data-calendar-day-key="' + day + '"]').click();
    };
    await choose();
    const retry = page.getByRole("button", { name: "Повторить расчёт переноса" });
    await expect(retry).toBeVisible();
    expect((await read()).revision.projectRevision).toBe(current.revision.projectRevision);
    await retry.click();
    const dialog = page.getByRole("dialog", { name: "Перенос работы" });
    const keep = dialog
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Сохранить даты соседей" }) });
    const ids = [prefix + "101-1", prefix + "113-1"];
    for (const id of ids) await expect(keep.locator('button[title="' + id + '"]')).toHaveCount(1);
    await expect(keep.locator('button[title="' + prefix + '89-1"]')).toHaveCount(0);
    const reason = keep.locator('button[title="' + ids[0] + '"]');
    await reason.click();
    await expect(page.getByTestId("task-drawer")).toHaveAttribute("data-task-id", ids[0]);
    await page.getByRole("button", { name: "Вернуться к вариантам" }).click();
    await expect(reason).toBeFocused();
    for (const neighbor of similar) {
      const link = keep.locator('[data-inspect-task-id="' + neighbor.id + '"]');
      await expect(link).toHaveText(neighbor.name);
      await expect(link.locator("..")).toContainText(neighbor.id);
      await link.click();
      await expect(page.getByTestId("task-drawer")).toHaveAttribute("data-task-id", neighbor.id);
      await page.getByRole("button", { name: "Вернуться к вариантам" }).click();
      await expect(link).toBeFocused();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await dialog.getByRole("button", { name: "Отмена" }).click();
    expect((await read()).revision.projectRevision).toBe(current.revision.projectRevision);
    const beforeMove = await exportWorkspace();
    await choose();
    const patch = page.waitForRequest(
      (r) => r.method() === "PATCH" && !!r.postData()?.includes("manual-move-"),
    );
    await keep.getByRole("button", { name: /^Снять перечисленные связи и перенести/ }).click();
    const proposed = (await patch).postDataJSON().changes.tasks.upsert;
    expect(proposed.map((t: { id: string }) => t.id)).toEqual([target]);
    await expect(page.getByText("Перенос сохранён.", { exact: true })).toBeVisible({ timeout: 90_000 });
    const stored = await read();
    expect(stored.revision.projectRevision).toBe(current.revision.projectRevision + 1);
    const saved = stored.state.tasksData.find((t: { id: string }) => t.id === target);
    expect(saved.dependencies).toEqual(task.dependencies.filter((d) => !ids.includes(d.predecessorId)));
    expect(saved.segments.map((seg: { id: string; loadHours: number }) => [seg.id, seg.loadHours])).toEqual(
      task.segments!.map((s) => [s.id, s.loadHours]),
    );
    expect(saved.segments.map((seg: { startDate: string }) => seg.startDate.slice(0, 10))).toEqual([
      day,
      "2026-12-17",
    ]);
    const changedKeys = Object.keys(saved).filter((k) => !isDeepStrictEqual(Reflect.get(task, k), saved[k]));
    for (const key of changedKeys) {
      expect([
        "dependencies",
        "manualStartDay",
        "startDate",
        "segments",
        "plannedDailyHours",
        "planningHistory",
        "breakDates",
        "manualWorkingDates",
      ]).toContain(key);
      expect(saved[key]).toEqual(proposed[0][key]);
    }
    await page.reload();
    await revealWorkingRow(page, target);
    await openTaskDrawerForTaskId(page, target);
    await expect(page.getByTestId("gantt-task-start-date-input")).toContainText(/16.12/);
    const after = await exportWorkspace();
    compareWorkspace(
      {
        ...beforeMove,
        state: {
          ...beforeMove.state,
          tasksData: beforeMove.state.tasksData.map((t) => (t.id === target ? saved : t)),
        },
      },
      after,
    );
    expect(after.state.tasksData.reduce((sum, t) => sum + t.dependencies.length, 0)).toBe(9538);
    mkdirSync("tmp/manual-move-measures", { recursive: true });
    writeFileSync("tmp/manual-move-measures/full-export-delta.json", JSON.stringify({
      projectId, target, frontend: page.url(), sourceSha256: digest(bytes), removedPredecessorIds: ids,
      revisionBefore: current.revision.projectRevision, revisionAfter: stored.revision.projectRevision,
      fields: Object.fromEntries(changedKeys.map((key) => [key, {
        before: Reflect.get(task, key), proposed: proposed[0][key], saved: saved[key],
        reopenedExport: Reflect.get(after.state.tasksData.find((t) => t.id === target)!, key),
      }])),
    }, null, 2));
    expect(errors).toEqual([]);
    return after;
  });
  await withQaWorkspaceViaApi(page, request, async (w) => {
    const projectId = w.projectId!;
    const url = process.env.QA_BACKEND_ORIGIN + "/api/state";
    const query = "?projectId=" + encodeURIComponent(projectId);
    const targetName = (await (await request.get(url + query)).json()).state.projectName;
    await importWorkspace(request, projectId, Buffer.from(JSON.stringify(confirmed)));
    const restored = await (await request.get(url + "/workspace" + query)).json();
    compareWorkspace({ ...confirmed, state: { ...confirmed.state, projectName: targetName } }, restored);
    await openQaWorkspaceRoute(page, w);
    await revealWorkingRow(page, target);
    await openTaskDrawerForTaskId(page, target);
    await expect(page.getByTestId("gantt-task-start-date-input")).toContainText(/16.12/);
    expect(errors).toEqual([]);
  });
});

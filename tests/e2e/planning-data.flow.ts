import { mkdirSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { seedTimelineHelicopterQaState, withQaWorkspaceViaApi } from "./helpers";

test("planning data links preserve hidden task context and recheck after save", async ({ page, request }) => {
  test.setTimeout(180_000);
  mkdirSync("tmp/planning-data-implementation/browser", { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error" && !/503|favicon/i.test(message.text())) errors.push(message.text()); });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    await seedTimelineHelicopterQaState(request, workspace);
    const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
    const seeded = await (await request.get(stateUrl)).json();
    const tasks = seeded.state.tasksData as Array<Record<string, unknown>>;
    const sourceTask = tasks.find(task => task.id === "qa-task-1")!;
    const bulk = Array.from({ length: 539 }, (_, index) => ({ ...sourceTask, id: `qa-bulk-${index}`, name: index === 0 ? "QA Task 1" : `QA Bulk ${index}`, order: index + 2, status: "in-progress", progress: 0, workPlan: { source: "manual" }, remainingHours: null, remainingUnits: null }));
    const save = await request.put(stateUrl, { data: {
      state: { ...seeded.state, projectStartDate: seeded.state.projectStartDate.slice(0, 10) + "T12:00:00.000Z",
        assignments: [...seeded.state.assignments, ...bulk.map(task => ({ ...seeded.state.assignments[0], taskId: task.id }))],
        groups: seeded.state.groups.map((group: Record<string, unknown>) => ({ ...group, isCollapsed: true })),
        tasksData: [...bulk, ...tasks.map(task => task.id === "qa-task-1" ? { ...task, status: "in-progress", progress: 0, workPlan: { source: "manual" }, remainingHours: null, remainingUnits: null }
          : { ...task, isCollapsed: true })],
      },
      viewState: { ...seeded.viewState, collapsedGroupIds: ["qa-group-1"], collapsedTopLevelEpicIds: ["qa-epic-1"], ganttGroupFilterImplicitAll: false, ganttGroupFilterIds: [], ganttResourceFilterImplicitAll: false, ganttResourceFilterIds: [] },
    } });
    expect(save.ok()).toBe(true);
    await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=planning`);
    await expect(page.getByTestId("period-planning-panel")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("button", { name: "Расчёт актуален", exact: true })).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1200);
    await page.getByTestId("period-kind-custom").click();
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
    await page.getByTestId("period-planning-preview").click();
    const list = page.getByRole("region", { name: "Вопросы к данным" });
    await expect(list).toBeVisible({ timeout: 60_000 });
    await expect(list.getByRole("heading", { level: 2 })).toContainText("Вопросы для расчёта: 540");
    await expect(list.getByRole("button", { name: /Открыть поле задачи/ })).toHaveCount(20);
    await list.getByRole("button", { name: /Показать ещё 20 параметров/ }).click();
    await expect(list.getByRole("button", { name: /Открыть поле задачи/ })).toHaveCount(40);
    await page.screenshot({ path: "tmp/planning-data-implementation/browser/data-list-540.png", fullPage: true });
    const search = list.getByRole("textbox", { name: "Поиск по блокирующим вопросам" });
    await search.fill("QA Task 1");
    await page.screenshot({ path: "tmp/planning-data-implementation/browser/data-list-desktop.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: "tmp/planning-data-implementation/browser/data-list-390.png", fullPage: true });
    await list.locator('[data-planning-target-id="qa-task-1"]').click();
    const drawer = page.getByTestId("task-drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAttribute("data-task-id", "qa-task-1");
    await expect(drawer.getByLabel("Осталось, часы", { exact: true })).toBeFocused();
    await page.screenshot({ path: "tmp/planning-data-implementation/browser/target-drawer-390.png", fullPage: true });
    let failedSaveAttempts = 0;
    await page.route(stateUrl, async route => {
      if (route.request().method() !== "GET") {
        failedSaveAttempts += 1;
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "QA: сохранение недоступно" }) });
      }
      else await route.continue();
    });
    await drawer.getByLabel("Осталось, часы", { exact: true }).fill("4");
    await drawer.getByLabel("Осталось, часы", { exact: true }).press("Enter");
    await expect(page.getByTestId("workspace-save-status-segment")).toHaveAttribute("data-save-status", "error", { timeout: 30_000 });
    await page.keyboard.press("Escape");
    await page.getByTestId("planning-data-return").click();
    await expect(list.getByRole("button", { name: "Проверить данные снова" })).toBeDisabled();
    await expect(list).toContainText("Осталось, часы");
    // Exhaust automatic retries before checking the separate manual-retry path.
    await expect.poll(() => failedSaveAttempts).toBe(3);
    await expect(page.getByTestId("workspace-save-status-segment")).toHaveAttribute("data-save-status", "error");
    await page.unroute(stateUrl);
    await list.locator('[data-planning-target-id="qa-task-1"]').click();
    await expect(drawer).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByTestId("workspace-save-status-segment").getByRole("button", { name: "Повторить" }).click();
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await page.getByTestId("planning-data-return").click();
    await expect(search).toHaveValue("QA Task 1");
    await expect(list).toContainText("Исходные данные изменились");
    await expect(list).toContainText("Осталось, часы");
    await page.route(stateUrl, async route => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "QA: проверка недоступна" }) }));
    await list.getByRole("button", { name: "Проверить данные снова" }).click();
    await expect(list.getByRole("status")).toContainText(/недоступ|Не удалось|Failed/i);
    await expect(list).toContainText("Осталось, часы");
    await page.unroute(stateUrl);
    await list.getByRole("button", { name: "Проверить данные снова" }).click();
    await expect(list.locator('[data-planning-target-id="qa-task-1"]')).toHaveCount(0, { timeout: 60_000 });
    await expect(list.locator('[data-planning-target-id="qa-bulk-0"]')).toHaveCount(1);
    await expect(search).toHaveValue("QA Task 1");
    const final = await (await request.get(stateUrl)).json();
    expect(final.state.tasksData.find((task: Record<string, unknown>) => task.id === "qa-task-1").remainingHours).toBe(4);
    expect(final.viewState.collapsedGroupIds).toEqual(["qa-group-1"]);
    expect(final.viewState.collapsedTopLevelEpicIds).toEqual(["qa-epic-1"]);
    expect(final.viewState.ganttGroupFilterIds).toEqual([]);
    expect(errors).toEqual([]);
  });
});

for (const kind of ["norm", "rate-missing", "rate-existing", "service"] as const) {
  test(`planning data links open exact ${kind} catalog context without writing`, async ({ page, request }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error" && !/favicon/i.test(message.text())) errors.push(message.text()); });
    if (kind.startsWith("rate")) await page.addInitScript(() => {
      // Historical invalid rates cannot be written through the validated API.
      // Inject them only into the isolated calculation input; the catalog remains real.
      const original = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function(message: { type?: string; snapshot?: { resources: Array<{ hourlyRate: number }>; resourceRates: Array<{ hourlyRate: number }> } }, transfer?: Transferable[] | StructuredSerializeOptions) {
        if (message.type === "run-period" && message.snapshot) message = { ...message, snapshot: { ...message.snapshot,
          resources: message.snapshot.resources.map(resource => ({ ...resource, hourlyRate: -1 })),
          resourceRates: message.snapshot.resourceRates.map(rate => ({ ...rate, hourlyRate: -1 })),
        } };
        return original.call(this, message, Array.isArray(transfer) ? { transfer } : transfer);
      };
    });
    await withQaWorkspaceViaApi(page, request, async workspace => {
      await seedTimelineHelicopterQaState(request, workspace);
      const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
      const seeded = await (await request.get(stateUrl)).json();
      const state = { ...seeded.state, projectStartDate: seeded.state.projectStartDate.slice(0, 10) + "T12:00:00.000Z",
        tasksData: seeded.state.tasksData.map((task: Record<string, unknown>) => task.id === "qa-task-1" ? { ...task, progress: 0,
          workPlan: kind === "norm" ? undefined : { source: "manual" },
          ...(kind.startsWith("rate") ? { remainingHours: 7, status: "in-progress" } : {}),
          ...(kind === "norm" ? { taskTypeId: "qa-type", workUnits: 1, work: null } : {}),
        } : task),
        ...(kind === "norm" ? { taskTypes: [{ id: "qa-type", name: "Проверка", preferredRoleIds: [] }], workNorms: [] } : {}),
        ...(kind.startsWith("rate") ? { assignments: seeded.state.assignments.map((assignment: Record<string, unknown>) => ({ ...assignment, actualHours: 1, actualDaily: { [seeded.state.projectStartDate.slice(0, 10)]: 1 } })),
          resources: seeded.state.resources,
          resourceRates: kind === "rate-existing" ? [{ id: "qa-rate-invalid", resourceId: "qa-resource-1", effectiveDate: seeded.state.projectStartDate, hourlyRate: 1000 }] : [{ id: "qa-rate-future", resourceId: "qa-resource-1", effectiveDate: "2099-01-01", hourlyRate: 1000 }] } : {}),
        ...(kind === "service" ? { serviceExpenses: [{ id: "qa-service-plan", name: "Аренда", date: seeded.state.projectStartDate, amount: 100, kind: "plan" },
          { id: "qa-service-fact", name: "Аренда", date: seeded.state.projectStartDate, amount: 100, kind: "actual" }] } : {}),
      };
      const seedResponse = await request.put(stateUrl, { data: { state, viewState: seeded.viewState } });
      expect(seedResponse.ok(), await seedResponse.text()).toBe(true);
      await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=planning`);
      await expect(page.getByTestId("period-planning-panel")).toBeVisible({ timeout: 60_000 });
      await page.getByTestId("period-kind-custom").click();
      if (kind !== "norm") await page.getByTestId("period-planning-budget-total").fill("10000");
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
      await page.getByTestId("period-planning-preview").click();
      const list = page.getByRole("region", { name: "Вопросы к данным" });
      await expect(list).toBeVisible({ timeout: 60_000 });
      const before = await (await request.get(stateUrl)).json();
      if (kind === "norm") await list.getByRole("button", { name: "Норматив типа задачи →" }).first().click();
      else await list.getByRole("button", { name: "Открыть запись каталога →" }).first().click();
      const target = kind === "norm" ? page.locator('[data-planning-norm="qa-type"] [title="Минут на единицу"]')
        : kind === "service" ? page.locator('[data-planning-service="qa-service-plan"]')
        : kind === "rate-existing" ? page.locator('[data-planning-rate="qa-rate-invalid"] [data-planning-rate-value]')
        : page.locator('[id="team-editor-qa-resource-1"] [aria-label="Редактор ставки"] input').first();
      await expect(target).toBeFocused();
      await page.screenshot({ path: `tmp/planning-data-implementation/browser/catalog-${kind}.png`, fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await target.scrollIntoViewIfNeeded();
      await expect(target).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: `tmp/planning-data-implementation/browser/catalog-${kind}-390.png`, fullPage: true });
      await page.getByTestId("planning-data-return").click();
      await expect(list).toBeVisible();
      expect(errors).toEqual([]);
      const after = await (await request.get(stateUrl)).json();
      expect(after.state).toEqual(before.state);
      expect(after.revision.projectRevision).toBe(before.revision.projectRevision);
    });
  });
}

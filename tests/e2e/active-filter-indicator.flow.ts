import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { openQaWorkspaceRoute, seedTimelineHelicopterQaState, withQaWorkspaceViaApi } from "./helpers";

for (const width of [1280, 390]) {
  test(`PR smoke: active filter indicator follows applied conditions at ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    const artifacts = path.join(".agent-optimization/outputs/browser-oracles", process.env.QA_E2E_DIST_KEY ?? "local", "active-filter");
    mkdirSync(artifacts, { recursive: true });

    await withQaWorkspaceViaApi(page, request, async workspace => {
      const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${workspace.projectId}`;
      const initial = await request.get(stateUrl);
      expect(initial.ok()).toBe(true);
      const payload = await initial.json();
      const groups = ["Первая", "Вторая"].map((name, index) => ({ id: `qa-g${index}`, name: `QA ${name} группа`, color: "#FFD200", order: index, isCollapsed: false }));
      const resources = ["Первый", "Второй"].map((firstName, index) => ({ id: `qa-r${index}`, firstName, lastName: "QA", nickname: "", telegramTag: "", roleId: null, color: "#E5E7EB", maxUnits: 40, hourlyRate: 0, isActive: true }));
      const tasksData = ["todo", "todo", "done"].map((status, index) => ({
        id: `qa-t${index}`, name: `QA задача ${index}`, startDate: payload.state.projectStartDate,
        duration: 1, dependencies: [], status, groupId: groups[index === 1 ? 1 : 0].id,
        parentId: null, isParent: false, isMilestone: false, isCollapsed: false, level: 0, order: index, progress: 0,
      }));
      const seeded = await request.put(stateUrl, { data: {
        state: { ...payload.state, groups, tasksData, resources, assignments: [{ taskId: "qa-t0", resourceId: "qa-r0", units: 100, actualHours: 0 }] },
        viewState: { ...payload.viewState, ganttGroupFilterIds: [], ganttGroupFilterImplicitAll: true,
          ganttResourceFilterIds: [], ganttResourceFilterImplicitAll: true, ganttIncludeUnassigned: false,
          taskViewShowCompleted: true, ganttPresentationMode: "grouped" },
      } });
      expect(seeded.ok()).toBe(true);
      await openQaWorkspaceRoute(page, workspace);
      const filter = page.getByTestId("task-view-filter-button");
      const dialog = page.getByText("Фильтр задач", { exact: true }).locator("..").locator("..");
      const completed = dialog.getByRole("checkbox", { name: "Показывать завершенные задачи и группы", exact: true });
      const apply = async () => { await dialog.getByRole("button", { name: "Применить", exact: true }).click(); await expect(dialog).toBeHidden(); };
      const reset = async () => { await filter.click(); await dialog.getByRole("button", { name: "Сбросить", exact: true }).click(); await apply(); await expect(filter).toHaveAttribute("data-filter-active", "false"); };

      await expect(filter).toHaveAttribute("data-filter-active", "false");
      await expect(filter).toHaveAttribute("aria-label", "Фильтр: ограничений нет");
      expect(await filter.getAttribute("aria-pressed")).toBeNull();
      const idleBox = await filter.boundingBox();
      await filter.press("Enter");
      await expect(dialog).toBeVisible();
      await completed.uncheck();
      await expect(filter).toHaveAttribute("data-filter-active", "false");
      await dialog.getByRole("button", { name: "Отмена", exact: true }).click();
      await expect(filter).toHaveAttribute("data-filter-active", "false");

      await filter.click(); await completed.uncheck(); await apply();
      await expect(filter).toHaveAttribute("data-filter-active", "true");
      await expect(filter).toHaveAttribute("data-filter-kind", "completed");
      await expect(filter).toHaveAttribute("title", "Фильтр: скрыты завершённые задачи и группы");
      const activeBox = await filter.boundingBox();
      expect(activeBox?.width).toBe(idleBox?.width); expect(activeBox?.height).toBe(idleBox?.height);
      await expect(filter.locator("svg")).toHaveAttribute("fill", "none");
      await expect(filter.getByTestId("task-view-filter-dot")).toBeVisible();
      await expect(filter.locator("span.bg-brand-yellow")).toHaveCount(0);
      await page.screenshot({ path: path.join(artifacts, `completed-only-${width}.png`) });
      await filter.click(); await dialog.getByRole("button", { name: "Сбросить", exact: true }).click();
      await expect(filter).toHaveAttribute("data-filter-active", "true");
      await dialog.getByRole("button", { name: "Закрыть", exact: true }).click();
      await expect(filter).toHaveAttribute("data-filter-active", "true");
      await reset();

      await filter.click(); await dialog.getByRole("checkbox", { name: "QA Вторая группа", exact: true }).uncheck(); await apply();
      await expect(filter).toHaveAttribute("data-filter-active", "true");
      await expect(filter).toHaveAttribute("data-filter-kind", "filtered");
      await expect(filter.locator("svg")).toHaveAttribute("fill", "currentColor");
      expect(await filter.locator("span.bg-brand-yellow").evaluate(el => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 210, 0)");
      await expect(filter.getByTestId("task-view-filter-dot")).toHaveCount(0);
      await page.screenshot({ path: path.join(artifacts, `gantt-active-${width}.png`) });
      await filter.click(); await completed.uncheck(); await apply();
      await expect(filter).toHaveAttribute("data-filter-kind", "filtered");
      await filter.click(); await dialog.getByRole("checkbox", { name: "QA Вторая группа", exact: true }).check(); await apply();
      await expect(filter).toHaveAttribute("data-filter-kind", "completed");
      await filter.click(); await completed.check(); await apply();
      await expect(filter).toHaveAttribute("data-filter-active", "false");
      await filter.click(); await dialog.getByRole("checkbox", { name: "Без сотрудника", exact: true }).uncheck(); await apply();
      await expect(filter).toHaveAttribute("data-filter-active", "true");
      await reset();
      await filter.click(); await dialog.getByRole("checkbox", { name: /Первый/ }).uncheck(); await apply();
      await expect(filter).toHaveAttribute("data-filter-active", "true");
      await reset();
      await filter.click(); await dialog.getByRole("button", { name: "Сбросить все", exact: true }).nth(1).click(); await apply();
      await expect(filter).toHaveAttribute("data-filter-active", "true");
      await expect(page.locator("[data-task-row-id]")).toHaveCount(0);
      await reset();

      await filter.click(); await completed.uncheck(); await apply();
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
      await page.reload(); await expect(filter).toHaveAttribute("data-filter-active", "true");
      await expect(filter).toHaveAttribute("data-filter-kind", "completed");
      await page.getByRole("button", { name: "Плоский", exact: true }).click();
      await expect(filter).toHaveAttribute("data-filter-active", "true");
      await expect(filter).toHaveAttribute("data-filter-kind", "completed");
      await page.screenshot({ path: path.join(artifacts, `flat-active-${width}.png`) });
      await page.getByTestId("project-tab-timeline").click();
      await expect(filter).toHaveAttribute("data-filter-active", "true");
      await expect(filter).toHaveAttribute("data-filter-kind", "completed");
      await page.screenshot({ path: path.join(artifacts, `timeline-active-${width}.png`) });
      await reset();
      await expect(filter.locator("svg")).toHaveAttribute("fill", "none");
      await expect(filter.locator("span.absolute")).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  });
}

test("PR smoke: active filter indicator respects planning navigation bypass per view", async ({ page, request }) => {
  await withQaWorkspaceViaApi(page, request, async workspace => {
    await seedTimelineHelicopterQaState(request, workspace);
    const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${workspace.projectId}`;
    const payload = await (await request.get(stateUrl)).json();
    const seeded = await request.put(stateUrl, { data: {
      state: { ...payload.state, tasksData: payload.state.tasksData.map((task: { id: string }) => task.id === "qa-task-1"
        ? { ...task, status: "in-progress", progress: 0, workPlan: { source: "manual" }, remainingHours: null, remainingUnits: null } : task) },
      viewState: { ...payload.viewState, ganttGroupFilterImplicitAll: false, ganttGroupFilterIds: [], ganttPresentationMode: "grouped" },
    } });
    expect(seeded.ok()).toBe(true);
    await openQaWorkspaceRoute(page, workspace, "planning");
    await expect(page.getByRole("button", { name: "Расчёт актуален", exact: true })).toBeVisible();
    await page.getByTestId("period-kind-custom").click();
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено");
    await page.getByTestId("period-planning-preview").click();
    const issues = page.getByRole("region", { name: "Вопросы к данным" });
    await expect(issues).toBeVisible();
    await issues.locator('[data-planning-target-id="qa-task-1"]').click();
    await expect(page.getByTestId("task-drawer")).toBeVisible();
    const filter = page.getByTestId("task-view-filter-button");
    await expect(filter).toHaveAttribute("data-filter-active", "false");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Плоский", exact: true }).click();
    await expect(filter).toHaveAttribute("data-filter-active", "true");
    await page.getByRole("button", { name: "Иерархия", exact: true }).click();
    await expect(filter).toHaveAttribute("data-filter-active", "false");
    await page.getByTestId("project-tab-timeline").click();
    await expect(filter).toHaveAttribute("data-filter-active", "false");
  });
});

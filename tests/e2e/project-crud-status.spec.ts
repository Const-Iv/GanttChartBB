import { expect, test } from "@playwright/test";

import {
  openQaWorkspaceRoute,
  openTasksTab,
  seedTimelineHelicopterQaState,
  withQaWorkspaceViaApi,
} from "./helpers";

const getProjectRowById = (projectId: string) =>
  `tbody tr:has-text("${projectId}")`;

test("Project CRUD/status smoke: create -> edit -> archive -> delete", async ({ page, request }) => {
  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    if (!workspace.projectId) {
      throw new Error("QA project id was not resolved from URL.");
    }
    const projectId = workspace.projectId;

    await openQaWorkspaceRoute(page, workspace);
    await expect(page.getByRole("button", { name: "Гант", exact: true })).toBeVisible({ timeout: 60_000 });
    await openTasksTab(page);
    await expect(page.getByTestId("project-panel-gantt")).toBeVisible({ timeout: 30_000 });

    await page.goto("/gant/", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Проекты", exact: true })).toBeVisible();

    const rowSelector = getProjectRowById(projectId);
    const row = page.locator(rowSelector).first();
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row).toContainText(workspace.projectName);

    const statusCheckbox = row.getByLabel("Статус проекта");
    await expect(statusCheckbox).toBeChecked();
    await statusCheckbox.click();
    const archiveAcknowledge = page.locator(
      "label:has-text('Понимаю последствия и хочу продолжить.') input[type='checkbox']",
    );
    await expect(archiveAcknowledge).toBeVisible();
    await archiveAcknowledge.click();
    await page.getByRole("button", { name: "Подтвердить" }).click();
    await expect.poll(async () => row.getByLabel("Статус проекта").isChecked()).toBe(false);

    await page.getByLabel("Фильтр по статусу", { exact: true }).selectOption("archived");
    await expect(row).toBeVisible({ timeout: 15_000 });

    const deleteButton = row.locator("button[title='Удалить проект']").first();
    await deleteButton.click();
    const deleteAcknowledge = page.locator(
      "label:has-text('Понимаю, что все данные будут удалены безвозвратно.') input[type='checkbox']",
    );
    await expect(deleteAcknowledge).toBeVisible();
    await deleteAcknowledge.click();
    const deleteModal = page.locator("div:has(> h3:text-is('Удалить проект?'))").first();
    await expect(deleteModal).toBeVisible();
    await deleteModal.getByRole("button", { name: "Удалить проект" }).click();

    await expect.poll(async () => page.locator(rowSelector).count()).toBe(0);
  });
});

test("Project open smoke: read-only open does not save state", async ({ page, request }) => {
  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedTimelineHelicopterQaState(request, workspace);

    const stateWriteRequests: Array<{ method: string; pathname: string }> = [];
    page.on("request", (requestEvent) => {
      const url = new URL(requestEvent.url());
      const method = requestEvent.method();
      if (!url.pathname.endsWith("/api/state") || method === "GET" || method === "OPTIONS") {
        return;
      }
      stateWriteRequests.push({ method, pathname: url.pathname });
    });

    await openQaWorkspaceRoute(page, workspace);
    await expect(page.getByTestId("project-panel-gantt")).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1_500);

    await page.goto("/gant/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Проекты", exact: true })).toBeVisible();
    await page.waitForTimeout(500);

    expect(stateWriteRequests).toEqual([]);
  });
});

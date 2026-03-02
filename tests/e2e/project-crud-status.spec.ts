import { expect, test } from "@playwright/test";

import { withQaWorkspace } from "./helpers";

const getProjectRowById = (projectId: string) =>
  `tbody tr:has-text("${projectId}")`;

test("Project CRUD/status smoke: create -> edit -> archive -> delete", async ({ page }) => {
  await withQaWorkspace(page, async (workspace) => {
    if (!workspace.projectId) {
      throw new Error("QA project id was not resolved from URL.");
    }
    const projectId = workspace.projectId;

    await expect(page.getByRole("button", { name: "Гант", exact: true })).toBeVisible({ timeout: 60_000 });
    const addGroupButton = page.getByRole("button", { name: /Добавить группу/i }).first();
    await expect(addGroupButton).toBeVisible({ timeout: 30_000 });
    await addGroupButton.click();
    await expect(page.locator('input[title="Изменить цвет группы"]').first()).toBeVisible({ timeout: 30_000 });

    await page.goto("/gant/", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Проекты" })).toBeVisible();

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

    await page.getByLabel("Фильтр по статусу").selectOption("archived");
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

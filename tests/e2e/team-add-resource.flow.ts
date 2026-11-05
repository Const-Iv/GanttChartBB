import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

import { openQaWorkspaceRoute, withQaWorkspaceViaApi } from "./helpers";

for (const initialCount of [35, 0]) {
  test(`PR smoke: added employee opens a visible focused editor (${initialCount} existing)`, async ({ page, request }) => {
    test.setTimeout(180_000);
    if (initialCount === 0) await page.setViewportSize({ width: 390, height: 844 });
    const artifacts = path.join(".agent-optimization/outputs/browser-oracles", process.env.QA_E2E_DIST_KEY ?? "local", "team-add-resource");
    mkdirSync(artifacts, { recursive: true });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error") errors.push(message.text());
    });
    await withQaWorkspaceViaApi(page, request, async workspace => {
      const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
      const initial = await request.get(stateUrl);
      expect(initial.ok()).toBe(true);
      const payload = await initial.json();
      const resources = Array.from({ length: initialCount }, (_, index) => ({
        id: `qa-employee-${index}`, firstName: `Сотрудник ${index}`, lastName: "QA", nickname: "", telegramTag: "",
        roleId: null, color: "#E5E7EB", maxUnits: 40, hourlyRate: 0, isActive: true,
      }));
      const seeded = await request.put(stateUrl, { data: {
        state: { ...payload.state, resources, resourceRates: [], resourceLoads: [], resourceCalendars: [],
          resourcePayments: [], assignments: [], roles: [{ id: "qa-role", name: "QA Роль", color: "#FFD200" }] },
        viewState: payload.viewState ?? null,
      } });
      expect(seeded.ok()).toBe(true);
      await openQaWorkspaceRoute(page, workspace);
      await page.getByTestId("project-tab-dict").click();
      await page.getByRole("button", { name: "Команда", exact: true }).click();
      if (initialCount > 0) {
        await page.getByTestId("team-overview-row").first().getByRole("button", { name: "Ещё", exact: true }).click();
        await page.locator("#team-actions-qa-employee-0").getByRole("button", { name: "Изменить", exact: true }).click();
      }
      await page.screenshot({ path: path.join(artifacts, `before-add-${initialCount}.png`) });
      await page.getByRole("button", { name: "+ Добавить сотрудника", exact: true }).click();
      await expect(page.getByTestId("team-overview-row")).toHaveCount(initialCount + 1);
      const editor = page.getByTestId("team-editor-row");
      await expect(editor).toHaveCount(1);
      const firstName = editor.getByRole("textbox", { name: /^Имя сотрудника/ });
      await expect(firstName).toBeFocused();
      await expect(firstName).toBeInViewport();
      await expect.poll(() => firstName.evaluate(input => {
        const rect = input.getBoundingClientRect();
        const bounds = input.closest('[data-testid="team-table-scroll"]')!.getBoundingClientRect();
        const active = input as HTMLInputElement;
        return rect.top >= bounds.top + 28 && rect.bottom <= bounds.bottom && active.selectionStart === 0 && active.selectionEnd === active.value.length;
      })).toBe(true);
      await page.screenshot({ path: path.join(artifacts, `after-add-${initialCount}.png`) });
      await firstName.fill("Анна");
      const lastName = editor.getByRole("textbox", { name: /^Фамилия сотрудника/ });
      await lastName.fill("Проверка");
      await expect(lastName).toBeFocused();
      const role = editor.getByRole("combobox", { name: /^Роль сотрудника/ });
      await role.focus();
      await role.selectOption("qa-role");
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
      await expect(role).toBeFocused();
      const readState = async () => {
        const response = await request.get(stateUrl);
        expect(response.ok()).toBe(true);
        return (await response.json()).state;
      };
      await expect.poll(async () => {
        const saved = await readState();
        return saved.resources.some((resource: { firstName: string; lastName: string }) => resource.firstName === "Анна" && resource.lastName === "Проверка");
      }).toBe(true);
      const saved = await readState();
      const employee = saved.resources.find((resource: { firstName: string }) => resource.firstName === "Анна");
      for (const key of ["resourceRates", "resourceLoads", "resourceCalendars"]) {
        expect(saved[key].filter((entry: { resourceId: string }) => entry.resourceId === employee.id)).toHaveLength(1);
      }
      const actions = page.locator(`#team-actions-${employee.id}`);
      await expect(page.getByTestId("team-actions-row")).toHaveCount(1);
      await actions.getByRole("button", { name: "Скрыть правки", exact: true }).click();
      await expect(editor).toHaveCount(0);
      await actions.getByRole("button", { name: "Изменить", exact: true }).click();
      await expect(editor).toHaveCount(1);
      const auxiliaryPanel = initialCount > 0
        ? page.getByRole("textbox", { name: "Ставка за час", exact: true })
        : page.getByText("Часы/день", { exact: true });
      await actions.getByRole("button", { name: initialCount > 0 ? "История ставок" : "Календарь", exact: true }).click();
      await expect(auxiliaryPanel).toHaveCount(1);
      await page.getByRole("button", { name: "+ Добавить сотрудника", exact: true }).focus();
      await page.getByRole("button", { name: "+ Добавить сотрудника", exact: true }).press("Enter");
      await expect(page.getByTestId("team-overview-row")).toHaveCount(initialCount + 2);
      await expect(firstName).toHaveValue("Новый");
      await expect(firstName).toBeFocused();
      await expect(firstName).toBeInViewport();
      await expect(auxiliaryPanel).toHaveCount(0);
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 60_000 });
      await expect.poll(async () => (await readState()).resources.length).toBe(initialCount + 2);
      const restored = await readState();
      expect(restored.resources.find((resource: { id: string }) => resource.id === employee.id))
        .toMatchObject({ firstName: "Анна", lastName: "Проверка", roleId: "qa-role" });
      await page.getByTestId("project-tab-dict").click();
      await page.getByRole("button", { name: "Команда", exact: true }).click();
      const restoredRow = page.getByTestId("team-overview-row").filter({ hasText: "Анна" }).filter({ hasText: "Проверка" });
      await expect(restoredRow).toHaveCount(1);
      await expect(restoredRow).toContainText("QA Роль");
      await restoredRow.getByRole("button", { name: "Ещё", exact: true }).click();
      await actions.getByRole("button", { name: "Изменить", exact: true }).click();
      await expect(firstName).toHaveValue("Анна");
      await expect(lastName).toHaveValue("Проверка");
      await expect(editor.getByRole("combobox", { name: /^Роль сотрудника/ })).toHaveValue("qa-role");
    });
    expect(errors).toEqual([]);
  });
}

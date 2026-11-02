import { expect, test } from "@playwright/test";

import { formatProjectDateKey } from "../../src/lib/schedule/projectTimeZone";
import { openQaWorkspaceRoute, withQaWorkspaceViaApi } from "./helpers";

test("PR smoke: team rate update replaces a daily rate and persists history", async ({ page, request }) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(15_000);
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });

  await withQaWorkspaceViaApi(page, request, async workspace => {
    const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
    const loaded = await request.get(stateUrl);
    expect(loaded.ok()).toBe(true);
    const payload = await loaded.json();
    const today = formatProjectDateKey(new Date());
    const day = (offset: number) => formatProjectDateKey(new Date(new Date(`${today}T12:00:00.000Z`).getTime() + offset * 86_400_000));
    const yesterday = day(-1);
    const tomorrow = day(1);
    const resourceId = "qa-team-rate-resource";
    const seeded = await request.put(stateUrl, { data: {
      state: {
        ...payload.state,
        resources: [{ id: resourceId, firstName: "Ставка", lastName: "QA", nickname: "", telegramTag: "",
          roleId: null, color: "#FFD200", maxUnits: 40, hourlyRate: 0, isActive: true }],
        resourceRates: [
          { id: "qa-rate-yesterday", resourceId, effectiveDate: `${yesterday}T12:00:00.000Z`, hourlyRate: 7 },
          { id: "qa-rate-today", resourceId, effectiveDate: `${today}T12:00:00.000Z`, hourlyRate: 0 },
        ],
      },
      viewState: payload.viewState ?? null,
    } });
    expect(seeded.ok()).toBe(true);

    const readRates = async () => {
      const response = await request.get(stateUrl);
      expect(response.ok()).toBe(true);
      const body = await response.json();
      return (body.state.resourceRates as Array<{ resourceId: string; effectiveDate: string; hourlyRate: number }>)
        .filter(rate => rate.resourceId === resourceId)
        .map(rate => ({ date: formatProjectDateKey(new Date(rate.effectiveDate)), rate: rate.hourlyRate }))
        .sort((a, b) => a.date.localeCompare(b.date));
    };
    await openQaWorkspaceRoute(page, workspace);
    await page.getByTestId("project-tab-dict").click();
    await page.getByRole("button", { name: "Команда", exact: true }).click();
    await page.getByRole("row").filter({ hasText: "Ставка" }).filter({ hasText: "QA" })
      .getByRole("button", { name: "Ещё", exact: true }).click();
    const actions = page.locator(`#team-actions-${resourceId}`);
    await actions.getByRole("button", { name: "Изменить", exact: true }).click();
    const editor = page.locator(`#team-editor-${resourceId}`).getByRole("region", { name: "Редактор ставки", exact: true });
    const dateLabel = (date: string) => date.split("-").reverse().join(".");
    const submit = async (value: number, date: string) => {
      await editor.getByRole("spinbutton").fill(String(value));
      await editor.getByRole("textbox").fill(dateLabel(date));
      await editor.getByRole("button", { name: "Обновить", exact: true }).click();
    };

    await submit(12, today);
    await expect(editor.getByRole("alert")).toHaveCount(0);
    await expect.poll(readRates).toEqual([{ date: yesterday, rate: 7 }, { date: today, rate: 12 }]);
    await submit(15, today);
    await expect.poll(readRates).toEqual([{ date: yesterday, rate: 7 }, { date: today, rate: 15 }]);

    await actions.getByRole("button", { name: "История ставок", exact: true }).click();
    const history = page.locator('[data-planning-rate]').last().getByRole("textbox", { name: "Ставка за час", exact: true });
    await history.fill("16");
    await history.press("Tab");
    await expect.poll(readRates).toEqual([{ date: yesterday, rate: 7 }, { date: today, rate: 16 }]);
    await actions.getByRole("button", { name: "Изменить", exact: true }).click();

    await submit(20, tomorrow);
    await expect.poll(readRates).toEqual([{ date: yesterday, rate: 7 }, { date: today, rate: 16 }, { date: tomorrow, rate: 20 }]);
    await submit(9, yesterday);
    const confirmation = page.getByRole("heading", { name: "Подтверждение добавления", exact: true }).locator("..");
    await expect(confirmation).toBeVisible();
    const cancel = confirmation.getByRole("button", { name: "Отмена", exact: true });
    await cancel.focus();
    await expect(cancel).toBeFocused();
    await cancel.press("Enter");
    await expect(confirmation).toBeHidden();
    expect(await readRates()).toEqual([{ date: yesterday, rate: 7 }, { date: today, rate: 16 }, { date: tomorrow, rate: 20 }]);
    await submit(9, yesterday);
    await confirmation.getByRole("button", { name: "Подтвердить", exact: true }).click();
    await expect(confirmation).toBeHidden();
    const expected = [{ date: yesterday, rate: 9 }, { date: today, rate: 16 }, { date: tomorrow, rate: 20 }];
    await expect.poll(readRates).toEqual(expected);
    await page.screenshot({ path: test.info().outputPath("team-rate-update.png"), fullPage: true });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
    expect(await readRates()).toEqual(expected);
    await page.getByTestId("project-tab-dict").click();
    await page.getByRole("button", { name: "Команда", exact: true }).click();
    await page.getByRole("row").filter({ hasText: "Ставка" }).filter({ hasText: "QA" })
      .getByRole("button", { name: "Ещё", exact: true }).click();
    await actions.getByRole("button", { name: "История ставок", exact: true }).click();
    const restoredRates = page.getByRole("textbox", { name: "Ставка за час", exact: true });
    await expect(restoredRates).toHaveCount(3);
    for (const [index, value] of ["9", "16", "20"].entries()) {
      await expect(restoredRates.nth(index)).toHaveValue(value);
    }
  });

  expect(runtimeErrors).toEqual([]);
});

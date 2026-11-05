import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { createInitialSnapshot } from "../../src/lib/initialState";
import { serializeSnapshot } from "../../src/lib/api";
import { withQaWorkspaceViaApi, openQaWorkspaceRoute } from "./helpers";

test("budget reserve: cents, draft, reload, cutoff, base changes and read-only", async ({ page, request }) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(15_000);
  const evidenceDir = `tmp/budget-reserve-browser/${Date.now()}`;
  mkdirSync(evidenceDir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    if (!process.env.QA_E2E_DB_PATH) throw new Error("Isolated QA database required");
    const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${workspace.projectId}`;
    const load = async () => (await request.get(stateUrl)).json();
    const state = serializeSnapshot({ ...createInitialSnapshot(), projectName: workspace.projectName,
      tasksData: [], assignments: [], resources: [], resourceLoads: [], resourceRates: [],
      administrativeWorkloadNorms: [], administrativeWorkloadFacts: [], resourcePayments: [],
      serviceExpenses: [{ id: "qa-reserve-service", name: "QA План", kind: "plan", amount: 15748.45,
        date: new Date("2026-11-03T12:00:00Z") }] });
    expect((await request.put(stateUrl, { data: { state } })).ok()).toBe(true);
    await openQaWorkspaceRoute(page, workspace, "budget");
    const input = page.getByLabel("Резерв бюджета, %", { exact: true });
    const save = page.getByRole("button", { name: "Сохранить резерв", exact: true });
    const total = page.getByTestId("budget-with-reserve");
    await expect(input).toHaveValue("0");
    await expect(total).toHaveText("$15,748.45", { timeout: 60_000 });
    const before = (await load()).state;
    for (const invalid of ["", "-5", "abc", "1,2,3", "1e309"]) {
      await input.fill(invalid);
      await expect(save).toBeDisabled();
      await expect(input).toHaveAttribute("aria-invalid", "true");
      expect((await load()).state.planningPolicy.budgetReservePercent ?? 0).toBe(0);
    }
    await input.fill("15");
    await expect(page.getByTestId("budget-reserve-status")).toContainText("Черновик");
    await expect(page.getByTestId("budget-reserve-amount")).toHaveText("$2,362.27");
    await expect(total).toHaveText("$18,110.72");
    await input.focus();
    await page.keyboard.press("Tab");
    await expect(save).toBeFocused();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await load()).state.planningPolicy.budgetReservePercent).toBe(15);
    await expect(page.getByTestId("budget-reserve-status")).toHaveText("Сохранено");
    const after = (await load()).state;
    expect({ ...after, planningPolicy: undefined }).toEqual({ ...before, planningPolicy: undefined });
    await page.reload();
    await expect(input).toHaveValue("15");
    await expect(total).toHaveText("$18,110.72", { timeout: 60_000 });
    await page.getByTestId("budget-comparison-date").click();
    await page.getByRole("button", { name: "1", exact: true }).click();
    await expect(total).toHaveText("$18,110.72");

    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await input.fill("12,5");
      await expect(page.getByTestId("budget-reserve-amount")).toHaveText("$1,968.56");
      await expect(total).toHaveText("$17,717.01");
      await input.focus();
      await page.keyboard.press("Tab");
      await expect(save).toBeFocused();
      expect(await save.evaluate(element => getComputedStyle(element).outlineStyle)).not.toBe("none");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.getByTestId("budget-summary-budget").screenshot({ path: `${evidenceDir}/card-${width}.png` });
    }
    await save.click();
    await expect.poll(async () => (await load()).state.planningPolicy.budgetReservePercent).toBe(12.5);
    const changed = (await load()).state;
    changed.serviceExpenses[0].amount = 16748.45;
    expect((await request.put(stateUrl, { data: { state: changed } })).ok()).toBe(true);
    await page.reload();
    await expect(input).toHaveValue("12.5");
    await expect(total).toHaveText("$18,842.01", { timeout: 60_000 });
    await input.fill("0");
    await save.click();
    await expect.poll(async () => (await load()).state.planningPolicy.budgetReservePercent ?? 0).toBe(0);
    await page.reload();
    await expect(input).toHaveValue("0");
    await expect(total).toHaveText("$16,748.45", { timeout: 60_000 });
    const projectUrl = `${process.env.QA_BACKEND_ORIGIN}/api/projects/${workspace.projectId}`;
    expect((await request.patch(projectUrl, { data: { archived: true } })).ok()).toBe(true);
    try {
      await page.reload();
      await expect(input).toBeDisabled();
      await expect(save).toBeDisabled();
      await expect(page.getByTestId("budget-reserve-status")).toHaveText("Только просмотр");
    } finally {
      expect((await request.patch(projectUrl, { data: { archived: false } })).ok()).toBe(true);
    }
    expect(errors).toEqual([]);
    writeFileSync(`${evidenceDir}/evidence.json`, JSON.stringify({ url: page.url(), errors,
      assertions: ["cents", "invalid", "draft", "keyboard", "reload", "cutoff", "decimal-comma", "base-change", "zero", "read-only", "1280", "390", "no-overflow", "expenses-unchanged"] }, null, 2));
  });
});

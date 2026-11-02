import { expect, test } from "@playwright/test";

import { openQaWorkspaceRoute, withQaWorkspaceViaApi } from "./helpers";

test("PR smoke: selected interface polish keeps focus, layout and empty states usable", async ({ page, request }) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await withQaWorkspaceViaApi(page, request, async workspace => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/gant/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Проекты", exact: true })).toBeVisible();

    const projectFilter = page.getByLabel("Фильтр по названию или ID", { exact: true });
    await expect
      .poll(() => projectFilter.evaluate(element => getComputedStyle(element).fontSize))
      .toBe("16px");
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
      .toBe(0);
    await expect(page.getByTestId("projects-mobile-filters")).toBeVisible();
    await expect(page.getByLabel("Мобильный фильтр по дате старта", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Мобильный фильтр по статусу", { exact: true })).toBeVisible();

    const projectsPanel = page.locator(".bb-panel").first();
    await expect
      .poll(() => projectsPanel.evaluate(element => ({
        radius: getComputedStyle(element).borderRadius,
        shadow: getComputedStyle(element).boxShadow,
      })))
      .toEqual({ radius: "8px", shadow: "none" });
    await expect(page.locator('a[href$="/workload/"]')).toHaveCount(1);
    await expect.poll(() => page.locator('a[href*="/p/"]').count()).toBeGreaterThan(0);

    const newProjectTrigger = page.getByRole("button", { name: "Новый проект", exact: true });
    await newProjectTrigger.click();
    const newProjectDialog = page.getByTestId("new-project-dialog");
    const newProjectName = page.getByLabel("Название проекта", { exact: true });
    await expect(newProjectDialog).toBeVisible();
    await expect(newProjectName).toBeFocused();
    await expect
      .poll(() => newProjectDialog.evaluate(element => ({
        isModal: element.matches(":modal"),
        radius: getComputedStyle(element).borderRadius,
        fontSize: getComputedStyle(element.querySelector("input")!).fontSize,
      })))
      .toEqual({ isModal: true, radius: "10px", fontSize: "16px" });

    await page.keyboard.press("Shift+Tab");
    await expect
      .poll(() => newProjectDialog.evaluate(element => element.contains(document.activeElement)))
      .toBe(true);
    await page.keyboard.press("Escape");
    await expect(newProjectDialog).toBeHidden();
    await expect(newProjectTrigger).toBeFocused();
    await expect
      .poll(() => newProjectTrigger.evaluate(element => {
        const style = getComputedStyle(element);
        return {
          focusVisible: element.matches(":focus-visible"),
          outline: `${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor}`,
          offset: style.outlineOffset,
          shadow: style.boxShadow,
        };
      }))
      .toEqual({
        focusVisible: true,
        outline: "1px solid rgb(0, 0, 0)",
        offset: "2px",
        shadow: "rgb(255, 210, 0) 0px 0px 0px 2px",
      });

    await projectFilter.fill("__qa_no_project__");
    await expect(page.getByTestId("projects-empty-state")).toContainText("Проекты не найдены");
    await page.getByRole("button", { name: "Сбросить фильтры", exact: true }).click();
    await expect(projectFilter).toHaveValue("");

    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect
      .poll(() => projectFilter.evaluate(element => getComputedStyle(element).fontSize))
      .toBe("14px");

    await openQaWorkspaceRoute(page, workspace, "budget");
    await expect(page.getByRole("heading", { name: "Бюджет", exact: true })).toBeVisible();
    await expect(page.getByTestId("project-app-shell").locator("main").getByTestId("project-panel-budget")).toBeVisible();
    await expect(page.getByRole("button", { name: "Connect TD API", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Load file TD", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Сохранить", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Загрузить", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Сценарии", exact: true })).toBeVisible();
    await expect(page.locator('a[aria-label="Все проекты"]')).toHaveCount(1);
    await expect(page.getByTestId("payment-reconciliation-empty-state")).toContainText("Импортировать Time Doctor");
    await expect(page.getByTestId("budget-assignments-empty-state")).toContainText("Перейти в Гант");

    const budgetToolbar = page.getByTestId("budget-toolbar");
    await expect
      .poll(() => budgetToolbar.evaluate(element => {
        const title = element.querySelector("h3")!.getBoundingClientRect();
        const actions = element.querySelector('[data-testid="budget-toolbar-actions"]')!.getBoundingClientRect();
        const helper = element.querySelector('[data-testid="budget-toolbar-helper"]')!.getBoundingClientRect();
        return Math.max(title.top, actions.top, helper.top) - Math.min(title.top, actions.top, helper.top);
      }))
      .toBeLessThan(10);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => budgetToolbar.evaluate(element => {
        const title = element.querySelector("h3")!.getBoundingClientRect();
        const actions = element.querySelector('[data-testid="budget-toolbar-actions"]')!.getBoundingClientRect();
        const helper = element.querySelector('[data-testid="budget-toolbar-helper"]')!.getBoundingClientRect();
        return {
          ordered: title.bottom <= actions.top && actions.bottom <= helper.top,
          helperInside: helper.left >= 0 && helper.right <= document.documentElement.clientWidth,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      }))
      .toEqual({ ordered: true, helperInside: true, overflow: 0 });

    await openQaWorkspaceRoute(page, workspace, "gantt");
    const projectShell = page.getByTestId("project-app-shell");
    await expect(projectShell.locator(":scope > header")).toHaveCount(1);
    await expect(projectShell.locator(":scope > main")).toHaveCount(1);
    await expect(page.getByTestId("gantt-mini-map")).toBeVisible();
    await expect(page.getByTestId("gantt-mobile-inspector")).toBeVisible();
    await expect(page.getByTestId("gantt-toolbar-secondary-row")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
      .toBe(0);

    await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=planning`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible();
    await expect(page.getByTestId("period-planning-steps")).toContainText("1 Период");
    await expect(page.getByTestId("period-planning-steps")).toContainText("4 Утверждение");
    const planningPanel = page.getByTestId("project-app-shell").locator("main").getByTestId("project-panel-planning");
    const planningPreviewButton = page.getByTestId("period-planning-preview");
    await expect(planningPanel).toBeVisible();
    await expect(planningPreviewButton).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
      .toBe(0);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect(planningPreviewButton).toBeVisible();
    await expect
      .poll(() => planningPreviewButton.evaluate(element => {
        const button = element.getBoundingClientRect();
        return button.left >= 0 && button.right <= document.documentElement.clientWidth;
      }))
      .toBe(true);

    await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=analytics`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible();
    await expect(page.getByTestId("analytics-decision-summary")).toBeVisible();
    await expect(page.getByTestId("analytics-evidence-layer")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => {
        const summary = document.querySelector('[data-testid="analytics-decision-summary"]');
        const bottleneck = Array.from(document.querySelectorAll("span")).find(element => element.textContent === "Bottleneck-анализ");
        const evidence = document.querySelector('[data-testid="analytics-evidence-layer"]');
        return Boolean(
          summary && bottleneck && evidence &&
          summary.compareDocumentPosition(bottleneck) & Node.DOCUMENT_POSITION_FOLLOWING &&
          bottleneck.compareDocumentPosition(evidence) & Node.DOCUMENT_POSITION_FOLLOWING
        );
      }))
      .toBe(true);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId("key-metrics-mobile-list")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
      .toBe(0);
  });

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

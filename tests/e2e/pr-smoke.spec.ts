import { expect, test } from "@playwright/test";

import {
  openQaWorkspaceRoute,
  expandFirstTaskSegments,
  getFirstTaskWithExpandedSegments,
  getSegmentMetricInputsForTask,
  openGanttTab,
  openTasksTab,
  openTimelineTab,
  seedTimelineHelicopterQaState,
  switchProjectTabForQa,
  uploadCsvToHiddenInput,
  withQaWorkspace,
  withQaWorkspaceViaApi,
} from "./helpers";

const toNumber = (value: string) => Number.parseFloat(value.replace(",", "."));

const parseDateInputValue = (value: string) => {
  const [year, month, day] = value.split("-").map((part) => Number.parseInt(part, 10));
  return new Date(year, (month || 1) - 1, day || 1);
};

const formatDateInputValue = (value: Date) => {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getNextWorkingDateValue = (value: string) => {
  const next = parseDateInputValue(value);
  do {
    next.setDate(next.getDate() + 1);
  } while (next.getDay() === 0 || next.getDay() === 6);
  return formatDateInputValue(next);
};

test("PR smoke: task drawer segments and quick editor stay in sync", async ({ page }) => {
  await withQaWorkspace(page, async () => {
    await openTasksTab(page);
    const taskInfo = await getFirstTaskWithExpandedSegments(page).catch(() => null);
    if (!taskInfo) {
      test.skip(true, "No segment-enabled tasks are available in current smoke seed.");
      return;
    }
    const activeTaskInfo = taskInfo;

    const drawer = page.getByTestId("task-drawer");
    const segmentStatusSelect = drawer.locator("[data-task-drawer-segment-row='true'] select").first();
    await expect(segmentStatusSelect).toBeVisible();
    const statusBefore = await segmentStatusSelect.inputValue();
    const statusAfter =
      statusBefore === "todo" ? "in-progress" : statusBefore === "in-progress" ? "done" : "todo";
    await segmentStatusSelect.selectOption(statusAfter);
    await expect.poll(async () => segmentStatusSelect.inputValue()).toBe(statusAfter);

    await openGanttTab(page);
    const ganttBar = page
      .locator(`[data-task-row-id='${activeTaskInfo.taskId}'] [data-gantt-bar='true']:visible`)
      .first();
    await expect(ganttBar).toBeVisible({ timeout: 60_000 });
    await ganttBar.click();

    await expect(page.getByText("Редактирование сегмента")).toBeVisible();
    await page.getByPlaceholder("например, 8").fill("7.5");
    await page.getByPlaceholder("например, 2").fill("1.5");
    await page.getByRole("button", { name: "Сохранить" }).click();
    await expect(page.getByText("Редактирование сегмента")).toBeHidden();

    const { loadInput: firstLoadInput, unitInput: firstUnitInput } = await getSegmentMetricInputsForTask(
      page,
      activeTaskInfo.taskId
    );
    await expect.poll(async () => toNumber(await firstLoadInput.inputValue())).toBeCloseTo(7.5, 1);
    await expect.poll(async () => toNumber(await firstUnitInput.inputValue())).toBeCloseTo(1.5, 1);
  });
});

test("PR smoke: gantt sticky insert and left column remain clickable after horizontal scroll", async ({ page }) => {
  await withQaWorkspace(page, async () => {
    await openGanttTab(page);

    let ganttScrollLocator = page.locator("[data-gantt-scroll-container='true']");
    if ((await ganttScrollLocator.count()) === 0) {
      ganttScrollLocator = page.locator("div.order-30.flex-1.overflow-auto");
    }
    const ganttScroll = ganttScrollLocator.first();
    await expect(ganttScroll).toBeVisible();

    await ganttScroll.evaluate((node: HTMLElement) => {
      node.scrollLeft = 1600;
    });

    const hasHorizontalOverflow = await ganttScroll.evaluate(
      (node: HTMLElement) => node.scrollWidth > node.clientWidth + 8
    );
    if (!hasHorizontalOverflow) {
      test.skip(true, "Current smoke seed does not produce horizontal gantt overflow.");
    }

    await expect
      .poll(() =>
        ganttScroll.evaluate((node: HTMLElement) => {
          const maxScrollLeft = Math.max(node.scrollWidth - node.clientWidth, 1);
          return node.scrollLeft / maxScrollLeft;
        })
      )
      .toBeGreaterThan(0.6);

    const insertLines = page.locator("[data-gantt-insert-line='true']");
    if ((await insertLines.count()) === 0) {
      test.skip(true, "No gantt insert lines are available in current smoke seed.");
    }

    const insertLine = insertLines.first();
    await insertLine.hover({ force: true });
    const insertButton = page.locator("[data-gantt-insert-plus='true']").first();
    await expect(insertButton).toBeEnabled();

    const scrollLeftBeforeInsert = await ganttScroll.evaluate((node: HTMLElement) => node.scrollLeft);
    await insertButton.click();
    await expect
      .poll(() => ganttScroll.evaluate((node: HTMLElement) => node.scrollLeft))
      .toBeGreaterThan(scrollLeftBeforeInsert - 24);

    let firstTaskNameTrigger = page.locator("[data-gantt-task-name-trigger='true']").first();
    if ((await firstTaskNameTrigger.count()) === 0) {
      await expandFirstTaskSegments(page);
      await openGanttTab(page);
      firstTaskNameTrigger = page.locator("[data-gantt-task-name-trigger='true']").first();
    }
    await expect(firstTaskNameTrigger).toBeVisible();
    await firstTaskNameTrigger.click();
    await expect(page.locator("[data-gantt-task-name-editor='true']").first()).toBeVisible();
  });
});

test("PR smoke: task drawer add/delete segment keeps shared base for gantt and timeline", async ({ page }) => {
  await withQaWorkspace(page, async () => {
    await openTasksTab(page);
    const taskInfo = await getFirstTaskWithExpandedSegments(page).catch(() => null);
    if (!taskInfo) {
      test.skip(true, "No segment-enabled tasks are available in current smoke seed.");
    }

    const getLogicalSegmentCount = async (rowSelector: string) =>
      page.locator(rowSelector).first().locator("[data-task-segment-id]").evaluateAll((elements) => {
        const ids = elements
          .map((element) => element.getAttribute("data-task-segment-id"))
          .filter((value): value is string => Boolean(value));
        return new Set(ids).size;
      });

    const drawer = page.getByTestId("task-drawer");
    const segmentRows = drawer.locator("[data-task-drawer-segment-row='true']");
    const segmentCountBefore = await segmentRows.count();
    await drawer.getByRole("button", { name: "Добавить сегмент" }).click();
    const segmentCountAfter = segmentCountBefore + 1;
    await expect.poll(async () => drawer.locator("[data-task-drawer-segment-row='true']").count()).toBe(segmentCountAfter);

    const loadInput = drawer.locator("input[title='Ручные часы сегмента']").last();
    const unitInput = drawer.locator("input[title='Ручные единицы сегмента']").last();
    const startInput = drawer.locator("input[title='Старт сегмента']").last();
    await expect(loadInput).toBeVisible();
    await expect(unitInput).toBeVisible();
    await expect(startInput).toBeVisible();

    const targetStartDate = getNextWorkingDateValue(await startInput.inputValue());

    await loadInput.fill("7.5");
    await unitInput.fill("1.5");
    await startInput.fill(targetStartDate);

    await expect.poll(async () => toNumber(await loadInput.inputValue())).toBeCloseTo(7.5, 1);
    await expect.poll(async () => toNumber(await unitInput.inputValue())).toBeCloseTo(1.5, 1);
    await expect.poll(async () => startInput.inputValue()).toBe(targetStartDate);

    await openGanttTab(page);
    const ganttRowSelector = `[data-task-row-id='${taskInfo!.taskId}']`;
    await expect(page.locator(ganttRowSelector).first()).toBeVisible({ timeout: 60_000 });
    await expect.poll(async () => getLogicalSegmentCount(ganttRowSelector)).toBe(segmentCountAfter);

    await openTimelineTab(page);
    const timelineRowSelector = `[data-task-row-id='${taskInfo!.taskId}']`;
    await expect(page.locator(timelineRowSelector).first()).toBeVisible({ timeout: 60_000 });
    await expect.poll(async () => getLogicalSegmentCount(timelineRowSelector)).toBe(segmentCountAfter);

    const loadInputBack = (await getSegmentMetricInputsForTask(page, taskInfo!.taskId)).loadInput;
    const unitInputBack = (await getSegmentMetricInputsForTask(page, taskInfo!.taskId)).unitInput;
    const drawerBack = page.getByTestId("task-drawer");
    const segmentRowsBack = drawerBack.locator("[data-task-drawer-segment-row='true']");
    const startInputBack = drawerBack.locator("input[title='Старт сегмента']").last();

    await expect.poll(async () => segmentRowsBack.count()).toBe(segmentCountAfter);
    await expect.poll(async () => toNumber(await loadInputBack.inputValue())).toBeCloseTo(7.5, 1);
    await expect.poll(async () => toNumber(await unitInputBack.inputValue())).toBeCloseTo(1.5, 1);
    await expect.poll(async () => startInputBack.inputValue()).toBe(targetStartDate);

    await drawerBack.locator("[data-task-drawer-remove-segment='true']").last().click();

    await expect.poll(async () => drawerBack.locator("[data-task-drawer-segment-row='true']").count()).toBe(
      segmentCountBefore
    );

    await openGanttTab(page);
    await expect.poll(async () => getLogicalSegmentCount(ganttRowSelector)).toBe(segmentCountBefore);

    await openTimelineTab(page);
    await expect.poll(async () => getLogicalSegmentCount(timelineRowSelector)).toBe(segmentCountBefore);
  });
});

test("PR smoke: gantt/timeline toolbar keeps two rows and helicopter timeline collapses groups", async ({ page, request }) => {
  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedTimelineHelicopterQaState(request, workspace);
    await openQaWorkspaceRoute(page, workspace, "gantt");

    await openGanttTab(page);
    const ganttPanel = page.getByTestId("project-panel-gantt");
    const ganttPrimaryRow = ganttPanel.getByTestId("gantt-toolbar-primary-row");
    const ganttSecondaryRow = ganttPanel.getByTestId("gantt-toolbar-secondary-row");
    const ganttCheckboxes = ganttPanel.getByTestId("gantt-toolbar-checkboxes");
    const ganttLeftModeSwitch = page.getByTestId("gantt-left-mode-switch");
    await expect(ganttPrimaryRow).toBeVisible();
    await expect(ganttSecondaryRow).toBeVisible();
    await expect(ganttCheckboxes).toBeVisible();
    await expect(ganttLeftModeSwitch).toBeVisible();
    await expect(ganttLeftModeSwitch.getByRole("button", { name: "Иерархия" })).toBeVisible();
    await expect(ganttLeftModeSwitch.getByRole("button", { name: "Плоский" })).toBeVisible();
    await expect(ganttPrimaryRow.getByTestId("gantt-add-group")).toBeVisible();
    await expect(ganttPrimaryRow.getByRole("button", { name: "Фильтр" })).toBeVisible();
    await expect(ganttCheckboxes.getByLabel("Загрузка")).toBeVisible();
    await expect(ganttCheckboxes.getByLabel("Зависимости")).toBeVisible();
    await expect(ganttCheckboxes.getByLabel("Критический путь")).toBeVisible();
    await expect(ganttSecondaryRow.getByRole("button", { name: "Свернуть группы" })).toBeVisible();
    await expect(ganttSecondaryRow.getByRole("button", { name: "Развернуть группы" })).toBeVisible();

    const ganttPrimaryBox = await ganttPrimaryRow.boundingBox();
    const ganttSecondaryBox = await ganttSecondaryRow.boundingBox();
    expect(ganttPrimaryBox).not.toBeNull();
    expect(ganttSecondaryBox).not.toBeNull();
    expect(ganttSecondaryBox!.y).toBeGreaterThan(ganttPrimaryBox!.y + 4);

    await ganttLeftModeSwitch.getByRole("button", { name: "Плоский" }).click();
    await expect(ganttLeftModeSwitch.getByRole("button", { name: "Плоский" })).toHaveAttribute("aria-pressed", "true");
    await expect(ganttPrimaryRow.getByText("Сортировка")).toBeVisible();
    await expect(ganttPrimaryRow.getByRole("button", { name: "Фильтр" })).toBeVisible();
    await expect(ganttPrimaryRow.getByRole("button", { name: "Задача" })).toBeVisible();

    await ganttLeftModeSwitch.getByRole("button", { name: "Иерархия" }).click();
    await expect(ganttLeftModeSwitch.getByRole("button", { name: "Иерархия" })).toHaveAttribute("aria-pressed", "true");
    await expect(ganttPrimaryRow.getByTestId("gantt-add-group")).toBeVisible();

    await openTimelineTab(page);
    const timelinePanel = page.getByTestId("project-panel-timeline");
    const timelinePrimaryRow = timelinePanel.getByTestId("timeline-toolbar-primary-row");
    const timelineSecondaryRow = timelinePanel.getByTestId("timeline-toolbar-secondary-row");
    const collapseAllGroupsButton = timelineSecondaryRow.getByRole("button", { name: "Свернуть группы" });
    const expandAllGroupsButton = timelineSecondaryRow.getByRole("button", { name: "Развернуть группы" });
    await expect(timelinePrimaryRow).toBeVisible();
    await expect(timelineSecondaryRow).toBeVisible();

    const timelinePrimaryBox = await timelinePrimaryRow.boundingBox();
    const timelineSecondaryBox = await timelineSecondaryRow.boundingBox();
    expect(timelinePrimaryBox).not.toBeNull();
    expect(timelineSecondaryBox).not.toBeNull();
    expect(timelineSecondaryBox!.y).toBeGreaterThan(timelinePrimaryBox!.y + 4);

    const groupRows = page.locator("[data-timeline-helicopter-row-kind='group']");
    const epicRows = page.locator("[data-timeline-helicopter-row-kind='epic']");
    await expect(groupRows).toHaveCount(1);
    await expect(epicRows).toHaveCount(1);

    if (await collapseAllGroupsButton.isDisabled()) {
      await expect(expandAllGroupsButton).toBeEnabled();
      await expandAllGroupsButton.click();
    }
    await expect(collapseAllGroupsButton).toBeEnabled();
    await expect(expandAllGroupsButton).toBeDisabled();

    await groupRows.first().getByLabel(/Свернуть группу/).click();
    await expect(page.locator("[data-timeline-helicopter-row-kind='epic']")).toHaveCount(0);
    await expect(groupRows.first().getByLabel(/Развернуть группу/)).toBeVisible();
    await expect(collapseAllGroupsButton).toBeDisabled();
    await expect(expandAllGroupsButton).toBeEnabled();

    await expandAllGroupsButton.click();
    await expect(page.locator("[data-timeline-helicopter-row-kind='epic']")).toHaveCount(1);
    await expect(expandAllGroupsButton).toBeDisabled();
  });
});

test.fixme("PR smoke: budget import resolves shuffled columns and applies import", async ({ page }) => {
  await withQaWorkspace(page, async (workspace) => {
    await switchProjectTabForQa(page, workspace, "budget");
    await expect(page.getByRole("button", { name: "Импорт бюджета CSV" })).toBeVisible();

    const csvText = [
      "Сотрудник,Время,Rate,Задача,Дата,Role,Cost",
      "Наталья Лаврик,2:30,25,Подготовка ТЗ,2026-03-10,Developer,62.5",
      "Ahrefs,,120,,2026-03-10,SEO,120",
    ].join("\n");

    await uploadCsvToHiddenInput(page, "budget-import-file-input", "budget.csv", csvText);

    await expect(page.getByRole("heading", { name: "Импорт бюджета CSV" })).toBeVisible();
    await expect(page.getByText("Сопоставление колонок Budget CSV")).toBeVisible();
    await expect(page.getByRole("button", { name: "Подтвердить даты" })).toBeEnabled();

    await page.getByRole("button", { name: "Подтвердить даты" }).click();
    await expect(page.getByText("Сотрудники (1)")).toBeVisible();

    await page.getByRole("button", { name: "Подтвердить сотрудников" }).click();
    await expect(page.getByText("Задач")).toBeVisible();

    await page.getByRole("button", { name: "Применить импорт" }).click();
    await expect(page.getByRole("heading", { name: "Импорт бюджета CSV" })).toBeHidden({ timeout: 30_000 });

    await openTasksTab(page);
    await expect(page.locator("[data-gantt-task-name-trigger='true']").filter({ hasText: "Подготовка ТЗ" }).first()).toBeVisible();
  });
});

test.fixme("PR smoke: time doctor import blocks fallback mapping until manual override", async ({ page }) => {
  await withQaWorkspace(page, async (workspace) => {
    await switchProjectTabForQa(page, workspace, "budget");
    await expect(page.getByRole("button", { name: "Импорт Time Doctor" })).toBeVisible();

    const csvText = "Разработка нового ББ,Проверка ТЗ,Наталья Лаврик,2026-03-10,1:30";
    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-no-header.csv", csvText);

    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeVisible();
    await expect(
      page.getByText("Есть неоднозначные или низкоуверенные колонки. Подтвердите их явно перед продолжением."),
    ).toBeVisible();

    const confirmTasksButton = page.getByRole("button", { name: "Подтвердить задачи" });
    await expect(confirmTasksButton).toBeDisabled();

    await page.getByTestId("import-column-select-project").selectOption("0");
    await page.getByTestId("import-column-select-task").selectOption("1");
    await page.getByTestId("import-column-select-user").selectOption("2");
    await page.getByTestId("import-column-select-date").selectOption("3");
    await page.getByTestId("import-column-select-time").selectOption("4");

    await expect(confirmTasksButton).toBeEnabled();
    await confirmTasksButton.click();

    const confirmStaffButton = page.getByRole("button", { name: "Подтвердить сотрудников" });
    await expect(confirmStaffButton).toBeVisible();
    await confirmStaffButton.click();

    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeHidden({ timeout: 30_000 });

    await openTasksTab(page);
    await expect(page.locator("[data-gantt-task-name-trigger='true']").filter({ hasText: "Проверка ТЗ" }).first()).toBeVisible();
  });
});

test("PR smoke: time doctor import normalizes structured unknown title and applies import", async ({ page }) => {
  await withQaWorkspace(page, async (workspace) => {
    await switchProjectTabForQa(page, workspace, "budget");
    await expect(page.getByRole("button", { name: "Импорт Time Doctor" })).toBeVisible();

    const csvText = [
      "Project,Task,User,Date,Time",
      "Разработка нового ББ,ст 1 К 17.6 Проверка ТЗ,Наталья Лаврик,2026-03-10,1:30",
    ].join("\n");

    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-structured-unknown.csv", csvText);

    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeVisible();
    await expect(page.getByText("Сопоставление колонок Time Doctor")).toBeVisible();
    await expect(page.getByRole("button", { name: "Подтвердить задачи" })).toBeEnabled();
    await expect(
      page.getByText(/TD:\s*ст 1 К 17\.6 Проверка ТЗ\s*->\s*Импорт:\s*Курс 17\.6 Проверка ТЗ/),
    ).toBeVisible();

    await page.getByRole("button", { name: "Подтвердить задачи" }).click();

    const confirmStaffButton = page.getByRole("button", { name: "Подтвердить сотрудников" });
    await expect(confirmStaffButton).toBeVisible();
    await confirmStaffButton.click();

    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeHidden({ timeout: 30_000 });

    await openTasksTab(page);
    await expect(
      page.locator("[data-gantt-task-name-trigger='true']").filter({ hasText: "Курс 17.6 Проверка ТЗ" }).first()
    ).toBeVisible();
  });
});

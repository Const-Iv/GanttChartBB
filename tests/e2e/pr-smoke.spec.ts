import { acceptCorrections, applyReview } from "./hours-review";
import { expect, test, type Locator, type Page } from "@playwright/test";
import "./diagnostics.flow";
import "./planning-data.flow";
import "./constraint-policy.flow";
import "./period-recovery.flow";
import "./planning-progress.flow";
import "./planning-reasons.flow";
import "./scenario-transfer-parity.flow";
import "./time-doctor-batch.flow";
import "./time-tracker-restore.flow";
import "./team-rate-update.flow";
import "./budget-reserve.flow";
import "./planning-policy.flow";
import "./team-add-resource.flow";
import "./active-filter-indicator.flow";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { buildBrowserOracleArtifactPath } from "./artifact-paths";
import { buildTrustworthyReviewExample } from "../../src/lib/design-review/trustworthyPeriodReview";
import { serializeSnapshot } from "../../src/lib/api";
import { createDefaultPeriodPlanningDraft, getPeriodPlanningDraftStorageKey } from "../../src/lib/period-planning/draftStorage";

test("PR smoke: period constraint copy explains an employee absence without applying the plan", async ({ page, request }) => {
  await withQaWorkspaceViaApi(page, request, async workspace => {
    const { source, request: planningRequest } = buildTrustworthyReviewExample();
    const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${workspace.projectId}`;
    const initial = await loadQaProjectState(page, workspace.projectId);
    const saved = await request.put(stateUrl, { data: {
      state: { ...serializeSnapshot(source), projectName: initial.state?.projectName }, viewState: initial.viewState,
    } });
    expect(saved.ok(), await saved.text()).toBe(true);
    const before = await loadQaProjectState(page, workspace.projectId);
    const draft = createDefaultPeriodPlanningDraft({ projectId: workspace.projectId!, previewSession: null,
      input: { kind: "custom", selectedPeriodId: planningRequest.range.id, activeBlockLimitPerResource: 3,
        customStartDate: planningRequest.range.startDate, customEndDate: planningRequest.range.endDate,
        budgetRows: [], budgetTotal: 1000, budgetSource: "manual", freezeMode: planningRequest.freezeMode,
        availabilityDrafts: planningRequest.availabilityDrafts, draftResourceId: "editor", draftStartDate: null,
        draftEndDate: null, draftType: "vacation" },
      ui: { dialogOpen: false, comparisonOpen: false, versionName: "", approvalReason: "", selectedGroupId: null,
        selectedTaskId: null, visibleRowLimits: {}, bodyScrollTop: null, registryScrollTop: null, detailScrollTop: null } });
    await page.addInitScript(({ key, draft }) => {
      if (!sessionStorage.getItem(key)) {
        localStorage.setItem(key, JSON.stringify(draft)); sessionStorage.setItem(key, "seeded");
      }
    }, { key: getPeriodPlanningDraftStorageKey(workspace.projectId!)!, draft });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await openQaWorkspaceRoute(page, workspace, "planning");
    await page.getByTestId("period-planning-preview").click();
    const dialog = page.getByTestId("planning-optimization-workspace");
    await expect(dialog).toBeVisible({ timeout: 60_000 });
    const card = dialog.getByRole("article").filter({ has: page.getByRole("button", { name: /^Выбрать вариант: План с WIP/ }) }).first();
    await expect(card).toContainText("Доступность сотрудников", { timeout: 60_000 });
    await expect(card).toContainText("Редактор");
    await card.getByRole("button", { name: "Подробности", exact: true }).click();
    await expect(card).toContainText("Подготовить материалы");
    await expect(card).toContainText("Полная стоимость");
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(async () => {
        const availabilityImpact = card.getByText(/^Доступность сотрудников:/).first();
        await availabilityImpact.scrollIntoViewIfNeeded({ timeout: 5_000 });
        await expect(availabilityImpact).toBeInViewport();
      }).toPass({ timeout: 15_000 });
      const artifact = buildBrowserOracleArtifactPath(`constraint-absence-${width}.png`);
      mkdirSync(path.dirname(artifact), { recursive: true });
      await page.screenshot({ path: artifact });
    }
    const after = await loadQaProjectState(page, workspace.projectId);
    expect(after.state).toEqual(before.state);
    expect(after.revision?.projectRevision).toBe(before.revision?.projectRevision);
    expect(errors).toEqual([]);
  });
});
import {
  closeTaskDrawer,
  getSegmentStartDateKey,
  getSegmentStartDateTrigger,
  openQaWorkspaceRoute,
  expandFirstTaskSegments,
  getFirstTaskWithExpandedSegments,
  getSegmentTimingInputsForTask,
  openGanttTab,
  openTaskDrawerForTaskId,
  openTasksTab,
  openTimelineTab,
  seedDrawerActionsQaState,
  seedDrawerMoveQaState,
  seedDrawerRegressionQaState,
  seedEpicAssigneeReplacementQaState,
  seedScenarioOptimizerQaState,
  seedTaskBulkDuplicateQaState,
  seedTimelineHelicopterQaState,
  selectInlineCalendarDate,
  switchProjectTabForQa,
  uploadCsvToHiddenInput,
  withQaWorkspace,
  withQaWorkspaceViaApi,
} from "./helpers";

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

const formatPersistedDateKey = (value?: string | null) => {
  if (!value) {
    return "";
  }
  return formatDateInputValue(new Date(value));
};

const formatShortDateLabel = (value: string) => {
  const [, month, day] = value.split("-").map((part) => Number.parseInt(part, 10));
  return `${String(day || 1).padStart(2, "0")}.${String(month || 1).padStart(2, "0")}`;
};

const expandTimeDoctorDecisionRow = async (page: Page, rowText: string | RegExp) => {
  const row = page.getByTestId("time-doctor-import-decision-row").filter({ hasText: rowText }).first();
  await expect(row).toBeVisible();
  const toggle = row.getByRole("button", { name: "Проверить" });
  await toggle.click();
  await expect(row.getByRole("button", { name: "Свернуть" })).toBeVisible();
  const details = row.locator(
    "xpath=following-sibling::tr[1][@data-testid='time-doctor-import-decision-details']"
  );
  await expect(details).toBeVisible();
  return details;
};

type QaStateTask = {
  id: string;
  name: string;
  assignedResources?: string[];
  groupId?: string | null;
  isCollapsed?: boolean | null;
  status?: string | null;
  progress?: number | null;
  startDate?: string | null;
  manualStartDay?: string | null;
  duration?: number | null;
  constraintType?: string | null;
  constraintDate?: string | null;
  plannedDailyHours?: Record<string, number> | null;
  breakDates?: string[] | null;
  manualWorkingDates?: string[] | null;
  segments?: Array<{
    id?: string;
    startDate?: string | null;
    duration?: number | null;
    status?: string | null;
  }>;
};

type QaStateAssignment = {
  taskId: string;
  resourceId?: string | null;
  units?: number | null;
  actualHours?: number | null;
  actualDaily?: Record<string, number> | null;
  actualProvenance?: Record<string, Array<{ sourceRowId?: string }>> | null;
};

type QaStateGroup = {
  id: string;
  isCollapsed?: boolean | null;
};

type QaStatePayload = {
  state?: {
    projectName?: string;
    projectStartDate?: string;
    tasksData?: QaStateTask[];
    groups?: QaStateGroup[];
    assignments?: QaStateAssignment[];
    resources?: Array<{ id: string }>;
    planningPolicy?: Record<string, unknown> | null;
    administrativeWorkloadNorms?: Array<{
      id?: string;
      resourceId?: string;
      effectiveDate?: string;
      mode?: string;
      dailyHoursPerWorkingDay?: number;
      weeklyCategoryHours?: number;
      otherWeeklyHours?: number;
    }>;
    administrativeWorkloadFacts?: Array<{
      resourceId?: string;
      date?: string;
      category?: string;
      hours?: number;
    }>;
    resourcePayments?: Array<{ id: string; amount?: number | null }>;
    importHistory?: Array<{
      id: string;
      kind: string;
      previewHours?: number | null;
      actualHours?: number | null;
      previewAccruedAmount?: number | null;
      actualAccruedAmount?: number | null;
      actualPaidAmount?: number | null;
      appliedRevision?: number | null;
      rollbackAvailable?: boolean;
      rowReceipts?: Array<{
        sourceRowId: string;
        rowNumber: number;
        seconds: number;
        status: string;
      }>;
      receiptSummary?: {
        sourceRowCount: number;
        appliedRowCount: number;
        conflictRowCount: number;
        sourceSeconds: number;
        appliedSeconds: number;
        parity: string;
      } | null;
    }>;
  };
  viewState?: {
    collapsedGroupIds?: string[];
    collapsedTopLevelEpicIds?: string[];
  };
  revision?: {
    projectRevision?: number;
    viewRevision?: number;
    updatedAt?: string | null;
    viewUpdatedAt?: string | null;
  };
};

const loadQaProjectState = async (page: Page, projectId: string | null) => {
  if (!projectId) {
    throw new Error("QA projectId is required to load project state.");
  }
  const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
  if (!backendOrigin) {
    throw new Error("QA_BACKEND_ORIGIN is required to load project state.");
  }
  const response = await page.request.get(`${backendOrigin}/api/state?projectId=${encodeURIComponent(projectId)}`);
  expect(response.ok()).toBe(true);
  return (await response.json()) as QaStatePayload;
};

const requireQaRevision = (payload: QaStatePayload) => {
  const revision = payload.revision;
  if (
    !revision ||
    !Number.isInteger(revision.projectRevision) ||
    !Number.isInteger(revision.viewRevision) ||
    typeof revision.updatedAt !== "string" ||
    revision.updatedAt.length === 0
  ) {
    throw new Error("QA state response is missing valid revision metadata.");
  }
  return {
    projectRevision: revision.projectRevision as number,
    viewRevision: revision.viewRevision as number,
    updatedAt: revision.updatedAt,
    viewUpdatedAt: revision.viewUpdatedAt ?? null,
  };
};

const expectLocatorCenterReachable = async (locator: Locator) => {
  await expect
    .poll(async () =>
      locator.evaluate((element: HTMLElement) => {
        const rect = element.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const hitElement = document.elementFromPoint(centerX, centerY);

        return {
          fullyInViewport:
            rect.top >= 0 &&
            rect.left >= 0 &&
            rect.bottom <= window.innerHeight &&
            rect.right <= window.innerWidth,
          hitTarget: hitElement === element || Boolean(hitElement && element.contains(hitElement)),
        };
      })
    )
    .toEqual({ fullyInViewport: true, hitTarget: true });
};

const hexToRgbCss = (value: string) => {
  const normalized = value.replace("#", "");
  const expanded = normalized.length === 3
    ? normalized
        .split("")
        .map(char => `${char}${char}`)
        .join("")
    : normalized;
  const red = Number.parseInt(expanded.slice(0, 2), 16);
  const green = Number.parseInt(expanded.slice(2, 4), 16);
  const blue = Number.parseInt(expanded.slice(4, 6), 16);

  return `rgb(${red}, ${green}, ${blue})`;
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
    await closeTaskDrawer(page);

    await openGanttTab(page);
    const ganttBar = page
      .locator(`[data-task-row-id='${activeTaskInfo.taskId}'] [data-gantt-bar='true']:visible`)
      .first();
    await expect(ganttBar).toBeVisible({ timeout: 60_000 });
    await ganttBar.click();

    await expect(drawer).toBeVisible({ timeout: 30_000 });
    await expect(drawer).toHaveAttribute("data-task-id", activeTaskInfo.taskId);

    const firstStartTrigger = getSegmentStartDateTrigger(drawer);
    await expect(firstStartTrigger).toBeVisible();
    const nextStartDate = getNextWorkingDateValue(await getSegmentStartDateKey(firstStartTrigger));
    await selectInlineCalendarDate(page, firstStartTrigger, nextStartDate);

    const jumpButton = page.locator(
      `[data-task-row-id='${activeTaskInfo.taskId}'] [data-testid='gantt-task-jump-button']`
    );
    await expect
      .poll(async () => ((await jumpButton.first().textContent()) || "").includes(formatShortDateLabel(nextStartDate)))
      .toBe(true);

    await closeTaskDrawer(page);
    await openTaskDrawerForTaskId(page, activeTaskInfo.taskId);
    const startTriggerBack = getSegmentStartDateTrigger(page.getByTestId("task-drawer"));
    await expect.poll(async () => getSegmentStartDateKey(startTriggerBack)).toBe(nextStartDate);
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

    const startTrigger = getSegmentStartDateTrigger(drawer, segmentCountAfter - 1);
    const durationInput = drawer.locator("input[title='Длительность сегмента']").last();
    await expect(startTrigger).toBeVisible();
    await expect(durationInput).toBeVisible();

    const targetStartDate = getNextWorkingDateValue(await getSegmentStartDateKey(startTrigger));
    await durationInput.fill("2");
    await selectInlineCalendarDate(page, startTrigger, targetStartDate);

    await expect.poll(async () => durationInput.inputValue()).toBe("2");
    await expect.poll(async () => getSegmentStartDateKey(startTrigger)).toBe(targetStartDate);

    await openGanttTab(page);
    const ganttRowSelector = `[data-task-row-id='${taskInfo!.taskId}']`;
    await expect(page.locator(ganttRowSelector).first()).toBeVisible({ timeout: 60_000 });
    await expect.poll(async () => getLogicalSegmentCount(ganttRowSelector)).toBe(segmentCountAfter);

    await openTimelineTab(page);
    const timelineRowSelector = `[data-task-row-id='${taskInfo!.taskId}']`;
    await expect(page.locator(timelineRowSelector).first()).toBeVisible({ timeout: 60_000 });
    await expect.poll(async () => getLogicalSegmentCount(timelineRowSelector)).toBe(segmentCountAfter);

    const { startTrigger: startTriggerBack, durationInput: durationInputBack } = await getSegmentTimingInputsForTask(
      page,
      taskInfo!.taskId
    );
    const drawerBack = page.getByTestId("task-drawer");
    const segmentRowsBack = drawerBack.locator("[data-task-drawer-segment-row='true']");
    const lastStartTriggerBack = getSegmentStartDateTrigger(drawerBack, segmentCountAfter - 1);
    const lastDurationInputBack = drawerBack.locator("input[title='Длительность сегмента']").last();

    await expect.poll(async () => segmentRowsBack.count()).toBe(segmentCountAfter);
    await expect.poll(async () => getSegmentStartDateKey(startTriggerBack)).not.toBe("");
    await expect.poll(async () => durationInputBack.inputValue()).not.toBe("");
    await expect.poll(async () => getSegmentStartDateKey(lastStartTriggerBack)).toBe(targetStartDate);
    await expect.poll(async () => lastDurationInputBack.inputValue()).toBe("2");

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

test("PR smoke: shared segment date picker moves seeded task to selected day", async ({ page, request }) => {
  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedDrawerMoveQaState(request, workspace, "2026-12-05");
    await openQaWorkspaceRoute(page, workspace, "gantt");

    await openTaskDrawerForTaskId(page, "qa-moving-leaf");
    const drawer = page.getByTestId("task-drawer");
    const startTrigger = getSegmentStartDateTrigger(drawer);

    await expect(startTrigger).toHaveAttribute("data-date-key", "2026-12-05");
    const targetStartDate = "2026-12-08";
    await selectInlineCalendarDate(page, startTrigger, targetStartDate);

    const jumpButton = page.locator("[data-task-row-id='qa-moving-leaf'] [data-testid='gantt-task-jump-button']");
    await expect
      .poll(async () => ((await jumpButton.first().textContent()) || "").includes(formatShortDateLabel(targetStartDate)))
      .toBe(true);

    await closeTaskDrawer(page);
    await openTaskDrawerForTaskId(page, "qa-moving-leaf");
    await expect.poll(async () => getSegmentStartDateKey(getSegmentStartDateTrigger(page.getByTestId("task-drawer")))).toBe(
      targetStartDate
    );
    const saved = await loadQaProjectState(page, workspace.projectId);
    const moved = saved.state?.tasksData?.find(task => task.id === "qa-moving-leaf");
    expect(moved?.manualStartDay).toBe(targetStartDate);
    expect(moved?.segments?.[0]?.id).toBe("segment-qa-moving-leaf-1");
    expect(moved?.segments?.[0]?.startDate?.slice(0, 10)).toBe(targetStartDate);
  });
});

test("PR smoke: unified scenario optimizer resumes and applies a fully checked alternative", async ({ page, request }) => {
  const consoleErrors: string[] = [];
  page.on("console", message => {
    if (message.type() === "error") {
      const text = message.text();
      if (!/favicon|Failed to load resource.*404/i.test(text)) {
        consoleErrors.push(text);
      }
    }
  });
  page.on("pageerror", error => {
    consoleErrors.push(error.message);
  });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    const seed = await seedScenarioOptimizerQaState(request, workspace);
    await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=scenarios`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Сценарии оценки" })).toBeVisible({ timeout: 30_000 });

    const sourceName = "QA Optimizer Source";
    const sourceCard = page
      .getByText(sourceName, { exact: true })
      .locator("xpath=ancestor::div[contains(@class, 'border')][1]");
    await expect(sourceCard).toBeVisible();
    await sourceCard.locator("input[type='checkbox']").check();
    await expect(page.getByText("Выбрано: 1")).toBeVisible({ timeout: 30_000 });

    const optimizeSelected = page.getByRole("button", { name: "Оптимизировать выбранный" });
    await expect(optimizeSelected).toBeEnabled();
    await optimizeSelected.click();

    let optimizerWorkspace = page.getByTestId("planning-optimization-workspace");
    await expect(optimizerWorkspace).toBeVisible({ timeout: 30_000 });
    await expect(optimizerWorkspace.getByRole("heading", { name: `Расчёт плана — ${sourceName}` })).toBeVisible();
    await expect(optimizerWorkspace.getByText("Текущий план и лучшие уникальные варианты")).toBeVisible();
    await expect(optimizerWorkspace.getByText(/Проверено вариантов: \d+/)).toBeVisible();
    await expect(optimizerWorkspace.getByText("1. Строит план", { exact: true })).toBeVisible();
    await expect(optimizerWorkspace.getByText("2. Устраняет конфликты", { exact: true })).toBeVisible();
    await expect(optimizerWorkspace.getByText("3. Уплотняет корректный план", { exact: true })).toBeVisible();
    await expect(optimizerWorkspace.getByText("4. Сохраняет результат", { exact: true })).toBeVisible();
    await expect(optimizerWorkspace).not.toContainText("Попытки перестроения");
    await expect(optimizerWorkspace).not.toContainText("Проходы уплотнения");
    await expect(optimizerWorkspace).not.toContainText("Продолжения расчёта");
    await expect(optimizerWorkspace.getByTestId("planning-optimization-progress-line")).toBeVisible();
    const cards = optimizerWorkspace.getByTestId("planning-optimization-cards");
    await expect(cards.getByRole("button").first()).toContainText("Текущий план");
    await expect(optimizerWorkspace.getByRole("button", { name: "Применить вариант" })).toBeDisabled();

    const budgetMode = optimizerWorkspace.getByRole("button", { name: "По стоимости" });
    await budgetMode.click();
    await expect(budgetMode).toHaveAttribute("aria-pressed", "true");
    await optimizerWorkspace.getByRole("button", { name: "Запустить расчёт" }).click();
    await expect(
      optimizerWorkspace.getByText(/Пауза: достигнут лимит текущего блока|Расчёт можно продолжить|Расчёт завершён/),
    ).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => cards.locator("article").count()).toBeGreaterThan(1);
    const confirmedConstraints = optimizerWorkspace.getByRole("button", {
      name: /Подтверждённые ограничения — \d+/,
    });
    await expect(confirmedConstraints).toBeVisible();
    await expect(confirmedConstraints).toHaveAttribute("aria-expanded", "false");
    await expect(optimizerWorkspace.getByTestId("planning-optimization-actions")).toContainText("Проект не изменён");
    await optimizerWorkspace.evaluate((root) => {
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      focusable.at(-1)?.focus();
    });
    await page.keyboard.press("Tab");
    await expect.poll(() => optimizerWorkspace.evaluate((root) => {
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      return document.activeElement === focusable[0];
    })).toBe(true);
    await page.keyboard.press("Shift+Tab");
    await expect.poll(() => optimizerWorkspace.evaluate((root) => {
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      return document.activeElement === focusable.at(-1);
    })).toBe(true);

    const saveDraft = optimizerWorkspace.getByRole("button", { name: "Сохранить черновик" });
    await expect(saveDraft).toBeEnabled();
    await saveDraft.click();
    await expect(optimizerWorkspace.getByTestId("planning-optimization-actions")).toContainText("checkpoint сохранены");
    await expect.poll(() => new URL(page.url()).searchParams.get("optimizationRunId")).not.toBeNull();

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 30_000 });
    optimizerWorkspace = page.getByTestId("planning-optimization-workspace");
    await expect(optimizerWorkspace).toBeVisible({ timeout: 30_000 });
    await expect(optimizerWorkspace.getByTestId("planning-optimization-actions")).toContainText("checkpoint сохранены");

    const continueButton = optimizerWorkspace.getByRole("button", { name: "Продолжить", exact: true });
    if (await continueButton.isVisible().catch(() => false)) {
      const autoContinue = optimizerWorkspace.getByRole("checkbox", { name: "Продолжать автоматически" });
      await expect(autoContinue).toBeEnabled();
      await autoContinue.check();
      await expect(autoContinue).toBeChecked();
      await continueButton.click();
    }
    await expect(optimizerWorkspace.getByText("Расчёт завершён")).toBeVisible({ timeout: 90_000 });
    await expect(optimizerWorkspace.getByRole("button", { name: "Применить вариант" })).toBeEnabled();
    const compactCardCount = await cards.locator("article").count();
    const selectedCardButton = cards.locator('button[aria-pressed="true"]').first();
    await expect(selectedCardButton).toBeVisible();
    const showAllButton = optimizerWorkspace.getByRole("button", { name: /Показать все \d+ вариантов/ });
    await expect(showAllButton).toBeVisible();
    await showAllButton.click();
    await expect.poll(() => cards.locator("article").count()).toBeGreaterThan(compactCardCount);
    await expect(selectedCardButton).toHaveAttribute("aria-pressed", "true");
    const allCandidateSelectButtons = cards.locator('button[aria-pressed="false"]');
    const fullListCandidate = allCandidateSelectButtons.last();
    const fullListCandidateName = await fullListCandidate.getAttribute("aria-label");
    expect(fullListCandidateName).not.toBeNull();
    await fullListCandidate.click();
    const selectedFullListCandidate = cards.getByRole("button", {
      name: fullListCandidateName!,
      exact: true,
    });
    await expect(selectedFullListCandidate).toHaveAttribute("aria-pressed", "true");
    await expect(optimizerWorkspace.getByRole("button", { name: "Применить вариант" })).toBeEnabled();
    const baselineSelect = cards.getByRole("button", { name: "Выбрать вариант: Текущий план" });
    await baselineSelect.click();
    await expect(baselineSelect).toHaveAttribute("aria-pressed", "true");
    await expect(optimizerWorkspace.getByRole("button", { name: "Применить вариант" })).toBeDisabled();
    await selectedFullListCandidate.click();
    await expect(optimizerWorkspace.getByRole("button", { name: "Применить вариант" })).toBeEnabled();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(optimizerWorkspace.getByRole("heading", { name: `Расчёт плана — ${sourceName}` })).toBeVisible();
    await expect(optimizerWorkspace.getByTestId("planning-optimization-actions")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    const narrowConfirmedConstraints = optimizerWorkspace.getByRole("button", {
      name: /Подтверждённые ограничения — \d+/,
    });
    await narrowConfirmedConstraints.click();
    await expect(optimizerWorkspace.locator("#planning-optimization-confirmed-diagnostics")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await page.screenshot({
      path: buildBrowserOracleArtifactPath("scenario-narrow.png"),
      fullPage: false,
    });

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({
      path: buildBrowserOracleArtifactPath("scenario-desktop.png"),
      fullPage: false,
    });
    await optimizerWorkspace.getByRole("button", { name: "Применить вариант" }).click();
    await expect(optimizerWorkspace).toBeHidden({ timeout: 30_000 });
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });

    const copiedName = /QA Optimizer Source \/ .+/;
    await expect(page.getByText(copiedName).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Выбрано: 2")).toBeVisible({ timeout: 30_000 });

    const backendOrigin = (process.env.QA_BACKEND_ORIGIN ?? "http://127.0.0.1:4000").replace(/\/+$/g, "");
    const scenariosResponse = await request.get(
      `${backendOrigin}/api/scenarios?projectId=${encodeURIComponent(workspace.projectId!)}`
    );
    expect(scenariosResponse.ok()).toBe(true);
    const scenariosPayload = (await scenariosResponse.json()) as { items?: Array<{ id: string; name: string }> };
    const copiedScenario = (scenariosPayload.items ?? []).find(item =>
      item.name.startsWith("QA Optimizer Source /")
    );
    expect(copiedScenario).toBeTruthy();
    const copiedScenarioResponse = await request.get(
      `${backendOrigin}/api/scenarios/${encodeURIComponent(copiedScenario!.id)}?projectId=${encodeURIComponent(workspace.projectId!)}`
    );
    expect(copiedScenarioResponse.ok()).toBe(true);
    const copiedPayload = (await copiedScenarioResponse.json()) as {
      scenario?: {
        lines?: Array<{ assignments?: Array<{ resourceId: string }> }>;
        calculatedSchedule?: { optimizationProvenance?: { runId?: string; projectRevision?: number } };
      };
    };
    expect(copiedPayload.scenario?.lines?.some(line => line.assignments?.[0]?.resourceId === seed.cheapResourceId)).toBe(
      true
    );
    expect(copiedPayload.scenario?.calculatedSchedule?.optimizationProvenance?.runId).toBeTruthy();
    expect(copiedPayload.scenario?.calculatedSchedule?.optimizationProvenance?.projectRevision).toBeGreaterThanOrEqual(0);

    const stateResponse = await request.get(
      `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`
    );
    expect(stateResponse.ok()).toBe(true);
    const statePayload = (await stateResponse.json()) as { state?: { resources?: Array<{ id: string; hourlyRate: number }> } };
    const resources = statePayload.state?.resources ?? [];
    expect(resources.find(resource => resource.id === seed.expensiveResourceId)?.hourlyRate).toBe(120);
    expect(resources.find(resource => resource.id === seed.cheapResourceId)?.hourlyRate).toBe(40);
  });

  expect(consoleErrors).toEqual([]);
});

test("PR smoke: unified period optimizer restores and applies the checked preview", async ({ page, request }) => {
  await page.addInitScript(() => {
    const counts: Record<string, number> = {};
    (window as unknown as { periodWorkerMessages: Record<string, number> }).periodWorkerMessages = counts;
    const timings: number[] = [];
    (window as unknown as { periodSelectionTimings: number[] }).periodSelectionTimings = timings;
    document.addEventListener("click", event => {
      if (!(event.target as Element | null)?.closest('button[aria-label^="Выбрать вариант:"]')) return;
      const start = performance.now();
      requestAnimationFrame(() => requestAnimationFrame(() => timings.push(performance.now() - start)));
    }, true);
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function(message: { type?: string }, transfer?: Transferable[] | StructuredSerializeOptions) {
      if (message?.type) counts[message.type] = (counts[message.type] ?? 0) + 1;
      return original.call(this, message, Array.isArray(transfer) ? { transfer } : transfer);
    };
  });
  let comparisonRequests = 0;
  page.on("request", req => { if (req.url().includes("period-replans/preview")) comparisonRequests++; });
  const runtimeErrors: string[] = [];
  const conflictResponses: string[] = [];
  page.on("console", message => {
    if (message.type() === "error" && !/favicon|Failed to load resource.*404/i.test(message.text())) {
      runtimeErrors.push(message.text());
    }
  });
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("response", response => {
    if (response.status() === 409) {
      conflictResponses.push(`${response.request().method()} ${response.url()}`);
    }
  });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedTimelineHelicopterQaState(request, workspace);
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) throw new Error("QA_BACKEND_ORIGIN is required for period import smoke.");
    const seeded = await loadQaProjectState(page, workspace.projectId);
    const oldStart = parseDateInputValue(formatPersistedDateKey(seeded.state?.projectStartDate));
    oldStart.setDate(oldStart.getDate() + 28);
    const oldPinnedDate = formatDateInputValue(oldStart);
    const pinResponse = await request.put(
      `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`,
      {
        data: {
          state: {
            ...seeded.state,
            tasksData: seeded.state?.tasksData?.map(task => task.id === "qa-task-1"
              ? { ...task, startDate: oldPinnedDate, constraintType: "ASAP", constraintDate: oldPinnedDate, progress: 0 }
              : task),
          },
          viewState: seeded.viewState ?? null,
        },
      },
    );
    expect(pinResponse.ok()).toBe(true);
    const stateBeforeImport = await loadQaProjectState(page, workspace.projectId);
    const stateBeforeImportRevision = requireQaRevision(stateBeforeImport).projectRevision;
    const importedResourceId = stateBeforeImport.state?.resources?.[0]?.id;
    const importedProjectName = stateBeforeImport.state?.projectName;
    const importedProjectStartDate = stateBeforeImport.state?.projectStartDate;
    if (!importedResourceId || !importedProjectName || !importedProjectStartDate || !workspace.projectId) {
      throw new Error("QA project state is incomplete before protected payment import.");
    }
    const protectedImportId = "qa-period-protected-payment-import";
    const protectedPaymentId = "qa-period-protected-payment";
    const importResponse = await request.patch(
      `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`,
      {
        data: {
          write: {
            changeId: "qa-period-protected-payment-import-apply",
            baseProjectRevision: stateBeforeImportRevision,
          },
          project: {
            name: importedProjectName,
            startDate: importedProjectStartDate,
          },
          changes: {
            resourcePayments: {
              upsert: [{
                id: protectedPaymentId,
                resourceId: importedResourceId,
                date: importedProjectStartDate,
                amount: 250,
              }],
            },
          },
          importOperation: {
            type: "apply",
            kind: "payment-csv",
            entry: {
              id: protectedImportId,
              kind: "payment-csv",
              importedAt: "2026-09-01T12:00:00.000Z",
              sourceHash: "qa-period-protected-payment-source",
              sourceFileName: "qa-period-payments.csv",
              previewHours: null,
              actualHours: null,
              previewAccruedAmount: null,
              actualAccruedAmount: null,
              previewPaidAmount: 250,
              actualPaidAmount: 250,
            },
          },
        },
      },
    );
    expect(importResponse.ok()).toBe(true);
    await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=planning`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("period-planning-panel")).toBeVisible({ timeout: 30_000 });

    await page.getByTestId("period-kind-custom").click();
    const budgetInput = page.getByTestId("period-planning-budget-total");
    await budgetInput.fill("1");
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });

    const previewButton = page.getByTestId("period-planning-preview");
    await expect(previewButton).toBeEnabled();
    await previewButton.click();

    let optimizerWorkspace = page.getByTestId("planning-optimization-workspace");
    await expect(optimizerWorkspace).toBeVisible({ timeout: 60_000 });
    await expect(optimizerWorkspace).not.toContainText("Расчёт выходит за конец периода");
    await optimizerWorkspace.getByRole("button", { name: "Назад" }).click();
    await expect(optimizerWorkspace).toBeHidden({ timeout: 30_000 });
    await expect(budgetInput).toHaveValue("1");
    await expect(previewButton).toBeVisible();

    await budgetInput.fill("1000000");
    await page.getByTestId("period-planning-wip-input").fill("4");
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });

    const before = await loadQaProjectState(page, workspace.projectId);
    const beforeRevision = requireQaRevision(before).projectRevision;
    await expect(previewButton).toBeEnabled();
    await previewButton.click();

    optimizerWorkspace = page.getByTestId("planning-optimization-workspace");
    await expect(optimizerWorkspace).toBeVisible({ timeout: 60_000 });
    await expect(optimizerWorkspace.getByRole("heading", { name: /Расчёт плана —/ })).toBeVisible();
    await expect(optimizerWorkspace.getByText("Источник: Планирование периода.")).toBeVisible();
    await expect(optimizerWorkspace.getByText(/Полностью проверено WIP: \d+ из \d+/)).toBeVisible();
    await expect(optimizerWorkspace.getByText("1. Строит план", { exact: true })).toBeVisible();
    await expect(optimizerWorkspace.getByText("2. Устраняет конфликты", { exact: true })).toBeVisible();
    await expect(optimizerWorkspace.getByText("3. Уплотняет корректный план", { exact: true })).toBeVisible();
    await expect(optimizerWorkspace.getByText("4. Сохраняет результат", { exact: true })).toBeVisible();
    await expect(optimizerWorkspace).not.toContainText("Попытки перестроения");
    await expect(optimizerWorkspace).not.toContainText("Проходы уплотнения");
    await expect(optimizerWorkspace).not.toContainText("Продолжения расчёта");
    await expect(optimizerWorkspace.getByTestId("planning-optimization-progress-line")).toBeVisible();
    await expect(optimizerWorkspace.getByRole("button", { name: "Продолжить", exact: true })).toHaveCount(0);
    await expect(optimizerWorkspace.getByRole("checkbox", { name: "Продолжать автоматически" })).toHaveCount(0);
    const periodConfirmedConstraints = optimizerWorkspace.getByRole("button", {
      name: /Подтверждённые ограничения — \d+/,
    });
    await expect(periodConfirmedConstraints).toHaveAttribute("aria-expanded", "false");
    await expect(optimizerWorkspace.getByText(/^Расчёт завершён\./)).toBeVisible({ timeout: 90_000 });
    await expect(optimizerWorkspace).not.toContainText("$0.00");
    await expect(optimizerWorkspace).not.toContainText("477 дн.");
    await expect(optimizerWorkspace).not.toContainText("после выбранной недели работы продолжаются");
    await expect(optimizerWorkspace.getByTestId("planning-optimization-cards").getByRole("button").first()).toContainText(
      "Текущий план",
    );
    await expect(optimizerWorkspace.getByRole("button", { name: "Применить вариант" })).toBeEnabled();
    await expect.poll(() => new URL(page.url()).searchParams.get("optimizationRunId")).not.toBeNull();

    const allVariants = optimizerWorkspace.getByRole("button", { name: /Показать все \d+ вариантов/ });
    if (await allVariants.count()) await allVariants.click();
    const choices = optimizerWorkspace.getByRole("button", { name: /^Выбрать вариант:/ });
    const count = await choices.count();
    expect(count).toBeGreaterThan(2);
    await choices.first().click();
    await expect(optimizerWorkspace.getByTestId("period-planning-open-gantt-comparison")).toBeDisabled();
    await expect(optimizerWorkspace.getByRole("button", { name: "Применить вариант" })).toBeDisabled();
    await choices.nth(1).click();
    await expect(optimizerWorkspace.getByTestId("period-planning-open-gantt-comparison")).toBeEnabled();
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const beforeSwitches = await page.evaluate(() => (window as unknown as { periodWorkerMessages: Record<string, number> }).periodWorkerMessages);
    const comparisonsBeforeSwitches = comparisonRequests;
    await page.evaluate(() => { (window as unknown as { periodSelectionTimings: number[] }).periodSelectionTimings.length = 0; });
    const switches: number[] = [];
    for (let index = 0; index < 30; index++) {
      const started = Date.now();
      await choices.nth(1 + index % (count - 1)).click();
      await expect(choices.nth(1 + index % (count - 1))).toHaveAttribute("aria-pressed", "true");
      switches.push(Date.now() - started);
    }
    const selectedCandidateId = new URL(page.url()).searchParams.get("optimizationCandidateId");
    const selectedLabel = await optimizerWorkspace.locator('button[aria-pressed="true"][aria-label^="Выбрать вариант:"]').getAttribute("aria-label");
    const collapse = optimizerWorkspace.getByRole("button", { name: "Показать лучшие варианты" });
    if (await collapse.count()) await collapse.click();
    await expect(optimizerWorkspace.locator('button[aria-pressed="true"][aria-label^="Выбрать вариант:"]')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { periodWorkerMessages: Record<string, number> }).periodWorkerMessages)).toEqual(beforeSwitches);
    expect(comparisonRequests).toBe(comparisonsBeforeSwitches);
    await expect.poll(() => page.evaluate(() => (window as unknown as { periodSelectionTimings: number[] }).periodSelectionTimings.length)).toBe(30);
    const clickToPaintMs = await page.evaluate(() => (window as unknown as { periodSelectionTimings: number[] }).periodSelectionTimings);
    const p95 = [...clickToPaintMs].sort((a, b) => a - b)[28];
    const switchEvidence = { baseUrl: page.url(), switches, clickToPaintMs, p95, beforeSwitches, comparisonRequests };
    const switchEvidencePath = buildBrowserOracleArtifactPath("period-30-switches").replace(/\.png$/, ".json");
    mkdirSync(path.dirname(switchEvidencePath), { recursive: true });
    writeFileSync(switchEvidencePath, JSON.stringify(switchEvidence, null, 2));
    expect(p95).toBeLessThanOrEqual(200);
    await test.info().attach("period-30-switches", { contentType: "application/json", body: JSON.stringify(switchEvidence) });

    for (const [label, mode] of [["По сроку", "duration"], ["По стоимости", "budget"], ["Баланс", "balance"]]) {
      await optimizerWorkspace.getByRole("button", { name: label, exact: true }).click();
      await expect(optimizerWorkspace.getByRole("button", { name: label, exact: true })).toHaveAttribute("aria-pressed", "true");
      expect(new URL(page.url()).searchParams.get("optimizationMode")).toBe(mode);
      expect(new URL(page.url()).searchParams.get("optimizationCandidateId")).toBe(selectedCandidateId);
      await expect(optimizerWorkspace.locator('button[aria-pressed="true"][aria-label^="Выбрать вариант:"]')).toHaveAttribute("aria-label", selectedLabel!);
    }
    await optimizerWorkspace.locator('button[aria-pressed="true"][aria-label^="Выбрать вариант:"]').click();
    expect(new URL(page.url()).searchParams.get("optimizationCandidateId")).toBe(selectedCandidateId);
    expect(await page.evaluate(() => (window as unknown as { periodWorkerMessages: Record<string, number> }).periodWorkerMessages)).toEqual(beforeSwitches);
    expect(comparisonRequests).toBe(comparisonsBeforeSwitches);

    await page.reload({ waitUntil: "domcontentloaded" });
    expect(new URL(page.url()).searchParams.get("optimizationCandidateId")).toBe(selectedCandidateId);
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 30_000 });
    optimizerWorkspace = page.getByTestId("planning-optimization-workspace");
    await expect(optimizerWorkspace).toBeVisible({ timeout: 60_000 });
    await expect(optimizerWorkspace.getByText(/^Расчёт завершён\./)).toBeVisible({ timeout: 60_000 });
    await expect(optimizerWorkspace.getByRole("button", { name: "Применить вариант" })).toBeEnabled();

    await expect(optimizerWorkspace.locator('button[aria-pressed="true"][aria-label^="Выбрать вариант:"]')).toHaveAttribute("aria-label", selectedLabel!);
    const selectedArticle = optimizerWorkspace.locator("article").filter({ has: page.locator('button[aria-pressed="true"]') });
    await selectedArticle.getByRole("button", { name: "Подробности" }).click();
    const explanation = selectedArticle.getByTestId("period-candidate-explanation").first();
    await expect(selectedArticle).toContainText("TL;DR:");
    await expect(explanation).toContainText("Откуда взялась разница стоимости");
    await expect(explanation).toContainText("Все изменения работ · 1");
    await expect(explanation).toContainText("Влияние бюджета");
    await expect(explanation).toContainText("Доступность сотрудников");
    await expect(explanation.getByTestId("period-task-change")).toHaveCount(1);
    await expect(explanation.getByText("Технические проверки и источники", { exact: true })).toBeVisible();
    await expect(explanation).not.toContainText("Арифметика итогов: совпадает");
    await explanation.getByText("Технические проверки и источники", { exact: true }).click();
    await expect(explanation).toContainText("Арифметика итогов: совпадает");
    await expect(explanation).not.toContainText("Сумма сверена");
    await expect(explanation).toContainText("Совпадение итоговой суммы не доказывает её причины");
    await expect(explanation).toContainText("Полная стоимость");
    await explanation.getByText(/Изменения работ ·/).click();
    await expect(explanation).toContainText("Оценка");
    await explanation.getByText("Что проверено", { exact: true }).click();
    await expect(explanation).toContainText("Глобальный оптимум не доказан");
    await optimizerWorkspace.getByTestId("period-planning-open-gantt-comparison").click();
    await expect(optimizerWorkspace).toBeHidden({ timeout: 30_000 });
    await expect(page.getByRole("tooltip")).toBeHidden();
    await expect.poll(() => page.evaluate(() => {
      const workspace = document.querySelector('[data-testid="planning-optimization-workspace"]');
      return workspace ? !workspace.contains(document.activeElement) : true;
    })).toBe(true);
    const returnToPreview = page.getByRole("button", {
      name: "Вернуться в Preview планирования периода с сохранённым черновиком",
    });
    await expect(returnToPreview).toBeVisible();
    await returnToPreview.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(optimizerWorkspace).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(returnToPreview).toBeVisible();
    await returnToPreview.click();
    await expect(optimizerWorkspace).toBeVisible({ timeout: 30_000 });
    await expect(optimizerWorkspace.getByRole("dialog")).toBeFocused();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(optimizerWorkspace.getByTestId("planning-optimization-actions")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await periodConfirmedConstraints.click();
    await expect(optimizerWorkspace.locator("#planning-optimization-confirmed-diagnostics")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await page.screenshot({
      path: buildBrowserOracleArtifactPath("period-narrow.png"),
      fullPage: false,
    });

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({
      path: buildBrowserOracleArtifactPath("period-desktop.png"),
      fullPage: false,
    });
    const optimizationRunId = new URL(page.url()).searchParams.get("optimizationRunId");
    expect(optimizationRunId).toBeTruthy();
    const applyRoutePattern = "**/api/period-replans/apply?*";
    const rawProtectedImportError = "Reversible import history cannot be changed by a full project save.";
    await page.route(applyRoutePattern, route => route.fulfill({
      status: 409,
      contentType: "application/json",
      body: JSON.stringify({
        error: rawProtectedImportError,
        code: "IMPORT_HISTORY_PROTECTED",
      }),
    }));
    await optimizerWorkspace.getByRole("button", { name: "Применить вариант" }).click();
    await expect(optimizerWorkspace.getByText(/Вариант не применён\. История обратимого импорта/)).toBeVisible();
    await expect(optimizerWorkspace).toContainText(`ID расчёта: ${optimizationRunId}`);
    await expect(optimizerWorkspace).not.toContainText(rawProtectedImportError);
    expect(conflictResponses).toHaveLength(1);
    conflictResponses.length = 0;
    for (let index = runtimeErrors.length - 1; index >= 0; index -= 1) {
      if (/Failed to load resource:.*409 \(Conflict\)/i.test(runtimeErrors[index])) {
        runtimeErrors.splice(index, 1);
      }
    }
    const stateAfterBlockedApply = await loadQaProjectState(page, workspace.projectId);
    expect(requireQaRevision(stateAfterBlockedApply).projectRevision).toBe(beforeRevision);
    expect(stateAfterBlockedApply.state?.importHistory?.map(entry => entry.id)).toContain(protectedImportId);
    expect(stateAfterBlockedApply.state?.resourcePayments?.map(payment => payment.id)).toContain(protectedPaymentId);

    await page.unroute(applyRoutePattern);
    const historyRoutePattern = "**/api/period-replans?*";
    let delayFirstHistory = true;
    let releaseOldHistory: (() => Promise<void>) | null = null;
    await page.route(historyRoutePattern, async route => {
      if (!delayFirstHistory) return route.continue();
      delayFirstHistory = false;
      await new Promise<void>(resolve => {
        releaseOldHistory = async () => {
          await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [] }) });
          resolve();
        };
      });
    });
    let appliedBody: { id?: string } | null = null;
    let sentApplies = 0;
    await page.route(applyRoutePattern, async route => {
      sentApplies++;
      const actual = await route.fetch();
      expect(actual.ok()).toBe(true);
      appliedBody = await actual.json();
      // The server commits successfully, but the browser loses the reply.
      await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" });
    });
    const appliedRequest = page.waitForRequest(req => req.method() === "POST" && req.url().includes("/api/period-replans/apply?"));
    await optimizerWorkspace.getByRole("button", { name: "Применить вариант" }).click();
    const approved = (await appliedRequest).postDataJSON() as { newDeadline: string; afterProjectState: { tasksData: QaStateTask[] } };
    await expect(optimizerWorkspace).toBeHidden({ timeout: 60_000 });
    await expect(page.getByTestId("period-planning-message")).toContainText("утверждён", { timeout: 30_000 });
    await expect.poll(() => Boolean(releaseOldHistory)).toBe(true);
    await page.getByTestId("period-planning-panel").getByRole("button", { name: "История", exact: true }).click();
    await expect(page.getByTestId("period-rollback-notice")).toBeVisible();
    const oldHistoryResponse = page.waitForResponse(response => response.url().includes("/api/period-replans?"));
    await (releaseOldHistory as unknown as () => Promise<void>)();
    await (await oldHistoryResponse).finished();
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(page.getByTestId("period-rollback-history")).toBeEnabled();
    await page.unroute(historyRoutePattern);
    expect(sentApplies).toBe(1);
    expect(appliedBody).not.toBeNull();
    for (let index = runtimeErrors.length - 1; index >= 0; index--) {
      if (/Failed to load resource:.*502/i.test(runtimeErrors[index])) runtimeErrors.splice(index, 1);
    }
    await page.unroute(applyRoutePattern);
    await expect(page.getByTestId("period-rollback-notice")).toBeEnabled();
    const after = await loadQaProjectState(page, workspace.projectId);
    expect(requireQaRevision(after).projectRevision).toBe(beforeRevision + 1);
    expect(after.state?.importHistory?.map(entry => entry.id)).toContain(protectedImportId);
    expect(after.state?.resourcePayments?.map(payment => payment.id)).toContain(protectedPaymentId);

    const approvedTask = approved.afterProjectState.tasksData.find(task => task.id === "qa-task-1")!;
    const approvedStart = formatPersistedDateKey(approvedTask.startDate);
    expect(approvedStart).not.toBe(oldPinnedDate);
    expect(formatPersistedDateKey(approvedTask.constraintDate)).toBe(approvedStart);
    const deadlineLabel = approved.newDeadline.split("-").reverse().join(".");
    await expect(page.getByTestId("project-header-deadline-trigger")).toContainText(deadlineLabel);
    await openQaWorkspaceRoute(page, workspace, "gantt");
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("project-header-deadline-trigger")).toContainText(deadlineLabel);
    await openTaskDrawerForTaskId(page, "qa-task-1");
    const firstSegmentStart = getSegmentStartDateTrigger(page.getByTestId("task-drawer"));
    await expect(firstSegmentStart).toHaveAttribute("data-date-key", approvedStart);
    const reloaded = await loadQaProjectState(page, workspace.projectId);
    const reloadedTask = reloaded.state?.tasksData?.find(task => task.id === "qa-task-1");
    expect(formatPersistedDateKey(reloadedTask?.startDate)).toBe(approvedStart);
    expect(reloadedTask?.plannedDailyHours).toEqual(approvedTask.plannedDailyHours);
    await page.screenshot({ path: buildBrowserOracleArtifactPath("period-approved-reloaded.png"), fullPage: false });
    await closeTaskDrawer(page);

    await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=planning`, { waitUntil: "domcontentloaded" });
    await page.setViewportSize({ width: 390, height: 844 });
    const rollbackHistory = page.getByTestId("period-rollback-history");
    await expect(rollbackHistory).toBeEnabled();
    await rollbackHistory.click();
    const rollbackDialog = page.getByTestId("period-rollback-dialog");
    await expect(rollbackDialog).toBeVisible();
    await expect(rollbackDialog.getByRole("button", { name: "Оставить план" })).toBeFocused();
    await expect(rollbackDialog.getByRole("button", { name: "Отменить применение", exact: true })).toBeEnabled();
    await page.keyboard.press("Shift+Tab");
    await expect(rollbackDialog.getByRole("button", { name: "Отменить применение", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(rollbackDialog.getByRole("button", { name: "Оставить план" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(rollbackDialog).toHaveCount(0);
    await expect(rollbackHistory).toBeFocused();
    await rollbackHistory.click();
    await expect(rollbackDialog.getByRole("button", { name: "Отменить применение", exact: true })).toBeEnabled();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: buildBrowserOracleArtifactPath("period-rollback-narrow.png"), fullPage: false });
    await rollbackDialog.getByRole("button", { name: "Отменить применение", exact: true }).click();
    await expect(rollbackDialog).toHaveCount(0);
    await expect(page.getByTestId("period-planning-message")).toContainText("Применение отменено");
    const rolledBack = await loadQaProjectState(page, workspace.projectId);
    expect(requireQaRevision(rolledBack).projectRevision).toBe(beforeRevision + 2);
    expect(rolledBack.state?.tasksData).toEqual(before.state?.tasksData);
    expect(rolledBack.state?.importHistory).toEqual(before.state?.importHistory);
    expect(rolledBack.state?.resourcePayments).toEqual(before.state?.resourcePayments);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("period-planning-panel")).toContainText("Применение отменено");
    await page.setViewportSize({ width: 1440, height: 1000 });

    await switchProjectTabForQa(page, workspace, "budget");
    const rollbackButton = page.getByTestId("budget-import-history-rollback");
    await expect(rollbackButton).toBeEnabled();
    await rollbackButton.click();
    await page.getByTestId("import-rollback-step-1").getByRole("button", { name: "Продолжить" }).click();
    await page.getByTestId("import-rollback-step-2")
      .getByRole("button", { name: "Удалить импорт и откатить" })
      .click();
    await expect(page.getByTestId("import-rollback-step-2")).toBeHidden({ timeout: 30_000 });
    const afterImportRollback = await loadQaProjectState(page, workspace.projectId);
    expect(afterImportRollback.state?.importHistory?.map(entry => entry.id)).not.toContain(protectedImportId);
    expect(afterImportRollback.state?.resourcePayments?.map(payment => payment.id)).not.toContain(protectedPaymentId);
    expect(afterImportRollback.state?.tasksData).toEqual(rolledBack.state?.tasksData);
    expect(afterImportRollback.state?.planningPolicy).toEqual(rolledBack.state?.planningPolicy);

    await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=planning`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("period-planning-panel")).toBeVisible();
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено");
    await page.getByTestId("period-planning-preview").click();
    optimizerWorkspace = page.getByTestId("planning-optimization-workspace");
    await expect(optimizerWorkspace.getByText(/^Расчёт завершён\./)).toBeVisible({ timeout: 90_000 });
    // The first availability response can race the view save that temporarily disables rollback.
    const savedAfterApply = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname.endsWith("/api/state") && url.searchParams.get("projectId") === workspace.projectId
        && ["PATCH", "POST"].includes(response.request().method());
    });
    await optimizerWorkspace.getByRole("button", { name: "Применить вариант" }).click();
    await expect(optimizerWorkspace).toBeHidden({ timeout: 60_000 });
    expect((await savedAfterApply).ok()).toBe(true);
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено");
    await expect(page.getByTestId("period-rollback-notice")).toBeEnabled();
    await page.getByTestId("period-rollback-notice").click();
    await expect(rollbackDialog.getByRole("button", { name: "Отменить применение", exact: true })).toBeEnabled();
    const beforeConcurrentImport = await loadQaProjectState(page, workspace.projectId);
    const concurrentImport = await request.patch(`${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`, {
      data: {
        write: { changeId: "qa-period-newer-import", baseProjectRevision: requireQaRevision(beforeConcurrentImport).projectRevision },
        project: { name: importedProjectName, startDate: importedProjectStartDate },
        changes: { resourcePayments: { upsert: [{ id: "qa-period-newer-payment", resourceId: importedResourceId, date: importedProjectStartDate, amount: 300 }] } },
        importOperation: { type: "apply", kind: "payment-csv", entry: {
          id: "qa-period-newer-import", kind: "payment-csv", importedAt: "2026-09-04T12:00:00.000Z",
          sourceHash: "qa-newer-import", sourceFileName: "qa-newer-payments.csv", previewHours: null, actualHours: null,
          previewAccruedAmount: null, actualAccruedAmount: null, previewPaidAmount: 300, actualPaidAmount: 300,
        } },
      },
    });
    expect(concurrentImport.ok()).toBe(true);
    const afterConcurrentImport = await loadQaProjectState(page, workspace.projectId);
    await rollbackDialog.getByRole("button", { name: "Отменить применение", exact: true }).click();
    await expect(rollbackDialog.getByRole("alert")).toContainText(/измен|новые/i);
    await expect(rollbackDialog.getByRole("button", { name: "Отменить применение", exact: true })).toBeDisabled();
    expect((await loadQaProjectState(page, workspace.projectId)).state).toEqual(afterConcurrentImport.state);
    await rollbackDialog.getByRole("button", { name: "Оставить план" }).click();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("period-rollback-history")).toBeDisabled();
    expect((await loadQaProjectState(page, workspace.projectId)).state?.resourcePayments?.map(payment => payment.id)).toContain("qa-period-newer-payment");
    expect(conflictResponses).toHaveLength(1);
    conflictResponses.length = 0;
    for (let index = runtimeErrors.length - 1; index >= 0; index--) {
      if (/Failed to load resource:.*409/i.test(runtimeErrors[index])) runtimeErrors.splice(index, 1);
    }
  });

  expect({ runtimeErrors, conflictResponses }).toEqual({ runtimeErrors: [], conflictResponses: [] });
});

test("PR smoke: grouped header is standardized and task actions live in drawer", async ({ page, request }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") {
      runtimeErrors.push(message.text());
    }
  });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedDrawerActionsQaState(request, workspace);
    await openQaWorkspaceRoute(page, workspace, "gantt");
    await openGanttTab(page);
    const hierarchyModeButton = page.getByRole("button", { name: "Иерархия" });
    await hierarchyModeButton.click();
    await expect(hierarchyModeButton).toHaveAttribute("aria-pressed", "true");

    const groupHeaders = page.locator("[data-gantt-group-header='true']");
    const headerCount = await groupHeaders.count();
    if (headerCount === 0) {
      test.skip(true, "No grouped gantt headers are available in seeded QA state.");
      return;
    }

    await expect(groupHeaders.first()).toBeVisible();
    const firstGroupHeaderLeft = groupHeaders.first().locator(":scope > div").first();
    const firstGroupName = firstGroupHeaderLeft.locator("[data-gantt-group-name='true']");
    const firstGroupDelete = firstGroupHeaderLeft.locator("[data-gantt-group-delete='true']");
    await expect(firstGroupName).toHaveText("QA Drawer Group");
    await expect(firstGroupHeaderLeft).not.toContainText(/\d+%/);
    await expect(firstGroupDelete).toHaveAttribute("type", "button");
    await expect(firstGroupDelete).toHaveAttribute("aria-label", "Удалить группу QA Drawer Group");
    await expect(firstGroupDelete).toHaveCSS("position", "absolute");
    await expect(firstGroupDelete).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await page.mouse.move(0, 0);
    await expect(firstGroupDelete).toHaveCSS("opacity", "0");
    await firstGroupHeaderLeft.hover();
    await expect(firstGroupDelete).toHaveCSS("opacity", "1");
    await firstGroupDelete.focus();
    await page.mouse.move(0, 0);
    await expect(firstGroupDelete).toHaveCSS("opacity", "1");
    await firstGroupDelete.click();
    await expect(page.getByRole("heading", { name: "Удалить группу?" })).toBeVisible();
    const groupDeleteOverlay = page.getByTestId("group-delete-dialog-overlay");
    const timelineHeader = page.getByTestId("gantt-timeline-header");
    await expect(groupDeleteOverlay).toBeVisible();
    await expect(timelineHeader).toBeVisible();

    const layerOracle = await page.evaluate(() => {
      const overlay = document.querySelector<HTMLElement>("[data-testid='group-delete-dialog-overlay']");
      const header = document.querySelector<HTMLElement>("[data-testid='gantt-timeline-header']");
      if (!overlay || !header) {
        return null;
      }
      const headerRect = header.getBoundingClientRect();
      const hitTarget = document.elementFromPoint(
        Math.min(window.innerWidth - 1, Math.max(0, headerRect.left + 8)),
        Math.min(window.innerHeight - 1, Math.max(0, headerRect.top + 8))
      );
      return {
        overlayZIndex: Number.parseInt(getComputedStyle(overlay).zIndex, 10),
        headerZIndex: Number.parseInt(getComputedStyle(header).zIndex, 10),
        overlayOwnsHeaderHitTarget: hitTarget === overlay || overlay.contains(hitTarget),
      };
    });
    expect(layerOracle).not.toBeNull();
    expect(layerOracle?.overlayZIndex).toBeGreaterThan(layerOracle?.headerZIndex ?? Number.MAX_SAFE_INTEGER);
    expect(layerOracle?.overlayOwnsHeaderHitTarget).toBe(true);

    await expect(page.getByRole("radio", { name: "Удалить группу и задачи" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Вынести из группы (создать новую)" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Переместить в другую группу" })).toBeVisible();
    const cancelGroupDelete = page.getByRole("button", { name: "Отменить" });
    await cancelGroupDelete.focus();
    await expect(cancelGroupDelete).toBeFocused();
    await cancelGroupDelete.press("Enter");
    await expect(page.getByRole("heading", { name: "Удалить группу?" })).toHaveCount(0);

    const groupSummaryBars = page.locator("[data-gantt-group-summary-bar='true']");
    expect(await groupSummaryBars.count()).toBeGreaterThan(0);
    await expect(groupSummaryBars.first()).toBeVisible();
    await expect(groupSummaryBars.first()).toContainText(/\d+д/);

    const colorTriggers = page.locator("[data-group-color-trigger='true']");
    await expect(colorTriggers).toHaveCount(headerCount);

    const firstTriggerBox = await colorTriggers.first().boundingBox();
    expect(firstTriggerBox).not.toBeNull();
    if (headerCount > 1) {
      const secondTriggerBox = await colorTriggers.nth(1).boundingBox();
      expect(secondTriggerBox).not.toBeNull();
      expect(firstTriggerBox?.width).toBeCloseTo(secondTriggerBox?.width ?? 0, 0);
      expect(firstTriggerBox?.height).toBeCloseTo(secondTriggerBox?.height ?? 0, 0);
    }

    await colorTriggers.first().click();
    const colorPopover = page.locator("[data-color-palette-popover='true']");
    await expect(colorPopover).toBeVisible();

    const selectedSwatch = colorPopover.locator("[data-color-swatch-selected='true']").first();
    const selectedValue = (await selectedSwatch.count()) > 0
      ? await selectedSwatch.getAttribute("data-color-swatch-value")
      : null;
    const nextColor = selectedValue === "#4A86E8" ? "#FF0000" : "#4A86E8";

    await colorPopover.locator(`[data-color-swatch-value='${nextColor}']`).first().click();
    await expect(colorPopover).toBeHidden();
    await expect(colorTriggers.first().locator("span").first()).toHaveCSS("background-color", hexToRgbCss(nextColor));

    const rootRow = page.locator("[data-task-row-id]").first();
    await expect(rootRow).toBeVisible();
    await rootRow.hover({ force: true });
    await expect(rootRow.locator("button[title='Превратить в эпик'], button[title='Добавить подзадачу']")).toHaveCount(0);

    const taskId = await rootRow.getAttribute("data-task-row-id");
    if (!taskId) {
      throw new Error("Не удалось определить taskId для корневой строки Ганта.");
    }

    await openTaskDrawerForTaskId(page, taskId);
    const primaryAction = page.locator("[data-task-drawer-primary-action='true']").first();
    await expect(primaryAction).toBeVisible();
    await expect(primaryAction).toContainText(/Сделать эпиком и добавить подзадачу|Добавить подзадачу/);
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: drawer actions promote root leaf to epic and add child for root epic", async ({ page, request }) => {
  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedDrawerActionsQaState(request, workspace);
    await openQaWorkspaceRoute(page, workspace, "gantt");
    await openGanttTab(page);

    const rootTaskId = "qa-drawer-root-leaf";
    const drawer = page.getByTestId("task-drawer");
    const taskRows = page.locator("[data-task-row-id]");

    await expect(taskRows).toHaveCount(1);
    await openTaskDrawerForTaskId(page, rootTaskId);

    const promoteAction = page.locator("[data-task-drawer-primary-action='true']").first();
    await expect(promoteAction).toHaveText("Сделать эпиком и добавить подзадачу");
    await promoteAction.click();

    await expect(drawer).toBeVisible({ timeout: 30_000 });
    await expect(drawer).not.toHaveAttribute("data-task-id", rootTaskId);
    await expect(drawer.locator("input[value='Подзадача']").first()).toBeVisible();
    await expect(taskRows).toHaveCount(2);

    await closeTaskDrawer(page);
    await openTaskDrawerForTaskId(page, rootTaskId);
    const addChildAction = page.locator("[data-task-drawer-primary-action='true']").first();
    await expect(addChildAction).toHaveText("Добавить подзадачу");
    await addChildAction.click();

    await expect(drawer).toBeVisible({ timeout: 30_000 });
    await expect(drawer).not.toHaveAttribute("data-task-id", rootTaskId);
    await expect(drawer.locator("input[value='Подзадача']").first()).toBeVisible();
    await expect(taskRows).toHaveCount(3);
  });
});

test("PR smoke: drawer duplicates leaf task for selected employees and keeps epic guard", async ({ page, request }) => {
  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedTaskBulkDuplicateQaState(request, workspace);
    await openQaWorkspaceRoute(page, workspace, "gantt");
    await openGanttTab(page);

    await openTaskDrawerForTaskId(page, "qa-duplicate-leaf");
    const drawer = page.getByTestId("task-drawer");
    const duplicateAction = drawer.locator("[data-task-bulk-duplicate-action='true']").first();
    await expect(duplicateAction).toBeVisible();
    await duplicateAction.click();

    const dialog = page.getByTestId("task-bulk-duplicate-dialog");
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await expect(dialog.locator("[data-task-bulk-duplicate-confirm='true']")).toBeDisabled();

    const sourceOption = dialog
      .locator("[data-task-bulk-duplicate-option='true']")
      .filter({ hasText: "Анна И." })
      .first();
    await expect(sourceOption.locator("input[type='checkbox']")).toBeDisabled();
    await expect(sourceOption).toContainText("уже есть");
    await expect(dialog).not.toContainText("Игорь Инактив");

    await dialog
      .locator("[data-task-bulk-duplicate-option='true']")
      .filter({ hasText: "Борис К." })
      .locator("input[type='checkbox']")
      .check();
    await dialog
      .locator("[data-task-bulk-duplicate-option='true']")
      .filter({ hasText: "Вера К." })
      .locator("input[type='checkbox']")
      .check();
    await expect(dialog.locator("[data-task-bulk-duplicate-confirm='true']")).toBeEnabled();
    await dialog.locator("[data-task-bulk-duplicate-confirm='true']").click();

    await expect(dialog).toBeHidden({ timeout: 30_000 });
    await expect(drawer).toHaveAttribute("data-task-id", "qa-duplicate-leaf");

    const duplicatedRows = page.locator("[data-task-row-id]").filter({ hasText: "QA Duplicate Leaf" });
    await expect(duplicatedRows).toHaveCount(3);
    await expect(
      page
        .locator("[data-task-row-id]")
        .filter({ hasText: "QA Duplicate Leaf" })
        .filter({ hasText: "Анна Исходная" })
    ).toHaveCount(1);
    await expect(
      page
        .locator("[data-task-row-id]")
        .filter({ hasText: "QA Duplicate Leaf" })
        .filter({ hasText: "Борис Копия" })
    ).toHaveCount(1);
    await expect(
      page
        .locator("[data-task-row-id]")
        .filter({ hasText: "QA Duplicate Leaf" })
        .filter({ hasText: "Вера Копия" })
    ).toHaveCount(1);

    await closeTaskDrawer(page);
    await openTaskDrawerForTaskId(page, "qa-duplicate-epic");
    await expect(page.locator("[data-task-bulk-duplicate-action='true']")).toHaveCount(0);
  });
});

test("PR smoke: epic assignee replacement previews, applies, undoes and persists safe assignments", async ({ page, request }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedEpicAssigneeReplacementQaState(request, workspace);
    await openQaWorkspaceRoute(page, workspace, "gantt");
    await openGanttTab(page);
    await openTaskDrawerForTaskId(page, "qa-duplicate-epic");

    const openAction = page.locator("[data-epic-assignee-replacement-action='true']");
    await expect(openAction).toBeVisible();
    await openAction.click();

    const dialog = page.getByTestId("epic-assignee-replacement-dialog");
    const sourceSelect = page.getByTestId("epic-assignee-replacement-source");
    const targetSelect = page.getByTestId("epic-assignee-replacement-target");
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await expect(sourceSelect).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await openTaskDrawerForTaskId(page, "qa-duplicate-epic");
    await page.locator("[data-epic-assignee-replacement-action='true']").click();
    await sourceSelect.selectOption("qa-resource-source");
    await targetSelect.selectOption("qa-resource-copy-1");
    await expect(page.getByTestId("epic-assignee-replacement-count-replace")).toHaveText("1");
    await expect(page.getByTestId("epic-assignee-replacement-count-skipped")).toHaveText("2");
    await expect(page.getByTestId("epic-assignee-replacement-count-conflict")).toHaveText("1");
    await expect(dialog.locator("[data-replacement-task-id='qa-replace-safe']")).toHaveAttribute("data-replacement-category", "replace");
    await expect(dialog.locator("[data-replacement-task-id='qa-replace-done']")).toHaveAttribute("data-replacement-category", "done");
    await expect(dialog.locator("[data-replacement-task-id='qa-duplicate-epic-child-active']")).toHaveAttribute("data-replacement-category", "actual");
    await expect(dialog.locator("[data-replacement-task-id='qa-replace-conflict']")).toHaveAttribute("data-replacement-category", "conflict");

    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    const confirm = page.getByTestId("epic-assignee-replacement-confirm");
    await expect(confirm).toHaveText("Заменить в 1 из 4 задач");
    await confirm.click();
    await expect(page.getByTestId("epic-assignee-replacement-result")).toContainText("Изменено 1 из 4 задач");

    const readAssignments = async () => {
      const payload = await loadQaProjectState(page, workspace.projectId);
      return (payload.state?.assignments ?? []) as Array<{ taskId?: string; resourceId?: string; units?: number; actualHours?: number }>;
    };
    await expect.poll(async () => {
      const current = await readAssignments();
      return current.find((item) => item.taskId === "qa-replace-safe")?.resourceId;
    }, { timeout: 30_000 }).toBe("qa-resource-copy-1");

    await page.getByTestId("epic-assignee-replacement-undo").click();
    await expect(page.getByTestId("epic-assignee-replacement-result")).toContainText("Исходные назначения восстановлены");
    await expect.poll(async () => {
      const current = await readAssignments();
      return current.find((item) => item.taskId === "qa-replace-safe")?.resourceId;
    }, { timeout: 30_000 }).toBe("qa-resource-source");

    await page.getByTestId("epic-assignee-replacement-close").click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await openTaskDrawerForTaskId(page, "qa-duplicate-epic");
    await page.locator("[data-epic-assignee-replacement-action='true']").click();
    await sourceSelect.selectOption("qa-resource-source");
    await targetSelect.selectOption("qa-resource-copy-1");
    await page.getByTestId("epic-assignee-replacement-confirm").click();
    await page.getByTestId("epic-assignee-replacement-close").click();
    await expect(page.getByTestId("workspace-save-status")).toHaveCount(0, { timeout: 30_000 });

    await page.reload({ waitUntil: "domcontentloaded" });
    await openGanttTab(page);
    await expect(page.locator("[data-task-row-id='qa-replace-safe']")).toContainText("Борис Копия");
    const persisted = await readAssignments();
    expect(persisted.find((item) => item.taskId === "qa-replace-safe")).toMatchObject({ resourceId: "qa-resource-copy-1", units: 75, actualHours: 0 });
    expect(persisted.find((item) => item.taskId === "qa-replace-done"))?.toMatchObject({ resourceId: "qa-resource-source", units: 55 });
    expect(persisted.find((item) => item.taskId === "qa-duplicate-epic-child-active" && item.resourceId === "qa-resource-source"))
      .toMatchObject({ resourceId: "qa-resource-source", actualHours: 2 });
    expect(persisted.filter((item) => item.taskId === "qa-replace-conflict").map((item) => item.resourceId).sort()).toEqual(["qa-resource-copy-1", "qa-resource-source"]);
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: epic duplication and Alt-create share assignment wizard", async ({ page, request }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedTaskBulkDuplicateQaState(request, workspace);
    await openQaWorkspaceRoute(page, workspace, "gantt");
    await openGanttTab(page);

    await openTaskDrawerForTaskId(page, "qa-duplicate-epic");
    const sourceDrawer = page.getByTestId("task-drawer");
    const duplicateAction = sourceDrawer.locator("[data-epic-duplicate-action='true']");
    await expect(duplicateAction).toBeVisible();
    await duplicateAction.click();

    const dialog = page.getByTestId("epic-creation-dialog");
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await expect(dialog.getByTestId("epic-creation-lesson-number")).toBeFocused();
    await expect(dialog.getByTestId("epic-creation-lesson-number")).toHaveValue("4.1.5");
    await dialog.locator("..").click({ position: { x: 2, y: 2 } });
    await expect(dialog).toBeHidden();
    await expect(page.locator("[data-task-row-id]").filter({ hasText: "4.1.5 QA Duplicate Epic 2026" })).toHaveCount(0);
    await duplicateAction.click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Массовая замена исполнителей")).toBeVisible();
    await dialog.getByTestId("epic-creation-lesson-number").fill("4.1.5");
    await dialog.locator("[data-bulk-source-resource='qa-resource-inactive']").selectOption("qa-resource-copy-1");
    await dialog.locator("[data-task-resource='qa-duplicate-epic-child-active']")
      .selectOption("qa-resource-copy-2");
    await expect(dialog.locator("[data-epic-creation-task='qa-duplicate-epic-child-inactive'] input"))
      .toHaveValue("4.1.5 QA Child 16:9 2026");

    await dialog.getByTestId("epic-creation-confirm").evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    await expect(dialog).toBeHidden({ timeout: 30_000 });

    const sourceEpicRows = page.locator("[data-task-row-id]").filter({ hasText: "4.1.4 QA Duplicate Epic 2026" });
    const clonedEpicRows = page.locator("[data-task-row-id]").filter({ hasText: "4.1.5 QA Duplicate Epic 2026" });
    await expect(sourceEpicRows).toHaveCount(1);
    await expect(clonedEpicRows).toHaveCount(1);
    await expect(page.locator("[data-task-row-id]").filter({ hasText: "4.1.5 QA Child 16:9 2026" }))
      .toContainText("Борис Копия");
    await expect(page.locator("[data-task-row-id]").filter({ hasText: "4.1.5 QA Review 2" }))
      .toContainText("Вера Копия");
    await expect(page.locator("[data-task-row-id]").filter({ hasText: "4.1.5 QA Review 2" }))
      .not.toContainText("Анна Исходная");

    await closeTaskDrawer(page);
    const saveMarker = `Epic duplicate ${Date.now()}`;
    await page.getByRole("button", { name: "Сохранить" }).first().click();
    await page.getByPlaceholder("Например: Итоги спринта").fill(saveMarker);
    await page.getByTestId("save-state-submit").click();
    await expect(page.getByText(saveMarker).first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Закрыть" }).first().click();

    const sourceEpicRow = page.locator("[data-task-row-id='qa-duplicate-epic']");
    const insertLine = sourceEpicRow.locator("[data-gantt-insert-line='true']");
    await insertLine.hover({ force: true });
    const lineId = await insertLine.getAttribute("data-line-id");
    if (!lineId) throw new Error("Не найден insert line для Alt-create smoke.");
    const insertButton = sourceEpicRow.locator(`[data-gantt-insert-plus='true'][data-line-id='${lineId}']`);
    await insertButton.hover();
    await expect(insertButton).toHaveCSS("opacity", "1");
    await insertButton.evaluate((button) => button.dispatchEvent(new MouseEvent("click", { bubbles: true, altKey: true })));
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("epic-creation-template")).toBeVisible();
    await dialog.getByTestId("epic-creation-lesson-number").fill("4.1.6");
    await expect(dialog.locator("[data-epic-creation-task]").first().locator("input")).toHaveValue(/^4\.1\.6 /);
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(dialog).toBeHidden();
    await insertButton.evaluate((button) => button.dispatchEvent(new MouseEvent("click", { bubbles: true, altKey: true })));
    await dialog.getByTestId("epic-creation-lesson-number").fill("4.1.6");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("[data-task-row-id]").filter({ hasText: /^4\.1\.6 / })).toHaveCount(0);

    await insertButton.hover();
    await insertButton.evaluate((button) => button.dispatchEvent(new MouseEvent("click", { bubbles: true, altKey: true })));
    await dialog.getByTestId("epic-creation-lesson-number").fill("4.1.6");
    await dialog.locator("[data-task-resource='qa-template-task-1']").selectOption("qa-resource-copy-2");
    await dialog.getByTestId("epic-creation-confirm").click();
    await expect(dialog).toBeHidden({ timeout: 30_000 });
    await expect(page.locator("[data-task-row-id]").filter({ hasText: /^4\.1\.6 / }).first()).toBeVisible();
    await expect(page.locator("[data-task-row-id]").filter({ hasText: "4.1.6 QA Template Task 16:9" }))
      .toContainText("Вера Копия");
    await closeTaskDrawer(page);

    await page.getByRole("button", { name: "Загрузить" }).first().click();
    const savedRow = page.locator("div").filter({ hasText: saveMarker }).filter({ has: page.getByRole("button", { name: "Загрузить" }) }).last();
    await expect(savedRow).toBeVisible({ timeout: 30_000 });
    await savedRow.getByRole("button", { name: "Загрузить" }).click();
    const continueButton = page.getByRole("button", { name: "Продолжить" });
    await expect(continueButton).toBeVisible({ timeout: 30_000 });
    await continueButton.click();
    await expect(page.getByTestId("pending-load-dialog")).toBeHidden({ timeout: 30_000 });
    await expect(page.locator("[data-task-row-id]").filter({ hasText: "4.1.5 QA Duplicate Epic 2026" })).toHaveCount(1);
    await expect(page.locator("[data-task-row-id]").filter({ hasText: /^4\.1\.6 / })).toHaveCount(0);
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: drawer parent group filters epic choices and persists task move", async ({ page, request }) => {
  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedDrawerMoveQaState(request, workspace);
    await openQaWorkspaceRoute(page, workspace, "gantt");
    await openGanttTab(page);

    await openTaskDrawerForTaskId(page, "qa-moving-leaf");
    const drawer = page.getByTestId("task-drawer");
    const groupSelect = drawer.locator("[data-task-drawer-parent-group-select='true']");
    const epicSelect = drawer.locator("[data-task-drawer-parent-epic-select='true']");
    const getEpicOptionLabels = () =>
      epicSelect.locator("option").evaluateAll((options) =>
        options.map((option) => option.textContent?.trim() ?? "")
      );

    await expect(groupSelect).toBeVisible();
    await expect(epicSelect).toBeVisible();
    await expect(groupSelect).toHaveValue("qa-group-source");
    await expect(epicSelect).toHaveValue("qa-source-epic");
    await expect.poll(getEpicOptionLabels).toEqual(["Без эпика", "QA Source Epic"]);

    await groupSelect.selectOption("qa-group-target");
    await expect(groupSelect).toHaveValue("qa-group-target");
    await expect(epicSelect).toHaveValue("");
    await expect.poll(getEpicOptionLabels).toEqual(["Без эпика", "QA Target Epic"]);

    await epicSelect.selectOption("qa-target-epic");
    await expect(epicSelect).toHaveValue("qa-target-epic");

    await closeTaskDrawer(page);
    await openTaskDrawerForTaskId(page, "qa-moving-leaf");
    await expect(drawer.locator("[data-task-drawer-parent-group-select='true']")).toHaveValue("qa-group-target");
    await expect(drawer.locator("[data-task-drawer-parent-epic-select='true']")).toHaveValue("qa-target-epic");
  });
});

test("PR smoke: flat leaf click uses drawer while epic bars and nested subtasks stay leaf-safe", async ({ page, request }) => {
  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedDrawerRegressionQaState(request, workspace);
    await openQaWorkspaceRoute(page, workspace, "gantt");
    await openGanttTab(page);

    const drawer = page.getByTestId("task-drawer");
    const flatModeButton = page.getByRole("button", { name: "Плоский" });
    await flatModeButton.click();
    await expect(flatModeButton).toHaveAttribute("aria-pressed", "true");

    const flatLeafBar = page
      .locator("[data-task-row-id='qa-regression-root-leaf'] [data-gantt-bar='true']:visible")
      .first();
    await expect(flatLeafBar).toBeVisible();
    await flatLeafBar.click();

    await expect(drawer).toBeVisible({ timeout: 30_000 });
    await expect(drawer).toHaveAttribute("data-task-id", "qa-regression-root-leaf");
    await closeTaskDrawer(page);
    await expect(drawer).toBeHidden();

    const hierarchyModeButton = page.getByRole("button", { name: "Иерархия" });
    await hierarchyModeButton.click();
    await expect(hierarchyModeButton).toHaveAttribute("aria-pressed", "true");

    const epicBar = page
      .locator("[data-task-row-id='qa-regression-root-epic'] [data-gantt-bar='true']:visible")
      .first();
    await expect(epicBar).toBeVisible();
    await epicBar.click();
    await page.waitForTimeout(300);
    await expect(drawer).toBeHidden();

    await openTaskDrawerForTaskId(page, "qa-regression-child");
    await expect(drawer).toHaveAttribute("data-task-id", "qa-regression-child");
    await expect(page.locator("[data-task-drawer-primary-action='true']")).toHaveCount(0);
  });
});

test("PR smoke: gantt/timeline toolbar keeps two rows and helicopter timeline collapses groups", async ({ page, request }) => {
  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    const runtimeErrors: string[] = [];
    const failedStateResponses: string[] = [];
    page.on("pageerror", error => runtimeErrors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error") runtimeErrors.push(message.text());
    });
    page.on("response", response => {
      if (response.url().includes("/api/state") && response.status() >= 400) {
        failedStateResponses.push(`${response.status()} ${response.url()}`);
      }
    });
    page.on("requestfailed", failedRequest => {
      if (failedRequest.url().includes("/api/state")) {
        failedStateResponses.push(
          `requestfailed ${failedRequest.url()} ${failedRequest.failure()?.errorText ?? "unknown"}`
        );
      }
    });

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
    await expect(ganttCheckboxes.getByLabel("Загрузка")).toHaveCount(0);
    await expect(ganttCheckboxes.getByLabel("Зависимости")).toBeVisible();
    await expect(ganttCheckboxes.getByText("Критический путь")).toHaveCount(0);
    await expect(ganttPanel.getByTestId("critical-path-summary").getByLabel("Критический путь")).toBeVisible();
    const resourceLoadMap = page.getByTestId("resource-load-map-section");
    const resourceLoadToggle = resourceLoadMap.getByTestId("resource-load-map-toggle");
    await expect(resourceLoadMap.getByText("Карта загрузки сотрудников")).toBeVisible();
    await expect(resourceLoadToggle).toBeVisible();
    await expect(resourceLoadMap.getByTestId("resource-load-map-status")).toHaveCount(0);
    if (await resourceLoadToggle.isChecked()) {
      await resourceLoadToggle.uncheck();
    }
    await expect(resourceLoadMap.getByTestId("resource-load-map-legend")).toHaveCount(0);
    const resourceLoadContent = resourceLoadMap.getByText(/Активные сотрудники|Добавьте сотрудников|Карта загрузки пересчитывается/);
    await expect(resourceLoadMap.getByText("Карта загрузки сотрудников")).toBeVisible();
    await expect(resourceLoadMap.getByTestId("resource-load-map-status")).toHaveCount(0);
    await expect(resourceLoadContent).toHaveCount(0);
    await resourceLoadToggle.check();
    await expect(resourceLoadContent).toBeVisible();
    const resourceLoadLegend = resourceLoadMap.getByTestId("resource-load-map-legend");
    await expect(resourceLoadLegend).toBeVisible();
    const expectedLegendItems = [
      ["under-60", "<60%", "bg-success-soft"],
      ["60-under-80", "60–<80%", "bg-accent-soft"],
      ["80-100", "80–100%", "bg-white"],
      ["over-100", ">100%", "bg-workload-overload"],
      ["unavailable", "Нерабочий", "bg-surface-muted"],
    ] as const;
    for (const [range, label, swatchClass] of expectedLegendItems) {
      const item = resourceLoadLegend.locator(`[data-load-range='${range}']`);
      await expect(item).toHaveText(label);
      await expect(item.locator("span").first()).toHaveClass(new RegExp(`(?:^|\\s)${swatchClass.replace("/", "\\/")}(?:\\s|$)`));
      if (range === "80-100") {
        await expect(item.locator("span").first()).toHaveCSS("background-color", "rgb(255, 255, 255)");
      }
    }
    await expect(resourceLoadLegend.locator("[data-load-range='80-100'] span").first()).toHaveCSS("background-color", "rgb(255, 255, 255)");
    const scrollContainer = page.locator("[data-gantt-scroll-container='true']");
    const loadMapHeaderLeft = resourceLoadMap.getByTestId("resource-load-map-header-left");
    const activeResourceHeader = resourceLoadMap.getByTestId("resource-load-active-header");
    await expect(loadMapHeaderLeft).toBeVisible();
    await expect(activeResourceHeader).toBeVisible();
    const loadMapHeaderBoxBefore = await loadMapHeaderLeft.boundingBox();
    const activeHeaderBoxBefore = await activeResourceHeader.boundingBox();
    expect(loadMapHeaderBoxBefore).not.toBeNull();
    expect(activeHeaderBoxBefore).not.toBeNull();
    await scrollContainer.evaluate((element) => {
      element.scrollLeft = 1200;
    });
    await page.waitForTimeout(100);
    const loadMapHeaderBoxAfter = await loadMapHeaderLeft.boundingBox();
    const activeHeaderBoxAfter = await activeResourceHeader.boundingBox();
    expect(loadMapHeaderBoxAfter).not.toBeNull();
    expect(activeHeaderBoxAfter).not.toBeNull();
    expect(Math.abs(loadMapHeaderBoxAfter!.x - loadMapHeaderBoxBefore!.x)).toBeLessThan(2);
    expect(Math.abs(activeHeaderBoxAfter!.x - activeHeaderBoxBefore!.x)).toBeLessThan(2);
    await scrollContainer.evaluate((element) => {
      element.scrollLeft = 0;
    });
    const collapseEpicsButton = ganttSecondaryRow.getByRole("button", { name: "Свернуть эпики" });
    const collapseGroupsButton = ganttSecondaryRow.getByRole("button", { name: "Свернуть группы" });
    const expandAllButton = ganttSecondaryRow.getByRole("button", { name: "Развернуть всё" });
    const ganttCollapseControls = ganttSecondaryRow.getByTestId("gantt-collapse-controls");
    await expect(ganttCollapseControls).toBeVisible();
    await expect(ganttCollapseControls).not.toContainText("Свернуть");
    await expect(collapseEpicsButton).toBeVisible();
    await expect(collapseGroupsButton).toBeVisible();
    await expect(expandAllButton).toBeVisible();
    const ganttCollapseBox = await ganttCollapseControls.boundingBox();
    expect(ganttCollapseBox).not.toBeNull();
    expect(ganttCollapseBox!.width).toBeLessThanOrEqual(420);

    const ganttPrimaryBox = await ganttPrimaryRow.boundingBox();
    const ganttSecondaryBox = await ganttSecondaryRow.boundingBox();
    expect(ganttPrimaryBox).not.toBeNull();
    expect(ganttSecondaryBox).not.toBeNull();
    expect(ganttSecondaryBox!.y).toBeGreaterThan(ganttPrimaryBox!.y + 4);

    const ganttGroupHeader = page.locator("[data-gantt-group-header='true'][data-group-id='qa-group-1']");
    const ganttEpicRow = page.locator("[data-task-row-id='qa-epic-1']");
    const ganttChildRow = page.locator("[data-task-row-id='qa-task-1']");
    await expect(ganttGroupHeader).toBeVisible();
    await expect(ganttEpicRow).toBeVisible();
    await expect(ganttChildRow).toBeVisible();
    await expect(collapseEpicsButton).toBeEnabled();
    await expect(collapseGroupsButton).toBeEnabled();
    await expect(expandAllButton).toBeDisabled();

    await expect(page.getByTestId("workspace-save-status")).toHaveCount(0);
    // The earlier heatmap toggle has its own debounced view write. Measure collapse only after it settles.
    await expect(page.getByTestId("workspace-save-status-segment")).toHaveAttribute("data-save-status", "saved");
    const collapseBaseline = await loadQaProjectState(page, workspace.projectId);
    const collapseBaselineRevision = requireQaRevision(collapseBaseline);

    await collapseEpicsButton.click();
    await expect(ganttGroupHeader).toBeVisible();
    await expect(ganttEpicRow).toBeVisible();
    await expect(ganttChildRow).toHaveCount(0);
    await expect(collapseGroupsButton).toBeEnabled();
    await expect(collapseEpicsButton).toBeDisabled();
    await expect(expandAllButton).toBeEnabled();

    await expect
      .poll(async () => {
        const payload = await loadQaProjectState(page, workspace.projectId);
        const epic = payload.state?.tasksData?.find(task => task.id === "qa-epic-1");
        const revision = requireQaRevision(payload);
        return {
          sharedCollapsed: epic?.isCollapsed ?? null,
          personalCollapsed: payload.viewState?.collapsedTopLevelEpicIds?.includes("qa-epic-1") ?? false,
          projectRevision: revision.projectRevision,
          viewRevision: revision.viewRevision,
          updatedAt: revision.updatedAt,
        };
      }, { timeout: 30_000 })
      .toEqual({
        sharedCollapsed: false,
        personalCollapsed: true,
        projectRevision: collapseBaselineRevision.projectRevision,
        viewRevision: collapseBaselineRevision.viewRevision + 1,
        updatedAt: collapseBaselineRevision.updatedAt,
      });
    const afterEpicCollapse = await loadQaProjectState(page, workspace.projectId);
    const afterEpicCollapseRevision = requireQaRevision(afterEpicCollapse);
    expect(typeof afterEpicCollapseRevision.viewUpdatedAt).toBe("string");
    expect(afterEpicCollapseRevision.viewUpdatedAt?.length).toBeGreaterThan(0);

    await collapseGroupsButton.click();
    await expect(ganttGroupHeader).toBeVisible();
    await expect(ganttEpicRow).toHaveCount(0);
    await expect(expandAllButton).toBeEnabled();

    await expect
      .poll(async () => {
        const payload = await loadQaProjectState(page, workspace.projectId);
        const group = payload.state?.groups?.find(item => item.id === "qa-group-1");
        const epic = payload.state?.tasksData?.find(task => task.id === "qa-epic-1");
        const revision = requireQaRevision(payload);
        return {
          sharedGroupCollapsed: group?.isCollapsed ?? null,
          sharedEpicCollapsed: epic?.isCollapsed ?? null,
          personalGroupCollapsed: payload.viewState?.collapsedGroupIds?.includes("qa-group-1") ?? false,
          personalEpicCollapsed: payload.viewState?.collapsedTopLevelEpicIds?.includes("qa-epic-1") ?? false,
          projectRevision: revision.projectRevision,
          viewRevision: revision.viewRevision,
        };
      }, { timeout: 30_000 })
      .toEqual({
        sharedGroupCollapsed: false,
        sharedEpicCollapsed: false,
        personalGroupCollapsed: true,
        personalEpicCollapsed: true,
        projectRevision: collapseBaselineRevision.projectRevision,
        viewRevision: afterEpicCollapseRevision.viewRevision + 1,
      });
    const afterGroupCollapse = await loadQaProjectState(page, workspace.projectId);
    const afterGroupCollapseRevision = requireQaRevision(afterGroupCollapse);

    await expandAllButton.click();
    await expect(ganttGroupHeader).toBeVisible();
    await expect(ganttEpicRow).toBeVisible();
    await expect(ganttChildRow).toBeVisible();
    await expect(expandAllButton).toBeDisabled();

    await expect
      .poll(async () => {
        const payload = await loadQaProjectState(page, workspace.projectId);
        const group = payload.state?.groups?.find(item => item.id === "qa-group-1");
        const epic = payload.state?.tasksData?.find(task => task.id === "qa-epic-1");
        const revision = requireQaRevision(payload);
        return {
          sharedGroupCollapsed: group?.isCollapsed ?? null,
          sharedEpicCollapsed: epic?.isCollapsed ?? null,
          personalGroupCollapsed: payload.viewState?.collapsedGroupIds?.includes("qa-group-1") ?? false,
          personalEpicCollapsed: payload.viewState?.collapsedTopLevelEpicIds?.includes("qa-epic-1") ?? false,
          projectRevision: revision.projectRevision,
          viewRevision: revision.viewRevision,
          updatedAt: revision.updatedAt,
        };
      }, { timeout: 30_000 })
      .toEqual({
        sharedGroupCollapsed: false,
        sharedEpicCollapsed: false,
        personalGroupCollapsed: false,
        personalEpicCollapsed: false,
        projectRevision: collapseBaselineRevision.projectRevision,
        viewRevision: afterGroupCollapseRevision.viewRevision + 1,
        updatedAt: collapseBaselineRevision.updatedAt,
      });

    await page.reload({ waitUntil: "domcontentloaded" });
    await openGanttTab(page);
    await expect(ganttGroupHeader).toBeVisible();
    await expect(ganttEpicRow).toBeVisible();
    await expect(ganttChildRow).toBeVisible();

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
    const timelineExpandAllButton = timelineSecondaryRow.getByRole("button", { name: "Развернуть всё" });
    const timelineCollapseControls = timelineSecondaryRow.getByTestId("timeline-collapse-controls");
    await expect(timelinePrimaryRow).toBeVisible();
    await expect(timelineSecondaryRow).toBeVisible();
    await expect(timelineCollapseControls).toBeVisible();
    await expect(timelineCollapseControls).not.toContainText("Свернуть");
    await expect(timelineSecondaryRow.getByRole("button", { name: "Свернуть эпики" })).toBeVisible();
    await timelineSecondaryRow.getByTestId("timeline-scale-switch").getByRole("button", { name: "Недели" }).click();
    await expect(timelineSecondaryRow.getByRole("button", { name: "Недели" })).toHaveAttribute("aria-pressed", "true");
    const periodHeader = page.getByTestId("timeline-budget-period-header").first();
    await expect(periodHeader).toBeVisible();
    await expect(periodHeader).toContainText("План");
    await expect(periodHeader).toContainText(/%\d+(,\d+)?/);
    await expect(periodHeader).toContainText(/План%\d+(,\d+)?\$/);
    await expect(periodHeader).not.toContainText("→");
    await expect(periodHeader).not.toContainText("1% =");
    const periodDateBox = await periodHeader.locator("xpath=preceding-sibling::div[1]").boundingBox();
    const periodHeaderBox = await periodHeader.boundingBox();
    expect(periodDateBox).not.toBeNull();
    expect(periodHeaderBox).not.toBeNull();
    expect(periodDateBox!.y + periodDateBox!.height).toBeLessThanOrEqual(periodHeaderBox!.y);
    const timelineCollapseBox = await timelineCollapseControls.boundingBox();
    expect(timelineCollapseBox).not.toBeNull();
    expect(timelineCollapseBox!.width).toBeLessThanOrEqual(420);

    const timelinePrimaryBox = await timelinePrimaryRow.boundingBox();
    const timelineSecondaryBox = await timelineSecondaryRow.boundingBox();
    expect(timelinePrimaryBox).not.toBeNull();
    expect(timelineSecondaryBox).not.toBeNull();
    expect(timelineSecondaryBox!.y).toBeGreaterThan(timelinePrimaryBox!.y + 4);

    const groupRows = page.locator("[data-timeline-helicopter-row-kind='group']");
    const epicRows = page.locator("[data-timeline-helicopter-row-kind='epic']");
    await expect(groupRows).toHaveCount(1);
    await expect(epicRows).toHaveCount(1);
    const helicopterTextColors = await page
      .locator("[data-timeline-helicopter-text='true']")
      .evaluateAll((nodes) => nodes.map((node) => window.getComputedStyle(node).color));
    expect(helicopterTextColors.length).toBeGreaterThan(0);
    expect([...new Set(helicopterTextColors)].sort()).toEqual(["rgb(0, 0, 0)"]);

    if (await collapseAllGroupsButton.isDisabled()) {
      await expect(timelineExpandAllButton).toBeEnabled();
      await timelineExpandAllButton.click();
    }
    await expect(collapseAllGroupsButton).toBeEnabled();
    await expect(timelineExpandAllButton).toBeDisabled();
    await expect(page.getByTestId("workspace-save-status")).toHaveCount(0);
    const timelineBaselineRevision = requireQaRevision(
      await loadQaProjectState(page, workspace.projectId)
    );

    await groupRows.first().getByLabel(/Свернуть группу/).click();
    await expect(page.locator("[data-timeline-helicopter-row-kind='epic']")).toHaveCount(0);
    await expect(groupRows.first().getByLabel(/Развернуть группу/)).toBeVisible();
    await expect(collapseAllGroupsButton).toBeDisabled();
    await expect(timelineExpandAllButton).toBeEnabled();
    await expect
      .poll(async () => {
        const payload = await loadQaProjectState(page, workspace.projectId);
        const group = payload.state?.groups?.find(item => item.id === "qa-group-1");
        const revision = requireQaRevision(payload);
        return {
          sharedCollapsed: group?.isCollapsed ?? null,
          personalCollapsed: payload.viewState?.collapsedGroupIds?.includes("qa-group-1") ?? false,
          projectRevision: revision.projectRevision,
          viewRevision: revision.viewRevision,
          updatedAt: revision.updatedAt,
        };
      }, { timeout: 30_000 })
      .toEqual({
        sharedCollapsed: false,
        personalCollapsed: true,
        projectRevision: timelineBaselineRevision.projectRevision,
        viewRevision: timelineBaselineRevision.viewRevision + 1,
        updatedAt: timelineBaselineRevision.updatedAt,
      });
    const afterTimelineCollapseRevision = requireQaRevision(
      await loadQaProjectState(page, workspace.projectId)
    );

    await timelineExpandAllButton.click();
    await expect(page.locator("[data-timeline-helicopter-row-kind='epic']")).toHaveCount(1);
    await expect(timelineExpandAllButton).toBeDisabled();
    await expect
      .poll(async () => {
        const payload = await loadQaProjectState(page, workspace.projectId);
        const group = payload.state?.groups?.find(item => item.id === "qa-group-1");
        const revision = requireQaRevision(payload);
        return {
          sharedCollapsed: group?.isCollapsed ?? null,
          personalCollapsed: payload.viewState?.collapsedGroupIds?.includes("qa-group-1") ?? false,
          projectRevision: revision.projectRevision,
          viewRevision: revision.viewRevision,
          updatedAt: revision.updatedAt,
        };
      }, { timeout: 30_000 })
      .toEqual({
        sharedCollapsed: false,
        personalCollapsed: false,
        projectRevision: timelineBaselineRevision.projectRevision,
        viewRevision: afterTimelineCollapseRevision.viewRevision + 1,
        updatedAt: timelineBaselineRevision.updatedAt,
      });

    await page.getByTestId("project-tab-analytics").click();
    const keyMetricsPanel = page.getByTestId("key-metrics-analysis");
    await expect(keyMetricsPanel).toBeVisible();
    await expect(keyMetricsPanel.getByText("Анализ ключевых метрик")).toBeVisible();
    await keyMetricsPanel.getByTestId("key-metrics-period-kind").selectOption("cycle");
    await expect(keyMetricsPanel.getByTestId("key-metrics-period-kind")).toHaveValue("cycle");
    await expect(keyMetricsPanel.getByRole("columnheader", { name: "План выполнения" })).toBeVisible();
    await expect(keyMetricsPanel.getByRole("columnheader", { name: "Факт выполнения" })).toBeVisible();
    await expect(keyMetricsPanel.getByRole("columnheader", { name: "Бюджет" })).toBeVisible();
    await expect(keyMetricsPanel.getByRole("columnheader", { name: "План часов" })).toBeVisible();
    await expect(keyMetricsPanel.getByRole("columnheader", { name: "Затрачено часов" })).toBeVisible();
    await expect(keyMetricsPanel.getByRole("columnheader", { name: "Стоимость 1%" })).toBeVisible();
    await expect(keyMetricsPanel.getByRole("columnheader", { name: "Средняя ставка" })).toBeVisible();
    await expect(keyMetricsPanel.getByRole("columnheader", { name: "План", exact: true })).toHaveCount(3);
    await expect(keyMetricsPanel.getByRole("columnheader", { name: "Факт", exact: true })).toHaveCount(3);
    await expect(keyMetricsPanel).toContainText("— · корректный план не выбран");
    const keyMetricsTableContainer = keyMetricsPanel.getByTestId("key-metrics-table-container");
    const keyMetricsTableDimensions = await keyMetricsTableContainer.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    expect(keyMetricsTableDimensions.scrollWidth).toBeLessThanOrEqual(keyMetricsTableDimensions.clientWidth + 1);
    expect(failedStateResponses).toEqual([]);
    expect(runtimeErrors).toEqual([]);
  });
});

test("PR smoke: project header keeps controls visible and ordered while resizing", async ({ page, request }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedTimelineHelicopterQaState(request, workspace);
    await page.setViewportSize({ width: 1807, height: 900 });
    await openQaWorkspaceRoute(page, workspace, "gantt");

    for (const width of [1807, 1728, 1536, 1366, 1280, 1100, 1099, 1065, 1024, 1023, 960, 900, 768, 767, 640, 639]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(250);

      const header = page.locator("header").first();
      const progressSummary = page.getByTestId("project-header-progress-summary");
      const maxExpectedHeaderHeight = width >= 1024 ? 104 : width >= 768 ? 184 : 280;
      await expect(progressSummary).toBeVisible();
      await expect(progressSummary.getByText("Выполнение проекта", { exact: true })).toBeVisible();
      await expect(progressSummary.getByText("Время")).toBeVisible();
      await expect(progressSummary.getByText("Дельта")).toBeVisible();
      await expect(header.getByRole("button", { name: "Сохранить" })).toBeVisible();
      await expect(header.getByRole("button", { name: "Загрузить" })).toBeVisible();
      await expect(header.getByRole("button", { name: "Новый" })).toHaveCount(0);
      await expect(header.getByRole("button", { name: "Сценарии" })).toBeVisible();
      await expect(header.getByText("Старт:", { exact: true })).toBeVisible();
      await expect(header.getByText("Дедлайн:", { exact: true })).toBeVisible();
      const recalculateButton = page.getByTestId("project-header-recalculate");
      const saveStatusSegment = page.getByTestId("workspace-save-status-segment");
      const recalculateLabel = page.getByTestId("project-header-recalculate-label");
      const saveStatusLabel = page.getByTestId("workspace-save-status-label");
      await expect(recalculateButton).toBeVisible();
      await expect(saveStatusSegment).toBeVisible();
      await expect(saveStatusSegment).toHaveAttribute("data-save-status", "saved");
      if (width >= 768 && width < 1100) {
        await expect(recalculateLabel).toBeHidden();
        await expect(saveStatusLabel).toBeHidden();
      } else {
        await expect(recalculateLabel).toBeVisible();
        await expect(saveStatusLabel).toBeVisible();
      }
      if (width === 768) {
        await recalculateButton.focus();
        await expect(recalculateButton).toBeFocused();
        await expect
          .poll(async () =>
            recalculateButton.evaluate(element => window.getComputedStyle(element).boxShadow),
          )
          .not.toBe("none");
      }
      if (((await recalculateButton.textContent()) || "").replace(/\s+/g, " ").trim() === "Upd") {
        await recalculateButton.click();
        await expect(recalculateButton).toHaveAttribute("aria-label", "Расчет актуален");
      }
      await expect(recalculateButton).not.toContainText("Act");
      await expect(page.getByTestId("project-header-recalculate-ok-icon")).toBeVisible();
      await expect(progressSummary.getByTestId("project-header-progress-value")).not.toHaveText("—");
      await expect(progressSummary.getByTestId("project-header-progress-delta-value")).not.toHaveText("—");
      await expect(progressSummary.getByTestId("project-header-progress-delta-value")).toContainText("п.п.");
      await expect(page.getByTestId("project-tab-gantt")).toBeVisible();
      await expect(page.getByTestId("project-tab-timeline")).toBeVisible();
      await expect(page.getByTestId("project-tab-dict")).toBeVisible();
      await expect(page.getByTestId("project-tab-budget")).toBeVisible();
      await expect(page.getByTestId("project-tab-analytics")).toBeVisible();
      const criticalPathSummary = page.getByTestId("critical-path-summary");
      await expect(criticalPathSummary).toBeVisible();
      await expect(criticalPathSummary.getByLabel("Критический путь")).toBeVisible();
      await expect(page.getByTestId("critical-path-task-count")).toContainText(/из \d+ задач \(\d+%\)/);
      await expect(criticalPathSummary).not.toContainText("критичных");
      await expect(page.getByTestId("gantt-toolbar-checkboxes").getByText("Критический путь")).toHaveCount(0);
      await expect(page.getByTestId("gantt-toolbar-checkboxes").getByLabel("Загрузка")).toHaveCount(0);
      await expect(page.getByTestId("resource-load-map-section").getByLabel("Загрузка")).toBeVisible();
      await expect(page.getByTestId("resource-load-map-status")).toHaveCount(0);
      await expect(page.getByText(/CPM Auto-Scheduling|Плоский leaf view/)).toHaveCount(0);

      const layout = await header.evaluate((headerElement) => {
        const rectFor = (element: Element) => {
          const box = element.getBoundingClientRect();
          return {
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
            right: box.right,
            bottom: box.bottom,
            label: element.textContent?.replace(/\s+/g, " ").trim() || element.getAttribute("aria-label") || element.tagName,
          };
        };
        const headerBox = rectFor(headerElement);
        const heightFor = (element: Element | null | undefined) =>
          element ? Math.round(element.getBoundingClientRect().height) : -1;
        const startButton = [...headerElement.querySelectorAll("button")]
          .find((element) => element.textContent?.replace(/\s+/g, " ").includes("Старт:"));
        const recalculateButton = headerElement.querySelector("[data-testid='project-header-recalculate']");
        const deadlineBlock = headerElement.querySelector("[data-testid='project-header-deadline']");
        const progressBlock = headerElement.querySelector("[data-testid='project-header-progress-summary']");
        const progressDeltaValue = headerElement.querySelector("[data-testid='project-header-progress-delta-value']");
        const primaryRow = headerElement.querySelector("[data-testid='project-header-primary-row']");
        const logoSlot = headerElement.querySelector("[data-testid='project-header-logo-slot']");
        const logoImage = logoSlot?.querySelector("img");
        const projectsLink = headerElement.querySelector("[data-testid='project-header-projects-link']");
        const tabs = headerElement.querySelector("[data-testid='project-header-tabs']");
        const controlGroup = headerElement.querySelector("[data-testid='project-header-control-group']");
        const controlShell = controlGroup?.firstElementChild;
        const secondaryRow = headerElement.querySelector("[data-testid='project-header-secondary-row']");
        const projectIdentity = headerElement.querySelector("[data-testid='project-header-project-identity']");
        const projectNameControl = projectIdentity?.querySelector("button, input");
        const statusGroup = headerElement.querySelector("[data-testid='project-header-status-group']");
        const dateGroup = headerElement.querySelector("[data-testid='project-header-date-group']");
        const candidates = [...new Set([
          ...headerElement.querySelectorAll("button"),
          ...headerElement.querySelectorAll("a[data-testid='project-header-projects-link']"),
          ...headerElement.querySelectorAll("[data-testid='project-header-progress-summary'], [data-testid='project-header-deadline']"),
        ])].filter((element) => {
          const style = window.getComputedStyle(element);
          const box = element.getBoundingClientRect();
          return style.display !== "none" && style.visibility !== "hidden" && box.width > 0 && box.height > 0;
        });
        const boxes = candidates.map(rectFor);
        const overflowing = boxes
          .filter((box) =>
            box.x < headerBox.x - 1 ||
            box.y < headerBox.y - 1 ||
            box.right > headerBox.right + 1 ||
            box.bottom > headerBox.bottom + 1
          )
          .map((box) => box.label);
        const overlaps: Array<{ first: typeof boxes[number]; second: typeof boxes[number] }> = [];
        for (let index = 0; index < boxes.length; index += 1) {
          for (let nextIndex = index + 1; nextIndex < boxes.length; nextIndex += 1) {
            if (
              candidates[index].contains(candidates[nextIndex]) ||
              candidates[nextIndex].contains(candidates[index])
            ) continue;
            const first = boxes[index];
            const second = boxes[nextIndex];
            const overlapX = Math.min(first.right, second.right) - Math.max(first.x, second.x);
            const overlapY = Math.min(first.bottom, second.bottom) - Math.max(first.y, second.y);
            if (overlapX > 1 && overlapY > 1) {
              overlaps.push({ first, second });
            }
          }
        }
        return {
          header: headerBox,
          overflowing,
          overlaps,
          rowHeights: {
            recalculate: heightFor(recalculateButton),
            start: heightFor(startButton),
            deadline: heightFor(deadlineBlock),
          },
          containerHeights: {
            tabs: heightFor(tabs),
            controls: heightFor(controlShell),
            dates: heightFor(dateGroup),
            progress: heightFor(progressBlock),
          },
          desktopColumnsAlign:
            tabs && controlShell && dateGroup && progressBlock
              ? Math.abs(rectFor(tabs).width - rectFor(dateGroup).width) <= 1 &&
                Math.abs(rectFor(controlShell).x - rectFor(progressBlock).x) <= 1 &&
                Math.abs(rectFor(controlShell).width - rectFor(progressBlock).width) <= 1
              : false,
          recalculateText: recalculateButton?.textContent?.replace(/\s+/g, " ").trim() || "",
          progressDelta: {
            text: progressDeltaValue?.textContent?.trim() || "",
            textOverflow: progressDeltaValue ? window.getComputedStyle(progressDeltaValue).textOverflow : "missing",
          },
          projectNameTextAlign: projectNameControl
            ? window.getComputedStyle(projectNameControl).textAlign
            : "missing",
          topRowOrder: {
            recalculateBeforeStart:
              recalculateButton && startButton
                ? rectFor(recalculateButton).right <= rectFor(startButton).x + 1 &&
                  Math.abs(rectFor(recalculateButton).y - rectFor(startButton).y) <= 1
                : false,
          },
          requestedRowPlacement: {
            primaryContainsNavigation:
              Boolean(primaryRow?.contains(logoSlot)) &&
              Boolean(primaryRow?.contains(projectsLink)) &&
              Boolean(primaryRow?.contains(tabs)) &&
              Boolean(primaryRow?.contains(controlGroup)),
            logoCenteredInLeadingRail:
              logoSlot && logoImage
                ? Math.abs(
                    rectFor(logoSlot).x + rectFor(logoSlot).width / 2 -
                    (rectFor(logoImage).x + rectFor(logoImage).width / 2)
                  ) <= 1
                : false,
            projectsLinkUsesTopLeadingEdge:
              primaryRow && secondaryRow && logoSlot && projectsLink
                ? primaryRow.contains(projectsLink) &&
                  !secondaryRow.contains(projectsLink) &&
                  Math.abs(rectFor(logoSlot).x - rectFor(projectsLink).x) <= 1
                : false,
            actionsFollowTabs:
              tabs && controlGroup
                ? Boolean(tabs.compareDocumentPosition(controlGroup) & Node.DOCUMENT_POSITION_FOLLOWING) &&
                  rectFor(controlGroup).x >= rectFor(tabs).x
                : false,
            secondaryContainsStatus:
              Boolean(secondaryRow?.contains(projectIdentity)) &&
              Boolean(secondaryRow?.contains(statusGroup)) &&
              Boolean(secondaryRow?.contains(dateGroup)) &&
              Boolean(secondaryRow?.contains(progressBlock)),
            identityUsesLeadingRail:
              secondaryRow && projectIdentity && projectNameControl && logoSlot
                ? Math.abs(rectFor(secondaryRow).x - rectFor(projectIdentity).x) <= 1 &&
                  Math.abs(rectFor(logoSlot).x - rectFor(projectIdentity).x) <= 1 &&
                  Math.abs(rectFor(logoSlot).width - rectFor(projectIdentity).width) <= 1 &&
                  Math.abs(rectFor(projectIdentity).width - rectFor(projectNameControl).width) <= 1
                : false,
            statusAlignsWithTabs:
              tabs && statusGroup && dateGroup
                ? Math.abs(rectFor(tabs).x - rectFor(statusGroup).x) <= 1 &&
                  Math.abs(rectFor(tabs).x - rectFor(dateGroup).x) <= 1
                : false,
          },
        };
      });
      expect(layout.header.height).toBeLessThanOrEqual(maxExpectedHeaderHeight);
      expect(layout.rowHeights.recalculate).toBeGreaterThan(0);
      expect(layout.rowHeights.start).toBeGreaterThan(0);
      expect(layout.rowHeights.deadline).toBeGreaterThan(0);
      expect(layout.rowHeights.recalculate).toBe(layout.rowHeights.start);
      expect(layout.rowHeights.recalculate).toBe(layout.rowHeights.deadline);
      expect(layout.containerHeights).toEqual({
        tabs: 38,
        controls: 38,
        dates: 38,
        progress: 38,
      });
      if (width >= 1024) {
        expect(layout.desktopColumnsAlign).toBe(true);
      }
      expect(layout.recalculateText).not.toBe("Act");
      expect(layout.progressDelta.text).not.toContain("...");
      expect(layout.progressDelta.textOverflow).not.toBe("ellipsis");
      expect(layout.projectNameTextAlign).toBe("center");
      expect(layout.topRowOrder.recalculateBeforeStart).toBe(true);
      expect(layout.requestedRowPlacement).toEqual({
        primaryContainsNavigation: true,
        logoCenteredInLeadingRail: true,
        projectsLinkUsesTopLeadingEdge: true,
        actionsFollowTabs: true,
        secondaryContainsStatus: true,
        identityUsesLeadingRail: true,
        statusAlignsWithTabs: true,
      });
      expect(layout.overflowing).toEqual([]);
      expect(layout.overlaps).toEqual([]);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);

    const narrowProgressSummary = page.getByTestId("project-header-progress-summary");
    await expect(narrowProgressSummary).toBeVisible();
    await expect(narrowProgressSummary.getByTestId("project-header-progress-value")).not.toHaveText("—");
    await expect(narrowProgressSummary.getByTestId("project-header-progress-delta-value")).toContainText("п.п.");
    await expect(page.getByTestId("project-header-recalculate")).toBeVisible();
    await expect(page.getByTestId("project-header-recalculate")).toBeEnabled();
    await expect(page.getByTestId("workspace-save-status-segment")).toBeVisible();
    await expect(page.getByTestId("workspace-save-status-segment")).toHaveAttribute(
      "data-save-status",
      "saved",
    );

    const narrowLayout = await narrowProgressSummary.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return {
        left: box.left,
        right: box.right,
        viewportWidth: document.documentElement.clientWidth,
        pageScrollWidth: document.documentElement.scrollWidth,
      };
    });
    expect(narrowLayout.left).toBeGreaterThanOrEqual(0);
    expect(narrowLayout.right).toBeLessThanOrEqual(narrowLayout.viewportWidth + 1);
    expect(narrowLayout.pageScrollWidth).toBeLessThanOrEqual(narrowLayout.viewportWidth + 1);
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: compound calculation and save status preserves save recovery states", async ({
  page,
  request,
}) => {
  const runtimeErrors: string[] = [];
  const expectedFixtureResponses: number[] = [];
  let expectedFixtureStatus: 500 | 409 | null = null;
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() !== "error") return;
    if (
      expectedFixtureStatus !== null &&
      message.text().includes(`status of ${expectedFixtureStatus}`) &&
      message.location().url.includes("/api/state")
    ) {
      return;
    }
    runtimeErrors.push(message.text());
  });
  page.on("response", response => {
    if (
      response.request().method() === "PATCH" &&
      response.url().includes("/api/state") &&
      response.status() === expectedFixtureStatus
    ) {
      expectedFixtureResponses.push(response.status());
    }
  });
  const patchRequests: string[] = [];
  const patchProjectViews: Array<{ activeTab?: string; dictTab?: string }> = [];
  page.on("request", request => {
    if (request.method() === "PATCH" && request.url().includes("/api/state")) {
      patchRequests.push(request.url());
      const payload = request.postDataJSON() as {
        project?: { viewState?: { activeTab?: string; dictTab?: string } };
      };
      if (payload.project?.viewState) {
        patchProjectViews.push(payload.project.viewState);
      }
    }
  });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    await seedTimelineHelicopterQaState(request, workspace);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openQaWorkspaceRoute(page, workspace, "gantt");

    const statusCluster = page.getByTestId("project-header-status-cluster");
    const calculationSegment = page.getByTestId("project-header-recalculate");
    const saveSegment = page.getByTestId("workspace-save-status-segment");

    await expect(statusCluster).toBeVisible();
    await expect(calculationSegment).toBeVisible();
    await expect(saveSegment).toBeVisible();
    await expectLocatorCenterReachable(statusCluster);
    await expectLocatorCenterReachable(calculationSegment);
    await expectLocatorCenterReachable(saveSegment);
    await expect(saveSegment).toHaveAttribute("data-save-status", "saved");
    await expect(saveSegment).toContainText("Сохранено");
    await expect(page.getByTestId("workspace-save-status")).toHaveCount(0);

    await expect
      .poll(async () => calculationSegment.getAttribute("data-calculation-status"), {
        timeout: 30_000,
      })
      .not.toBe("computing");
    if ((await calculationSegment.getAttribute("data-calculation-status")) !== "fresh") {
      await expect(calculationSegment).toBeEnabled();
      await calculationSegment.click();
    }
    await expect(calculationSegment).toHaveAttribute("data-calculation-status", "fresh", {
      timeout: 30_000,
    });

    const stateRoutePattern = "**/api/state?*";
    await page.route(stateRoutePattern, async route => {
      if (route.request().method() !== "PATCH") {
        await route.continue();
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 900));
      await route.continue();
    });

    const patchRequestCountBeforeTabSwitch = patchRequests.length;
    await page.getByTestId("project-tab-dict").click();
    await expect(page.getByTestId("project-tab-dict")).toHaveAttribute("aria-pressed", "true");
    await expect(saveSegment).toHaveAttribute("data-save-status", "saved");
    await expect(calculationSegment).toHaveAttribute("data-calculation-status", "fresh");
    await expect(page.getByTestId("workspace-save-status")).toHaveCount(0);
    await page.waitForTimeout(750);
    expect(patchRequests.length).toBe(patchRequestCountBeforeTabSwitch);
    await expect(saveSegment).toHaveAttribute("data-save-status", "saved");

    const patchRequestCountBeforePersistedViewEdit = patchRequests.length;
    await page.getByRole("button", { name: "Админка", exact: true }).click();
    await expect(saveSegment).toHaveAttribute("data-save-status", /dirty|saving/);
    await expect(saveSegment).toHaveAttribute("data-save-status", "saved", { timeout: 30_000 });
    expect(patchRequests.length).toBe(patchRequestCountBeforePersistedViewEdit + 1);
    expect(patchProjectViews.at(-1)).toMatchObject({
      activeTab: "gantt",
      dictTab: "admin",
    });

    const projectIdentity = page.getByTestId("project-header-project-identity");
    await projectIdentity.locator("button").click();
    const projectNameInput = projectIdentity.locator('input[type="text"]');
    await expect(projectNameInput).toBeVisible();
    await projectNameInput.fill(`${workspace.projectName} status`);
    await projectNameInput.blur();
    await expect(saveSegment).toHaveAttribute("data-save-status", /dirty|saving/);
    await expect(calculationSegment).toHaveAttribute("data-calculation-status", "fresh");
    await expect(saveSegment).toHaveAttribute("data-save-status", "saved", { timeout: 30_000 });
    await page.unroute(stateRoutePattern);

    const renameProject = async (nextName: string) => {
      await projectIdentity.locator("button").click();
      const projectNameInput = projectIdentity.locator('input[type="text"]');
      await expect(projectNameInput).toBeVisible();
      await projectNameInput.fill(nextName);
      await projectNameInput.blur();
    };

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(statusCluster).toBeVisible();
    await expect(calculationSegment).toBeVisible();
    await expect(saveSegment).toBeVisible();
    await expect
      .poll(async () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      )
      .toBe(0);

    expectedFixtureStatus = 500;
    await page.route(stateRoutePattern, async route => {
      if (route.request().method() !== "PATCH") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "QA save failure", code: "WRITE_FAILED" }),
      });
    });
    await page.getByTestId("project-tab-analytics").click();
    await expect(saveSegment).toHaveAttribute("data-save-status", "saved");
    await renameProject(`${workspace.projectName} retry`);
    await expect
      .poll(() => expectedFixtureResponses.filter(status => status === 500).length, {
        timeout: 30_000,
      })
      .toBe(3);
    await expect(saveSegment).toHaveAttribute("data-save-status", "error", { timeout: 30_000 });
    await expect(saveSegment).toHaveAttribute("data-save-tone", "danger");
    await expect(saveSegment).toContainText("Не сохранено");
    const retrySaveButton = saveSegment.getByRole("button", { name: "Повторить" });
    await expect(retrySaveButton).toBeVisible();
    await expectLocatorCenterReachable(retrySaveButton);
    await expect(calculationSegment).toHaveAttribute("data-calculation-status", "fresh");
    await page.unroute(stateRoutePattern);
    await retrySaveButton.focus();
    await expect(retrySaveButton).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(saveSegment).toBeFocused();
    await expect(saveSegment).toHaveAttribute("data-save-status", "saved", { timeout: 30_000 });
    expectedFixtureStatus = null;

    expectedFixtureStatus = 409;
    await page.route(stateRoutePattern, async route => {
      if (route.request().method() !== "PATCH") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({
          error: "QA view revision conflict",
          code: "VIEW_REVISION_CONFLICT",
        }),
      });
    });
    await expect(saveSegment).toHaveAttribute("data-save-status", "saved");
    await renameProject(`${workspace.projectName} conflict`);
    await expect(saveSegment).toHaveAttribute("data-save-status", "conflict", { timeout: 30_000 });
    await expect(saveSegment).toHaveAttribute("data-save-tone", "danger");
    await expect(saveSegment).toContainText("Конфликт");
    await expect(calculationSegment).toHaveAttribute("data-calculation-status", "stale-server");

    const conflictBanner = page.getByTestId("stale-project-data-banner");
    await expect(conflictBanner).toBeVisible();
    await expect(saveSegment).toHaveAttribute("aria-live", "off");
    await expectLocatorCenterReachable(statusCluster);
    await expectLocatorCenterReachable(saveSegment);
    await expect(conflictBanner.getByRole("button", { name: /Скачать локальную копию/ })).toBeVisible();
    const loadLatestButton = conflictBanner.getByRole("button", {
      name: /Загрузить актуальную версию/,
    });
    await expect(loadLatestButton).toBeVisible();
    await expect
      .poll(async () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      )
      .toBe(0);

    await page.unroute(stateRoutePattern);
    await loadLatestButton.click();
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("workspace-save-status-segment")).toHaveAttribute(
      "data-save-status",
      "saved",
      { timeout: 30_000 },
    );
    expectedFixtureStatus = null;
  });

  expect(runtimeErrors).toEqual([]);
  expect(expectedFixtureResponses).toContain(500);
  expect(expectedFixtureResponses).toContain(409);
});

test("PR smoke: administrative workload persists without Gantt tasks and stays usable at 390px", async ({
  page,
  request,
}) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });

  await withQaWorkspaceViaApi(page, request, async workspace => {
    await seedTimelineHelicopterQaState(request, workspace);
    const seededPayload = await loadQaProjectState(page, workspace.projectId);
    const startDate = seededPayload.state?.projectStartDate?.slice(0, 10);
    if (!workspace.projectId || !seededPayload.state || !startDate) {
      throw new Error("Administrative workload QA seed is incomplete.");
    }
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) throw new Error("QA_BACKEND_ORIGIN is required for administrative workload smoke.");
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const factSeedResponse = await request.put(stateUrl, {
      data: {
        state: {
          ...seededPayload.state,
          administrativeWorkloadFacts: [
            {
              id: `admin-fact:qa-resource-1:${startDate}:daily`,
              resourceId: "qa-resource-1",
              date: startDate,
              category: "daily",
              hours: 2,
            },
          ],
        },
        viewState: seededPayload.viewState ?? null,
      },
    });
    expect(factSeedResponse.ok()).toBe(true);

    const taskCountBefore = seededPayload.state.tasksData?.length ?? 0;
    const assignmentCountBefore = seededPayload.state.assignments?.length ?? 0;
    await page.setViewportSize({ width: 1440, height: 900 });
    await openQaWorkspaceRoute(page, workspace, "gantt");
    await page.getByTestId("project-tab-dict").click();
    await page.getByRole("button", { name: "Админка", exact: true }).click();

    const catalog = page.getByTestId("administrative-workload-catalog");
    const resourceCard = page.getByTestId("administrative-workload-resource-qa-resource-1");
    await expect(catalog).toBeVisible();
    await expect(resourceCard).toBeVisible();
    await resourceCard.getByLabel("Режим административной нормы QA R.").selectOption("detailed");
    await expect(resourceCard.getByText("Daily, мин/раб. день", { exact: true })).toBeVisible();
    await expect(resourceCard.getByText("Weekly, мин/нед.", { exact: true })).toBeVisible();
    await expect(resourceCard.getByText("Прочая, ч/нед.", { exact: true })).toBeVisible();
    await resourceCard.getByLabel("Daily, минут в рабочий день QA R.").fill("60");
    await resourceCard.getByLabel("Weekly, минут в неделю QA R.").fill("120");
    await resourceCard.getByLabel("Прочая админка QA R.").fill("3");
    await resourceCard.getByRole("button", { name: "Сохранить норму", exact: true }).click();
    await expect(resourceCard.getByRole("status")).toContainText("сохранена: 10 ч/нед.");

    await expect.poll(async () => {
      const payload = await loadQaProjectState(page, workspace.projectId);
      const norm = payload.state?.administrativeWorkloadNorms?.find(item => item.resourceId === "qa-resource-1");
      return {
        taskCount: payload.state?.tasksData?.length ?? 0,
        assignmentCount: payload.state?.assignments?.length ?? 0,
        mode: norm?.mode ?? null,
        daily: norm?.dailyHoursPerWorkingDay ?? null,
        weekly: norm?.weeklyCategoryHours ?? null,
        other: norm?.otherWeeklyHours ?? null,
      };
    }, { timeout: 30_000 }).toEqual({
      taskCount: taskCountBefore,
      assignmentCount: assignmentCountBefore,
      mode: "detailed",
      daily: 1,
      weekly: 2,
      other: 3,
    });

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("project-tab-dict").click();
    await page.getByRole("button", { name: "Админка", exact: true }).click();
    const reloadedCard = page.getByTestId("administrative-workload-resource-qa-resource-1");
    await expect(reloadedCard.getByLabel("Режим административной нормы QA R.")).toHaveValue("detailed");
    await expect(reloadedCard.getByLabel("Daily, минут в рабочий день QA R.")).toHaveValue("60");
    await expect(reloadedCard.getByLabel("Weekly, минут в неделю QA R.")).toHaveValue("120");
    await expect(reloadedCard.getByText("История норм (1)")).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await reloadedCard.getByLabel("Daily, минут в рабочий день QA R.").scrollIntoViewIfNeeded();
    await expect(reloadedCard.getByText("Daily, мин/раб. день", { exact: true })).toBeVisible();
    await expect(reloadedCard.getByText("Weekly, мин/нед.", { exact: true })).toBeVisible();
    await expect(reloadedCard.getByText("Прочая, ч/нед.", { exact: true })).toBeVisible();
    await expect.poll(async () => page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }))).toEqual({ viewport: 390, content: 390 });

    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByTestId("project-tab-analytics").click();
    const analytics = page.getByTestId("administrative-workload-analytics");
    const resourceRow = page.getByTestId("administrative-analytics-resource-qa-resource-1");
    await expect(analytics).toBeVisible();
    await expect(analytics).toContainText("План");
    await expect(analytics).toContainText("Факт");
    await expect(analytics).toContainText("Отклонение");
    const disclosure = resourceRow.getByRole("button");
    await expect(disclosure).toHaveAttribute("aria-expanded", "false");
    await disclosure.click();
    await expect(disclosure).toHaveAttribute("aria-expanded", "true");
    await expect(resourceRow.getByText("Daily", { exact: true })).toBeVisible();
    await expect(resourceRow.getByText("Weekly", { exact: true })).toBeVisible();
    await expect(resourceRow.getByText("Прочая админка", { exact: true })).toBeVisible();
    await expect(resourceRow).toContainText("2 ч");

    await page.setViewportSize({ width: 390, height: 844 });
    await disclosure.scrollIntoViewIfNeeded();
    await disclosure.focus();
    await page.keyboard.press("Enter");
    await expect(disclosure).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Enter");
    await expect(disclosure).toHaveAttribute("aria-expanded", "true");
    await expect.poll(async () => page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }))).toEqual({ viewport: 390, content: 390 });
    await expect(resourceRow.getByText("Daily", { exact: true })).toBeVisible();
    expect(runtimeErrors).toEqual([]);
  });
});

test("PR smoke: Budget planned load is exact on first open and stable across tabs", async ({ page, request }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") {
      runtimeErrors.push(message.text());
    }
  });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    if (!workspace.projectId) {
      throw new Error("Невозможно подготовить Budget QA state без projectId.");
    }
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) {
      throw new Error("QA_BACKEND_ORIGIN is required for Budget planned-load smoke.");
    }
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const loadResponse = await request.get(stateUrl);
    expect(loadResponse.ok()).toBe(true);
    const initialPayload = (await loadResponse.json()) as {
      state?: Record<string, unknown>;
      viewState?: Record<string, unknown> | null;
    };
    const projectStartDate = "2026-01-05T00:00:00.000Z";
    const saveResponse = await request.put(stateUrl, {
      data: {
        state: {
          ...(initialPayload.state ?? {}),
          projectStartDate,
          groups: [
            {
              id: "qa-budget-group",
              name: "QA Budget Group",
              color: "#FFD200",
              isCollapsed: false,
              order: 0,
            },
          ],
          resources: [
            {
              id: "qa-budget-resource",
              firstName: "QA",
              lastName: "Budget Resource",
              nickname: "",
              telegramTag: "",
              roleId: null,
              color: "#FFD200",
              maxUnits: 40,
              hourlyRate: 10,
              isActive: true,
            },
          ],
          resourceLoads: [
            {
              id: "qa-budget-load",
              resourceId: "qa-budget-resource",
              effectiveDate: projectStartDate,
              maxUnits: 40,
            },
          ],
          resourceCalendars: [
            {
              resourceId: "qa-budget-resource",
              workingDays: [1, 2, 3, 4, 5],
              workingHoursPerDay: 8,
              exceptions: [],
            },
          ],
          tasksData: [
            {
              id: "qa-budget-task",
              name: "QA Budget Task",
              startDate: projectStartDate,
              duration: 2,
              dependencies: [],
              status: "in_progress",
              groupId: "qa-budget-group",
              parentId: null,
              isParent: false,
              isMilestone: false,
              isCollapsed: false,
              level: 0,
              order: 0,
              work: 8,
              progress: 25,
            },
          ],
          assignments: [
            {
              taskId: "qa-budget-task",
              resourceId: "qa-budget-resource",
              units: 100,
              actualHours: 1,
              actualDaily: { "2026-01-05": 1 },
            },
          ],
        },
        viewState: {
          ...(initialPayload.viewState ?? {}),
          activeTab: "budget",
        },
      },
    });
    expect(saveResponse.ok()).toBe(true);

    await openQaWorkspaceRoute(page, workspace, "budget");
    await expect(page.getByTestId("project-tab-budget")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("budget-planned-load-status-pending")).toBeHidden({ timeout: 30_000 });

    const hoursSummary = page.getByTestId("budget-summary-hours");
    await expect(hoursSummary).toContainText("План на дату");
    await expect(hoursSummary).toContainText("8:00");
    await expect(hoursSummary).toContainText("1:00");
    await expect(hoursSummary).toContainText("-7:00");
    const initialHoursSummary = await hoursSummary.textContent();
    expect(initialHoursSummary).not.toBeNull();

    await openGanttTab(page);
    await openTimelineTab(page);
    await switchProjectTabForQa(page, workspace, "budget");
    await expect(page.getByRole("heading", { name: "Бюджет", exact: true })).toBeVisible();
    await expect(page.getByTestId("budget-planned-load-status-pending")).toBeHidden({ timeout: 30_000 });
    await expect(page.getByTestId("budget-summary-hours")).toHaveText(initialHoursSummary ?? "");
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: payment import resolves shuffled columns and persists import history", async ({ page }) => {
  await withQaWorkspace(page, async (workspace) => {
    await switchProjectTabForQa(page, workspace, "budget");
    await expect(page.getByRole("button", { name: "Импорт выплат", exact: true })).toBeVisible();

    const csvText = [
      "Название проекта,Период,Сумма оплаты,ФИО сотрудника,Код проекта,Должность",
      `${workspace.projectName},ФОТ 04.03-17.03.2026,62.5,Наталья Лаврик,BB-13,Developer`,
    ].join("\n");

    await uploadCsvToHiddenInput(page, "payment-import-file-input", "payments.csv", csvText);

    await expect(page.getByRole("heading", { name: "Импорт выплат CSV" })).toBeVisible();
    await expect(page.getByText("Сопоставление колонок выплат CSV")).toBeVisible();
    await expect(page.getByRole("button", { name: "Подтвердить проекты" })).toBeEnabled();

    await page.getByRole("button", { name: "Подтвердить проекты" }).click();
    await expect(page.getByText("Выплаты по сотрудникам (1)")).toBeVisible();
    await expect(page.getByText("Режим повторного импорта")).toBeVisible();
    await page.getByRole("button", { name: "Применить справочники и продолжить" }).click();
    await expect(page.getByRole("heading", { name: "Импорт выплат CSV" })).toBeVisible();
    await expect(page.getByText("Шаг 2/2")).toBeVisible();
    await expect.poll(async () => {
      const payload = await loadQaProjectState(page, workspace.projectId);
      return payload.state?.importHistory?.filter(entry => entry.kind === "payment-csv").length ?? 0;
    }).toBe(0);

    const paymentApplyButton = page.getByRole("button", { name: "Применить только выплаты" });
    await expect(paymentApplyButton).toBeEnabled();
    await expect(paymentApplyButton).toBeFocused();
    await paymentApplyButton.click();
    await expect(page.getByRole("heading", { name: "Импорт выплат CSV" })).toBeHidden({ timeout: 30_000 });
    await expect(page.getByTestId("budget-import-history-payments")).toContainText("+$62.5");
    await expect.poll(async () => {
      const payload = await loadQaProjectState(page, workspace.projectId);
      return payload.state?.importHistory?.filter(entry => entry.kind === "payment-csv").length ?? 0;
    }).toBe(1);
    await page.reload();
    await expect(page.getByTestId("budget-import-history-payments")).toContainText("+$62.5");

    const rollbackButton = page.getByTestId("budget-import-history-rollback");
    await expect(rollbackButton).toBeEnabled();
    await rollbackButton.click();
    await expect(page.getByTestId("import-rollback-step-1")).toBeVisible();
    expect((await loadQaProjectState(page, workspace.projectId)).state?.importHistory).toHaveLength(1);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("import-rollback-step-1")).toBeHidden();
    await expect(rollbackButton).toBeFocused();

    await rollbackButton.click();
    const firstStep = page.getByTestId("import-rollback-step-1");
    await firstStep.getByRole("button", { name: "Продолжить" }).click();
    const secondStep = page.getByTestId("import-rollback-step-2");
    await expect(secondStep).toBeVisible();
    expect((await loadQaProjectState(page, workspace.projectId)).state?.importHistory).toHaveLength(1);
    await secondStep.getByRole("button", { name: "Отмена" }).click();
    await expect(secondStep).toBeHidden();

    await rollbackButton.click();
    await page.getByTestId("import-rollback-step-1").getByRole("button", { name: "Продолжить" }).click();
    await page.getByTestId("import-rollback-step-2")
      .getByRole("button", { name: "Удалить импорт и откатить" })
      .click();
    await expect(page.getByTestId("import-rollback-step-2")).toBeHidden({ timeout: 30_000 });
    await expect.poll(async () => {
      const state = await loadQaProjectState(page, workspace.projectId);
      return {
        history: state.state?.importHistory?.length ?? 0,
        payments: state.state?.resourcePayments?.length ?? 0,
      };
    }).toEqual({ history: 0, payments: 0 });
    await page.reload();
    await expect(page.getByTestId("budget-import-history")).toBeHidden();

    await uploadCsvToHiddenInput(page, "payment-import-file-input", "payments-fixed.csv", csvText);
    await page.getByRole("button", { name: "Подтвердить проекты" }).click();
    await page.getByRole("button", { name: "Применить только выплаты" }).click();
    await expect(page.getByRole("heading", { name: "Импорт выплат CSV" })).toBeHidden({ timeout: 30_000 });
    await expect(page.getByTestId("budget-import-history-rollback")).toBeEnabled();
  });
});

test("PR smoke: Budget import history shows mismatch, latest two and one shared collapse", async ({ page, request }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    if (!workspace.projectId) throw new Error("QA projectId is required for import history smoke.");
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) throw new Error("QA_BACKEND_ORIGIN is required for import history smoke.");
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const loaded = await request.get(stateUrl);
    expect(loaded.ok()).toBe(true);
    const payload = (await loaded.json()) as { state?: Record<string, unknown>; viewState?: unknown };
    const historyBase = {
      kind: "time-doctor",
      sourceHash: null,
      sourceFileName: null,
      previewAccruedAmount: 310,
      actualAccruedAmount: 300,
      previewPaidAmount: null,
      actualPaidAmount: null,
    };
    const saved = await request.put(stateUrl, { data: {
      state: { ...(payload.state ?? {}), importHistory: [
        { ...historyBase, id: "old", importedAt: "2026-07-27T12:00:00.000Z", previewHours: 1, actualHours: 1 },
        { ...historyBase, id: "latest", importedAt: "2026-07-29T12:00:00.000Z", previewHours: 31, actualHours: 30 },
        { ...historyBase, id: "middle", importedAt: "2026-07-28T12:00:00.000Z", previewHours: 2, actualHours: 2 },
        {
          id: "payment",
          kind: "payment-csv",
          importedAt: "2026-07-29T13:00:00.000Z",
          sourceHash: null,
          sourceFileName: null,
          previewHours: null,
          actualHours: null,
          previewAccruedAmount: null,
          actualAccruedAmount: null,
          previewPaidAmount: 100,
          actualPaidAmount: 90,
        },
      ] },
      viewState: payload.viewState ?? null,
    } });
    expect(saved.ok()).toBe(true);

    await openQaWorkspaceRoute(page, workspace, "budget");
    const panel = page.getByTestId("budget-import-history");
    await expect(panel).toBeVisible();
    await expect(page.getByTestId("budget-import-history-hours").getByTestId("budget-import-history-row")).toHaveCount(2);
    await expect(panel).toContainText("Расхождение с превью −1:00");
    await expect(panel).toContainText("ожидалось 31:00");
    await expect(page.getByTestId("budget-import-history-toggle")).toHaveCount(1);
    await page.getByTestId("budget-import-history-toggle").click();
    await expect(page.getByTestId("budget-import-history-content")).toBeHidden();
    await page.getByTestId("budget-import-history-toggle").click();
    await expect(page.getByTestId("budget-import-history-content")).toBeVisible();
    await page.reload();
    await expect(panel).toContainText("Расхождение с превью −1:00");
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: time doctor keeps column mapping visible when fallback needs review", async ({ page }) => {
  await withQaWorkspace(page, async (workspace) => {
    await switchProjectTabForQa(page, workspace, "budget");
    await expect(page.getByRole("button", { name: "Load file TD" })).toBeVisible();

    const csvText = "Разработка нового ББ,Проверка ТЗ,Наталья Лаврик,2026-03-10,1:30";
    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-no-header.csv", csvText);

    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeVisible();
    await expect(page.getByText("Сопоставление колонок Time Doctor")).toBeVisible();
    await page.getByRole("button", { name: "Раскрыть" }).click();
    await expect(
      page.getByText("Есть неоднозначные или низкоуверенные колонки. Подтвердите их явно перед продолжением."),
    ).toBeVisible();

    const confirmTasksButton = page.getByRole("button", { name: "Подтвердить задачи" });
    await expect(confirmTasksButton).toBeDisabled();
    await page.getByRole("button", { name: "Отменить" }).click();
    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeHidden();
  });
});

test("PR smoke: time doctor keeps 28 source rows truthful on desktop and 390px", async ({ page, request }) => {
  const runtimeErrors: string[] = [];
  const canonicalScheduleWarnings: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") runtimeErrors.push(message.text());
    if (message.type() === "warning" && message.text().includes("[canonical-schedule]")) {
      canonicalScheduleWarnings.push(message.text());
    }
  });

  await withQaWorkspaceViaApi(page, request, async workspace => {
    if (!workspace.projectId) throw new Error("QA projectId is required for 28-row Time Doctor smoke.");
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) throw new Error("QA_BACKEND_ORIGIN is required for 28-row Time Doctor smoke.");
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const loaded = await request.get(stateUrl);
    expect(loaded.ok()).toBe(true);
    const payload = (await loaded.json()) as { state?: Record<string, unknown>; viewState?: unknown };
    const resourceId = "qa-td-truthful-resource";
    const taskId = "qa-td-truthful-task";
    const saved = await request.put(stateUrl, {
      data: {
        state: {
          ...(payload.state ?? {}),
          projectStartDate: "2026-07-01T00:00:00.000Z",
          groups: [{ id: "qa-td-truthful-group", name: "QA", color: "#FFD200", isCollapsed: false, order: 0 }],
          resources: [{
            id: resourceId,
            firstName: "Полина",
            lastName: "Ефремова",
            nickname: "",
            telegramTag: "",
            roleId: null,
            color: "#FFD200",
            maxUnits: 40,
            hourlyRate: 10,
            isActive: true,
          }],
          resourceRates: [{
            id: "qa-td-truthful-rate",
            resourceId,
            effectiveDate: "2026-07-01T12:00:00.000Z",
            hourlyRate: 10,
          }],
          resourceLoads: [{
            id: "qa-td-truthful-load",
            resourceId,
            effectiveDate: "2026-07-01T12:00:00.000Z",
            maxUnits: 40,
          }],
          resourceCalendars: [{
            resourceId,
            workingDays: [1, 2, 3, 4, 5],
            workingHoursPerDay: 8,
            exceptions: [],
          }],
          tasksData: [{
            id: taskId,
            name: "5.1.7 QA импорт",
            startDate: "2026-07-01T00:00:00.000Z",
            duration: 28,
            dependencies: [],
            status: "in-progress",
            groupId: "qa-td-truthful-group",
            parentId: null,
            isParent: false,
            isMilestone: false,
            isCollapsed: false,
            level: 0,
            order: 0,
            taskTypeId: null,
            work: 14,
            assignedResources: [resourceId],
            constraintType: "ASAP",
            constraintDate: null,
            progress: 100,
            actualStart: null,
            actualFinish: null,
            breakDates: [],
            manualWorkingDates: [],
            segments: [{
              id: "qa-td-truthful-segment",
              startDate: "2026-07-01T00:00:00.000Z",
              duration: 28,
              status: "in-progress",
            }],
          }],
          assignments: [{
            taskId,
            resourceId,
            units: 100,
            actualHours: 2,
            actualDaily: { "2026-07-05": 2 },
          }],
        },
        viewState: payload.viewState ?? null,
      },
    });
    expect(saved.ok()).toBe(true);

    await page.setViewportSize({ width: 1353, height: 1225 });
    await openQaWorkspaceRoute(page, workspace, "budget");
    const repeatedRows = Array.from({ length: 27 }, (_, index) => {
      const day = index === 0 ? 1 : index;
      const dateKey = `2026-07-${String(day).padStart(2, "0")}`;
      return `${workspace.projectName},5.1.7 QA импорт,Полина Ефремова,${dateKey},0:30`;
    });
    const csvText = [
      "Project,Task,User,Date,Time",
      ...repeatedRows,
      `${workspace.projectName},9.9.9 Новая QA задача,Полина Ефремова,2026-07-28,1:00`,
    ].join("\n");
    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-truthful-28.csv", csvText);

    const rows = page.getByTestId("time-doctor-import-decision-row");
    await expect(rows).toHaveCount(28);
    await expect(rows.first().locator("td").first()).toHaveText("2");
    await expect(rows.last().locator("td").first()).toHaveText("29");
    const summary = page.getByTestId("time-doctor-effect-summary").first();
    const summaryHeader = summary.getByTestId("time-doctor-effect-summary-header");
    await expect(summary.getByText("Изменение проекта")).toBeVisible();
    await expect(summaryHeader.getByText("В файле", { exact: true })).toBeVisible();
    await expect(summaryHeader.getByText("Сейчас на затронутых датах")).toBeVisible();
    await expect(summaryHeader.getByText("Станет на затронутых датах")).toBeVisible();
    await expect(page.getByTestId("time-doctor-effect-hours")).toContainText("+");

    const forecast = page.getByTestId("time-doctor-progress-forecast");
    await expect(forecast.getByText("Выполнение после импорта")).toBeVisible();
    await expect(page.getByTestId("time-doctor-progress-after")).toContainText("%");
    await expect(page.getByTestId("time-doctor-progress-after")).toContainText("→");
    await expect(page.getByTestId("time-doctor-progress-after")).toContainText("100% → 93,33%");
    await expect(page.getByTestId("time-doctor-progress-delta")).toContainText("п.п.");
    const reasonsButton = forecast.getByRole("button", { name: /Причины \(1\)/ });
    await reasonsButton.click();
    await expect(forecast.getByText("Новые задачи")).toBeVisible();
    await expect(forecast.getByText(/9\.9\.9 Новая QA задача/)).toBeVisible();

    const conflictDetails = await expandTimeDoctorDecisionRow(page, "05.07.26");
    const includeConflict = conflictDetails.getByRole("checkbox", { name: /5\.1\.7 QA импорт/ });
    // The controlled checkbox is reconciled with the recalculated preview after the click.
    if (!(await includeConflict.isChecked())) await includeConflict.click();
    await expect(includeConflict).toBeChecked();
    const collisionPolicy = conflictDetails.locator('select:has(option[value="sum"])');
    await collisionPolicy.selectOption("sum");
    for (const label of ["Входящее", "Текущее", "Итог", "Дельта"]) {
      await expect(conflictDetails.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(conflictDetails).toContainText("2:30 ч");
    await expect(conflictDetails).toContainText("+0:30 ч");
    await collisionPolicy.selectOption("replace");
    await expect(conflictDetails).toContainText("-1:30 ч");
    await collisionPolicy.selectOption("sum");
    await expect(conflictDetails).toContainText("+0:30 ч");

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(rows).toHaveCount(28);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const tableDimensions = await page.getByTestId("time-doctor-import-decision-table").evaluate(element => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    expect(tableDimensions.scrollWidth).toBeGreaterThan(tableDimensions.clientWidth);
    const collapseButton = rows.filter({ hasText: "05.07.26" }).first().getByRole("button", { name: "Свернуть" });
    await collapseButton.focus();
    await expect(collapseButton).toBeFocused();
    await collapseButton.press("Enter");
    const expandButton = rows.filter({ hasText: "05.07.26" }).first().getByRole("button", { name: "Проверить" });
    await expandButton.focus();
    await expect(expandButton).toBeFocused();
    await expandButton.press("Enter");
    await expect(page.getByTestId("time-doctor-import-decision-details")).toBeVisible();
    const confirmButton = page.getByTestId("time-doctor-task-footer").getByRole("button", { name: "Подтвердить задачи" });
    await expect(confirmButton).toBeEnabled();
    await confirmButton.click();
    await applyReview(page);
    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeHidden();

    await page.reload({ waitUntil: "domcontentloaded" });
    const persisted = await loadQaProjectState(page, workspace.projectId);
    const history = persisted.state?.importHistory?.filter(entry => entry.kind === "time-doctor").at(-1);
    expect(history?.rowReceipts).toHaveLength(28);
    expect(history?.rowReceipts?.map(receipt => receipt.rowNumber)).toEqual(
      Array.from({ length: 28 }, (_, index) => index + 2)
    );
    expect(new Set(history?.rowReceipts?.map(receipt => receipt.sourceRowId)).size).toBe(28);
    expect(history?.rowReceipts?.every(receipt => receipt.status === "applied")).toBe(true);
    expect(history?.receiptSummary).toMatchObject({
      sourceRowCount: 28,
      appliedRowCount: 28,
      conflictRowCount: 0,
      sourceSeconds: 52_200,
      appliedSeconds: 52_200,
      parity: "verified",
    });
    expect(history?.previewHours).toBeCloseTo(14.5, 4);
    expect(history?.actualHours).toBeCloseTo(14.5, 4);
    expect(history?.previewAccruedAmount).toBeCloseTo(145, 2);
    expect(history?.actualAccruedAmount).toBeCloseTo(145, 2);

    const persistedExistingAssignment = persisted.state?.assignments?.find(
      assignment => assignment.taskId === taskId && assignment.resourceId === resourceId
    );
    expect(persistedExistingAssignment?.actualDaily?.["2026-07-01"]).toBe(1);
    expect(persistedExistingAssignment?.actualDaily?.["2026-07-05"]).toBe(2.5);
    expect(persistedExistingAssignment?.actualHours).toBeCloseTo(15.5, 4);
    const persistedExistingTask = persisted.state?.tasksData?.find(task => task.id === taskId);
    const persistedNewTask = persisted.state?.tasksData?.find(task => task.name === "9.9.9 Новая QA задача");
    expect(persistedExistingTask?.progress).toBe(100);
    expect(persistedNewTask?.progress).toBe(0);
  });

  expect(runtimeErrors).toEqual([]);
  expect(canonicalScheduleWarnings).toEqual([]);
});

test("PR smoke: legacy rate normalization rejects conflicts and persists equal daily rates", async ({ page, request }) => {
  const runtimeErrors: string[] = [];
  const consoleErrors: Array<{ text: string; url: string }> = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") consoleErrors.push({ text: message.text(), url: message.location().url });
  });

  await withQaWorkspaceViaApi(page, request, async workspace => {
    if (!workspace.projectId) throw new Error("QA projectId is required for legacy rate smoke.");
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) throw new Error("QA_BACKEND_ORIGIN is required for legacy rate smoke.");
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const loaded = await request.get(stateUrl);
    expect(loaded.ok()).toBe(true);
    const payload = (await loaded.json()) as { state?: Record<string, unknown>; viewState?: unknown };
    const legacyResourceId = "qa-legacy-rate-igor";
    const legacyWorkspace = {
      state: {
        ...(payload.state ?? {}),
        resources: [{
          id: legacyResourceId,
          firstName: "Игорь",
          lastName: "Иванов",
          nickname: "",
          telegramTag: "",
          roleId: null,
          color: "#FFD200",
          maxUnits: 40,
          hourlyRate: 15,
          isActive: true,
        }],
        resourceRates: [
          {
            id: "qa-legacy-rate-earlier",
            resourceId: legacyResourceId,
            effectiveDate: "2026-07-07T06:00:00.000Z",
            hourlyRate: 10,
          },
          {
            id: "qa-legacy-rate-latest",
            resourceId: legacyResourceId,
            effectiveDate: "2026-07-07T18:00:00.000Z",
            hourlyRate: 15,
          },
        ],
      },
      viewState: payload.viewState ?? null,
    };

    await openQaWorkspaceRoute(page, workspace, "budget");
    const header = page.locator("header").first();
    await header.getByRole("button", { name: "Загрузить", exact: true }).click();
    const loadDialog = page.getByTestId("load-state-dialog");
    await expect(loadDialog).toBeVisible();
    const beforeRejectedImport = await loadQaProjectState(page, workspace.projectId);
    const rejectedImportResponse = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname.endsWith("/api/workspace-import")
        && url.searchParams.get("projectId") === workspace.projectId
        && response.request().headers()["x-workspace-import-mode"] === "preflight";
    });
    await loadDialog.locator('input[type="file"]').setInputFiles({
      name: "legacy-rates.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(legacyWorkspace)),
    });
    const rejection = await rejectedImportResponse;
    expect(rejection.status()).toBe(400);
    const conflictMessage = "Нельзя однозначно выбрать ставку сотрудника Игорь Иванов за 2026-07-07. Оставьте одну запись этого дня и повторите загрузку.";
    expect(await rejection.json()).toEqual({ error: conflictMessage });
    await expect(loadDialog.getByText(conflictMessage, { exact: true })).toBeVisible();
    await expect(page.getByTestId("pending-load-dialog")).toHaveCount(0);
    const afterRejectedImport = await loadQaProjectState(page, workspace.projectId);
    expect(afterRejectedImport.state).toEqual(beforeRejectedImport.state);
    expect(requireQaRevision(afterRejectedImport).projectRevision)
      .toBe(requireQaRevision(beforeRejectedImport).projectRevision);
    await expect.poll(() => consoleErrors).toEqual([{
      text: expect.stringMatching(/^Failed to load resource:.*400/),
      url: rejection.url(),
    }]);
    consoleErrors.splice(0, 1);

    const equalRateWorkspace = { ...legacyWorkspace, state: { ...legacyWorkspace.state,
      resourceRates: legacyWorkspace.state.resourceRates.map(rate => ({ ...rate, hourlyRate: 15 })),
    } };
    await loadDialog.locator('input[type="file"]').setInputFiles({
      name: "equal-legacy-rates.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(equalRateWorkspace)),
    });

    const pendingDialog = page.getByTestId("pending-load-dialog");
    const notice = page.getByTestId("resource-rate-normalization-notice");
    await expect(pendingDialog).toBeVisible();
    await expect(notice).toContainText("Ставки приведены к одной записи на день");
    await expect(notice).toContainText(/Игорь Иванов · 07\.07\.2026 · сохранено\s*15\s*₽\/ч/);
    await pendingDialog.getByRole("button", { name: "Продолжить" }).click();
    await expect(pendingDialog).toBeHidden({ timeout: 30_000 });

    await expect.poll(async () => {
      const restored = await request.get(stateUrl);
      if (!restored.ok()) return [];
      const body = (await restored.json()) as { state?: { resourceRates?: Array<Record<string, unknown>> } };
      return (body.state?.resourceRates ?? [])
        .filter(rate => rate.resourceId === legacyResourceId)
        .map(rate => ({ hourlyRate: rate.hourlyRate, effectiveDate: rate.effectiveDate }));
    }, { timeout: 30_000 }).toEqual([{
      hourlyRate: 15,
      effectiveDate: "2026-07-07T12:00:00.000Z",
    }]);

    const saveMarker = `Legacy rates normalized ${Date.now()}`;
    await header.getByRole("button", { name: "Сохранить", exact: true }).click();
    const saveDialog = page.getByTestId("save-state-dialog");
    await expect(saveDialog).toBeVisible();
    await saveDialog.getByPlaceholder("Например: Итоги спринта").fill(saveMarker);
    await saveDialog.getByTestId("save-state-submit").click();
    await expect(saveDialog.getByRole("status")).toHaveText("Состояние проекта сохранено.", {
      timeout: 30_000,
    });
    await saveDialog.getByRole("button", { name: "Закрыть", exact: true }).click();
    await expect(saveDialog).toBeHidden();

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible({ timeout: 60_000 });
    const reloadedHeader = page.locator("header").first();
    await reloadedHeader.getByRole("button", { name: "Загрузить", exact: true }).click();
    const namedLoadDialog = page.getByTestId("load-state-dialog");
    const namedRow = namedLoadDialog.getByTestId("saved-state-row").filter({ hasText: saveMarker });
    await expect(namedRow).toHaveCount(1);
    await namedRow.getByRole("button", { name: "Загрузить", exact: true }).click();
    await expect(pendingDialog).toBeVisible({ timeout: 30_000 });
    await pendingDialog.getByRole("button", { name: "Продолжить", exact: true }).click();
    await expect(pendingDialog).toBeHidden({ timeout: 60_000 });

    await expect.poll(async () => {
      const restored = await request.get(stateUrl);
      if (!restored.ok()) return [];
      const body = (await restored.json()) as { state?: { resourceRates?: Array<Record<string, unknown>> } };
      return (body.state?.resourceRates ?? [])
        .filter(rate => rate.resourceId === legacyResourceId)
        .map(rate => ({ hourlyRate: rate.hourlyRate, effectiveDate: rate.effectiveDate }));
    }, { timeout: 30_000 }).toEqual([{
      hourlyRate: 15,
      effectiveDate: "2026-07-07T12:00:00.000Z",
    }]);
  });

  expect(runtimeErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("PR smoke: time doctor import normalizes structured unknown title and applies import", async ({ page }) => {
  await withQaWorkspace(page, async (workspace) => {
    if (!workspace.projectId) {
      throw new Error("Невозможно подготовить QA state без projectId.");
    }
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) {
      throw new Error("QA_BACKEND_ORIGIN is required for Time Doctor structured import smoke.");
    }
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const loadResponse = await page.request.get(stateUrl);
    expect(loadResponse.ok()).toBe(true);
    const initialPayload = (await loadResponse.json()) as {
      state?: Record<string, unknown>;
      viewState?: Record<string, unknown> | null;
    };
    const saveResponse = await page.request.put(stateUrl, {
      data: {
        state: {
          ...(initialPayload.state ?? {}),
          projectStartDate: "2026-05-18T00:00:00.000Z",
        },
        viewState: initialPayload.viewState ?? null,
      },
    });
    expect(saveResponse.ok()).toBe(true);

    await switchProjectTabForQa(page, workspace, "budget");
    await expect(page.getByRole("button", { name: "Load file TD" })).toBeVisible();

    const csvText = [
      "Project,Task,User,Date,Time",
      `${workspace.projectName},ст 1 К 17.6.1 Проверка ТЗ,Наталья Лаврик,2026-05-18,1:00`,
      `${workspace.projectName},ст 1 К 17.6.1 Проверка ТЗ,Наталья Лаврик,2026-05-19,1:00`,
      `${workspace.projectName},ст 1 К 17.6.1 Проверка ТЗ,Наталья Лаврик,2026-05-21,1:00`,
    ].join("\n");

    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-structured-unknown.csv", csvText);

    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeVisible();
    await expect(page.getByText("Сопоставление колонок Time Doctor")).toBeVisible();
    await expect(page.getByRole("button", { name: "Подтвердить задачи" })).toBeEnabled();
    const structuredDetails = await expandTimeDoctorDecisionRow(page, "17.6.1 Проверка ТЗ");
    await expect(
      structuredDetails.getByText(/TD:\s*ст 1 К 17\.6\.1 Проверка ТЗ\s*→\s*Импорт:\s*17\.6\.1 Проверка ТЗ/),
    ).toBeVisible();

    await page.getByRole("button", { name: "Подтвердить задачи" }).click();

    const confirmStaffButton = page.getByRole("button", { name: "Подтвердить сотрудников" });
    await expect(confirmStaffButton).toBeVisible();
    await acceptCorrections(page);
    await confirmStaffButton.click();
    await applyReview(page);

    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeHidden({ timeout: 30_000 });

    await openTasksTab(page);
    await expect(
      page.locator("[data-gantt-task-name-trigger='true']").filter({ hasText: "17.6.1 Проверка ТЗ" }).first()
    ).toBeVisible();
    await expect(
      page.locator("[data-gantt-task-name-trigger='true']").filter({ hasText: "Курс 17.6.1 Проверка ТЗ" })
    ).toHaveCount(0);

    let importedTask: QaStateTask | undefined;
    await expect
      .poll(async () => {
        const payload = await loadQaProjectState(page, workspace.projectId);
        importedTask = payload.state?.tasksData?.find(task => task.name === "17.6.1 Проверка ТЗ");
        return importedTask?.segments?.length ?? 0;
      }, { timeout: 30_000 })
      .toBe(3);

    expect(importedTask?.duration).toBe(3);
    expect(importedTask?.breakDates).toEqual(["2026-05-20"]);
    expect(importedTask?.segments?.map(segment => formatPersistedDateKey(segment.startDate))).toEqual([
      "2026-05-18",
      "2026-05-19",
      "2026-05-21",
    ]);
    const payload = await loadQaProjectState(page, workspace.projectId);
    const actualDaily = (payload.state?.assignments ?? [])
      .filter(assignment => assignment.taskId === importedTask?.id)
      .reduce<Record<string, number>>((daily, assignment) => {
        Object.entries(assignment.actualDaily ?? {}).forEach(([dateKey, hours]) => {
          daily[dateKey] = (daily[dateKey] ?? 0) + hours;
        });
        return daily;
      }, {});
    expect(actualDaily).toEqual({
      "2026-05-18": 1,
      "2026-05-19": 1,
      "2026-05-21": 1,
    });

    await openGanttTab(page);
    const ganttBars = page.locator(`[data-task-row-id='${importedTask?.id}'] [data-gantt-bar='true']`);
    await expect(ganttBars).toHaveCount(3);

    await openTimelineTab(page);
    const timelineGroupRow = page
      .locator("[data-timeline-helicopter-row-kind='group']")
      .filter({ hasText: "Курс 17" })
      .first();
    await expect(timelineGroupRow).toContainText("18.05–21.05");

    await switchProjectTabForQa(page, workspace, "budget");
    const rollbackButton = page.getByTestId("budget-import-history-rollback");
    await expect(rollbackButton).toBeEnabled();
    await rollbackButton.click();
    await page.getByTestId("import-rollback-step-1").getByRole("button", { name: "Продолжить" }).click();
    await page.getByTestId("import-rollback-step-2")
      .getByRole("button", { name: "Удалить импорт и откатить" })
      .click();
    await expect(page.getByTestId("budget-import-history")).toBeHidden({ timeout: 30_000 });
    await expect.poll(async () => {
      const state = await loadQaProjectState(page, workspace.projectId);
      return state.state?.tasksData?.some(task => task.id === importedTask?.id) ?? false;
    }).toBe(false);
    await openTasksTab(page);
    await expect(
      page.locator("[data-gantt-task-name-trigger='true']").filter({ hasText: "17.6.1 Проверка ТЗ" })
    ).toHaveCount(0);
  });
});

test("PR smoke: time doctor moves date-only matches and keeps named blockers visible in the footer", async ({ page, request }) => {
  const runtimeErrors: string[] = [];
  await page.setViewportSize({ width: 1353, height: 1225 });
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    if (!workspace.projectId) throw new Error("QA projectId is required for Time Doctor exact-match smoke.");
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) throw new Error("QA_BACKEND_ORIGIN is required for Time Doctor exact-match smoke.");
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const loaded = await request.get(stateUrl);
    expect(loaded.ok()).toBe(true);
    const payload = (await loaded.json()) as { state?: Record<string, unknown>; viewState?: unknown };
    const resourceId = "qa-td-exact-resource";
    const taskDate = "2026-07-27T00:00:00.000Z";
    const taskNumbers = ["1.1.6", "4.1.6", "5.1.6"];
    const groups = taskNumbers.map((taskNumber, order) => ({
      id: `qa-td-group-${taskNumber}`,
      name: `Курс ${taskNumber.slice(0, 3)}`,
      color: "#FFD200",
      isCollapsed: false,
      order,
    }));
    const tasksData = taskNumbers.map((taskNumber, order) => ({
      id: `qa-td-task-${taskNumber}`,
      name: taskNumber === "4.1.6" ? `Курс ${taskNumber} ТЗ слайды` : `${taskNumber} ТЗ слайды`,
      startDate: taskDate,
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: `qa-td-group-${taskNumber}`,
      parentId: null,
      isParent: false,
      isMilestone: false,
      isCollapsed: false,
      level: 0,
      order,
      taskTypeId: null,
      work: 2,
      assignedResources: [resourceId],
      constraintType: "ASAP",
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
      manualWorkingDates: [],
      segments: [{ id: `qa-td-segment-${taskNumber}`, startDate: taskDate, duration: 1, status: "todo" }],
    }));
    const saved = await request.put(stateUrl, {
      data: {
        state: {
          ...(payload.state ?? {}),
          projectStartDate: taskDate,
          groups,
          resources: [{
            id: resourceId,
            firstName: "Полина",
            lastName: "Ефремова",
            nickname: "",
            telegramTag: "",
            roleId: null,
            color: "#FFD200",
            maxUnits: 40,
            hourlyRate: 10,
            isActive: true,
          }],
          resourceLoads: [{ id: "qa-td-load", resourceId, effectiveDate: taskDate, maxUnits: 40 }],
          resourceCalendars: [{
            resourceId,
            workingDays: [1, 2, 3, 4, 5],
            workingHoursPerDay: 8,
            exceptions: [],
          }],
          tasksData,
          assignments: taskNumbers.map(taskNumber => ({
            taskId: `qa-td-task-${taskNumber}`,
            resourceId,
            units: 100,
            actualHours: 0,
            actualDaily: {},
          })),
        },
        viewState: payload.viewState ?? null,
      },
    });
    expect(saved.ok()).toBe(true);

    await openQaWorkspaceRoute(page, workspace, "budget");
    const csvText = [
      "Project,Task,User,Date,Time",
      `${workspace.projectName},4.1.6 ТЗ на слайды,Полина Ефремова,2026-07-28,1:00`,
      `${workspace.projectName},9.9.9 Новая проверка,Полина Ефремова,2026-07-28,0:30`,
    ].join("\n");
    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-exact-number.csv", csvText);

    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeVisible();
    await expect(page.getByText("Сопоставление колонок Time Doctor")).toBeVisible();
    await expect(page.getByText(/Название не совпадает/)).toHaveCount(0);
    await expect(page.getByText(/Дата не совпадает/)).toHaveCount(0);
    const dateOnlyRow = page.getByTestId("time-doctor-import-decision-row").filter({ hasText: "4.1.6" }).first();
    await expect(dateOnlyRow).toContainText("Новая дата");
    const exactDetails = await expandTimeDoctorDecisionRow(page, "4.1.6");
    await expect(exactDetails.getByText("Совпало всё, кроме даты")).toBeVisible();

    const exactTitle = exactDetails.locator('[data-testid^="time-doctor-exact-card-title-"]').first();
    const exactNames = exactDetails.locator('[data-testid^="time-doctor-exact-card-names-"]').first();
    const exactCard = exactNames.locator("xpath=ancestor::div[@data-time-doctor-review-blocking][1]");
    await expect(exactTitle).toBeVisible();
    await expect(exactNames).toContainText("TD:");
    await expect(exactNames).toContainText("→ Импорт:");
    await expect(exactTitle).toHaveAttribute("title", /.+/);
    await expect(exactNames).toHaveAttribute("title", /.+ → .+/);
    expect(await exactTitle.evaluate(element => getComputedStyle(element).whiteSpace)).toBe("nowrap");
    expect(await exactNames.evaluate(element => getComputedStyle(element).whiteSpace)).toBe("nowrap");
    expect((await exactTitle.boundingBox())?.height ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(18);
    expect((await exactNames.boundingBox())?.height ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(18);
    expect((await exactCard.boundingBox())?.height ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(64);

    const unresolvedDetails = await expandTimeDoctorDecisionRow(page, "9.9.9 Новая проверка");
    const unresolvedCard = unresolvedDetails.locator('[data-time-doctor-review-blocking]').first();
    const unresolvedPicker = unresolvedCard.getByRole("combobox", { name: "Склеить с задачей" });
    await unresolvedPicker.click();
    await unresolvedCard.getByRole("option", { name: "Выберите действие", exact: true }).click();
    const blockingCard = page.locator('[data-time-doctor-review-blocking="true"]').first();
    const blockingBanner = page.getByTestId("time-doctor-review-blocking-banner");
    const summaryHeader = page.getByTestId("time-doctor-effect-summary-header");
    const confirmButton = page.getByRole("button", { name: "Подтвердить задачи" });
    await expect(blockingCard).toContainText("9.9.9 Новая проверка — Полина Ефремова");
    await expect(blockingBanner).toBeVisible();
    await expect(blockingBanner).toContainText("9.9.9 Новая проверка — Полина Ефремова");
    await expect(summaryHeader).toContainText("В работу:");
    await expect(summaryHeader).toContainText("Пропущено:");
    await expect(confirmButton).toBeDisabled();
    const footer = blockingBanner.locator("xpath=ancestor::div[contains(@class, 'justify-between')][1]");
    const cancelButton = footer.getByRole("button", { name: "Отменить" });
    await expect(cancelButton).toBeVisible();
    await expect(footer.getByRole("button", { name: "Подтвердить задачи" })).toBeVisible();
    await expect(summaryHeader).toBeVisible();
    expect(await summaryHeader.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect((await summaryHeader.boundingBox())?.height ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(48);
    const blockerBox = await blockingBanner.boundingBox();
    const cancelBox = await cancelButton.boundingBox();
    expect(blockerBox).not.toBeNull();
    expect(cancelBox).not.toBeNull();
    expect((blockerBox?.x ?? 0) + (blockerBox?.width ?? 0)).toBeLessThanOrEqual(cancelBox?.x ?? 0);

    await blockingCard.getByRole("combobox").first().click();
    await blockingCard.getByRole("option", { name: "Создать новую задачу", exact: true }).click();
    await expect(blockingBanner).toBeHidden();
    await page.getByRole("button",{name:/^Внимание ·/}).click();
    await page.getByRole("article").filter({hasText:"Курс 4.1.6 ТЗ слайды"}).getByLabel(/Перестроить план/).check();
    await page.getByRole("button",{name:/^Внимание ·/}).click();
    await expect(confirmButton).toBeEnabled();
    await confirmButton.click();
    await applyReview(page);
    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeHidden({ timeout: 30_000 });
    await page.reload({ waitUntil: "domcontentloaded" });

    const persisted = await loadQaProjectState(page, workspace.projectId);
    const actualDailyByTask = Object.fromEntries(
      (persisted.state?.assignments ?? [])
        .filter(assignment => assignment.taskId.startsWith("qa-td-task-"))
        .map(assignment => [assignment.taskId, assignment.actualDaily ?? {}])
    );
    expect(actualDailyByTask).toEqual({
      "qa-td-task-1.1.6": {},
      "qa-td-task-4.1.6": { "2026-07-28": 1 },
      "qa-td-task-5.1.6": {},
    });
    const persistedDateOnlyTask = persisted.state?.tasksData?.find(task => task.id === "qa-td-task-4.1.6");
    expect(persistedDateOnlyTask?.name).toBe("Курс 4.1.6 ТЗ слайды");
    expect(persistedDateOnlyTask?.groupId).toBe("qa-td-group-4.1.6");
    expect(formatPersistedDateKey(persistedDateOnlyTask?.startDate)).toBe("2026-07-28");
    expect(persistedDateOnlyTask?.segments?.map(segment => formatPersistedDateKey(segment.startDate))).toEqual([
      "2026-07-28",
    ]);
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: time doctor target candidates show passports and fail-close stale targets", async ({ page, request }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });
  await page.setViewportSize({ width: 1353, height: 1000 });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    if (!workspace.projectId) throw new Error("QA projectId is required for Time Doctor target candidate smoke.");
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) throw new Error("QA_BACKEND_ORIGIN is required for Time Doctor target candidate smoke.");
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const loaded = await request.get(stateUrl);
    expect(loaded.ok()).toBe(true);
    const payload = (await loaded.json()) as { state?: Record<string, unknown>; viewState?: unknown };
    const groupId = "qa-td-passport-group";
    const sourceResourceId = "qa-td-passport-source";
    const otherResourceId = "qa-td-passport-other";
    const targetTaskId = "qa-td-passport-target-a";
    const makeTask = ({
      id,
      name,
      startDate,
      status,
      parentId,
      isParent,
      level,
      order,
      assignedResources = [],
    }: {
      id: string;
      name: string;
      startDate: string;
      status: "todo" | "in-progress" | "done";
      parentId: string | null;
      isParent: boolean;
      level: number;
      order: number;
      assignedResources?: string[];
    }) => ({
      id,
      name,
      startDate,
      duration: 1,
      dependencies: [],
      status,
      groupId,
      parentId,
      isParent,
      isMilestone: false,
      isCollapsed: false,
      level,
      order,
      taskTypeId: null,
      work: 1,
      assignedResources,
      constraintType: "ASAP",
      constraintDate: null,
      progress: status === "done" ? 100 : status === "in-progress" ? 50 : 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
      manualWorkingDates: [],
      segments: [{ id: `${id}-segment`, startDate, duration: 1, status }],
    });
    const tasksData = [
      makeTask({
        id: "qa-td-passport-epic-a",
        name: "Epic A",
        startDate: "2026-08-18T00:00:00.000Z",
        status: "todo",
        parentId: null,
        isParent: true,
        level: 0,
        order: 0,
      }),
      makeTask({
        id: targetTaskId,
        name: "админ",
        startDate: "2026-08-18T00:00:00.000Z",
        status: "todo",
        parentId: "qa-td-passport-epic-a",
        isParent: false,
        level: 1,
        order: 1,
        assignedResources: [sourceResourceId],
      }),
      makeTask({
        id: "qa-td-passport-epic-b",
        name: "Epic B",
        startDate: "2026-08-24T00:00:00.000Z",
        status: "in-progress",
        parentId: null,
        isParent: true,
        level: 0,
        order: 2,
      }),
      makeTask({
        id: "qa-td-passport-target-b",
        name: "админ",
        startDate: "2026-08-24T00:00:00.000Z",
        status: "done",
        parentId: "qa-td-passport-epic-b",
        isParent: false,
        level: 1,
        order: 3,
        assignedResources: [sourceResourceId, otherResourceId],
      }),
      makeTask({
        id: "qa-td-passport-epic-c",
        name: "Epic C",
        startDate: "2026-08-20T00:00:00.000Z",
        status: "todo",
        parentId: null,
        isParent: true,
        level: 0,
        order: 4,
      }),
      makeTask({
        id: "qa-td-passport-target-c",
        name: "админ",
        startDate: "2026-08-20T00:00:00.000Z",
        status: "in-progress",
        parentId: "qa-td-passport-epic-c",
        isParent: false,
        level: 1,
        order: 5,
        assignedResources: [otherResourceId],
      }),
    ];
    const resources = [
      {
        id: sourceResourceId,
        firstName: "Полина",
        lastName: "Ефремова",
        nickname: "",
        telegramTag: "",
        roleId: null,
        color: "#FFD200",
        maxUnits: 40,
        hourlyRate: 10,
        isActive: true,
      },
      {
        id: otherResourceId,
        firstName: "Ирина",
        lastName: "Иванова",
        nickname: "",
        telegramTag: "",
        roleId: null,
        color: "#2563EB",
        maxUnits: 40,
        hourlyRate: 12,
        isActive: true,
      },
    ];
    const assignments = [
      { taskId: targetTaskId, resourceId: sourceResourceId, units: 100, actualHours: 0, actualDaily: {} },
      {
        taskId: "qa-td-passport-target-b",
        resourceId: sourceResourceId,
        units: 50,
        actualHours: 0,
        actualDaily: {},
      },
      {
        taskId: "qa-td-passport-target-b",
        resourceId: otherResourceId,
        units: 50,
        actualHours: 0,
        actualDaily: {},
      },
      {
        taskId: "qa-td-passport-target-c",
        resourceId: otherResourceId,
        units: 100,
        actualHours: 0,
        actualDaily: {},
      },
    ];
    const saved = await request.put(stateUrl, {
      data: {
        state: {
          ...(payload.state ?? {}),
          projectStartDate: "2026-08-18T00:00:00.000Z",
          groups: [{ id: groupId, name: "Админка", color: "#FFD200", isCollapsed: false, order: 0 }],
          resources,
          resourceLoads: resources.map(resource => ({
            id: `qa-td-passport-load-${resource.id}`,
            resourceId: resource.id,
            effectiveDate: "2026-08-18T00:00:00.000Z",
            maxUnits: 40,
          })),
          resourceCalendars: resources.map(resource => ({
            resourceId: resource.id,
            workingDays: [1, 2, 3, 4, 5],
            workingHoursPerDay: 8,
            exceptions: [],
          })),
          taskTypes: [{ id: "qa-td-passport-type", name: "админ", preferredRoleIds: [] }],
          tasksData,
          assignments,
        },
        viewState: payload.viewState ?? null,
      },
    });
    expect(saved.ok()).toBe(true);

    await openQaWorkspaceRoute(page, workspace, "budget");
    const csvText = [
      "Project,Task,User,Date,Time",
      `${workspace.projectName},админ,Полина Ефремова,2026-08-21,1:00`,
      `${workspace.projectName},Новая работа,Полина Ефремова,2026-08-21,0:30`,
      `${workspace.projectName},Задача нового сотрудника,Новый Сотрудник,2026-08-21,0:15`,
    ].join("\n");
    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-target-passports.csv", csvText);

    const importHeading = page.getByRole("heading", { name: "Импорт Time Doctor" });
    await expect(importHeading).toBeVisible();
    const targetDetails = await expandTimeDoctorDecisionRow(page, "админ");
    const targetCard = targetDetails.locator("[data-time-doctor-card-layout='dense-a']").first();
    await expandTimeDoctorDecisionRow(page, "Новая работа");
    const picker = targetCard.getByRole("combobox", { name: "Склеить с задачей" });
    await expect(picker).toBeVisible();
    await picker.focus();
    await picker.press("Enter");
    const listbox = targetCard.getByRole("listbox", { name: "Кандидаты для склейки" });
    await expect(listbox).toBeVisible();
    await expect(listbox.getByText("В текущем контексте", { exact: true })).toBeVisible();
    await expect(listbox.getByText("Другие задачи проекта", { exact: true })).toBeVisible();
    await expect(listbox.getByText("Из каталога", { exact: true })).toBeVisible();
    await expect(listbox.getByRole("option").filter({ hasText: "Админка → Epic A" })).toContainText(
      "Полина Ефремова"
    );
    await expect(listbox.getByRole("option").filter({ hasText: "Админка → Epic B" })).toContainText(
      "Завершена"
    );
    await expect(listbox.getByRole("option").filter({ hasText: "Админка → Epic C" })).toContainText(
      "Ирина Иванова"
    );
    await expect(listbox.getByRole("option").filter({ hasText: "админ" }).last()).toContainText("Ручной поиск");
    await picker.press("Escape");
    await expect(listbox).toBeHidden();
    await expect(picker).toBeFocused();

    for (let clearAttempt = 0; clearAttempt < 3; clearAttempt += 1) {
      await picker.press("Enter");
      await picker.press("Home");
      await picker.press("Enter");
      await expect(picker).toHaveText(/Выберите действие/);
    }
    await picker.press("Enter");
    const epicAOptionLabels = await listbox.getByRole("option").allTextContents();
    const epicAOptionIndex = epicAOptionLabels.findIndex(label => label.includes("Админка → Epic A"));
    expect(epicAOptionIndex).toBeGreaterThan(0);
    await picker.press("Home");
    for (let optionIndex = 0; optionIndex < epicAOptionIndex; optionIndex += 1) {
      await picker.press("ArrowDown");
    }
    await picker.press("Enter");
    await expect(picker).toBeFocused();
    const selectedSummary = targetCard.locator('[data-testid^="time-doctor-selected-target-"]');
    await expect(selectedSummary).toContainText("Выбрано: админ");
    await expect(selectedSummary).toContainText("Админка → Epic A");
    await expect(selectedSummary).toContainText("Полина Ефремова · 18.08.2026 · К выполнению");
    await expect(selectedSummary).toContainText("Точное название");
    const taskSearch = targetCard.getByLabel("Поиск или название задачи");
    await taskSearch.fill("Epic");
    await expect(selectedSummary).toContainText("Выбрано: админ");
    await expect(picker).toHaveText(/админ/);
    await taskSearch.fill("админ");
    await expect(selectedSummary).toContainText("Выбрано: админ");

    await picker.press("Enter");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(listbox).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    expect(await listbox.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await picker.press("Tab");
    await expect(listbox).toBeHidden();
    await page.setViewportSize({ width: 1353, height: 1000 });

    await page.getByRole("button", { name: "Подтвердить задачи" }).click();
    await expect(page.getByText(/Сверка сотрудников \(1\)/)).toBeVisible();

    await page.getByRole("button", { name: "Гант", exact: true }).evaluate(element =>
      (element as HTMLButtonElement).click()
    );
    const targetRow = page.locator(`[data-task-row-id='${targetTaskId}']`);
    const taskNameTrigger = targetRow.locator('[data-gantt-task-name-trigger="true"]');
    await expect(taskNameTrigger).toBeVisible();
    await taskNameTrigger.evaluate(element => (element as HTMLButtonElement).click());
    const taskNameEditor = targetRow.locator('[data-gantt-task-name-editor="true"]');
    await expect(taskNameEditor).toBeVisible();
    await taskNameEditor.fill("админ изменен", { force: true });
    await taskNameEditor.evaluate(element => (element as HTMLInputElement).blur());

    const staffRecovery = page.getByTestId("time-doctor-target-drift-recovery");
    await expect(staffRecovery).toContainText("Задача была изменена или удалена");
    await expect(staffRecovery.getByRole("button", { name: "Обновить кандидатов" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Подтвердить сотрудников" })).toBeDisabled();
    await page.getByRole("button", { name: "Назад" }).click();

    const staleTargetDetails = await expandTimeDoctorDecisionRow(page, "админ");
    const staleTargetCard = staleTargetDetails.locator("[data-time-doctor-card-layout='dense-a']").first();
    const driftAlert = staleTargetCard.locator('[data-testid^="time-doctor-target-drift-"]');
    await expect(driftAlert).toContainText("Задача была изменена или удалена");
    const confirmButton = page.getByRole("button", { name: "Подтвердить задачи" });
    await expect(confirmButton).toBeDisabled();
    await expect(page.getByTestId("time-doctor-target-drift-blocking-banner")).toBeVisible();
    await driftAlert.getByRole("button", { name: "Обновить кандидатов" }).click();

    await expect(driftAlert).toBeHidden();
    await expect(picker).toHaveText("Выберите действие");
    await expect(selectedSummary).toBeHidden();
    await expect(staleTargetCard.getByLabel("Поиск или название задачи")).toHaveValue("админ");
    const refreshedOtherDetails = await expandTimeDoctorDecisionRow(page, "Новая работа");
    const refreshedOtherCard = refreshedOtherDetails.locator("[data-time-doctor-card-layout='dense-a']").first();
    await expect(refreshedOtherCard.getByLabel("Поиск или название задачи")).toHaveValue("Новая работа");
    await expect(refreshedOtherCard.getByRole("combobox", { name: "Склеить с задачей" })).toHaveText(
      "Создать новую задачу"
    );
    await expect(page.getByTestId("time-doctor-import-file-name")).toHaveText("Файл: td-target-passports.csv");
    await expect(confirmButton).toBeDisabled();
    await page.getByRole("button", { name: "Отменить" }).click();
    await expect(importHeading).toBeHidden();
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: manual Time Doctor target replaces the current assignee and preserves facts", async ({ page, request }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });
  await page.setViewportSize({ width: 1353, height: 1000 });

  await withQaWorkspaceViaApi(page, request, async (workspace) => {
    if (!workspace.projectId) throw new Error("QA projectId is required for Time Doctor assignee replacement smoke.");
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) throw new Error("QA_BACKEND_ORIGIN is required for Time Doctor assignee replacement smoke.");
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const loaded = await request.get(stateUrl);
    expect(loaded.ok()).toBe(true);
    const payload = (await loaded.json()) as { state?: Record<string, unknown>; viewState?: unknown };
    const groupId = "qa-td-assignee-group";
    const targetTaskId = "qa-td-assignee-target";
    const decoyTaskId = "qa-td-assignee-decoy";
    const asyaId = "qa-td-assignee-asya";
    const elinaId = "qa-td-assignee-elina";
    const emptyId = "qa-td-assignee-empty";
    const vladId = "qa-td-assignee-vlad";
    const polinaId = "qa-td-assignee-polina";
    const historicalProvenance = {
      "2026-08-20": [{
        source: "time-doctor",
        sourceFileName: "historical.csv",
        sourceHash: "historical-hash",
        batchId: "time-doctor:historical-hash",
        sourceRowId: "historical-elina-row",
        importedAt: "2026-08-20T12:00:00.000Z",
        operation: "append",
        seconds: 7200,
      }],
    };
    const resources = [
      { id: asyaId, firstName: "Анастасия", lastName: "Борсук", nickname: "", telegramTag: "", roleId: null, color: "#FFD200", maxUnits: 40, hourlyRate: 10, isActive: true },
      { id: elinaId, firstName: "Элина", lastName: "Самадинова", nickname: "", telegramTag: "", roleId: null, color: "#2563EB", maxUnits: 40, hourlyRate: 12, isActive: true },
      { id: emptyId, firstName: "Пустое", lastName: "Назначение", nickname: "", telegramTag: "", roleId: null, color: "#16A34A", maxUnits: 40, hourlyRate: 8, isActive: true },
      { id: vladId, firstName: "Влад", lastName: "Тестовый", nickname: "", telegramTag: "", roleId: null, color: "#7C3AED", maxUnits: 40, hourlyRate: 9, isActive: true },
      { id: polinaId, firstName: "Полина", lastName: "Тестовая", nickname: "", telegramTag: "", roleId: null, color: "#DB2777", maxUnits: 40, hourlyRate: 11, isActive: true },
    ];
    const makeTask = ({
      id,
      name,
      parentId,
      isParent,
      order,
      assignedResources = [],
    }: {
      id: string;
      name: string;
      parentId: string | null;
      isParent: boolean;
      order: number;
      assignedResources?: string[];
    }) => ({
      id,
      name,
      startDate: "2026-08-21T00:00:00.000Z",
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId,
      parentId,
      isParent,
      isMilestone: false,
      isCollapsed: false,
      level: isParent ? 0 : 1,
      order,
      taskTypeId: null,
      work: 4,
      assignedResources,
      constraintType: "ASAP",
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
      manualWorkingDates: [],
      segments: isParent ? [] : [{ id: `${id}-segment`, startDate: "2026-08-21T00:00:00.000Z", duration: 1, status: "todo" }],
    });
    const tasksData = [
      makeTask({ id: "qa-td-assignee-epic", name: "7.3.1", parentId: null, isParent: true, order: 0 }),
      makeTask({
        id: targetTaskId,
        name: "7.3.1 Актуализация слайдов",
        parentId: "qa-td-assignee-epic",
        isParent: false,
        order: 1,
        assignedResources: [elinaId, emptyId],
      }),
      makeTask({ id: "qa-td-assignee-other-epic", name: "Другой курс", parentId: null, isParent: true, order: 2 }),
      makeTask({
        id: decoyTaskId,
        name: "7.3.1 Актуализация слайдов",
        parentId: "qa-td-assignee-other-epic",
        isParent: false,
        order: 3,
        assignedResources: [emptyId],
      }),
    ];
    const assignments = [
      { taskId: targetTaskId, resourceId: elinaId, units: 100, actualHours: 2, actualDaily: { "2026-08-20": 2 }, actualProvenance: historicalProvenance },
      { taskId: targetTaskId, resourceId: emptyId, units: 100, actualHours: 0, actualDaily: {} },
      { taskId: decoyTaskId, resourceId: emptyId, units: 100, actualHours: 0, actualDaily: {} },
    ];
    const saved = await request.put(stateUrl, {
      data: {
        state: {
          ...(payload.state ?? {}),
          projectStartDate: "2026-08-18T00:00:00.000Z",
          groups: [{ id: groupId, name: "Слайды", color: "#FFD200", isCollapsed: false, order: 0 }],
          resources,
          resourceLoads: resources.map(resource => ({ id: `qa-load-${resource.id}`, resourceId: resource.id, effectiveDate: "2026-08-18T00:00:00.000Z", maxUnits: 40 })),
          resourceCalendars: resources.map(resource => ({ resourceId: resource.id, workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: 8, exceptions: [] })),
          taskTypes: [],
          tasksData,
          assignments,
        },
        viewState: payload.viewState ?? null,
      },
    });
    expect(saved.ok()).toBe(true);

    await openQaWorkspaceRoute(page, workspace, "budget");
    const csvText = [
      "Project,Task,User,Date,Time",
      `${workspace.projectName},7.3.1 Актуализация слайдов,Анастасия Борсук,2026-08-21,1:56`,
    ].join("\n");
    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-assignee-replacement.csv", csvText);

    const importHeading = page.getByRole("heading", { name: "Импорт Time Doctor" });
    await expect(importHeading).toBeVisible();
    const details = await expandTimeDoctorDecisionRow(page, "7.3.1 Актуализация слайдов");
    const card = details.locator("[data-time-doctor-card-layout='dense-a']").first();
    const picker = card.getByRole("combobox", { name: "Склеить с задачей" });
    await expect(picker).toHaveText("Выберите действие");
    await picker.click();
    const targetOption = card
      .getByRole("listbox", { name: "Кандидаты для склейки" })
      .getByRole("option")
      .filter({ hasText: "Слайды → 7.3.1" })
      .first();
    await expect(targetOption).toContainText("Элина Самадинова");
    await targetOption.click();
    await expect(card.locator('[data-testid^="time-doctor-target-drift-"]')).toHaveCount(0);
    await expect(card.locator('[data-testid^="time-doctor-selected-target-"]')).toContainText(
      "Элина Самадинова"
    );
    const confirmButton = page.getByRole("button", { name: "Подтвердить задачи" });
    await expect(confirmButton).toBeEnabled();

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await expect(confirmButton).toBeVisible();
    await page.setViewportSize({ width: 1353, height: 1000 });
    await confirmButton.click();
    await applyReview(page);
    await expect(importHeading).toBeHidden({ timeout: 30_000 });

    const assertPersistedReplacement = async () => {
      const persisted = await loadQaProjectState(page, workspace.projectId);
      const target = persisted.state?.tasksData?.find(task => task.id === targetTaskId);
      const targetAssignments = (persisted.state?.assignments ?? []).filter(
        assignment => assignment.taskId === targetTaskId
      );
      const history = persisted.state?.importHistory?.filter(entry => entry.kind === "time-doctor").at(-1);
      const historical = targetAssignments.find(assignment => assignment.resourceId === elinaId);
      const current = targetAssignments.find(assignment => assignment.resourceId === asyaId);
      return {
        assignedResources: (target as QaStateTask & { assignedResources?: string[] } | undefined)?.assignedResources ?? [],
        resourceIds: targetAssignments.map(assignment => assignment.resourceId).sort(),
        historicalHours: historical?.actualHours ?? null,
        historicalUnits: historical?.units ?? null,
        historicalDaily: historical?.actualDaily ?? null,
        historicalSourceRowId: historical?.actualProvenance?.["2026-08-20"]?.[0]?.sourceRowId ?? null,
        currentUnits: current?.units ?? null,
        currentHours: current?.actualHours ?? null,
        currentSeconds: Math.round((current?.actualDaily?.["2026-08-21"] ?? 0) * 3600),
        historyPreviewHours: history?.previewHours ?? null,
        historyActualHours: history?.actualHours ?? null,
        historyPreviewAccruedAmount: history?.previewAccruedAmount ?? null,
        historyActualAccruedAmount: history?.actualAccruedAmount ?? null,
        historyReceiptSummary: history?.receiptSummary ?? null,
      };
    };
    await expect.poll(assertPersistedReplacement).toEqual({
      assignedResources: [asyaId],
      resourceIds: [asyaId, elinaId],
      historicalHours: 2,
      historicalUnits: 0,
      historicalDaily: { "2026-08-20": 2 },
      historicalSourceRowId: "historical-elina-row",
      currentUnits: 100,
      currentHours: 1.93333333,
      currentSeconds: 6960,
      historyPreviewHours: 1.9333,
      historyActualHours: 1.9333,
      historyPreviewAccruedAmount: 19.33,
      historyActualAccruedAmount: 19.33,
      historyReceiptSummary: {
        sourceRowCount: 1,
        appliedRowCount: 1,
        duplicateRowCount: 0,
        excludedRowCount: 0,
        blockedRowCount: 0,
        conflictRowCount: 0,
        sourceSeconds: 6960,
        appliedSeconds: 6960,
        parity: "verified",
      },
    });

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect.poll(assertPersistedReplacement).toEqual({
      assignedResources: [asyaId],
      resourceIds: [asyaId, elinaId],
      historicalHours: 2,
      historicalUnits: 0,
      historicalDaily: { "2026-08-20": 2 },
      historicalSourceRowId: "historical-elina-row",
      currentUnits: 100,
      currentHours: 1.93333333,
      currentSeconds: 6960,
      historyPreviewHours: 1.9333,
      historyActualHours: 1.9333,
      historyPreviewAccruedAmount: 19.33,
      historyActualAccruedAmount: 19.33,
      historyReceiptSummary: {
        sourceRowCount: 1,
        appliedRowCount: 1,
        duplicateRowCount: 0,
        excludedRowCount: 0,
        blockedRowCount: 0,
        conflictRowCount: 0,
        sourceSeconds: 6960,
        appliedSeconds: 6960,
        parity: "verified",
      },
    });
    await openGanttTab(page);
    const targetRow = page.locator(`[data-task-row-id='${targetTaskId}']`);
    await expect(targetRow).toContainText("Анастасия Борсук");
    await expect(targetRow).not.toContainText("Элина Самадинова");
    await expect(targetRow).not.toContainText("+1");

    await openTaskDrawerForTaskId(page, "qa-td-assignee-epic");
    const epicDrawer = page.getByTestId("task-drawer");
    await expect(epicDrawer).toContainText("Анастасия Борсук");
    await expect(epicDrawer).not.toContainText("Элина Самадинова");
    await closeTaskDrawer(page);
    await openQaWorkspaceRoute(page, workspace, "budget");

    const ambiguousCsvText = [
      "Project,Task,User,Date,Time",
      `${workspace.projectName},7.3.1 Актуализация слайдов,Влад Тестовый,2026-08-22,0:30`,
      `${workspace.projectName},7.3.1 Актуализация слайдов,Полина Тестовая,2026-08-22,0:30`,
    ].join("\n");
    await uploadCsvToHiddenInput(
      page,
      "time-doctor-import-file-input",
      "td-assignee-ambiguity.csv",
      ambiguousCsvText
    );
    await expect(importHeading).toBeVisible();
    for (const resourceName of ["Влад Тестовый", "Полина Тестовая"]) {
      const ambiguousDetails = await expandTimeDoctorDecisionRow(page, resourceName);
      const ambiguousCard = ambiguousDetails.locator("[data-time-doctor-card-layout='dense-a']").first();
      const ambiguousPicker = ambiguousCard.getByRole("combobox", { name: "Склеить с задачей" });
      await ambiguousPicker.click();
      const ambiguousTarget = ambiguousCard
        .getByRole("listbox", { name: "Кандидаты для склейки" })
        .getByRole("option")
        .filter({ hasText: "7.3.1 Актуализация слайдов" })
        .filter({ hasText: "Анастасия Борсук" })
        .first();
      await expect(ambiguousTarget).toBeVisible();
      await ambiguousTarget.click();
    }
    const ambiguousConfirm = page.getByRole("button", { name: "Подтвердить задачи" });
    await expect(ambiguousConfirm).toBeDisabled();
    await page.getByRole("button", {name:/^Нужно решение/}).click();
    const team = page.getByRole("group", { name: "Кто продолжит работу по плану" });
    await expect(team).toBeVisible();
    await team.getByRole("checkbox").first().check();
    await team.getByRole("checkbox").last().check();
    await expect(page.getByText("Черновик сохранён", {exact:true})).toBeVisible();
    await expect(ambiguousConfirm).toBeEnabled();
    await expect(importHeading).toBeVisible();
    const afterAmbiguousAttempt = await loadQaProjectState(page, workspace.projectId);
    expect(afterAmbiguousAttempt.state?.importHistory?.filter(entry => entry.kind === "time-doctor")).toHaveLength(1);
    expect(afterAmbiguousAttempt.state?.tasksData?.find(task => task.id === targetTaskId)?.assignedResources).toEqual([
      asyaId,
    ]);
    await page.getByRole("button", { name: "Отменить" }).click();
    await expect(importHeading).toBeHidden();
    await page.reload({waitUntil:"domcontentloaded"});
    await page.getByText(/Личные черновики/).click();
    await page.getByRole("button",{name:/Продолжить · td-assignee-ambiguity/}).click();
    await expect(ambiguousConfirm).toBeEnabled();
    await ambiguousConfirm.click();
    await expect(page.getByTestId("hours-import-result")).toBeVisible();
    await page.setViewportSize({width:390,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await expect(page.getByRole("button",{name:"Применить импорт"})).toBeInViewport();
    await applyReview(page);
    await expect(importHeading).toBeHidden();
    const shared=await loadQaProjectState(page,workspace.projectId);
    expect(shared.state?.tasksData?.find(task=>task.id===targetTaskId)?.assignedResources?.sort()).toEqual([vladId,polinaId].sort());
    for(const id of [vladId,polinaId]) {
      const row=shared.state?.assignments?.find(a=>a.taskId===targetTaskId && a.resourceId===id);
      expect(row?.units).toBe(50);
      expect(row?.actualDaily?.["2026-08-22"]).toBe(0.5);
    }
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: time doctor import accepts any non-empty name and searches candidates in one field", async ({ page }) => {
  await page.setViewportSize({ width: 1353, height: 1225 });
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });

  await withQaWorkspace(page, async (workspace) => {
    if (!workspace.projectId) {
      throw new Error("Невозможно подготовить QA state без projectId.");
    }
    await switchProjectTabForQa(page, workspace, "budget");
    await expect(page.getByRole("button", { name: "Load file TD" })).toBeVisible();

    const csvText = [
      "Project,Task,User,Date,Time",
      `${workspace.projectName},3.3 Проверка видео,Наталья Лаврик,2026-05-18,1:00`,
    ].join("\n");

    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-editable-task-name.csv", csvText);

    const importHeading = page.getByRole("heading", { name: "Импорт Time Doctor" });
    const fileName = page.getByTestId("time-doctor-import-file-name");
    await expect(importHeading).toBeVisible();
    await expect(fileName).toHaveText(`Файл: td-editable-task-name.csv`);
    const [headingBox, fileBox] = await Promise.all([importHeading.boundingBox(), fileName.boundingBox()]);
    expect(headingBox).not.toBeNull();
    expect(fileBox).not.toBeNull();
    expect(fileBox?.x ?? 0).toBeGreaterThan((headingBox?.x ?? 0) + (headingBox?.width ?? 0));
    expect(fileBox?.y ?? 0).toBeLessThan((headingBox?.y ?? 0) + (headingBox?.height ?? 0));
    expect((fileBox?.y ?? 0) + (fileBox?.height ?? 0)).toBeGreaterThan(headingBox?.y ?? 0);
    await expect(page.getByTestId("time-doctor-effect-added")).toHaveText("1");
    await expect(page.getByTestId("time-doctor-effect-skipped")).toHaveText("0");
    const confirmTasksButton = page.getByRole("button", { name: "Подтвердить задачи" });
    const editableDetails = await expandTimeDoctorDecisionRow(page, "3.3 Проверка видео");
    const unifiedTaskInput = editableDetails.getByLabel("Поиск или название задачи");
    await expect(unifiedTaskInput).toHaveCount(1);
    await expect(unifiedTaskInput).toHaveValue("3.3 Проверка видео");
    const denseReviewCard = unifiedTaskInput.locator(
      "xpath=ancestor::div[@data-time-doctor-card-layout='dense-a'][1]"
    );
    await expect(denseReviewCard).toBeVisible();
    expect(await denseReviewCard.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect((await denseReviewCard.boundingBox())?.height ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(130);

    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(denseReviewCard).toBeVisible();
    expect(await denseReviewCard.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    expect((await denseReviewCard.boundingBox())?.height ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(150);
    await page.setViewportSize({ width: 1353, height: 1225 });

    await expect(page.getByText("Укажите номер задачи из трех частей, например 3.3.2.")).toHaveCount(0);
    await expect(confirmTasksButton).toBeEnabled();

    await unifiedTaskInput.fill("   ");
    await expect(page.getByText("Введите название новой задачи.", { exact: true })).toBeVisible();
    await expect(confirmTasksButton).toBeDisabled();

    await unifiedTaskInput.fill("Моя новая задача");
    await expect(page.getByText("Введите название новой задачи.")).toHaveCount(0);
    await expect(page.getByText("Укажите номер задачи из трех частей, например 3.3.2.")).toHaveCount(0);
    await expect(confirmTasksButton).toBeEnabled();
    await confirmTasksButton.click();

    const confirmStaffButton = page.getByRole("button", { name: "Подтвердить сотрудников" });
    await acceptCorrections(page);
    if (await confirmStaffButton.isVisible()) await confirmStaffButton.click();
    await applyReview(page);
    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeHidden({ timeout: 30_000 });

    await openTasksTab(page);
    await expect(
      page.locator("[data-gantt-task-name-trigger='true']").filter({ hasText: "Моя новая задача" }).first()
    ).toBeVisible();

    const payload = await loadQaProjectState(page, workspace.projectId);
    expect(payload.state?.tasksData?.some(task => task.name === "Моя новая задача")).toBe(true);
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: time doctor daily import writes an administrative fact without a Gantt task", async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") {
      runtimeErrors.push(message.text());
    }
  });

  await withQaWorkspace(page, async (workspace) => {
    if (!workspace.projectId) {
      throw new Error("Невозможно подготовить QA state без projectId.");
    }
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) {
      throw new Error("QA_BACKEND_ORIGIN is required for Time Doctor daily defaults smoke.");
    }
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const loadResponse = await page.request.get(stateUrl);
    expect(loadResponse.ok()).toBe(true);
    const payload = (await loadResponse.json()) as {
      state?: Record<string, unknown>;
      viewState?: Record<string, unknown> | null;
    };
    const state = payload.state ?? {};
    const projectStartDate =
      typeof state.projectStartDate === "string" && state.projectStartDate.length > 0
        ? state.projectStartDate
        : "2026-04-28T00:00:00.000Z";
    const nataliaId = "qa-res-natalia";
    const resources = Array.isArray(state.resources) ? state.resources : [];
    const resourceRates = Array.isArray(state.resourceRates) ? state.resourceRates : [];
    const resourceLoads = Array.isArray(state.resourceLoads) ? state.resourceLoads : [];
    const resourceCalendars = Array.isArray(state.resourceCalendars) ? state.resourceCalendars : [];

    const groups = Array.isArray(state.groups) ? state.groups : [];
    const existingAdminGroup = groups.find(group => {
      const item = group as { id?: string; name?: string };
      return item.id && item.name === "Админка";
    }) as { id: string } | undefined;
    const adminGroup =
      existingAdminGroup ?? {
        id: "qa-admin-group",
        name: "Админка",
        color: "#111827",
        isCollapsed: false,
        order: groups.length,
      };
    const nextGroups = existingAdminGroup ? groups : [...groups, adminGroup];
    const tasksData = Array.isArray(state.tasksData) ? state.tasksData : [];
    const assignments = Array.isArray(state.assignments) ? state.assignments : [];

    const saveResponse = await page.request.put(stateUrl, {
      data: {
        state: {
          ...state,
          groups: nextGroups,
          resources: [
            ...resources.filter(resource => (resource as { id?: string }).id !== nataliaId),
            {
              id: nataliaId,
              firstName: "Наталья",
              lastName: "Лаврик",
              nickname: "Nataliya Lavryk",
              telegramTag: "",
              roleId: null,
              color: "#FFD200",
              maxUnits: 40,
              hourlyRate: 100,
              isActive: true,
            },
          ],
          resourceRates: [
            ...resourceRates.filter(rate => (rate as { resourceId?: string }).resourceId !== nataliaId),
            {
              id: "qa-rate-natalia",
              resourceId: nataliaId,
              effectiveDate: projectStartDate,
              hourlyRate: 100,
            },
          ],
          resourceLoads: [
            ...resourceLoads.filter(load => (load as { resourceId?: string }).resourceId !== nataliaId),
            {
              id: "qa-load-natalia",
              resourceId: nataliaId,
              effectiveDate: projectStartDate,
              maxUnits: 40,
            },
          ],
          resourceCalendars: [
            ...resourceCalendars.filter(calendar => (calendar as { resourceId?: string }).resourceId !== nataliaId),
            {
              resourceId: nataliaId,
              workingDays: [1, 2, 3, 4, 5],
              workingHoursPerDay: 8,
              exceptions: [],
            },
          ],
          tasksData: [
            ...tasksData,
            {
              id: "qa-daily-previous",
              name: "Daily",
              startDate: "2026-04-28T00:00:00.000Z",
              duration: 1,
              dependencies: [],
              status: "todo",
              groupId: adminGroup.id,
              parentId: null,
              isParent: false,
              isMilestone: false,
              isCollapsed: false,
              level: 0,
              order: tasksData.length,
              progress: 0,
              assignedResources: [nataliaId],
              constraintType: "ASAP",
              constraintDate: "2026-04-28T00:00:00.000Z",
              actualStart: null,
              actualFinish: null,
              breakDates: [],
              manualWorkingDates: ["2026-04-28"],
            },
          ],
          assignments: [
            ...assignments,
            {
              taskId: "qa-daily-previous",
              resourceId: nataliaId,
              units: 100,
              actualHours: 0.25,
              actualDaily: { "2026-04-28": 0.25 },
            },
          ],
        },
        viewState: payload.viewState ?? null,
      },
    });
    expect(saveResponse.ok()).toBe(true);

    await page.reload({ waitUntil: "domcontentloaded" });
    await switchProjectTabForQa(page, workspace, "budget");
    await expect(page.getByRole("button", { name: "Load file TD" })).toBeVisible();

    const csvText = [
      "Project,Task,User,Date,Time",
      `${workspace.projectName},Daily,Nataliya Lavryk,2026-04-29,0:15`,
    ].join("\n");

    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-daily-defaults.csv", csvText);
    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeVisible();

    const dailyCard = await expandTimeDoctorDecisionRow(page, "Daily");
    await expect(dailyCard).toBeVisible();
    await expect(dailyCard).toContainText("Daily — Наталья Лаврик");
    await expect(dailyCard).toContainText("Админка · без задачи Ганта");
    await expect(dailyCard.getByRole("combobox")).toHaveCount(0);

    const confirmButton = page.getByRole("button", { name: "Подтвердить задачи" });
    await expect(confirmButton).toBeEnabled();
    await confirmButton.click();
    await applyReview(page);
    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeHidden({ timeout: 30_000 });

    const reloaded = await loadQaProjectState(page, workspace.projectId);
    const facts = (reloaded.state?.administrativeWorkloadFacts ?? []) as Array<{
      resourceId?: string;
      date?: string;
      category?: string;
      hours?: number;
    }>;
    expect(facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          resourceId: nataliaId,
          category: "daily",
          hours: 0.25,
        }),
      ])
    );
    expect(
      facts.some(fact =>
        fact.resourceId === nataliaId &&
        fact.category === "daily" &&
        typeof fact.date === "string" &&
        fact.date.startsWith("2026-04-29")
      )
    ).toBe(true);
    expect(reloaded.state?.tasksData?.filter(task => task.name === "Daily")).toHaveLength(1);
    const originalAssignment = reloaded.state?.assignments?.find(
      assignment => assignment.taskId === "qa-daily-previous" && assignment.resourceId === nataliaId
    );
    expect(originalAssignment?.actualDaily).toEqual({ "2026-04-28": 0.25 });
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: time doctor import keeps same-run rows after marking shared target done", async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") {
      runtimeErrors.push(message.text());
    }
  });

  await withQaWorkspace(page, async (workspace) => {
    if (!workspace.projectId) {
      throw new Error("Невозможно подготовить QA state без projectId.");
    }
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) {
      throw new Error("QA_BACKEND_ORIGIN is required for Time Doctor same-run done smoke.");
    }
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const loadResponse = await page.request.get(stateUrl);
    expect(loadResponse.ok()).toBe(true);
    const payload = (await loadResponse.json()) as {
      state?: Record<string, unknown>;
      viewState?: Record<string, unknown> | null;
    };
    const state = payload.state ?? {};
    const projectStartDate =
      typeof state.projectStartDate === "string" && state.projectStartDate.length > 0
        ? state.projectStartDate
        : "2026-04-28T00:00:00.000Z";
    const resourceIds = ["qa-res-darya", "qa-res-ekaterina", "qa-res-ilya"];
    const saveResponse = await page.request.put(stateUrl, {
      data: {
        state: {
          ...state,
          projectName: workspace.projectName,
          groups: [
            {
              id: "qa-admin-group",
              name: "Админка",
              color: "#111827",
              isCollapsed: false,
              order: 0,
            },
          ],
          resources: [
            {
              id: "qa-res-darya",
              firstName: "Darya",
              lastName: "Bulatova",
              nickname: "Darya Bulatova",
              roleId: null,
              color: "#CC0000",
              maxUnits: 40,
              hourlyRate: 8,
              isActive: true,
            },
            {
              id: "qa-res-ekaterina",
              firstName: "Ekaterina",
              lastName: "Krugliak",
              nickname: "Ekaterina Krugliak",
              roleId: null,
              color: "#FFD966",
              maxUnits: 40,
              hourlyRate: 25,
              isActive: true,
            },
            {
              id: "qa-res-ilya",
              firstName: "Ilya",
              lastName: "Chernyshov",
              nickname: "Ilya Chernyshov",
              roleId: null,
              color: "#3C78D8",
              maxUnits: 40,
              hourlyRate: 6,
              isActive: true,
            },
          ],
          resourceRates: [
            { id: "qa-rate-darya", resourceId: "qa-res-darya", effectiveDate: projectStartDate, hourlyRate: 8 },
            { id: "qa-rate-ekaterina", resourceId: "qa-res-ekaterina", effectiveDate: projectStartDate, hourlyRate: 25 },
            { id: "qa-rate-ilya", resourceId: "qa-res-ilya", effectiveDate: projectStartDate, hourlyRate: 6 },
          ],
          resourceLoads: resourceIds.map(resourceId => ({
            id: `qa-load-${resourceId}`,
            resourceId,
            effectiveDate: projectStartDate,
            maxUnits: 40,
          })),
          resourceCalendars: resourceIds.map(resourceId => ({
            resourceId,
            workingDays: [1, 2, 3, 4, 5],
            workingHoursPerDay: 8,
            exceptions: [],
          })),
          tasksData: [
            {
              id: "qa-admin-task",
              name: "Админ",
              startDate: projectStartDate,
              duration: 1,
              dependencies: [],
              status: "in-progress",
              groupId: "qa-admin-group",
              parentId: null,
              isParent: false,
              isMilestone: false,
              isCollapsed: false,
              level: 0,
              order: 0,
              taskTypeId: null,
              work: 2,
              assignedResources: resourceIds,
              constraintType: "ASAP",
              constraintDate: null,
              progress: 0,
              actualStart: null,
              actualFinish: null,
              breakDates: [],
              manualWorkingDates: [],
              segments: [
                {
                  id: "qa-admin-segment",
                  startDate: projectStartDate,
                  duration: 1,
                  status: "in-progress",
                },
              ],
            },
          ],
          assignments: resourceIds.map(resourceId => ({
            taskId: "qa-admin-task",
            resourceId,
            units: 100,
            actualHours: 0,
            actualDaily: {},
          })),
        },
        viewState: payload.viewState ?? null,
      },
    });
    expect(saveResponse.ok()).toBe(true);

    await page.reload({ waitUntil: "domcontentloaded" });
    await switchProjectTabForQa(page, workspace, "budget");
    await expect(page.getByRole("button", { name: "Load file TD" })).toBeVisible();

    const csvText = [
      "Project,User,Task,Date,Time Tracked (Digital)",
      `${workspace.projectName},Darya Bulatova,Админ ручной,4/29/26,0:07:54`,
      `${workspace.projectName},Ekaterina Krugliak,Админ,4/29/26,1:02:48`,
      `${workspace.projectName},Ilya Chernyshov,Админ,4/29/26,0:00:30`,
    ].join("\n");

    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-same-run-done.csv", csvText);
    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeVisible();
    await expect(page.getByText("Режим: только часы", { exact: true })).toHaveCount(0);
    await expect(page.getByTestId("time-doctor-effect-manifest")).toHaveCount(0);
    await expect(page.getByTestId("time-doctor-effect-hours")).toContainText("1:11");
    await expect(page.getByRole("button", { name: "Подтвердить задачи" })).toBeDisabled();

    const daryaDetails = await expandTimeDoctorDecisionRow(page, "Админ ручной");
    const daryaCard = daryaDetails.locator('[data-time-doctor-review-blocking]').first();
    await daryaCard.getByLabel("Поиск или название задачи").fill("Админ");
    const targetPicker = daryaCard.getByRole("combobox", { name: "Склеить с задачей" });
    await targetPicker.click();
    const targetOption = daryaCard
      .getByRole("listbox", { name: "Кандидаты для склейки" })
      .getByRole("option")
      .filter({ hasText: "Админ" })
      .first();
    await expect(targetOption).toBeVisible();
    await targetOption.click();
    await expect(targetPicker).toHaveText(/Админ/);
    const completeTaskCheckbox = daryaCard.getByLabel("Завершить задачу");
    await completeTaskCheckbox.check();
    await expect(completeTaskCheckbox).toBeChecked();
    await page.getByRole("button",{name:/^Нужно решение/}).click();
    const members=page.getByRole("group",{name:"Кто продолжит работу по плану"}).getByRole("checkbox");
    await expect(members).toHaveCount(3);
    for (const member of await members.all()) await member.check();
    await page.getByRole("button",{name:/^Нужно решение/}).click();
    await page.getByRole("button", { name: "Подтвердить задачи" }).click();
    await applyReview(page);
    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeHidden({ timeout: 30_000 });

    await expect
      .poll(async () => {
        const nextPayload = await loadQaProjectState(page, workspace.projectId);
        const task = nextPayload.state?.tasksData?.find(item => item.id === "qa-admin-task");
        const actualSecondsByResource = Object.fromEntries(
          (nextPayload.state?.assignments ?? [])
            .filter(assignment => resourceIds.includes((assignment as QaStateAssignment & { resourceId?: string }).resourceId ?? ""))
            .map(assignment => {
              const resourceId = (assignment as QaStateAssignment & { resourceId?: string }).resourceId ?? "";
              const seconds = Math.round(((assignment.actualDaily?.["2026-04-29"] ?? 0) as number) * 3600);
              return [resourceId, seconds];
            })
        );
        return {
          status: task?.status ?? null,
          darya: actualSecondsByResource["qa-res-darya"] ?? 0,
          ekaterina: actualSecondsByResource["qa-res-ekaterina"] ?? 0,
          ilya: actualSecondsByResource["qa-res-ilya"] ?? 0,
        };
      }, { timeout: 30_000 })
      .toEqual({
        status: "done",
        darya: 474,
        ekaterina: 3768,
        ilya: 30,
      });
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: time doctor completed-task actions stay reachable in short viewport", async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") {
      runtimeErrors.push(message.text());
    }
  });

  await page.setViewportSize({ width: 1280, height: 720 });

  await withQaWorkspace(page, async (workspace) => {
    if (!workspace.projectId) {
      throw new Error("Невозможно подготовить QA state без projectId.");
    }
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) {
      throw new Error("QA_BACKEND_ORIGIN is required for Time Doctor completed action layout smoke.");
    }
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const loadResponse = await page.request.get(stateUrl);
    expect(loadResponse.ok()).toBe(true);
    const payload = (await loadResponse.json()) as {
      state?: Record<string, unknown>;
      viewState?: Record<string, unknown> | null;
    };
    const state = payload.state ?? {};
    const projectStartDate =
      typeof state.projectStartDate === "string" && state.projectStartDate.length > 0
        ? state.projectStartDate
        : "2026-04-28T00:00:00.000Z";
    const resourceId = "qa-res-darya-layout";
    const conflictTasks = Array.from({ length: 8 }, (_, index) => ({
      id: `qa-done-layout-task-${index + 1}`,
      name: `Админ ${index + 1}`,
    }));
    const saveResponse = await page.request.put(stateUrl, {
      data: {
        state: {
          ...state,
          projectName: workspace.projectName,
          groups: [
            {
              id: "qa-layout-group",
              name: "Админка",
              color: "#111827",
              isCollapsed: false,
              order: 0,
            },
          ],
          resources: [
            {
              id: resourceId,
              firstName: "Darya",
              lastName: "Bulatova",
              nickname: "Darya Bulatova",
              roleId: null,
              color: "#CC0000",
              maxUnits: 40,
              hourlyRate: 8,
              isActive: true,
            },
          ],
          resourceRates: [
            { id: "qa-rate-darya-layout", resourceId, effectiveDate: projectStartDate, hourlyRate: 8 },
          ],
          resourceLoads: [
            { id: "qa-load-darya-layout", resourceId, effectiveDate: projectStartDate, maxUnits: 40 },
          ],
          resourceCalendars: [
            {
              resourceId,
              workingDays: [1, 2, 3, 4, 5],
              workingHoursPerDay: 8,
              exceptions: [],
            },
          ],
          tasksData: conflictTasks.map((task, index) => ({
            id: task.id,
            name: task.name,
            startDate: projectStartDate,
            duration: 1,
            dependencies: [],
            status: "done",
            groupId: "qa-layout-group",
            parentId: null,
            isParent: false,
            isMilestone: false,
            isCollapsed: false,
            level: 0,
            order: index,
            taskTypeId: null,
            work: 2,
            assignedResources: [resourceId],
            constraintType: "ASAP",
            constraintDate: null,
            progress: 100,
            actualStart: projectStartDate,
            actualFinish: projectStartDate,
            breakDates: [],
            manualWorkingDates: ["2026-04-28"],
          })),
          assignments: conflictTasks.map(task => ({
            taskId: task.id,
            resourceId,
            units: 100,
            actualHours: 0.5,
            actualDaily: { "2026-04-28": 0.5 },
          })),
        },
        viewState: payload.viewState ?? null,
      },
    });
    expect(saveResponse.ok()).toBe(true);

    await page.reload({ waitUntil: "domcontentloaded" });
    await switchProjectTabForQa(page, workspace, "budget");
    await expect(page.getByRole("button", { name: "Load file TD" })).toBeVisible();

    const csvText = [
      "Project,User,Task,Date,Time Tracked (Digital)",
      ...conflictTasks.map(task => `${workspace.projectName},Darya Bulatova,${task.name},4/29/26,0:07:54`),
    ].join("\n");

    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-completed-layout.csv", csvText);
    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Подтвердить задачи" })).toBeEnabled();

    await page.getByRole("button", { name: "Подтвердить задачи" }).click();
    await expect(page.getByText("Завершённые задачи (8)")).toBeVisible();

    const importModal = page
      .getByRole("heading", { name: "Импорт Time Doctor" })
      .locator("xpath=ancestor::div[contains(@class, 'shadow-xl')][1]");
    const backButton = importModal.getByRole("button", { name: "Назад" });
    const confirmButton = importModal.getByRole("button", { name: "Подтвердить" });
    await expect(backButton).toBeVisible();
    await expect(confirmButton).toBeVisible();
    await expectLocatorCenterReachable(backButton);
    await expectLocatorCenterReachable(confirmButton);
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: time doctor can create a task from catalog search", async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") {
      runtimeErrors.push(message.text());
    }
  });

  await withQaWorkspace(page, async (workspace) => {
    if (!workspace.projectId) {
      throw new Error("Невозможно подготовить QA state без projectId.");
    }
    const backendOrigin = process.env.QA_BACKEND_ORIGIN?.replace(/\/+$/g, "");
    if (!backendOrigin) {
      throw new Error("QA_BACKEND_ORIGIN is required for Time Doctor catalog smoke.");
    }
    const stateUrl = `${backendOrigin}/api/state?projectId=${encodeURIComponent(workspace.projectId)}`;
    const loadResponse = await page.request.get(stateUrl);
    expect(loadResponse.ok()).toBe(true);
    const payload = (await loadResponse.json()) as {
      state?: Record<string, unknown>;
      viewState?: Record<string, unknown> | null;
    };
    const state = payload.state ?? {};
    const projectStartDate =
      typeof state.projectStartDate === "string" && state.projectStartDate.length > 0
        ? state.projectStartDate
        : "2026-03-01";
    const saveResponse = await page.request.put(stateUrl, {
      data: {
        state: {
          ...state,
          taskTypes: [{ id: "qa-type-video-edit", name: "Монтаж 1 минуты видео", preferredRoleIds: [] }],
          resources: [
            {
              id: "qa-resource-natalia",
              firstName: "Наталья",
              lastName: "Лаврик",
              nickname: "",
              telegramTag: "",
              roleId: null,
              color: "#FFD200",
              maxUnits: 40,
              hourlyRate: 100,
              isActive: true,
            },
          ],
          resourceLoads: [
            {
              id: "qa-load-natalia",
              resourceId: "qa-resource-natalia",
              effectiveDate: projectStartDate,
              maxUnits: 40,
            },
          ],
          resourceCalendars: [
            {
              resourceId: "qa-resource-natalia",
              workingDays: [1, 2, 3, 4, 5],
              workingHoursPerDay: 8,
              exceptions: [],
            },
          ],
        },
        viewState: payload.viewState ?? null,
      },
    });
    expect(saveResponse.ok()).toBe(true);

    await page.reload({ waitUntil: "domcontentloaded" });
    await switchProjectTabForQa(page, workspace, "budget");
    await expect(page.getByRole("button", { name: "Load file TD" })).toBeVisible();

    const csvText = [
      "Project,Task,User,Date,Time",
      `${workspace.projectName},External catalog work,Наталья Лаврик,2026-03-10,1:30`,
    ].join("\n");

    await uploadCsvToHiddenInput(page, "time-doctor-import-file-input", "td-catalog-task.csv", csvText);

    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Подтвердить задачи" })).toBeEnabled();

    const catalogDetails = await expandTimeDoctorDecisionRow(page, "External catalog work");
    const unifiedTaskInput = catalogDetails.getByLabel("Поиск или название задачи");
    await expect(unifiedTaskInput).toHaveCount(1);
    await expect(unifiedTaskInput).toHaveValue("External catalog work");
    await unifiedTaskInput.fill("1 минуты");
    const targetPicker = page.getByRole("combobox", { name: "Склеить с задачей" });
    await expect(targetPicker).toHaveText(/Создать новую задачу/);
    await targetPicker.click();
    const catalogOption = page
      .getByRole("listbox", { name: "Кандидаты для склейки" })
      .getByRole("option")
      .filter({ hasText: "Монтаж 1 минуты видео" });
    await expect(catalogOption).toBeVisible();
    await catalogOption.click();
    await expect(targetPicker).toHaveText(/Монтаж 1 минуты видео/);

    await page.getByRole("button", { name: "Подтвердить задачи" }).click();
    await applyReview(page);
    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeHidden({ timeout: 30_000 });

    await openTasksTab(page);
    await expect(
      page.locator("[data-gantt-task-name-trigger='true']").filter({ hasText: "Монтаж 1 минуты видео" }).first()
    ).toBeVisible();
  });

  expect(runtimeErrors).toEqual([]);
});

test("PR smoke: personal Time Doctor token connects and loads a valid create-new import preview", async ({ page }) => {
  const token = "qa-personal-time-doctor-token";
  const invalidToken = "qa-invalid-replacement-token";
  const catalogProjects = [
    { id: "qa-project", name: "QA Project", companyId: "qa-company", archived: false },
    { id: "qa-project-prefix", name: "Project Alpha", companyId: "qa-company", archived: false },
    { id: "qa-project-substring", name: "Clone Project Alpha", companyId: "qa-company", archived: false },
    { id: "qa-project-archived", name: "Project Alpha Archived", companyId: "qa-company", archived: true },
    { id: "qa-project-foreign", name: "Project Alpha Foreign", companyId: "qa-company-other", archived: false },
  ];
  let connected = false;
  let catalogReadCount = 0;
  let tokenWriteCount = 0;
  let invalidWriteCount = 0;
  let reportedProjectId: string | null = null;
  await page.route("**/api/time-doctor/**", async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname.endsWith("/connection") && request.method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(connected
          ? {
              status: "connected",
              authType: "legacy_jwt",
              accountLabel: null,
              lastVerifiedAt: "2026-07-29T12:00:00.000Z",
            }
          : { status: "disconnected" }),
      });
      return;
    }
    if (pathname.endsWith("/connection") && request.method() === "PUT") {
      const input = request.postDataJSON() as { token: string };
      if (input.token === invalidToken) {
        invalidWriteCount += 1;
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "time_doctor_authorization_failed",
              message: "Time Doctor отклонил новый токен.",
            },
          }),
        });
        return;
      }
      expect(input).toEqual({ token });
      tokenWriteCount += 1;
      connected = true;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: "connected",
          authType: "legacy_jwt",
          accountLabel: null,
          lastVerifiedAt: "2026-07-29T12:00:00.000Z",
        }),
      });
      return;
    }
    if (pathname.endsWith("/connection") && request.method() === "DELETE") {
      connected = false;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: "disconnected" }),
      });
      return;
    }
    if (pathname.endsWith("/catalog") && request.method() === "GET") {
      catalogReadCount += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          companies: [
            { id: "qa-company", name: "QA Company", timezone: "UTC" },
            { id: "qa-company-other", name: "Other Company", timezone: "UTC" },
          ],
          projects: catalogProjects,
        }),
      });
      return;
    }
    if (pathname.endsWith("/report") && request.method() === "POST") {
      const selectors = request.postDataJSON() as {
        companyId: string;
        projectId: string;
        from: string;
        to: string;
      };
      expect(JSON.stringify(selectors)).not.toContain(token);
      reportedProjectId = selectors.projectId;
      const selectedProject = catalogProjects.find(project => project.id === selectors.projectId);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ...selectors,
          companyTimezone: "UTC",
          projectName: selectedProject?.name || "Unknown project",
          rows: [{
            projectId: selectors.projectId,
            projectName: selectedProject?.name || "Unknown project",
            userId: "qa-user",
            userName: "QA User",
            taskId: "qa-task",
            taskName: "3.3 Проверка видео",
            date: selectors.from,
            timeSeconds: 3600,
          }],
        }),
      });
      return;
    }
    await route.abort("failed");
  });

  await withQaWorkspace(page, async workspace => {
    await switchProjectTabForQa(page, workspace, "budget");
    const connectButton = page.getByTestId("time-doctor-connect-button");
    await connectButton.click();

    const tokenInput = page.getByTestId("time-doctor-connect-token");
    await expect(page.getByText("Не подключено", { exact: true })).toBeVisible();
    await expect(tokenInput).toBeFocused();
    await tokenInput.fill(token);
    await page.getByTestId("time-doctor-connect-save-token").click();

    await expect(page.getByText("Подключено", { exact: true })).toBeVisible();
    await expect(tokenInput).toHaveCount(0);
    expect(tokenWriteCount).toBe(1);
    expect(page.url()).not.toContain(token);
    const browserStorage = await page.evaluate(() => JSON.stringify({
      local: { ...localStorage },
      session: { ...sessionStorage },
    }));
    expect(browserStorage).not.toContain(token);

    const projectSelect = page.getByTestId("time-doctor-connect-project");
    const projectSearch = page.getByTestId("time-doctor-connect-project-search");
    const projectResults = page.getByTestId("time-doctor-connect-project-results");
    const companySelect = page.getByTestId("time-doctor-connect-company");
    const loadReportButton = page.getByRole("button", { name: "Загрузить отчёт" });
    await companySelect.selectOption("qa-company");
    await expect(projectSelect.locator("option")).toHaveCount(4);

    await projectSearch.fill("project alpha");
    await expect(projectResults.getByRole("option")).toHaveCount(2);
    await expect(projectResults.getByRole("option").nth(0)).toHaveText("Project Alpha");
    await expect(projectResults.getByRole("option").nth(1)).toHaveText("Clone Project Alpha");
    await projectSearch.press("ArrowDown");
    await projectSearch.press("Enter");
    await expect(projectSelect).toHaveValue("qa-project-substring");
    await expect(projectSearch).toHaveValue("Clone Project Alpha");
    expect(catalogReadCount).toBe(1);

    await projectSelect.selectOption("qa-project");
    await expect(projectSearch).toHaveValue("QA Project");

    await companySelect.selectOption("qa-company-other");
    await expect(projectSearch).toHaveValue("");
    await expect(projectSelect.locator("option")).toHaveCount(2);
    await companySelect.selectOption("qa-company");
    await expect(projectSearch).toHaveValue("");
    await expect(projectSelect.locator("option")).toHaveCount(4);
    expect(catalogReadCount).toBe(1);

    await projectSearch.fill("project alpha");
    await projectResults.getByRole("option", { name: "Project Alpha", exact: true }).click();
    await expect(projectSelect).toHaveValue("qa-project-prefix");
    await expect(projectSearch).toHaveValue("Project Alpha");

    await projectSearch.fill("project alpha");
    await expect(projectResults).toBeVisible();
    await projectSearch.press("Tab");
    await page.keyboard.press("Escape");
    await expect(projectResults).toBeHidden();
    await expect(page.getByTestId("time-doctor-connect-dialog")).toBeVisible();

    await projectSearch.focus();
    await projectSearch.fill("project alpha");
    await expect(projectResults).toBeVisible();
    await projectSearch.press("Escape");
    await expect(projectResults).toBeHidden();
    await expect(page.getByTestId("time-doctor-connect-dialog")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("time-doctor-connect-dialog")).toBeHidden();
    await connectButton.click();
    await expect(page.getByText("Подключено", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Заменить токен" }).click();
    await expect(tokenInput).toBeFocused();
    await tokenInput.fill(invalidToken);
    await page.getByTestId("time-doctor-connect-save-token").click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Time Doctor отклонил новый токен." })
    ).toBeVisible();
    expect(connected).toBe(true);
    expect(invalidWriteCount).toBe(1);
    await page.getByRole("button", { name: "Отмена замены" }).click();
    await expect(page.getByText("Подключено", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Отключить" }).click();
    await expect(page.getByText("Не подключено", { exact: true })).toBeVisible();
    await tokenInput.fill(token);
    await page.getByTestId("time-doctor-connect-save-token").click();
    await expect(page.getByText("Подключено", { exact: true })).toBeVisible();
    expect(tokenWriteCount).toBe(2);

    await companySelect.selectOption("qa-company");
    await projectSearch.fill("project alpha");
    await projectSearch.press("ArrowDown");
    await projectSearch.press("Enter");
    await expect(projectSelect).toHaveValue("qa-project-substring");
    await expect(loadReportButton).toBeEnabled();
    await loadReportButton.click();
    await expect(page.getByRole("heading", { name: "Импорт Time Doctor" })).toBeVisible();
    expect(reportedProjectId).toBe("qa-project-substring");

    const footer = page.getByTestId("time-doctor-task-footer");
    const footerWarning = page.getByTestId("time-doctor-task-footer-warning");
    const cancelButton = footer.getByRole("button", { name: "Отменить" });
    await expect(footer.getByRole("button", { name: "Подтвердить задачи" })).toBeEnabled();
    const tokenImportDetails = await expandTimeDoctorDecisionRow(page, "3.3 Проверка видео");
    await expect(tokenImportDetails.getByRole("combobox", { name: "Склеить с задачей" })).toHaveText(
      "Создать новую задачу"
    );
    await expect(footerWarning).not.toContainText(
      "Для включенных задач на проверке выберите задачу для склейки, создайте новую задачу или исключите строку."
    );
    await expect(cancelButton).toBeVisible();
  });
});

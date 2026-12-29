import { acceptCorrections, applyReview } from "./hours-review";
import { expect, test, type Page } from "@playwright/test";
import { openQaWorkspaceRoute, withQaWorkspaceViaApi } from "./helpers";

const date = "2026-11-16";
const resourceId = "qa-tracker-resource";
const taskId = "qa-tracker-task";
const chooseReport = async (page: Page) => {
  await page.getByTestId("time-tracker-connect-button").click();
  const search = page.getByTestId("time-tracker-connect-project-search");
  await search.fill("MBA");
  const results = page.getByTestId("time-tracker-connect-project-results");
  await expect(results.getByRole("option")).toHaveCount(2);
  await search.press("ArrowDown");
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(page.getByTestId("time-tracker-connect-project")).toHaveValue("project");
  // Exercise an explicit historical period; the production default remains yesterday.
  await page.getByTestId("time-tracker-connect-from").click();
  await page.locator('[data-calendar-day-key="2026-11-15"]').click();
  await page.getByTestId("time-tracker-connect-submit").click();
  await expect(page.getByRole("heading", { name: "Импорт Time Tracker", exact: true })).toBeVisible();
};
const finish = async (page: Page) => {
    await acceptCorrections(page);
  const confirm = page.getByRole("button", { name: "Подтвердить задачи", exact: true });
  await expect(confirm).toBeEnabled();
  await confirm.click();
  const completed = page.getByRole("button", { name: "Подтвердить", exact: true });
  if (await completed.isVisible()) await completed.click();
    await applyReview(page);
  await expect(page.getByRole("heading", { name: "Импорт Time Tracker", exact: true })).toBeHidden({ timeout: 60_000 });
  await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 60_000 });
};

test("PR smoke: time tracker restores shared wizard, exact replay, corrections and removals", async ({ page, request }) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(30_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    const expectedKeyFailure = message.location().url.includes("/api/time-tracker/connection") && /status of 409|net::ERR_FAILED/.test(message.text());
    if (message.type() === "error" && !expectedKeyFailure) errors.push(message.text());
  });
  let seconds = 3601;
  let detailedReport = false;
  let memberName = "Polina Efremova";
  let memberId = "member";
  let taskName = "6.1.1 Проверка видео";
  let extraDay = false;
  let threeAdminTasks = false;
  let connected = true;
  let connectionSaves = 0;
  let rejectedReplacements = 0;
  let disconnectWrites = 0;
  let reportGate: Promise<void> | null = null;
  let onReportRequest: (() => void) | null = null;
  const localRequests: string[] = [];
  page.on("request", request => { if (new URL(request.url()).port === "47832") localRequests.push(request.url()); });
  await page.clock.setFixedTime(new Date("2026-11-17T12:00:00Z"));
  await page.route(/\/api\/time-tracker\//, async route => {
    const url = new URL(route.request().url());
    const headers = { "Access-Control-Allow-Origin": new URL(page.url()).origin, "Access-Control-Allow-Credentials": "true" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...headers, "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "GET,PUT,DELETE,POST,OPTIONS" } });
    if (url.pathname.endsWith("/connection")) {
      if (route.request().method() === "DELETE") {
        connected = false;
        disconnectWrites++;
        // The server applied DELETE, but the browser lost its acknowledgment.
        if (disconnectWrites === 1) return route.abort("failed");
      }
      if (route.request().method() === "PUT") {
        if (route.request().postDataJSON().token === "qa-rejected-key") {
          rejectedReplacements++;
          return route.fulfill({ status: 409, json: { error: { code: "time_tracker_authorization_failed", message: "Time Tracker rejected the key." } }, headers });
        }
        expect(route.request().postDataJSON()).toEqual({ token: "qa-only-time-tracker-key" });
        connected = true; connectionSaves++;
      }
      return route.fulfill({ json: connected
        ? { status: "connected", authType: "api_key", accountLabel: "QA Company", lastVerifiedAt: "2026-11-17T12:00:00.000Z" }
        : { status: "disconnected" }, headers });
    }
    if (url.pathname.endsWith("/catalog")) return route.fulfill({ json: { source: "time-tracker", company: { id: "company", name: "QA Company", timezone: "UTC" }, projects: [
      { id: "clone", companyId: "company", name: "(Clone) unrelated", archived: false },
      { id: "mba", companyId: "company", name: "MBA Rus", archived: false },
      { id: "project", companyId: "company", name: "mini MBA Uzbekistan", archived: false },
      { id: "archived", companyId: "company", name: "MBA archived", archived: true },
    ] }, headers });
    expect(url.pathname.endsWith("/report")).toBe(true);
    onReportRequest?.();
    if (reportGate) await reportGate;
    const input = route.request().postDataJSON();
    expect(input.projectId).toBe("project");
    const days = threeAdminTasks ? [date, date, date] : extraDay ? [date, "2026-11-15"] : [date];
    const rows = seconds ? days.map((day, index) => {
      const start = Date.parse(day + "T09:00:00Z") / 1000;
      const segments = detailedReport ? Array.from({ length: seconds }, (_, offset) => ({
        id: "detail-" + offset, sourceId: "tracker-" + "a".repeat(270) + offset,
        startSec: start + offset, endSec: start + offset + 1, originalStartSec: start + offset,
        originalEndSec: start + offset + 1, seconds: 1, timeSource: "tracked", platformOrigin: "macos",
      })) : null;
      return { projectId: "project", projectName: "mini MBA Uzbekistan", memberId, memberName, memberEmail: "polina@example.test", taskId: threeAdminTasks && index ? `external-task-${index}` : "external-task", taskName, date: day, seconds,
        sources: segments ?? [{ id: threeAdminTasks && index ? `segment-${index}` : day === date ? "segment" : "segment-15", sourceId: "source", startSec: start, endSec: start + seconds, originalStartSec: start, originalEndSec: start + seconds, seconds, timeSource: "tracked", platformOrigin: "macos" }] };
    }).filter(row => row.date >= input.from && row.date <= input.to) : [];
    return route.fulfill({ json: { source: "time-tracker", companyId: "company", companyTimezone: "UTC", projectId: "project", projectName: "mini MBA Uzbekistan", from: input.from, to: input.to, countedSeconds: rows.reduce((total, row) => total + row.seconds, 0), complete: true, rows }, headers });
  });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    const stateUrl = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${workspace.projectId}`;
    const initial = await (await request.get(stateUrl)).json();
    const seeded = await request.put(stateUrl, { data: { state: { ...initial.state, projectStartDate: date + "T00:00:00Z", groups: [{ id: "group", name: "Проверка видео", color: "#111827", order: 0, isCollapsed: false }],
      tasksData: [{ id: taskId, name: "6.1.1 Проверка видео", startDate: date + "T00:00:00Z", duration: 1, dependencies: [], status: "in-progress", progress: 0, groupId: "group", parentId: null, isParent: false, isMilestone: false, isCollapsed: false, level: 0, order: 0, taskTypeId: null, work: 1, workPlan: { source: "manual" }, assignedResources: [resourceId], constraintType: "ASAP", constraintDate: null, actualStart: null, actualFinish: null, breakDates: [], manualWorkingDates: [], segments: [] }],
      resources: [{ id: resourceId, firstName: "Polina", lastName: "Efremova", nickname: "Polina Efremova", roleId: null, color: "#111827", hourlyRate: 10, maxUnits: 40, isActive: true }], assignments: [{ taskId, resourceId, units: 100 }], administrativeWorkloadFacts: [], resourceRates: [], resourceLoads: [], resourceCalendars: [], importHistory: [],
    }, viewState: initial.viewState } });
    expect(seeded.ok(), await seeded.text()).toBe(true);
    await openQaWorkspaceRoute(page, workspace, "budget");
    await page.getByTestId("time-tracker-connect-button").click();
    await page.getByRole("button", { name: "Заменить ключ", exact: true }).click();
    await page.getByTestId("time-tracker-connect-token").fill("qa-rejected-key");
    await page.getByTestId("time-tracker-connect-save-token").click();
    await expect(page.getByTestId("time-tracker-connect-dialog").getByRole("alert")).toContainText("Time Tracker отклонил ключ");
    await expect(page.getByTestId("auth-login-screen")).toHaveCount(0);
    await page.getByRole("button", { name: "Отмена замены", exact: true }).click();
    await expect(page.getByTestId("time-tracker-connect-project-search")).toBeVisible();
    await page.getByRole("button", { name: "Отключить", exact: true }).click();
    const tokenInput = page.getByTestId("time-tracker-connect-token");
    await expect(tokenInput).toHaveAttribute("type", "password");
    await expect(page.getByText("Открыть защищённое окно", { exact: true })).toHaveCount(0);
    await tokenInput.fill("qa-only-time-tracker-key");
    await page.getByTestId("time-tracker-connect-save-token").click();
    await expect(page.getByTestId("time-tracker-connect-project-search")).toBeVisible();
    await expect(tokenInput).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible();
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.getByTestId("time-tracker-connect-button").click();
      const dialog = page.getByTestId("time-tracker-connect-dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText("Ключ хранится в связке ключей macOS")).toHaveCount(0);
      await expect(tokenInput).toHaveCount(0);
      await expect(page.getByTestId("time-tracker-connect-from")).toContainText(date);
      await expect(page.getByTestId("time-tracker-connect-to")).toContainText(date);
      const search = page.getByTestId("time-tracker-connect-project-search");
      await search.fill("MBA");
      await expect(page.getByTestId("time-tracker-connect-project-results").getByRole("option")).toHaveCount(2);
      await search.fill("нет совпадений");
      await expect(page.getByTestId("time-tracker-connect-submit")).toBeDisabled();
      await search.press("Escape");
      await expect(dialog).toBeVisible();
      await page.getByTestId("time-tracker-connect-from").click();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `tmp/time-tracker-restore/connection-${width}.png` });
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(page.getByTestId("time-tracker-connect-button")).toBeFocused();
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    const read = async () => (await (await request.get(stateUrl)).json()).state;
    const total = (state: Awaited<ReturnType<typeof read>>) => Math.round(state.assignments.reduce((sum: number, item: { actualDaily?: Record<string, number> }) => sum + Object.values(item.actualDaily ?? {}).reduce((a, b) => a + b, 0), 0) * 3600);
    let releaseReport: () => void = () => {};
    reportGate = new Promise<void>(resolve => { releaseReport = resolve; });
    const reportStarted = new Promise<void>(resolve => { onReportRequest = resolve; });
    const loadingReport = chooseReport(page);
    await reportStarted;
    await expect(page.getByTestId("time-tracker-connect-submit")).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("time-tracker-connect-dialog")).toBeVisible();
    await expect(page.getByTestId("time-tracker-connect-dialog").getByRole("button", { name: "Отмена", exact: true })).toBeDisabled();
    releaseReport();
    await loadingReport;
    reportGate = null;
    onReportRequest = null;
    await expect(page.getByTestId("time-doctor-import-decision-row")).toHaveCount(1);
    await page.screenshot({ path: "tmp/time-tracker-restore/shared-review.png" });
    await page.setViewportSize({ width: 390, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole("button", { name: "Подтвердить задачи", exact: true })).toBeInViewport();
    await page.screenshot({ path: "tmp/time-tracker-restore/shared-review-390.png" });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await finish(page);
    const first = await read();
    expect(total(first)).toBe(3601);
    expect(first.importHistory.at(-1).kind).toBe("time-tracker");
    await chooseReport(page);
    await expect(page.getByTestId("time-doctor-effect-hours")).toContainText("0:00");
    await page.getByRole("button", { name: "Исключено · 1" }).click();
    await page.getByRole("button", { name: "Вернуть в импорт", exact: true }).click();
    const writing = page.waitForResponse(response => response.url().includes("/api/state/hours-drafts/") &&
      response.request().method() === "PUT");
    await page.getByLabel("Ставка в час").fill("12");
    await page.getByLabel("Ставка в час").fill("15");
    const draftWrite = await writing;
    expect(draftWrite.ok()).toBe(true);
    expect(new URL(draftWrite.url()).searchParams.get("projectId")).toBe(workspace.projectId);
    await expect.poll(async () => (await (await request.get(draftWrite.url())).json()).answers.rates[resourceId]?.amount).toBe(15);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByText("Личные черновики (1)", { exact: true }).click();
    await page.getByRole("button", { name: /^Продолжить · time-tracker-api_/ }).click();
    await page.getByRole("button", { name: /^(Внимание|Готово) · 1$/ }).click();
    await expect(page.getByLabel("Ставка в час")).toHaveValue("15");
    expect((await read()).resources).toEqual(first.resources);
    await page.getByRole("button", { name: "Подтвердить задачи", exact: true }).click();
    const rateOnlyReview = page.getByTestId("hours-import-result");
    await expect(rateOnlyReview).toContainText("Ставки");
    await expect(rateOnlyReview).toContainText("Сотрудники");
    await expect(rateOnlyReview).not.toContainText("Назначения и факт");
    expect((await read()).resourceRates).toEqual(first.resourceRates);
    await applyReview(page);
    await expect(page.getByRole("heading", { name: "Импорт Time Tracker", exact: true })).toBeHidden();
    const rateOnly = await read();
    expect(rateOnly.resources[0].hourlyRate).toBe(15);
    expect(rateOnly.assignments).toEqual(first.assignments);
    expect(rateOnly.tasksData).toEqual(first.tasksData);
    expect(rateOnly.importHistory).toHaveLength(first.importHistory.length + 1);
    expect(rateOnly.importHistory[0]).toMatchObject({
      previewHours: 0, actualHours: 0, previewAccruedAmount: 5, actualAccruedAmount: 5,
      receiptSummary: { appliedRowCount: 0, duplicateRowCount: 1, deltaSeconds: 0 },
    });
    await page.getByTestId("budget-import-history-rollback").click();
    await page.getByRole("button", { name: "Продолжить", exact: true }).click();
    await page.getByRole("button", { name: "Удалить импорт и откатить", exact: true }).click();
    await expect(page.getByTestId("import-rollback-step-2")).toBeHidden({ timeout: 60_000 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible();
    const reverted = await read();
    expect(reverted.importHistory).toEqual(first.importHistory);
    expect(reverted.resources).toEqual(first.resources);
    expect(reverted.resourceRates).toEqual(first.resourceRates);
    expect(reverted.assignments).toEqual(first.assignments);
    // Reopening an already imported period also stores the previous source in the draft.
    detailedReport = true;
    const savedDraft = page.waitForResponse(response => response.url().includes("/api/state/hours-drafts/") &&
      response.request().method() === "PUT" && response.request().headers()["content-encoding"] === "gzip");
    await chooseReport(page);
    const saved = await savedDraft;
    expect(saved.ok()).toBe(true);
    expect(saved.request().postDataBuffer()!.byteLength).toBeLessThan(1024 * 1024);
    const draftUrl = new URL(saved.url());
    expect(draftUrl.searchParams.get("projectId")).toBe(workspace.projectId);
    const storedDraft = await (await request.get(saved.url())).json();
    expect(JSON.stringify(storedDraft).length).toBeGreaterThan(1_634_954);
    expect(storedDraft.report.rows[0].sources).toHaveLength(seconds);
    await page.getByRole("button", { name: "Отменить", exact: true }).click();
    detailedReport = false;
    expect((await read()).importHistory).toEqual(first.importHistory);
    seconds = 1801;
    await chooseReport(page);
    await expect(page.getByRole("button",{name:"Подтвердить задачи",exact:true})).toBeDisabled();
    await acceptCorrections(page);
    await page.getByRole("button",{name:/^Внимание ·/}).click();
    await page.getByLabel("Ставка в час").fill("15");
    await page.getByRole("button", { name: "Дата начала ставки" }).click();
    const day = page.locator('[data-calendar-day-key="' + date + '"]');
    await day.click();
    await expect(day).toBeHidden();
    await page.getByRole("button",{name:"Подтвердить задачи",exact:true}).click();
    const previewResult=page.getByTestId("hours-import-result");
    await expect(previewResult).toContainText("Ставки");
    await expect(previewResult).toContainText("Сотрудники");
    expect((await read()).resourceRates).toEqual(first.resourceRates);
    expect((await read()).resources).toEqual(first.resources);
    await page.getByRole("button",{name:"Назад",exact:true}).click();
    await page.getByRole("button",{name:/^Внимание ·/}).click();
    await page.getByRole("button",{name:"Вернуть ставку"}).click();
    await page.getByLabel("Ставка в час").fill("15");
    await page.getByRole("button", { name: "Дата начала ставки" }).click();
    await day.click();
    const snapshot = async () => (await request.get(stateUrl)).json();
    const beforeRate = await snapshot();
    await finish(page);
    const applied = await snapshot();
    expect(applied.revision.projectRevision).toBe(beforeRate.revision.projectRevision + 1);
    expect(applied.state.resources[0].hourlyRate).toBe(15);
    expect(applied.state.resourceRates).toMatchObject([{ resourceId, hourlyRate: 15 }]);
    expect(total(applied.state)).toBe(1801);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible();
    await page.getByTestId("budget-import-history-rollback").click();
    await page.getByRole("button", { name: "Продолжить", exact: true }).click();
    await page.getByRole("button", { name: "Удалить импорт и откатить", exact: true }).click();
    await expect(page.getByTestId("import-rollback-step-2")).toBeHidden({ timeout: 60_000 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-app-ready")).toBeVisible();
    const restored = await snapshot();
    expect(restored.revision.projectRevision).toBe(applied.revision.projectRevision + 1);
    expect(restored.state.resourceRates).toEqual(first.resourceRates);
    expect(restored.state.resources).toEqual(first.resources);
    expect(total(restored.state)).toBe(3601);
    await chooseReport(page);
    await finish(page);
    expect(total(await read())).toBe(1801);
    seconds = 0;
    await chooseReport(page);
    await finish(page);
    const last = await read();
    expect(total(last)).toBe(0);
    expect(last.importHistory).toHaveLength(3);
    expect(last.importHistory.some((entry: { receiptSummary: { deltaSeconds: number } }) => entry.receiptSummary.deltaSeconds === -1801)).toBe(true);
    await page.getByTestId("budget-import-history-rollback").click();
    await page.getByRole("button", { name: "Продолжить", exact: true }).click();
    await page.getByRole("button", { name: "Удалить импорт и откатить", exact: true }).click();
    await expect(page.getByTestId("import-rollback-step-2")).toBeHidden({ timeout: 60_000 });
    expect(total(await read())).toBe(1801);
    // A mixed cell must wait for the same explicit sum/replace decision as the old wizard.
    const current = await (await request.get(stateUrl)).json();
    const mixed = { ...current.state, assignments: current.state.assignments.map((item: Record<string, unknown>) => ({ ...item, actualDaily: { [date]: 2 + 1801 / 3600 }, actualHours: 2 + 1801 / 3600 })) };
    expect((await request.put(stateUrl, { data: { state: mixed, viewState: current.viewState } })).ok()).toBe(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    seconds = 3600;
    await chooseReport(page);
    await expect(page.getByRole("button", { name: "Подтвердить задачи", exact: true })).toBeDisabled();
    await page.getByTestId("time-doctor-import-decision-row").getByRole("button", { name: "Проверить", exact: true }).click();
    await expect(page.getByTestId("time-doctor-import-decision-details")).toBeVisible();
    await page.locator("select").filter({ has: page.locator('option[value="sum"]') }).selectOption("sum");
    await finish(page);
    expect(total(await read())).toBe(10800);
    seconds = 1800;
    await chooseReport(page);
    await page.getByTestId("time-doctor-import-decision-row").getByRole("button", { name: "Проверить", exact: true }).click();
    await page.locator("select").filter({ has: page.locator('option[value="replace"]') }).selectOption("replace");
    await finish(page);
    expect(total(await read())).toBe(1800);
    // Restore the old completed-task step using an isolated fixture, then keep completion explicitly.
    const completed = await (await request.get(stateUrl)).json();
    expect((await request.put(stateUrl, { data: { state: { ...completed.state, tasksData: completed.state.tasksData.map((item: Record<string, unknown>) => ({ ...item, status: "done", progress: 100 })) }, viewState: completed.viewState } })).ok()).toBe(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    seconds = 2700;
    await chooseReport(page);
    await page.getByRole("button", { name: "Подтвердить задачи", exact: true }).click();
    await expect(page.getByText(/Завершённые задачи \(1\)/)).toBeVisible();
    await page.setViewportSize({ width: 390, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: "tmp/time-tracker-restore/completed-390.png" });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator("select").filter({ has: page.locator('option[value="keep-done"]') }).selectOption("keep-done");
    await page.getByRole("button", { name: "Подтвердить", exact: true }).click();
    await applyReview(page);
    await expect(page.getByRole("heading", { name: "Импорт Time Tracker", exact: true })).toBeHidden({ timeout: 60_000 });
    expect((await read()).tasksData[0].status).toBe("done");
    expect(total(await read())).toBe(2700);
    // The same task selection leads to the existing employee review screen for an unknown member.
    memberName = "New QA Employee"; memberId = "new-member"; taskName = "QA новая задача";
    await chooseReport(page);
    const incomingRow = page.getByTestId("time-doctor-import-decision-row").filter({ hasText: taskName });
    await incomingRow.getByRole("button", { name: "Проверить", exact: true }).click();
    const details = page.getByTestId("time-doctor-import-decision-details");
    await details.getByRole("combobox", { name: "Склеить с задачей" }).click();
    await details.getByRole("option", { name: "Создать новую задачу", exact: true }).click();
    await page.getByRole("button", { name: "Подтвердить задачи", exact: true }).click();
    await expect(page.getByRole("button", { name: "Подтвердить сотрудников", exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: "tmp/time-tracker-restore/staff-390.png" });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await acceptCorrections(page);
    await page.getByRole("button", { name: "Подтвердить сотрудников", exact: true }).click();
    // A vanished previous row may also require the unchanged completed-task decision screen.
    if (await page.getByRole("button", { name: "Подтвердить", exact: true }).isVisible()) await page.getByRole("button", { name: "Подтвердить", exact: true }).click();
    await applyReview(page);
    await expect(page.getByRole("heading", { name: "Импорт Time Tracker", exact: true })).toBeHidden({ timeout: 60_000 });
    expect((await read()).resources).toHaveLength(2);
    expect(total(await read())).toBe(2700);
    // Administrative corrections retain their original containers, even with historical custom IDs.
    memberName = "Polina Efremova"; memberId = "member"; taskName = "Daily"; seconds = 1;
    await chooseReport(page);
    await finish(page);
    let admin = await (await request.get(stateUrl)).json();
    expect(Math.round(admin.state.administrativeWorkloadFacts[0].hours * 3600)).toBe(1);
    expect((await request.put(stateUrl, { data: { state: { ...admin.state, administrativeWorkloadFacts: admin.state.administrativeWorkloadFacts.map((fact: Record<string, unknown>) => ({ ...fact, id: "qa-custom-admin" })) }, viewState: admin.viewState } })).ok()).toBe(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    seconds = 2;
    await chooseReport(page); await finish(page);
    admin = await (await request.get(stateUrl)).json();
    expect(admin.state.administrativeWorkloadFacts[0].id).toBe("qa-custom-admin");
    expect((await request.put(stateUrl, { data: { state: { ...admin.state, administrativeWorkloadFacts: admin.state.administrativeWorkloadFacts.map((fact: { hours: number }) => ({ ...fact, hours: fact.hours + 1 })) }, viewState: admin.viewState } })).ok()).toBe(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    seconds = 3600;
    await chooseReport(page);
    await expect(page.getByRole("button", { name: "Подтвердить задачи", exact: true })).toBeDisabled();
    await page.getByTestId("time-doctor-import-decision-row").getByRole("button", { name: "Проверить", exact: true }).click();
    await page.locator("select").filter({ has: page.locator('option[value="replace"]') }).selectOption("replace");
    await finish(page);
    expect((await read()).administrativeWorkloadFacts[0].hours).toBe(1);
    extraDay = true; seconds = 1;
    await chooseReport(page); await finish(page);
    const tiny = await read();
    expect(tiny.administrativeWorkloadFacts.reduce((sum: number, fact: { hours: number }) => sum + Math.round(fact.hours * 3600), 0)).toBe(2);
    const exactEntry = tiny.importHistory.find((entry: { receiptSummary: { deltaSeconds: number } }) => entry.receiptSummary.deltaSeconds === -3598);
    expect(exactEntry.previewAccruedAmount).toBe(-9.99);
    expect(exactEntry.actualAccruedAmount).toBe(-9.99);
    threeAdminTasks = true; extraDay = false;
    await chooseReport(page); await finish(page);
    const three = await read();
    expect(three.administrativeWorkloadFacts).toHaveLength(1);
    expect(three.administrativeWorkloadFacts[0].hours).toBe(0.00083333);
    expect(three.administrativeWorkloadFacts[0].provenance).toHaveLength(3);
    const prefixed = await request.get(`${process.env.QA_BACKEND_ORIGIN}/gant/api/state?projectId=${workspace.projectId}`);
    expect(prefixed.ok()).toBe(true);
    expect((await prefixed.json()).state.administrativeWorkloadFacts).toEqual(three.administrativeWorkloadFacts);
    for (const prefix of ["/api", "/gant/api"]) expect((await request.get(`${process.env.QA_BACKEND_ORIGIN}${prefix}/health`)).ok()).toBe(true);
    expect(errors).toEqual([]);
    expect(localRequests).toEqual([]);
    expect(connectionSaves).toBe(1);
    expect(rejectedReplacements).toBe(1);
    expect(disconnectWrites).toBe(1);
    // Inject a lost save acknowledgment and failed read-back; repeated confirmation may only read again.
    seconds = 2;
    await chooseReport(page);
    let writeRequests = 0;
    const matchState = (url: URL) => url.pathname.endsWith("/api/state") && url.searchParams.get("projectId") === workspace.projectId;
    await page.route(matchState, async route => {
      if (route.request().method() === "PATCH") writeRequests++;
      return route.fulfill({ status: 503, json: { error: "QA injected unavailable" } });
    });
    await acceptCorrections(page);
    await page.getByRole("button", { name: "Подтвердить задачи", exact: true }).click();
    await page.getByRole("button", { name: "Применить импорт", exact: true }).click();
    await expect(page.getByTestId("project-import-mutation-error")).toContainText("Сверка не подтверждена", { timeout: 30_000 });
    const verify = page.getByRole("button", { name: "Повторить сверку" });
    await expect(verify).toBeEnabled();
    expect(writeRequests).toBe(1);
    await verify.click();
    await expect(verify).toBeEnabled();
    expect(writeRequests).toBe(1);
    await page.unroute(matchState);
  });
});

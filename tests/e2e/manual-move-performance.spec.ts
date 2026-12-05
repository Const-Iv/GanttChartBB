import { test, expect, type Locator, type Page } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import type { serializeSnapshot } from "@/lib/api";
type ProjectSnapshotDto = ReturnType<typeof serializeSnapshot>;
import { openQaWorkspaceRoute, withQaWorkspaceViaApi } from "./helpers";

async function gripBar(page: Page, bar: Locator) {
  await expect(page.getByRole("button", { name: "Расчёт актуален", exact: true })).toBeVisible({
    timeout: 90_000,
  });
  await bar.evaluate((el) => {
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const scroller = el.closest("[data-gantt-scroll-container]")!;
    const barRect = el.getBoundingClientRect(),
      container = scroller.getBoundingClientRect();
    scroller.scrollLeft += barRect.x + barRect.width / 2 - container.x - container.width * 0.68;
  });
  await expect
    .poll(
      () =>
        bar.evaluate((el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          const hit = document.elementFromPoint(x + width / 2, y + height / 2);
          return hit?.closest("[data-gantt-bar]") === el;
        }),
      { timeout: 15_000 },
    )
    .toBe(true);
  const handle = bar.locator("[data-gantt-move-whole]");
  const grip = (await handle.count()) ? handle : bar;
  await grip.hover();
  const box = await grip.boundingBox();
  if (!box) throw new Error("Missing working bar");
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  return { x, y };
}

test("warmed Gantt drops on the December QA copy", async ({ page, request }) => {
  const fixture = process.env.QA_MANUAL_MOVE_FIXTURE;
  test.skip(!fixture, "Requires a local December export and the isolated QA runner.");
  expect(process.env.QA_E2E_DB_PATH).toContain("qa-db-runs");
  test.setTimeout(1_800_000);
  page.setDefaultTimeout(30_000);
  const input = JSON.parse(readFileSync(fixture!, "utf8")).state as ProjectSnapshotDto;
  await page.setViewportSize({ width: 1600, height: 900 });
  const count = Number(process.env.QA_MANUAL_MOVE_SAMPLES ?? 100);
  await withQaWorkspaceViaApi(page, request, async (w) => {
    const url = process.env.QA_BACKEND_ORIGIN + "/api/state?projectId=" + w.projectId;
    const initial = await (await request.get(url)).json();
    const ids = ["joint-k2-20261129-132", "joint-k2-20261129-133"];
    for (const id of ids) {
      const t = input.tasksData.find((t) => t.id === id)!;
      expect(t.dependencies).toHaveLength(0);
      expect(input.tasksData.some((t) => t.dependencies.some((d) => d.predecessorId === id))).toBe(false);
      expect(t.remainingHours).toBe(2.5);
      expect(input.assignments.filter((a) => a.taskId === id)).toHaveLength(1);
    }
    const state = { ...input, projectName: initial.state.projectName };
    const owner = input.assignments.find((a) => a.taskId === ids[0])!.resourceId;
    expect(input.assignments.find((a) => a.taskId === ids[1])!.resourceId).toBe(owner);
    const group = input.tasksData.find((t) => t.id === ids[0])!.groupId;
    const view = {
      ...initial.viewState,
      ganttGroupFilterIds: [group],
      ganttGroupFilterImplicitAll: false,
      ganttResourceFilterImplicitAll: false,
      ganttResourceFilterIds: [owner],
      ganttPresentationMode: "flat",
      ganttTimelineScale: "day",
      collapsedGroupIds: [],
      collapsedTopLevelEpicIds: [],
    };
    expect((await request.put(url, { data: { state, viewState: view }, timeout: 120_000 })).ok()).toBe(true);
    await openQaWorkspaceRoute(page, w);
    const scale = page.getByTestId("gantt-timeline-scale-switch");
    await scale.getByRole("button", { name: "Недели" }).click();
    await page.getByRole("button", { name: "перейдите к дням" }).click();
    await expect(scale.getByRole("button", { name: "Дни" })).toHaveAttribute("aria-pressed", "true");
    const dialog = page.getByRole("dialog", { name: "Перенос работы" });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const [series, id] of ids.entries()) {
      const samples: number[] = [],
        server: number[] = [];
      const bar = page.locator('[data-task-row-id="' + id + '"] [data-gantt-bar="true"]').first();
      let from = series ? "2026-12-28" : "2027-01-06";
      for (let i = -1; i < count; i++) {
        const to = series
          ? i % 2 === 0
            ? "2026-12-29"
            : "2026-12-30"
          : from === "2027-01-07"
            ? "2027-01-08"
            : "2027-01-07";
        if (!(await bar.count())) {
          const scroller = page.locator("[data-gantt-scroll-container]").first();
          const height = await scroller.evaluate((el) => el.scrollHeight);
          for (let top = 0; !(await bar.count()) && top < height; top += 650) {
            await scroller.evaluate((el, t) => {
              el.scrollTop = t;
            }, top);
            await page.waitForTimeout(70);
          }
        }
        await expect(bar).toHaveAttribute("data-working-day", from, { timeout: 90_000 });
        const { x, y } = await gripBar(page, bar);
        const dx = ((Date.parse(to) - Date.parse(from)) / 86400000) * 100;
        await page.mouse.move(x + dx, y, { steps: 3 });
        await page.evaluate(
          ({ id, to, series }) => {
            delete document.documentElement.dataset.moveFrame;
            window.addEventListener(
              "mouseup",
              (event) => {
                const started = event.timeStamp;
                const frame = () => {
                  const el = document.querySelector<HTMLElement>(
                    series
                      ? "dialog[open]"
                      : '[data-manual-task-id="' + id + '"][data-manual-working-day="' + to + '"]',
                  );
                  const bounds = el?.getBoundingClientRect();
                  const expected =
                    to === "2026-12-29"
                      ? "станет 6,15 ч при доступных 3,75 ч"
                      : "станет 6,2 ч при доступных 3,75 ч";
                  if (
                    el &&
                    el.checkVisibility() &&
                    bounds &&
                    bounds.bottom > 0 &&
                    bounds.top < innerHeight &&
                    (!series ||
                      (el.textContent?.includes(to) &&
                        el.textContent.includes(expected) &&
                        [...el.querySelectorAll("button")].some(
                          (b) => b.textContent === "Перенести с перегрузкой",
                        )))
                  ) {
                    document.documentElement.dataset.moveFrame = String(performance.now() - started);
                  } else requestAnimationFrame(frame);
                };
                requestAnimationFrame(frame);
              },
              { once: true, capture: true },
            );
          },
          { id, to, series },
        );
        const accept = series === 0 || i === count - 1;
        let started = Date.now();
        const receipt = accept
          ? page
              .waitForResponse(
                (r) =>
                  r.request().method() === "PATCH" &&
                  r.url().includes("/api/state?") &&
                  !!r.request().postData()?.includes("manual-move-"),
                { timeout: 90_000 },
              )
              .then((response) => ({ response, ms: Date.now() - started }))
          : null;
        await page.mouse.up();
        await page.waitForFunction(
          () => document.documentElement.dataset.moveFrame !== undefined,
          {},
          { timeout: 90_000 },
        );
        const ms = await page.evaluate(() => Number(document.documentElement.dataset.moveFrame));
        if (i >= 0) samples.push(ms);
        if (!accept) await dialog.getByRole("button", { name: "Отмена" }).click();
        else {
          if (series) {
            started = Date.now();
            await dialog.getByRole("button", { name: "Перенести с перегрузкой", exact: true }).click();
          }
          const ack = await receipt!;
          expect(ack.response.ok()).toBe(true);
          if (i >= 0) server.push(ack.ms);
          await expect(page.getByText("Перенос сохранён.", { exact: true })).toBeVisible({ timeout: 90_000 });
          await expect(bar).toHaveAttribute("data-working-day", to);
          await expect(page.getByRole("button", { name: "Расчёт актуален", exact: true })).toBeVisible({
            timeout: 90_000,
          });
          from = to;
        }
        if (i % 10 === 0) console.log("manual move", series, i, Math.round(ms));
      }
      const result = {
        url: page.url(),
        rows: input.tasksData.length,
        series: series ? "overload" : "free",
        samples,
        serverMs: server,
        under100: samples.filter((n) => n <= 100).length,
        p95: [...samples].sort((a, b) => a - b)[Math.ceil(samples.length * 0.95) - 1],
        errors,
      };
      mkdirSync("tmp/manual-move-measures", { recursive: true });
      writeFileSync("tmp/manual-move-measures/" + result.series + ".json", JSON.stringify(result, null, 2));
      expect.soft(result.under100).toBeGreaterThanOrEqual(Math.ceil(count * 0.95));
    }
    expect(errors).toEqual([]);
  });
});

for (const scenario of [
  {
    root: "joint-k2-20261129-095",
    fixed: "bb6-deliver-k2-usa",
    fixedDay: "2027-02-12",
    day: "2027-02-15",
    descendants: 2,
  },
  {
    root: "k2-current-20261129-C21-078",
    fixed: "task-scenario-1793721430591-278-1",
    fixedDay: "2026-12-11",
    day: "2026-12-14",
    descendants: 193,
  },
])
  test(
    "linked manual move on a branch of " + scenario.descendants + " successors",
    async ({ page, request }) => {
      const fixture = process.env.QA_MANUAL_MOVE_FIXTURE;
      test.skip(!fixture, "Requires the local December export.");
      expect(process.env.QA_E2E_DB_PATH).toContain("qa-db-runs");
      test.setTimeout(300_000);
      page.setDefaultTimeout(20_000);
      const input = JSON.parse(readFileSync(fixture!, "utf8")).state as ProjectSnapshotDto;
      const { root, fixed, fixedDay, day, descendants } = scenario;
      const before = input.tasksData.find((t) => t.id === root)!;
      await page.setViewportSize({ width: 1440, height: 950 });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await withQaWorkspaceViaApi(page, request, async (w) => {
        const url = process.env.QA_BACKEND_ORIGIN + "/api/state?projectId=" + w.projectId;
        const load = async () => (await request.get(url)).json();
        const initial = await load();
        const data = {
          ...input,
          projectName: initial.state.projectName,
          tasksData: input.tasksData.map((t) =>
            t.id === fixed
              ? {
                  ...t,
                  constraintType: "MSO",
                  constraintDate: fixedDay,
                  constraintMetadata: {
                    version: 1,
                    kind: "external",
                    origin: "qa",
                    reason: "Закреплённое начало",
                  },
                }
              : t.id === root && descendants > 2
                ? {
                    ...t,
                    status: "todo",
                    progress: 0,
                    actualStart: null,
                    actualFinish: null,
                    segments: t.segments?.map((s) => ({ ...s, status: "todo" })),
                  }
                : t,
          ),
          assignments: input.assignments.map((a) =>
            a.taskId === root && descendants > 2 ? { ...a, actualDaily: {}, actualHours: 0 } : a,
          ),
        };
        const resource = input.assignments.find((a) => a.taskId === root)?.resourceId;
        const view = {
          ...initial.viewState,
          ganttGroupFilterImplicitAll: false,
          ganttGroupFilterIds: [before.groupId],
          ganttResourceFilterImplicitAll: !resource,
          ganttResourceFilterIds: resource ? [resource] : [],
          ganttPresentationMode: "flat",
          ganttTimelineScale: "day",
          collapsedGroupIds: [],
          collapsedTopLevelEpicIds: [],
        };
        expect(
          (await request.put(url, { data: { state: data, viewState: view }, timeout: 120_000 })).ok(),
        ).toBe(true);
        const seeded = await load();
        const completed = new Map<string, unknown>(
          seeded.state.tasksData
            .filter((t: { status: string }) => t.status === "done")
            .map((t: { id: string }) => [t.id, t]),
        );
        await openQaWorkspaceRoute(page, w);
        const scroller = page.locator("[data-gantt-scroll-container]").first(),
          selector = '[data-task-row-id="' + root + '"]';
        const bar = page.locator(selector + " [data-gantt-bar]").first();
        const height = await scroller.evaluate((el) => el.scrollHeight);
        for (let top = 0; !(await bar.count()) && top < height; top += 650) {
          await scroller.evaluate((el, t) => {
            el.scrollTop = t;
          }, top);
          await page.waitForTimeout(80);
        }
        await expect(bar).toHaveAttribute("data-working-day", before.startDate!.slice(0, 10));
        const { x, y } = await gripBar(page, bar);
        await page.mouse.move(x + 12, y);
        const dx = ((Date.parse(day) - Date.parse(before.startDate!.slice(0, 10))) / 86400000) * 100;
        await scroller.evaluate((el, px) => {
          el.scrollLeft += px;
        }, dx);
        await page.mouse.move(x, y);
        const started = Date.now();
        await page.mouse.up();
        const dialog = page.getByRole("dialog", { name: "Перенос работы" });
        const chain = dialog
          .locator("section")
          .filter({ has: page.getByRole("heading", { name: "Всю цепочку" }) });
        const keep = dialog
          .locator("section")
          .filter({ has: page.getByRole("heading", { name: "Сохранить даты соседей" }) });
        const fixedName = data.tasksData.find((t) => t.id === fixed)!.name;
        const reason = chain
          .locator("p")
          .filter({ hasText: fixedName + " — действует условие MSO" })
          .first();
        await expect(reason).toBeVisible({ timeout: 90_000 });
        await expect(keep.locator('button[title="' + fixed + '"]')).toHaveCount(1);
        await expect(keep.getByRole("button", { name: /^Снять перечисленные связи/ })).toBeVisible();
        const choiceMs = Date.now() - started;
        await page.setViewportSize({ width: 390, height: 900 });
        if (descendants > 2) await dialog.getByRole("textbox").fill(fixedName);
        await reason.getByRole("button").click();
        await expect(page.getByTestId("task-drawer")).toHaveAttribute("data-task-id", fixed);
        await page.getByRole("button", { name: "Вернуться к вариантам" }).click();
        await expect(reason.getByRole("button")).toBeFocused();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const at = Date.now();
        const ack = page.waitForResponse(
          (r) => r.request().method() === "PATCH" && !!r.request().postData()?.includes("manual-move-"),
        );
        await keep.getByRole("button", { name: /^Снять перечисленные связи/ }).click();
        expect((await ack).ok()).toBe(true);
        const serverMs = Date.now() - at;
        await expect(page.getByText("Перенос сохранён.", { exact: true })).toBeVisible({ timeout: 90_000 });
        const after = await load();
        for (const t of after.state.tasksData)
          if (completed.has(t.id)) expect(t).toEqual(completed.get(t.id));
        expect(after.revision.projectRevision).toBe(seeded.revision.projectRevision + 1);
        expect(after.state.tasksData.find((t: { id: string }) => t.id === root).manualStartDay).toBe(day);
        expect(
          after.state.tasksData
            .find((t: { id: string }) => t.id === fixed)
            .dependencies.some((d: { predecessorId: string }) => d.predecessorId === root),
        ).toBe(false);
        expect(errors).toEqual([]);
        mkdirSync("tmp/manual-move-measures", { recursive: true });
        writeFileSync(
          "tmp/manual-move-measures/branch-" + descendants + ".json",
          JSON.stringify(
            {
              url: page.url(),
              rows: input.tasksData.length,
              descendants,
              root,
              fixed,
              choiceMs,
              serverMs,
              errors,
            },
            null,
            2,
          ),
        );
      });
    },
  );

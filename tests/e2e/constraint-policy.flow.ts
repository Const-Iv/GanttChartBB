import { expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { openQaWorkspaceRoute, openTaskDrawerForTaskId, closeTaskDrawer, seedDrawerRegressionQaState, withQaWorkspaceViaApi } from "./helpers";

test("constraint provenance: existing editor, reload, external conflict and ordinary replan", async ({ page, request }) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(15_000);
  const artifactDir = `tmp/constraint-policy-browser/${Date.now()}`;
  mkdirSync(artifactDir, { recursive: true });
  const errors: string[] = [];
  page.on("response", async response => {
    if (response.status() >= 400) console.log("QA response", response.status(), response.request().method(), response.url(), (await response.text()).slice(0, 1000));
  });
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    if (!process.env.QA_E2E_DB_PATH || !process.env.QA_BACKEND_ORIGIN) throw new Error("Isolated runtime required");
    await seedDrawerRegressionQaState(request, workspace);
    const url = `${process.env.QA_BACKEND_ORIGIN}/api/state?projectId=${encodeURIComponent(workspace.projectId!)}`;
    const load = async () => (await request.get(url)).json();
    const initial = await load();
    const day = "2026-08-03";
    const work = { ...initial.state.tasksData[0], id: "qa-constraint", name: "QA Привязка", startDate: day,
      duration: 1, isParent: false, parentId: null, isCollapsed: false, level: 0, status: "todo", progress: 0,
      work: 4, remainingHours: 4, workPlan: { source: "manual" }, taskTypeId: null, segments: [], dependencies: [],
      assignedResources: ["qa-r"], plannedDailyHours: { [day]: 4 }, constraintType: "MSO", constraintDate: day,
      constraintMetadata: { version: 1, kind: "planning", origin: "owner_legacy_group_20260909", reason: "Старая дата" } };
    const seeded = { ...initial.state, projectStartDate: day, tasksData: [work],
      resources: [{ id: "qa-r", firstName: "QA", lastName: "Исполнитель", roleId: null, color: "#000000", maxUnits: 40, hourlyRate: 10, isActive: true }],
      assignments: [{ taskId: work.id, resourceId: "qa-r", units: 100, actualHours: 0 }], workNorms: [], resourceRates: [], resourceCalendars: [] };
    expect((await request.put(url, { data: { state: seeded, viewState: initial.viewState } })).ok()).toBe(true);
    await openQaWorkspaceRoute(page, workspace);
    await openTaskDrawerForTaskId(page, work.id);
    const drawer = page.getByTestId("task-drawer");
    await drawer.getByRole("button", { name: "📅 MSO", exact: true }).click();
    const choice = page.getByRole("button", { name: "MSOНачать точно", exact: true });
    await expect(choice).toBeVisible();
    await choice.focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await load()).state.tasksData[0].constraintMetadata?.kind).toBe("external");
    await page.keyboard.press("Escape");
    await closeTaskDrawer(page);
    await page.reload();
    await openTaskDrawerForTaskId(page, work.id);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(drawer.getByRole("button", { name: "📅 MSO", exact: true })).toBeVisible();
    await page.screenshot({ path: `${artifactDir}/external-reload-390.png` });
    expect((await load()).state.tasksData[0].constraintMetadata.origin).toBe("constraint_editor");
    await closeTaskDrawer(page);
    const calculate = async () => {
      await page.goto(`/gant/p/${encodeURIComponent(workspace.projectId!)}/?tab=planning`);
      await expect(page.getByTestId("period-planning-panel")).toBeVisible({ timeout: 60_000 });
      await page.getByTestId("period-kind-custom").click();
      // This scenario replans unfinished work even when its old dates precede the period.
      await page.getByTestId("period-planning-freeze-boundary").uncheck();
      await expect(page.getByTestId("period-planning-freeze-boundary")).not.toBeChecked();
      await page.getByTestId("period-planning-budget-total").fill("10000");
      await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
      await page.getByTestId("period-planning-preview").click();
    };
    await calculate();
    await expect(page.getByRole("button", { name: "Применить вариант", exact: true })).toBeDisabled();
    await page.getByText(/Данные и история:/).click();
    const constraintIssue = page.getByTestId("planning-optimization-scroll-body")
      .getByRole("listitem").filter({ hasText: /^Задача «QA Привязка»/ });
    await expect(constraintIssue).toBeVisible();
    await expect(constraintIssue).toContainText("обязательная дата 2026-08-03, MSO");
    await page.screenshot({ path: `${artifactDir}/external-conflict.png` });
    await page.getByRole("dialog", { name: /Расчёт плана/ }).getByRole("button", { name: "Назад", exact: true }).click();
    await expect(page.getByRole("dialog", { name: /Расчёт плана/ })).toBeHidden();
    await page.waitForTimeout(1200);
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено", { timeout: 30_000 });
    await page.goto("about:blank");
    const current = await load();
    current.state.tasksData[0].constraintMetadata = work.constraintMetadata;
    expect((await request.put(url, { data: { state: current.state, viewState: current.viewState } })).ok()).toBe(true);
    await page.setViewportSize({ width: 1346, height: 900 });
    await calculate();
    const apply = page.getByRole("button", { name: "Применить вариант", exact: true });
    await expect(apply).toBeEnabled({ timeout: 60_000 });
    await page.screenshot({ path: `${artifactDir}/ordinary-preview.png` });
    await apply.click();
    await expect(page.getByRole("dialog", { name: /Расчёт плана/ })).toBeHidden({ timeout: 60_000 });
    const applied = (await load()).state;
    expect(applied.tasksData[0].constraintType).toBe("ASAP");
    expect(applied.tasksData[0].constraintMetadata).toEqual(work.constraintMetadata);
    expect(applied.tasksData[0].planningHistory.beforeReplan.constraintType).toBe("MSO");
    expect(applied.tasksData[0].work).toBe(4);
    expect(Object.values(applied.tasksData[0].plannedDailyHours).reduce((sum: number, hours) => sum + Number(hours), 0)).toBe(4);
    expect(Object.keys(applied.tasksData[0].plannedDailyHours).every(date => date > day)).toBe(true);
    await page.reload();
    expect((await load()).state.tasksData[0].constraintMetadata).toEqual(work.constraintMetadata);
    expect(errors).toEqual([]);
    writeFileSync(`${artifactDir}/evidence.json`, JSON.stringify({ url: page.url(), database: process.env.QA_E2E_DB_PATH,
      assertions: ["external-editor-reload", "390px", "explicit-conflict", "ordinary-replan-apply-reload", "hours-preserved"], errors }, null, 2));
  });
});

for (const width of [1366, 390]) {
  test("manual schedule move at " + width + "px", async ({ page, request }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", message => {
      if (message.type() === "error" && !message.text().includes("net::ERR_CONNECTION_RESET")) errors.push(message.text());
    });
    await withQaWorkspaceViaApi(page, request, async w => {
      expect(process.env.QA_E2E_DB_PATH).toContain("qa-db-runs");
      await seedDrawerRegressionQaState(request, w);
      const url = process.env.QA_BACKEND_ORIGIN + "/api/state?projectId=" + w.projectId;
      const load = async () => (await request.get(url)).json();
      const initial = await load();
      const make = (id: string, day: string, constraintType = "ASAP") => ({ ...initial.state.tasksData[0],
        id, name: id, startDate: day, duration: 1, groupId: initial.state.groups[0].id, parentId: null,
        isParent: false, level: 0, progress: 0, status: "todo", actualStart: null, actualFinish: null,
        workPlan: { source: "manual" }, work: 2, remainingHours: 2, taskTypeId: null,
        dependencies: [], segments: [], constraintType, constraintDate: day, plannedDailyHours: { [day]: 2 } });
      const day = (n: number) => "2026-12-" + n;
      const pub = { ...make("Публикация", day(17)), constraintDate: null,
        dependencies: ["Текст", "Макет"].map(id => ({ predecessorId: id, type: "FS", lag: 1 })) };
      const state = { ...initial.state, projectStartDate: day(14),
        tasksData: [make("Текст", day(14)), make("Макет", day(16)), pub, make("Условие", day(16), "SNET"),
          {...make("Остаток",day(14)),status:"in-progress",work:6,remainingHours:4,actualStart:day(14),
            plannedDailyHours:{[day(14)]:2,[day(16)]:2,[day(21)]:2}},
          make("Перенос часов",day(14)), {...make("Загрузка",day(16)),work:8,remainingHours:8,plannedDailyHours:{[day(16)]:8}}],
        resources:[{id:"owner",firstName:"Исполнитель",lastName:"",isActive:true,maxUnits:40,hourlyRate:100,roleId:null,color:"#000000"}],
        assignments:[...["Перенос часов","Загрузка"].map(taskId=>({taskId,resourceId:"owner",units:100,actualHours:0})),
          {taskId:"Остаток",resourceId:"owner",units:0,actualHours:2,actualDaily:{[day(14)]:2}}],
        resourceLoads:[],resourceCalendars:[],workNorms:[] };
      expect((await request.put(url, { data: { state, viewState: initial.viewState } })).ok()).toBe(true);
      await openQaWorkspaceRoute(page, w);
      const chooseDay = async (id: string, date: string) => {
        await openTaskDrawerForTaskId(page, id);
        await page.getByTestId("gantt-task-start-date-input").click();
        await page.locator('[data-calendar-day-key="' + date + '"]').click();
      };
      const dialog = page.getByRole("dialog", { name: "Перенос работы" });
      await chooseDay("Условие", day(15));
      await expect(dialog).toContainText("SNET");
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await closeTaskDrawer(page);
      await chooseDay("Условие", day(17));
      await expect.poll(async () => (await load()).state.tasksData.find((t: { id: string }) => t.id === "Условие")?.manualStartDay).toBe(day(17));
      await expect(page.getByText("Перенос сохранён.", {exact:true})).toBeVisible();
      await closeTaskDrawer(page);
      await chooseDay("Остаток",day(14));
      await expect(dialog).toContainText("после выполненной работы");
      await page.keyboard.press("Escape");
      await closeTaskDrawer(page);
      await chooseDay("Остаток",day(18));
      await expect.poll(async () => (await load()).state.tasksData.find((t:{id:string})=>t.id==="Остаток")?.manualStartDay).toBe(day(18));
      const remaining = (await load()).state;
      const taskWithFacts = remaining.tasksData.find((t:{id:string})=>t.id==="Остаток");
      expect(taskWithFacts.plannedDailyHours).toEqual({[day(18)]:2,[day(23)]:2});
      expect(taskWithFacts.actualStart.slice(0,10)).toBe(day(14));
      expect(remaining.assignments.find((a:{taskId:string})=>a.taskId==="Остаток").actualDaily).toEqual({[day(14)]:2});
      await closeTaskDrawer(page);
      const editRemote = async (id: string, patch: Record<string,unknown>) => {
        const current = await load();
        const original = current.state.tasksData.find((t: {id:string})=>t.id===id);
        const change = await request.patch(url,{data:{project:{name:state.projectName,startDate:state.projectStartDate},
          write:{changeId:"remote-"+crypto.randomUUID(),baseProjectRevision:current.revision.projectRevision},
          changes:{tasks:{upsert:[{...original,...patch}]}}}});
        expect(change.ok()).toBe(true);
      };
      await chooseDay("Перенос часов",day(16));
      await expect(dialog).toContainText("станет 10 ч");
      await editRemote("Загрузка",{work:12,remainingHours:12,plannedDailyHours:{[day(16)]:12}});
      await dialog.getByRole("button",{name:"Перенести с перегрузкой"}).click();
      await expect(dialog).toContainText("При первом выборе");
      await expect(dialog).toContainText("10 ч");
      await expect(dialog).toContainText("станет 14 ч");
      await editRemote("Перенос часов",{dependencies:[{predecessorId:"Макет",type:"FS",lag:2}]});
      await dialog.getByRole("button",{name:"Перенести с перегрузкой"}).click();
      await expect(dialog).toContainText("ждёт «Макет»");
      await expect(dialog.getByRole("button",{name:"Перенести с перегрузкой"})).toHaveCount(0);
      await dialog.getByRole("button",{name:"Открыть задачу"}).first().click();
      await expect(page.getByTestId("task-drawer")).toHaveAttribute("data-task-id","Макет");
      await closeTaskDrawer(page);
      const chainStart = Date.now();
      await chooseDay("Текст", day(15));
      await expect(dialog).toContainText(day(18));
      const chainSize = 2, chainEdges = 2;
      console.log("QA chain decision", {width, movedTasks:chainSize, inputEdges:chainEdges, choiceMs:Date.now()-chainStart});
      const ids: string[] = [];
      await page.route("**/api/state?*", async route => {
        const id = route.request().postDataJSON()?.write?.changeId;
        if (route.request().method() === "PATCH" && id?.startsWith("manual-move-")) {
          ids.push(id); await route.fetch(); await route.abort("connectionreset"); return;
        }
        await route.continue();
      });
      await page.route("**/api/state/manual-move/**", route => route.fulfill({ json: { outcome: "unknown" } }));
      const chainConfirmAt = Date.now();
      await dialog.getByRole("button", { name: "Перенести всю цепочку" }).click();
      await expect(page.getByRole("button", { name: "Проверить исход попытки" })).toBeVisible();
      expect(ids).toHaveLength(1);
      console.log("QA chain confirmation", {width, movedTasks:chainSize, inputEdges:chainEdges, confirmedMs:Date.now()-chainConfirmAt});
      const later = await load();
      const publication = later.state.tasksData.find((t: {id:string}) => t.id === "Публикация");
      expect(publication.manualStartDay).toBe(day(18));
      const unrelated = later.state.tasksData.find((t: {id:string}) => t.id === "Условие");
      expect(unrelated.constraintDate.slice(0,10)).toBe(day(16));
      const response = await request.patch(url, { data: { project: { name: state.projectName, startDate: state.projectStartDate },
        write: { changeId: "foreign-" + width, baseProjectRevision: later.revision.projectRevision },
        changes: { tasks: { upsert: [{ ...unrelated, name: "Поздняя правка" }] } } } });
      expect(response.ok()).toBe(true);
      await page.goto("about:blank");
      const reopened = await page.context().newPage();
      await reopened.setViewportSize({width,height:900});
      await openQaWorkspaceRoute(reopened, w);
      await expect(reopened.getByText("Перенос сохранён.", {exact:true})).toBeVisible();
      await reopened.close();
      expect(ids).toHaveLength(1);
      expect((await load()).state.tasksData.find((t: {id:string}) => t.id === "Условие").name).toBe("Поздняя правка");
      expect(errors).toEqual([]);
    });
  });
}

for (const width of [1366, 390]) {
  test("trial capacity in both scenario rows at " + width + "px", async ({ page, request }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await withQaWorkspaceViaApi(page, request, async workspace => {
      expect(process.env.QA_E2E_DB_PATH).toContain("qa-db-runs");
      await seedDrawerRegressionQaState(request, workspace);
      const api = process.env.QA_BACKEND_ORIGIN + "/api";
      const query = "?projectId=" + workspace.projectId;
      const load = async () => (await (await request.get(api + "/state" + query)).json()).state;
      const initial = await load();
      const day = "2026-12-14";
      const resources = Array.from({length: 14}, (_, i) => ({ id: "worker-" + i, firstName: "Сотрудник " + i,
        lastName: "", isActive: true, maxUnits: 40, hourlyRate: 10, color: "#327080", roleId: null }));
      const resourceId = resources[0].id;
      const state = { ...initial, projectStartDate: day, resources, tasksData: [], assignments: [], resourceCalendars: [],
        resourceLoads: resources.flatMap(r => [{id:"base-" + r.id, resourceId:r.id, effectiveDate:"2026-12-01", maxUnits:r.id==="worker-13"?36:40},
          {id:"later-" + r.id, resourceId:r.id, effectiveDate:"2026-12-21", maxUnits:38}]),
        administrativeWorkloadNorms: resources.map(r => ({ id:"admin-" + r.id, resourceId:r.id, effectiveDate:"2026-12-01",
          mode:"hours", fixedWeeklyHours:2.5, capacityPercent:0, dailyHoursPerWorkingDay:0, weeklyCategoryHours:0, otherWeeklyHours:0 })),
        taskTypes: [{ id:"type-text", name:"Текст", defaultUnits:1, preferredRoleIds:[] }],
        workNorms: [{ id:"norm", taskTypeId:"type-text", unitCount:1, minutesPerUnit:120 }], epicTemplates:[] };
      expect((await request.put(api + "/state" + query, { data: {state} })).ok()).toBe(true);
      const histories = async () => {
        const {resourceLoads, administrativeWorkloadNorms} = await load();
        return {resourceLoads, administrativeWorkloadNorms};
      };
      const before = await histories();
      const name = "План на декабрь";
      const create = await request.post(api + "/scenarios" + query, {data:{name, startDate:day,
        lines: [{id:"first",title:"Текст",taskTypeId:"type-text",units:1,assignments:[{resourceId}]},
          {id:"second",title:"Макет",taskTypeId:"type-text",units:1,epicId:"epic",epicName:"Публикация",assignments:[{resourceId}]}]}});
      expect(create.ok()).toBe(true);
      const id = (await create.json()).scenario.id;
      const scenario = async () => (await (await request.get(api + "/scenarios/" + id + query)).json()).scenario;
      await openQaWorkspaceRoute(page, workspace);
      const openEditor = async () => {
        await page.getByRole("button", {name:"Сценарии",exact:true}).click();
        await page.getByText(name,{exact:true}).locator("xpath=ancestor::div[contains(@class,'border')][1]").getByTitle("Редактировать",{exact:true}).click();
        const header = page.getByRole("row").filter({has:page.getByTitle("Название эпика",{exact:true})});
        await expect(header).toBeVisible();
        const expand = header.getByRole("button",{name:"Развернуть",exact:true});
        if (await expand.count()) await expand.click();
      };
      const fields = page.getByTitle("Пробная норма сценария, ч/нед",{exact:true});
      const save = page.getByRole("main").getByRole("button",{name:"Сохранить",exact:true});
      await openEditor();
      await expect(fields).toHaveCount(2);
      await expect(fields.first()).toHaveValue("40:00");
      await fields.first().fill("32");
      await fields.first().press("Tab");
      await expect(fields.last()).toHaveValue("32:00");
      await page.getByRole("button",{name:"Сделать расчёт по сценарию",exact:true}).click();
      await expect(page.getByRole("main").getByText("Расчёт актуален",{exact:true})).toBeVisible();
      await save.click();
      await expect.poll(async () => (await scenario()).planningConstraint?.trialWeeklyHours).toEqual({[resourceId]:32});
      const card = page.getByText(name,{exact:true}).locator("xpath=ancestor::div[contains(@class,'border')][1]");
      await card.getByTitle("Сделать сценарий рабочим и сохранить baseline-план").click();
      const confirmation = page.getByRole("checkbox",{name:"Понимаю, что все текущие задачи будут заменены"});
      await confirmation.check();
      await page.getByRole("button",{name:"Подтвердить перенос",exact:true}).click();
      await expect.poll(async () => (await load()).tasksData.length, {timeout:30000}).toBeGreaterThan(0);
      expect(await histories()).toEqual(before);
      await page.reload();
      await openEditor();
      await expect(fields.first()).toHaveValue("32:00");
      await fields.last().locator("xpath=ancestor::td[1]").getByRole("button",{name:"Сбросить пробу"}).click();
      await expect(fields.first()).toHaveValue("40:00");
      await save.click();
      await expect.poll(async () => (await scenario()).planningConstraint?.trialWeeklyHours).toEqual({});
      expect(await histories()).toEqual(before);
      await page.getByTestId("project-tab-dict").click();
      await page.getByRole("button", {name:"Команда",exact:true}).click();
      await page.locator('[aria-controls="team-actions-worker-0"]').click();
      await page.locator('[aria-controls="team-editor-worker-0"]').click();
      const section = page.getByRole("region", {name:"Редактор загрузки"});
      const change = async (value: string) => {
        await section.getByLabel(/^Дата загрузки/).fill("14.12.26");
        await section.getByLabel(/^Новая загрузка/).fill(value);
        await section.getByRole("button", {name:"Обновить"}).click();
      };
      await change("40,0");
      await expect(section.getByLabel(/^Новая загрузка/)).toHaveValue("");
      expect(await histories()).toEqual(before);
      await change("35");
      const confirm = page.getByRole("button",{name:"Подтвердить",exact:true});
      if (await confirm.count()) await confirm.click();
      await expect.poll(async () => (await histories()).resourceLoads.length).toBe(29);
      const changed = await histories();
      expect(changed.administrativeWorkloadNorms).toEqual(before.administrativeWorkloadNorms);
      expect(changed.resourceLoads.filter((r: {resourceId:string}) => r.resourceId === resourceId)
        .sort((a: {effectiveDate:string}, b: {effectiveDate:string}) => a.effectiveDate.localeCompare(b.effectiveDate))
        .map((r: {effectiveDate:string;maxUnits:number}) => [r.effectiveDate.slice(0,10),r.maxUnits]))
        .toEqual([["2026-12-01",40],["2026-12-14",35],["2026-12-21",38]]);
      await change("35");
      await expect(section.getByLabel(/^Новая загрузка/)).toHaveValue("");
      expect(await histories()).toEqual(changed);
      expect((await load()).resources.find((r:{id:string})=>r.id==="worker-13").maxUnits).toBe(40);
      expect(errors).toEqual([]);
    });
  });
}

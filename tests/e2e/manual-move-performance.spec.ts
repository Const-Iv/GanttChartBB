import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import type { serializeSnapshot } from "@/lib/api";
type ProjectSnapshotDto = ReturnType<typeof serializeSnapshot>;
import { openQaWorkspaceRoute, openTaskDrawerForTaskId, withQaWorkspaceViaApi } from "./helpers";

test("warmed Gantt drops on the December QA copy", async ({page, request}) => {
  const fixture = process.env.QA_MANUAL_MOVE_FIXTURE;
  test.skip(!fixture, "Requires a local December export and the isolated QA runner.");
  expect(process.env.QA_E2E_DB_PATH).toContain("qa-db-runs");
  test.setTimeout(1_800_000);
  page.setDefaultTimeout(30_000);
  const input = JSON.parse(readFileSync(fixture!, "utf8")).state as ProjectSnapshotDto;
  const samples: number[] = [];
  const decisions: number[] = [];
  await page.setViewportSize({width: 1600, height: 900});
  await withQaWorkspaceViaApi(page, request, async w => {
    const url = process.env.QA_BACKEND_ORIGIN + "/api/state?projectId=" + w.projectId;
    const initial = await (await request.get(url)).json();
    const [leaf, regular] = input.tasksData.filter(t => t.status === "todo" && !t.isParent && input.assignments.some(a=>a.taskId===t.id)).slice(0,2);
    const workerId = input.assignments.find(a=>a.taskId===regular.id)!.resourceId;
    const group = "qa-measure-group";
    const day = "2026-12-03";
    const state = {...input, projectName: initial.state.projectName,
      groups: [{...input.groups[0],id:group,name:"Замер",order:-1}, ...input.groups.map((g,i)=>({...g,name:"Группа " + i}))],
      tasksData: input.tasksData.map((t,i) => t.id !== leaf.id && t.id !== regular.id ? {...t,name:"Работа " + i, isCollapsed:!!t.isParent} : {
        ...t,name:"Перенос "+i,groupId:group,parentId:null,level:0,order:0,startDate:day,constraintType:t.id===leaf.id?"MSO":"ASAP",constraintDate:day,
        constraintMetadata:t.id===leaf.id?{version:1,kind:"external",origin:"constraint_editor",reason:"Условие"}:null,taskTypeId:null,workPlan:{source:"manual"}, segments:[], breakDates:[],
        manualWorkingDates:[], duration:1, work:2, remainingHours:2, plannedDailyHours:{[day]:2} }),
      resourceCalendars: input.resourceCalendars.map(c=>c.resourceId===workerId?{...c,exceptions:[...c.exceptions,
        {id:"qa-away",startDate:"2026-12-04",endDate:"2026-12-10",type:"vacation"}]}:c),
      resources: input.resources.map((r,i)=>({...r,firstName:"Сотрудник",lastName:String(i)})),
    };
    expect((await request.put(url,{data:{state,viewState:initial.viewState},timeout:120_000})).ok()).toBe(true);
    await openQaWorkspaceRoute(page,w);
    const scale = page.getByTestId("gantt-timeline-scale-switch");
    await scale.getByRole("button",{name:"Недели"}).click();
    await page.getByRole("button",{name:"перейдите к дням"}).click();
    await expect(scale.getByRole("button",{name:"Дни"})).toHaveAttribute("aria-pressed","true");
    const dialog = page.getByRole("dialog",{name:"Перенос работы"});
    const count = Number(process.env.QA_MANUAL_MOVE_SAMPLES ?? 100);
    for (let i = -1; i < count; i++) {
      const id = i % 2 ? leaf.id : regular.id;
      const bar = page.locator('[data-task-row-id="' + id + '"] [data-gantt-bar="true"]').first();
      await expect(bar).toBeAttached({timeout:90000});
      await bar.evaluate(el => el.scrollIntoView({block:"center",inline:"center"}));
      const box = await bar.boundingBox();
      if (!box) throw new Error("Missing task bar.");
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x + (i % 2 === 0 ? 100 : 200), y, {steps: 3});
      await page.evaluate(() => {
        const sample = document.documentElement.dataset;
        delete sample.firstMoveFrame;
        window.addEventListener("mouseup", event => {
          const start = event.timeStamp;
          sample.dropAt = String(start);
          const frame = () => {
            const status = [...document.querySelectorAll<HTMLElement>('[role="status"],dialog[open]')].find(el => {
              const rect = el.getBoundingClientRect();
              return rect.width && rect.height && rect.top < innerHeight && rect.bottom > 0
                && el.matches("dialog[open]") && /действует условие|при доступных/.test(el.textContent ?? "");
            });
            if (status) sample.firstMoveFrame = String(performance.now()-start);
            else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        }, {capture:true,once:true});
      });
      await page.mouse.up();
      await expect(dialog).toContainText(id === leaf.id ? "MSO" : "при доступных",{timeout:90000});
      await page.waitForFunction(() => document.documentElement.dataset.firstMoveFrame !== undefined);
      const timings = await page.evaluate(() => ({first:Number(document.documentElement.dataset.firstMoveFrame),
        result:performance.now()-Number(document.documentElement.dataset.dropAt)}));
      expect(Number.isFinite(timings.first)).toBe(true);
      if (i >= 0) { samples.push(timings.first); decisions.push(timings.result); }
      await dialog.getByRole("button",{name:"Отмена"}).click();
    }
    const sorted = [...samples].sort((a,b)=>a-b);
    const result = {url:page.url(),rows:input.tasksData.length, assignments:input.assignments.length, employees:input.resources.length,
      samples,decisionMs:decisions,under100:samples.filter(ms=>ms<=100).length,p95:sorted[Math.ceil(samples.length*.95)-1]};
    mkdirSync("tmp/manual-move-measures",{recursive:true});
    writeFileSync("tmp/manual-move-measures/drop.json",JSON.stringify(result,null,2));
    expect(result.under100).toBeGreaterThanOrEqual(Math.ceil(count*.95));
  });
});

test("linked manual move on the historical QA copy", async ({page,request}) => {
  const fixture = process.env.QA_MANUAL_MOVE_FIXTURE;
  test.skip(!fixture, "Requires a local December export and the isolated QA runner.");
  expect(process.env.QA_E2E_DB_PATH).toContain("qa-db-runs");
  test.setTimeout(180_000);
  const input = JSON.parse(readFileSync(fixture!, "utf8")).planBaselines[0].state as ProjectSnapshotDto;
  const source = input.tasksData[1];
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    let failOnce = true;
    Worker.prototype.postMessage = function(message, ...rest: [(StructuredSerializeOptions | Transferable[])?]) {
      if (failOnce && message?.intent?.taskId) {
        failOnce = false;
        throw new DOMException("Test worker dispatch failure");
      }
      Reflect.apply(post,this,[message,...rest]);
    };
  });
  await page.setViewportSize({width:1366,height:900});
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await withQaWorkspaceViaApi(page,request,async w=>{
    const url = process.env.QA_BACKEND_ORIGIN + "/api/state?projectId=" + w.projectId;
    const initial = await (await request.get(url)).json();
    const state = {...input,projectName:initial.state.projectName,
      tasksData:input.tasksData.map((t,i)=>({...t,name:"Работа "+i,isCollapsed:false})),
      groups:input.groups.map((g,i)=>({...g,name:"Группа "+i,isCollapsed:false})),
      resources:input.resources.map((r,i)=>({...r,firstName:"Сотрудник",lastName:String(i)}))};
    const viewState = {...initial.viewState,ganttGroupFilterIds:[source.groupId],ganttGroupFilterImplicitAll:false,
      ganttPresentationMode:"flat",ganttTimelineScale:"day",collapsedGroupIds:[],collapsedTopLevelEpicIds:[]};
    expect((await request.put(url,{data:{state,viewState}})).ok()).toBe(true);
    await openQaWorkspaceRoute(page,w);
    await openTaskDrawerForTaskId(page,source.id);
    await page.getByTestId("gantt-task-start-date-input").click();
    const day = "2026-11-06";
    await page.locator('[data-calendar-day-key="'+day+'"]').click();
    const retry = page.getByRole("button",{name:"Повторить расчёт переноса"});
    await expect(retry).toBeVisible();
    const beforeRetry = await (await request.get(url)).json();
    expect(beforeRetry.state.tasksData.some((t:{manualStartDay?:string})=>t.manualStartDay)).toBe(false);
    const start = Date.now();
    await retry.click();
    const dialog = page.getByRole("dialog",{name:"Перенос работы"});
    const chain = dialog.locator("section").filter({has:page.getByRole("heading",{name:"Всю цепочку"})});
    await expect(chain.getByRole("button",{name:"Перенести всю цепочку"})).toBeVisible({timeout:60_000});
    const rows = await chain.locator("li").count();
    expect(rows).toBe(5);
    const choiceMs = Date.now()-start;
    const confirmAt = Date.now();
    await chain.getByRole("button",{name:"Перенести всю цепочку"}).click();
    await expect(page.getByText("Перенос сохранён.",{exact:true})).toBeVisible({timeout:90_000});
    const savedMs = Date.now()-confirmAt;
    const after = await (await request.get(url)).json();
    expect(after.state.tasksData.filter((t:{manualStartDay?:string})=>t.manualStartDay).length).toBe(rows);
    expect(after.state.tasksData.find((t:{id:string})=>t.id===source.id).manualStartDay).toBe(day);
    expect(errors).toEqual([]);
    mkdirSync("tmp/manual-move-measures",{recursive:true});
    writeFileSync("tmp/manual-move-measures/chain.json",JSON.stringify({
      url:page.url(),rows:input.tasksData.length,edges:input.tasksData.reduce((sum,t)=>sum+t.dependencies.length,0),
      moved:rows,retryAfterError:true,choiceMs,savedMs,errors},null,2));
  });
});

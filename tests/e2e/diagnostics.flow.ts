import { expect, test } from "@playwright/test";
import path from "node:path";
import { buildSync } from "esbuild";
import diagnosticStore from "../../backend/src/diagnostics/store";
import { openQaWorkspaceRoute, seedTimelineHelicopterQaState, withQaWorkspaceViaApi } from "./helpers";
const { queryDiagnostics } = diagnosticStore as {
  queryDiagnostics: (options: { directory: string; project: string; limit: number }) => Promise<{
    events: Array<{ event: string; startedAt?: string; action?: string; fields?: string[]; objects?: string[]; operationId?: string; requestId?: string; outcome: string; direction?: string; source: string; code?: string; actionIds?: string[] }>;
    sink: { state: string };
  }>;
};

test("Diagnostics: real edit, undo, calculation and import failure leave a private connected history", async ({ page, request }) => {
  test.setTimeout(180000);
  const dbPath = process.env.QA_E2E_DB_PATH;
  if (!dbPath) throw new Error("Diagnostics oracle requires an isolated QA DB");
  const directory = process.env.DIAGNOSTICS_DIR ?? path.resolve(`${dbPath}.diagnostics`);
  const runtimeErrors: string[] = [];
  page.on("pageerror", error => runtimeErrors.push(error.message));
  await withQaWorkspaceViaApi(page, request, async workspace => {
    if (!workspace.projectId) throw new Error("Missing isolated project");
    await seedTimelineHelicopterQaState(request, workspace);
    await openQaWorkspaceRoute(page, workspace);
    const title = page.locator("[data-task-row-id='qa-epic-1'] [data-gantt-task-name-trigger='true']").first();
    const storedName = async () => {
      const response = await request.get(process.env.QA_BACKEND_ORIGIN + "/api/state?projectId=" + workspace.projectId);
      expect(response.ok()).toBeTruthy();
      return (await response.json()).state.tasksData.find((row: { id: string }) => row.id === "qa-epic-1")?.name;
    };
    await expect(title).toBeVisible({ timeout: 60000 });
    const original = await title.innerText();
    expect(original).toBe("QA Epic 1");
    const history = () => queryDiagnostics({ directory, project: workspace.projectId!, limit: 1000 });
    const undo = process.platform === "darwin" ? "Meta+z" : "Control+z";
    await page.keyboard.press(undo);
    await expect.poll(async () => (await history()).events.some(event =>
      event.event === "history.finished" && event.direction === "undo" && event.outcome === "noop"
    ), { timeout: 30000 }).toBe(true);
    await expect(title).toHaveText(original);
    expect(await storedName()).toBe(original);
    await title.click();
    const editor = page.locator("[data-gantt-task-name-editor='true']").first();
    await editor.fill("DIAGNOSTIC_PRIVATE_TITLE");
    await editor.press("Enter");
    await expect.poll(storedName).toBe("DIAGNOSTIC_PRIVATE_TITLE");
    await expect.poll(async () => (await history()).events.some(event => event.event === "autosave.finished"), { timeout: 30000 }).toBe(true);
    await page.locator("header").first().click({ position: { x: 5, y: 5 } });
    await page.keyboard.press(undo);
    await expect(title).toHaveText(original);
    await expect.poll(storedName).toBe(original);
    await expect.poll(async () => (await history()).events.some(event => event.event === "history.finished" && event.direction === "undo" && event.outcome === "success"), { timeout: 30000 }).toBe(true);
    await page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+z" : "Control+Shift+z");
    await expect(title).toHaveText("DIAGNOSTIC_PRIVATE_TITLE");
    await expect.poll(storedName).toBe("DIAGNOSTIC_PRIVATE_TITLE");
    await expect.poll(async () => (await history()).events.some(event => event.event === "history.finished" && event.direction === "redo"), { timeout: 30000 }).toBe(true);
    const recalculate = page.getByTestId("project-header-recalculate");
    await expect(recalculate).toBeEnabled(); await recalculate.click();
    await expect.poll(async () => (await history()).events.some(event => event.event === "planning.finished" && event.outcome === "success"), { timeout: 30000 }).toBe(true);
    await page.locator("header").first().getByRole("button", { name: "Загрузить", exact: true }).click();
    const dialog = page.getByTestId("load-state-dialog"); await expect(dialog).toBeVisible();
    await dialog.locator('input[type="file"]').setInputFiles({ name: "invalid-workspace.json", mimeType: "application/json", buffer: Buffer.from('{"version":2,"state":{"projectName":"DIAGNOSTIC_PRIVATE_IMPORT"}}') });
    await expect.poll(async () => (await history()).events.some(event => event.event === "import.error"), { timeout: 30000 }).toBe(true);
    const result = await history();
    expect(result.events.some(event => event.action === "fileSelected" && event.outcome === "success")).toBe(true);
    expect(result.events.some(event => event.action === "fileCheck" && event.code === "SAVED_STATE_PAYLOAD_INVALID")).toBe(true);
    const rename = result.events.find(event => event.action === "rename" && event.fields?.includes("name"));
    expect(rename?.objects?.[0]).toMatch(/^[a-f0-9]{32}$/);
    const starts = result.events.filter(event => event.event === "autosave.started"
      || event.event === "autosave.finished" && Boolean(event.startedAt));
    expect(starts.some(event => event.actionIds?.includes(rename!.operationId!))).toBe(true);
    expect(result.events.some(event => event.action === "undo" && event.actionIds?.includes(rename!.operationId!))).toBe(true);
    expect(result.events.some(event => event.action === "recalculate")).toBe(true);
    const autosave = result.events.find(event => event.event === "autosave.finished")!;
    expect(result.events.some(event => event.source === "server" && event.operationId === autosave.operationId && event.event === "request.finished")).toBe(true);
    expect(starts.some(event => Boolean(event.actionIds?.length))).toBe(true);
    expect(JSON.stringify(result)).not.toContain("DIAGNOSTIC_PRIVATE");
    expect(result.sink.state).toBe("ready");
    expect(runtimeErrors).toEqual([]);
    await page.screenshot({ path: "tmp/diagnostics-browser-oracle.png" });

    await dialog.getByRole("button", { name: "Закрыть", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await page.route("**/api/state?**", route => ["PATCH", "POST"].includes(route.request().method()) ? route.abort("failed") : route.continue());
    await title.click(); await editor.fill("DIAGNOSTIC_PRIVATE_NETWORK"); await editor.press("Enter");
    await expect.poll(async () => (await history()).events.some(event => event.event === "autosave.error" && event.outcome === "unknown"), { timeout: 30000 }).toBe(true);
    await page.unroute("**/api/state?**");
    await page.evaluate(() => { setTimeout(() => { throw new Error("DIAGNOSTIC_PRIVATE_CRASH"); }, 0); });
    await expect.poll(async () => (await history()).events.some(event => event.event === "client.error"), { timeout: 30000 }).toBe(true);
    expect(runtimeErrors).toEqual(["DIAGNOSTIC_PRIVATE_CRASH"]);
    expect(JSON.stringify(await history())).not.toContain("DIAGNOSTIC_PRIVATE");

    // Benchmark the same pure client buffer in the browser, without contacting any application endpoint.
    const bundle = buildSync({ entryPoints: ["src/lib/diagnostics.ts"], bundle: true, write: false, format: "iife", globalName: "QaDiagnosticBuffer" }).outputFiles[0].text;
    const benchmark = await page.context().newPage();
    try {
      await benchmark.goto("about:blank"); await benchmark.addScriptTag({ content: bundle });
      const metrics = await benchmark.evaluate(async () => {
        const library = (window as unknown as { QaDiagnosticBuffer: typeof import("../../src/lib/diagnostics") }).QaDiagnosticBuffer;
        let now = Date.now(); let bytes = 0; let uuidCounter = 0; const enabled: number[] = []; const disabled: number[] = [];
        const client = library.createClientDiagnostics({ uuid: () => `00000000-0000-4000-8000-${String(++uuidCounter).padStart(12, "0")}`, now: () => now,
          send: async (projectId, events) => { bytes += new TextEncoder().encode(JSON.stringify({ projectId, events })).length; return 202; } });
        for (const active of [false, true]) {
          client.setIdentity(active ? "fixture" : null);
          client.setProject("qa-project");
          for (let i = 0; i < 100; i++) {
            const start = performance.now();
            client.action({ event: "workspace.edit", counts: { tasks: 3000 } }, "qa-project");
            const link = client.writeLink("qa-project", `change-${i}`);
            client.emit({ event: "autosave.started", ...link });
            client.emit({ event: "client.request", ...link, status: 200 });
            client.emit({ event: "autosave.finished", ...link, projectRevision: i });
            (active ? enabled : disabled).push(performance.now() - start);
            now += 5001; await client.flush();
          }
        }
        return { bytesPerAction: bytes / 100, maxEnabledMs: Math.max(...enabled), maxDisabledMs: Math.max(...disabled) };
      });
      expect(metrics.bytesPerAction).toBeLessThanOrEqual(2048);
      expect(metrics.maxEnabledMs).toBeLessThan(50);
      console.log("DIAGNOSTICS_BROWSER_METRICS", JSON.stringify(metrics));
    } finally { await benchmark.close(); }
  });
});

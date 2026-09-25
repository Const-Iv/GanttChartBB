import { expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { withQaWorkspaceViaApi, seedTimelineHelicopterQaState, openQaWorkspaceRoute } from "./helpers";
import type { PlanningOptimizationReceipt } from "../../src/lib/planning-optimization/types";

test("period progress: all candidates, controls, continuation, stop, resume and reload", async ({ page, request }) => {
  test.skip(!process.env.QA_E2E_DB_PATH, "Requires the isolated QA database");
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  const artifacts = `tmp/plan-progress-20260921/browser-${Date.now()}`;
  mkdirSync(artifacts, { recursive: true });
  await withQaWorkspaceViaApi(page, request, async workspace => {
    await seedTimelineHelicopterQaState(request, workspace);
    const origin = process.env.QA_BACKEND_ORIGIN!;
    const stateUrl = `${origin}/api/state?projectId=${workspace.projectId}`;
    const seeded = await (await request.get(stateUrl)).json();
    const leaf = seeded.state.tasksData.find((task: { isParent: boolean }) => !task.isParent);
    const tasks = Array.from({ length: 10 }, (_, index) => ({ ...leaf, id: `qa-progress-${index}`,
      name: `QA Progress ${index}`, progress: 0, work: 8 + index, parentId: null, level: 0, order: index }));
    const seedResponse = await request.put(stateUrl, { data: { state: { ...seeded.state, tasksData: tasks,
      assignments: tasks.map(task => ({ ...seeded.state.assignments[0], taskId: task.id })) }, viewState: seeded.viewState } });
    expect(seedResponse.ok()).toBe(true);
    await openQaWorkspaceRoute(page, workspace, "planning");
    await page.getByTestId("period-kind-custom").click();
    await page.getByTestId("period-planning-budget-total").fill("1000000");
    await expect(page.getByTestId("workspace-save-status-label")).toHaveText("Сохранено");
    const before = (await (await request.get(stateUrl)).json()).state;
    await page.getByTestId("period-planning-preview").click();
    const dialog = page.getByTestId("planning-optimization-workspace");
    const stateLabel = dialog.getByTestId("planning-progress-state");
    await expect(stateLabel).toHaveText("Проверка всех вариантов завершена", { timeout: 120_000 });
    const originalId = new URL(page.url()).searchParams.get("optimizationRunId")!;
    const runUrl = (id: string) => `${origin}/api/planning-optimization-runs/${id}`;
    const full = (await (await request.get(`${runUrl(originalId)}?projectId=${workspace.projectId}`)).json()).item;
    const receipt = full.receipt as PlanningOptimizationReceipt;
    const manifest = receipt.searchQuality!.plannedCandidates!;
    expect(manifest.length).toBeGreaterThan(8);
    const lastId = manifest.at(-1)!.candidateId;
    expect(lastId).toContain("legacy");
    const results: unknown[] = [];
    const check = async (label: string, expectedIds: Set<string>, complete: boolean) => {
      const groups = new Map<number, string[]>();
      for (const candidate of manifest) {
        const wip = candidate.activeBlockLimitPerResource;
        if (wip !== null) groups.set(wip, [...(groups.get(wip) ?? []), candidate.candidateId]);
      }
      const completeWip = [...groups.values()].filter(ids => ids.every(id => expectedIds.has(id))).length;
      await expect(dialog.getByTestId("planning-progress-checked")).toHaveText(`Проверено вариантов: ${expectedIds.size} из ${manifest.length}`);
      await expect(dialog.getByTestId("planning-progress-wip")).toHaveText(`Полностью проверено WIP: ${completeWip} из ${groups.size}`);
      const proofCache = full.receipt.periodExplanations ?? full.checkpoint.periodExplanations;
      const valid = full.checkpoint.evaluations.filter((item: { candidateId: string; valid: boolean; semanticStateHash: string }) => {
        const proof = proofCache.explanations[proofCache.candidates[item.candidateId]];
        return expectedIds.has(item.candidateId) && item.valid && proof?.status === "ready" && proof.candidateSemanticHash === item.semanticStateHash;
      }).length;
      await expect(dialog.getByTestId("planning-progress-valid")).toHaveText(`Допустимых результатов: ${valid}`);
      const width = await dialog.getByTestId("planning-optimization-progress-line").locator("div").evaluate(el => el.style.width);
      expect(Number.parseFloat(width)).toBe(complete ? 100 : Math.min(99, Math.floor(expectedIds.size / manifest.length * 100)));
      if (complete) await expect(stateLabel).toHaveText("Проверка всех вариантов завершена");
      else await expect(dialog).not.toContainText("Расчёт завершён");
      const counts = await dialog.locator('[data-testid^="planning-progress-"]').allTextContents();
      results.push({ label, url: page.url(), counts, width });
      await page.screenshot({ path: `${artifacts}/${label}.png`, fullPage: true });
      return counts;
    };
    await check("complete", new Set(manifest.map(item => item.candidateId)), true);
    await page.reload();
    await check("complete-reload", new Set(manifest.map(item => item.candidateId)), true);

    const inspectAndStop = async (label: string, ids: Set<string>, navigate: () => Promise<unknown>) => {
      let waiting = false;
      let release!: () => void;
      let finish!: () => void;
      const gate = new Promise<void>(resolve => { release = resolve; });
      const handled = new Promise<void>(resolve => { finish = resolve; });
      const pattern = "**/planning-optimization-runs/*/checkpoint?*";
      await page.route(pattern, async route => {
        waiting = true;
        await gate;
        const currentId = new URL(page.url()).searchParams.get("optimizationRunId")!;
        const current = await request.get(`${runUrl(currentId)}?projectId=${workspace.projectId}`);
        await route.fulfill({ status: 200, contentType: "application/json", body: await current.text() });
        finish();
      });
      try {
        await navigate();
        await expect.poll(() => waiting, { timeout: 60_000 }).toBe(true);
        await expect(stateLabel).toHaveText("Поиск продолжается");
        await check(`${label}-running`, ids, false);
        await dialog.getByRole("button", { name: "Остановить", exact: true }).click();
        release();
        await handled;
        await expect(stateLabel).toHaveText("Поиск остановлен. Результаты сохранены");
        return await check(label, ids, false);
      } finally {
        release();
        await page.unroute(pattern);
      }
    };

    // Create saved, isolated checkpoint fixtures from this actual search. The project is never applied.
    const restoreStage = async (label: string, count: number, continuation = false) => {
      const runId = `planning-qa-progress-${label}-${Date.now()}`;
      const checkpoint = structuredClone(full.checkpoint);
      const ids = new Set(manifest.slice(0, count).map(item => item.candidateId));
      checkpoint.runId = runId;
      checkpoint.evaluations = checkpoint.evaluations.filter((item: { candidateId: string }) => ids.has(item.candidateId));
      checkpoint.nextCandidateIndex = count;
      checkpoint.activeCandidateId = null;
      checkpoint.activeContinuation = null;
      checkpoint.executionState = "paused_progress";
      checkpoint.completeness = "partial";
      checkpoint.validity = "partial_valid";
      checkpoint.capWasPauseReason = true;
      checkpoint.stopCode = null;
      checkpoint.runCounters.uniqueCandidates = count;
      if (continuation) {
        const active = checkpoint.evaluations.at(-1);
        active.needsContinuation = true;
        checkpoint.activeCandidateId = active.candidateId;
        ids.delete(active.candidateId);
      }
      const stored = await request.put(`${runUrl(runId)}/checkpoint?projectId=${workspace.projectId}`, { data: {
        writerId: "qa-progress", expectedCheckpointRevision: 0, writerLeaseSeconds: 1,
        inputFingerprint: checkpoint.inputFingerprint, projectRevision: checkpoint.projectRevision,
        methodologyVersion: checkpoint.methodologyVersion, registryVersion: checkpoint.registryVersion,
        policyVersion: checkpoint.policyVersion, executionState: checkpoint.executionState,
        validity: checkpoint.validity, completeness: checkpoint.completeness, checkpoint, receipt: null,
      } });
      expect(stored.ok(), await stored.text()).toBe(true);
      await request.post(`${runUrl(runId)}/release?projectId=${workspace.projectId}`, { data: { writerId: "qa-progress" } });
      const selectedId = count > 0 ? manifest[0].candidateId : null;
      const counts = await inspectAndStop(label, ids, () => page.goto(`/gant/p/${workspace.projectId}/?tab=planning&planningOptimization=period&optimizationRunId=${runId}${selectedId ? `&optimizationCandidateId=${encodeURIComponent(selectedId)}` : ""}`));
      await page.reload();
      await expect(stateLabel).toHaveText("Поиск остановлен. Результаты сохранены");
      await expect(dialog.getByRole("button", { name: "Продолжить", exact: true })).toBeEnabled();
      expect(await check(`${label}-reload`, ids, false)).toEqual(counts);
      if (selectedId) expect(new URL(page.url()).searchParams.get("optimizationCandidateId")).toBe(selectedId);
      return ids;
    };
    await restoreStage("initial", 0);
    await restoreStage("intermediate", Math.floor(manifest.length / 2));
    await restoreStage("continuation", manifest.length, true);
    await restoreStage("control-pending", manifest.length - 1);
    await page.setViewportSize({ width: 390, height: 844 });
    await check("narrow-control", new Set(manifest.slice(0, -1).map(item => item.candidateId)), false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.reload();
    await expect(stateLabel).toHaveText("Поиск остановлен. Результаты сохранены");
    await dialog.getByRole("button", { name: "Продолжить", exact: true }).click();
    await expect(stateLabel).toHaveText("Проверка всех вариантов завершена", { timeout: 60_000 });
    await check("resumed-complete", new Set(manifest.map(item => item.candidateId)), true);
    expect((await (await request.get(stateUrl)).json()).state).toEqual(before);
    expect(errors).toEqual([]);
    writeFileSync(`${artifacts}/evidence.json`, JSON.stringify({ results, errors, projectUnchanged: true }, null, 2));
  });
});

import { useCallback, useEffect, useRef, useState } from "react";
import { loadProjectState, ProjectWriteError, readManualMoveOutcome, saveProjectChanges } from "@/lib/api";
import { canPreviewIndependentMove, previewManualMove, moveConsequences, type MoveIntent, type MoveOption } from "./manualMove";
import { MAX_LEVELING_ALLOCATION_DAYS, MAX_LEVELING_ITERATIONS } from "@/lib/schedule/levelingGuard";
import { normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";
import type { ProjectSnapshot } from "@/lib/types";
import { shouldUseProjectCalculationWorker, type ProjectCalculationInputSnapshot, type ProjectCalculationResult } from "@/lib/calculation/projectCalculation";

type Draft = { intent: MoveIntent; options: MoveOption[]; previous?: MoveOption };
export function moveCalculationInput(state: Pick<ProjectSnapshot, "tasksData" | "groups" | "assignments" | "resources" | "resourceLoads" | "resourceCalendars" | "administrativeWorkloadNorms" | "projectStartDate" | "workNorms" | "planningPolicy">): ProjectCalculationInputSnapshot {
  const { tasksData, groups, assignments, resources, resourceLoads, resourceCalendars, projectStartDate, workNorms } = state;
  return { tasksData, groups, assignments, resources, resourceLoads, resourceCalendars, projectStartDate, workNorms,
    planningPolicy: normalizeProjectPlanningPolicy(state.planningPolicy),
    administrativeWorkloadNorms: state.administrativeWorkloadNorms ?? [],
    shouldUseLightweightResourceCalcs: state.tasksData.length * Math.max(1, state.assignments.length) > 8000,
    maxLevelingIterations: MAX_LEVELING_ITERATIONS, maxAllocationDays: MAX_LEVELING_ALLOCATION_DAYS };
}

export function useManualMove({ projectId, username, ready, drain, apply, readEditGeneration }: {
  projectId: string; username: string | null; ready: boolean;
  readEditGeneration: () => number;
  drain: () => Promise<void>; apply: (state: ProjectSnapshot, revision: number) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [retryIntent, setRetryIntent] = useState<MoveIntent | null>(null);
  const busy = useRef(false);
  const prefix = "ganttbb:move:" + JSON.stringify([projectId, username]) + ":";
  const scope = useRef(prefix);
  useEffect(() => { scope.current = prefix; setRetryIntent(null); setDraft(null); setMessage(""); setPending(false);
    return () => { scope.current = ""; }; }, [prefix]);
  const worker = useRef<Worker | null>(null);
  const workerTasks = useRef<ProjectCalculationInputSnapshot | null>(null);
  const rejectWorker = useRef<((reason: Error) => void) | null>(null);
  useEffect(() => () => {
    worker.current?.terminate();
    worker.current = null;
    workerTasks.current = null;
    rejectWorker.current?.(new Error("Проект закрыт."));
  }, [prefix]);
  const calculate = useCallback(async (input: ProjectCalculationInputSnapshot, intent: MoveIntent, baseline?: ProjectCalculationResult) => {
    if ((baseline && canPreviewIndependentMove(input)) || !shouldUseProjectCalculationWorker(input)) return previewManualMove(input, intent, baseline);
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const active = worker.current ??= new Worker(new URL("../../workers/manualMove.worker.ts", import.meta.url));
    const reuse = workerTasks.current === input;
    workerTasks.current = input;
    return new Promise<MoveOption[]>((resolve, reject) => {
      rejectWorker.current = reject;
      active.onmessage = ({ data }) => {
        rejectWorker.current = null;
        if (data.error) reject(new Error(data.error));
        else resolve(data.options);
      };
      active.onerror = () => {
        active.terminate(); worker.current = null; workerTasks.current = null;
        reject(new Error("Не удалось рассчитать перенос. Выберите дату ещё раз."));
      };
      try {
        active.postMessage({ intent, input: reuse ? undefined : input });
      } catch {
        workerTasks.current = null;
        rejectWorker.current = null;
        reject(new Error("Не удалось запустить расчёт переноса."));
      }
    });
  }, []);
  const pendingIds = useCallback(() => Object.keys(localStorage).filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length)), [prefix]);
  const recover = useCallback(async () => {
    const ids = pendingIds();
    if (!ids.length || busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      await drain();
      for (const id of ids) {
        const outcome = await readManualMoveOutcome(projectId, id);
        if (scope.current !== prefix) return;
        if (outcome === "unknown") { setMessage("Исход переноса пока неизвестен."); continue; }
        const generation = readEditGeneration();
        const loaded = await loadProjectState(projectId);
        if (scope.current !== prefix) return;
        if (!loaded?.state) throw new Error("Не удалось открыть актуальный проект.");
        if (generation !== readEditGeneration()) {
          setMessage("Есть новые локальные изменения. Проверьте исход после их сохранения.");
          continue;
        }
        apply(loaded.state, loaded.revision.projectRevision);
        localStorage.removeItem(prefix + id);
        setMessage(outcome === "saved" ? "Перенос сохранён." : "Перенос отклонён. Можно выбрать дату заново.");
      }
    } catch { setMessage("Не удалось проверить сохранение."); }
    finally { busy.current = false; if (scope.current === prefix) setPending(Boolean(pendingIds().length)); }
  }, [apply, drain, pendingIds, prefix, projectId, readEditGeneration]);
  useEffect(() => { if (ready) void recover(); }, [ready, recover]);

  const commit = useCallback(async (intent: MoveIntent, chosen: MoveOption) => {
    if (busy.current || chosen.blocks.length || pendingIds().length) return;
    busy.current = true;
    setDraft(null);
    const proposed = chosen.dates.find(task => task.id === intent.taskId);
    setMessage("По расчёту — " + (proposed?.day ?? intent.day) + ". Проверяем перенос…");
    try {
      await drain();
      for (let attempt = 0; attempt < 3; attempt++) {
        const generation = readEditGeneration();
        const loaded = await loadProjectState(projectId);
        if (scope.current !== prefix) return;
        if (!loaded?.state) throw new Error("Не удалось проверить актуальный план.");
        const options = await calculate(moveCalculationInput(loaded.state), intent);
        if (scope.current !== prefix) return;
        if (generation !== readEditGeneration()) { await drain(); continue; }
        const current = options.find(o => o.chain === chosen.chain);
        if (!current || current.blocks.length || moveConsequences(current) !== moveConsequences(chosen)) {
          apply(loaded.state, loaded.revision.projectRevision);
          setDraft({ intent, options, previous: chosen });
          setMessage("");
          return;
        }
        const id = "manual-move-" + crypto.randomUUID();
        localStorage.setItem(prefix + id, "pending");
        setMessage("Сохраняем перенос…");
        try {
          await saveProjectChanges({ write: { changeId: id, baseProjectRevision: loaded.revision.projectRevision, businessTouched: true },
            project: { name: loaded.state.projectName, startDate: loaded.state.projectStartDate },
            changes: { tasks: { upsert: current.writes } } }, projectId, { transportFallback: false });
        } catch (error) {
          if (error instanceof ProjectWriteError && error.status >= 400 && error.status < 500) {
            localStorage.removeItem(prefix + id);
            if (error.code === "PROJECT_REVISION_CONFLICT") continue;
            throw error;
          }
        }
        if (scope.current !== prefix) return;
        busy.current = false;
        await recover();
        return;
      }
      setMessage("Проект меняется во время переноса. Выберите дату ещё раз.");
    } catch (error) {
      if (scope.current === prefix) setMessage(error instanceof Error ? error.message : "Не удалось сохранить перенос.");
    } finally { busy.current = false; }
  }, [apply, calculate, drain, pendingIds, prefix, projectId, readEditGeneration, recover]);

  const begin = useCallback((intent: MoveIntent, input: ProjectCalculationInputSnapshot, baseline: ProjectCalculationResult) => {
    if (busy.current || pendingIds().length) { setMessage("Проверяем сохранение предыдущего переноса."); void recover(); return; }
    busy.current = true;
    setRetryIntent(null);
    setMessage("Выбранная дата — " + intent.day + ". Проверяем последствия…");
    void calculate(input, intent, baseline).then(options => {
      if (scope.current !== prefix) return;
      busy.current = false;
      const first = options[0];
      if (options.length === 1 && !first.blocks.length && !first.risks.length && !first.warnings.length) void commit(intent, first);
      else { setMessage(""); setDraft({ intent, options }); }
    }).catch(error => {
      busy.current = false;
      if (scope.current === prefix) {
        setMessage(error instanceof Error ? error.message : "Не удалось рассчитать перенос.");
        setRetryIntent(intent);
      }
    });
  }, [calculate, commit, pendingIds, prefix, recover]);
  return { draft, setDraft, message, setMessage, pending, recover, commit, begin, retryIntent };
}

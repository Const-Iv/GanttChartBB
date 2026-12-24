import { recordDiagnosticAction, recordCommand } from "@/lib/diagnostics";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  closeManualMoveAttempt,
  loadProjectRevision,
  loadProjectState,
  ProjectWriteError,
  readManualMoveOutcome,
  saveProjectChanges,
} from "@/lib/api";
import {
  canPreviewIndependentMove,
  previewManualMove,
  moveConsequences,
  type MoveIntent,
  type MoveOption,
} from "./manualMove";
import { MAX_LEVELING_ALLOCATION_DAYS, MAX_LEVELING_ITERATIONS } from "@/lib/schedule/levelingGuard";
import { normalizeProjectPlanningPolicy } from "@/lib/projectPlanningPolicy";
import { formatDateKey } from "@/lib/schedule/dates";
import type { Task, ProjectSnapshot } from "@/lib/types";
import {
  shouldUseProjectCalculationWorker,
  type ProjectCalculationInputSnapshot,
  type ProjectCalculationResult,
} from "@/lib/calculation/projectCalculation";

function savedPlacement(task: Task) {
  return {
    id: task.id,
    name: task.name,
    day: formatDateKey(task.startDate),
    manual: task.manualStartDay ?? null,
    finish: task.duration,
    hours: task.plannedDailyHours ?? {},
    dependencies: task.dependencies,
    segments: task.segments?.map((s) => [s.id, formatDateKey(s.startDate), s.duration, s.loadHours]) ?? [],
    condition: [
      task.constraintType,
      task.constraintDate ? formatDateKey(task.constraintDate) : null,
      task.constraintMetadata ?? null,
    ],
    pauses: task.breakDates ?? [],
    extraDays: task.manualWorkingDates ?? [],
    assigned: task.planningHistory?.assignedDays ?? null,
  };
}
type ReceiptRow = ReturnType<typeof savedPlacement>;
function laterChanges(value: string | null, tasks: Task[]) {
  if (!value || value === "pending") return "";
  const record = JSON.parse(value) as { rows: ReceiptRow[] };
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const differences = record.rows.flatMap((row) => {
    const current = byId.get(row.id);
    if (!current) return [row.name + " удалена"];
    const now = savedPlacement(current);
    const changed = (Object.keys(row) as (keyof ReceiptRow)[]).filter(
      (k) => k !== "name" && JSON.stringify(row[k]) !== JSON.stringify(now[k]),
    );
    if (!changed.length) return [];
    const names: Record<keyof ReceiptRow, string> = {
      hours: "часы по дням",
      dependencies: "связи",
      segments: "сегменты",
      condition: "ограничение",
      assigned: "назначенные часы",
      day: "рабочая дата",
      manual: "выбранная дата",
      finish: "длительность",
      id: "задача",
      name: "название",
      pauses: "дни перерыва",
      extraDays: "добавленные рабочие дни",
    };
    const show = (v: unknown) => {
      if (v == null) return "нет";
      if (typeof v === "string" || typeof v === "number") return String(v);
      return JSON.stringify(v);
    };
    return [
      row.name +
        " · " +
        changed.map((k) => names[k] + " · сохранено " + show(row[k]) + ", сейчас " + show(now[k])).join(". "),
    ];
  });
  return differences.length ? " Позже план изменился: " + differences.join(". ") + "." : "";
}
type Draft = { intent: MoveIntent; options: MoveOption[]; previous?: MoveOption };
export function moveCalculationInput(
  state: Pick<
    ProjectSnapshot,
    | "tasksData"
    | "groups"
    | "assignments"
    | "resources"
    | "resourceLoads"
    | "resourceCalendars"
    | "administrativeWorkloadNorms"
    | "projectStartDate"
    | "workNorms"
    | "planningPolicy"
  >,
): ProjectCalculationInputSnapshot {
  const {
    tasksData,
    groups,
    assignments,
    resources,
    resourceLoads,
    resourceCalendars,
    projectStartDate,
    workNorms,
  } = state;
  return {
    tasksData,
    groups,
    assignments,
    resources,
    resourceLoads,
    resourceCalendars,
    projectStartDate,
    workNorms,
    planningPolicy: normalizeProjectPlanningPolicy(state.planningPolicy),
    administrativeWorkloadNorms: state.administrativeWorkloadNorms ?? [],
    shouldUseLightweightResourceCalcs: state.tasksData.length * Math.max(1, state.assignments.length) > 8000,
    maxLevelingIterations: MAX_LEVELING_ITERATIONS,
    maxAllocationDays: MAX_LEVELING_ALLOCATION_DAYS,
  };
}

export function useManualMove({
  projectId,
  username,
  ready,
  drain,
  apply,
  readEditGeneration,
  readProjectMeta,
}: {
  projectId: string;
  username: string | null;
  ready: boolean;
  readEditGeneration: () => number;
  readProjectMeta: () => { name: string; revision: number };
  drain: () => Promise<void>;
  apply: (state: ProjectSnapshot, revision: number) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [retryIntent, setRetryIntent] = useState<MoveIntent | null>(null);
  const busy = useRef(false);
  const proposedFrom = useRef<{ revision: number; generation: number; name: string; startDate: Date } | null>(
    null,
  );
  const [provisional, setProvisional] = useState<MoveOption["dates"][number] | null>(null);
  const prefix = "ganttbb:move:" + JSON.stringify([projectId, username]) + ":";
  const scope = useRef(prefix);
  useEffect(() => {
    scope.current = prefix;
    setRetryIntent(null);
    setProvisional(null);
    setDraft(null);
    setMessage("");
    setPending(false);
    return () => {
      scope.current = "";
    };
  }, [prefix]);
  const worker = useRef<Worker | null>(null);
  const workerTasks = useRef<ProjectCalculationInputSnapshot | null>(null);
  const rejectWorker = useRef<((reason: Error) => void) | null>(null);
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
      workerTasks.current = null;
      rejectWorker.current?.(new Error("Проект закрыт."));
    },
    [prefix],
  );
  const calculate = useCallback(
    async (
      input: ProjectCalculationInputSnapshot,
      intent: MoveIntent,
      baseline?: ProjectCalculationResult,
    ) => {
      if (
        (baseline && canPreviewIndependentMove(input, intent.taskId)) ||
        !shouldUseProjectCalculationWorker(input)
      )
        return previewManualMove(input, intent, baseline);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      const active = (worker.current ??= new Worker(
        new URL("../../workers/manualMove.worker.ts", import.meta.url),
      ));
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
          active.terminate();
          worker.current = null;
          workerTasks.current = null;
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
    },
    [],
  );
  const pendingIds = useCallback(
    () =>
      Object.keys(localStorage)
        .filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length)),
    [prefix],
  );
  const recover = useCallback(
    async (closeUnknown = false, own?: { id: string; receipt: string }) => {
      const ids = [...new Set([...pendingIds(), ...(own ? [own.id] : [])])];
      const replaced = new Set(
        ids.flatMap((id) => {
          const value = localStorage.getItem(prefix + id);
          if (!value || value === "pending") return [];
          try {
            return JSON.parse(value).replaces ?? [];
          } catch {
            return [];
          }
        }),
      );
      if (!ids.length || busy.current) return;
      busy.current = true;
      setPending(true);
      try {
        await drain();
        for (const id of ids) {
          let outcome = await readManualMoveOutcome(projectId, id);
          if (closeUnknown && (outcome === "unknown" || outcome === "rejected"))
            outcome = await closeManualMoveAttempt(projectId, id);
          if (scope.current !== prefix) return;
          if (outcome === "closed" && replaced.has(id)) {
            localStorage.removeItem(prefix + id);
            continue;
          }
          if (outcome === "unknown") {
            setMessage("Исход переноса пока неизвестен.");
            continue;
          }
          if (
            !closeUnknown &&
            outcome === "rejected" &&
            localStorage.getItem(prefix + id)?.includes('"revisionConflict":true')
          ) {
            setMessage("Версия изменилась. Можно завершить прежнюю попытку.");
            continue;
          }
          const generation = readEditGeneration();
          const loaded = await loadProjectState(projectId);
          if (scope.current !== prefix) return;
          if (!loaded?.state) throw new Error("Не удалось открыть актуальный проект.");
          if (generation !== readEditGeneration()) {
            setMessage("Есть новые локальные изменения. Проверьте исход после их сохранения.");
            continue;
          }
          apply(loaded.state, loaded.revision.projectRevision);
          const changes =
            outcome === "saved"
              ? laterChanges(localStorage.getItem(prefix + id) ?? (own?.id === id ? own.receipt : null), loaded.state.tasksData)
              : "";
          localStorage.removeItem(prefix + id);
          setMessage(
            outcome === "saved"
              ? "Перенос сохранён." + changes
              : outcome === "closed"
                ? "Попытка закрыта. Рабочий план не изменён."
                : "Перенос отклонён. Можно выбрать дату заново.",
          );
        }
      } catch {
        setMessage("Не удалось проверить сохранение.");
      } finally {
        busy.current = false;
        if (scope.current === prefix) setPending(Boolean(pendingIds().length));
      }
    },
    [apply, drain, pendingIds, prefix, projectId, readEditGeneration],
  );
  useEffect(() => {
    if (ready) void recover();
  }, [ready, recover]);

  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (!event.key?.startsWith(prefix)) return;
      const active = Boolean(pendingIds().length);
      setPending(active);
      if (active && !busy.current) setMessage("В другой вкладке начат перенос. Можно проверить его исход.");
    };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [prefix, pendingIds]);

  const commit = useCallback(
    async (intent: MoveIntent, chosen: MoveOption) => {
      if (busy.current || chosen.blocks.length || pendingIds().length) return;
      busy.current = true;
      setDraft(null);
      const proposed = chosen.dates.find((task) => task.id === intent.taskId);
      if (chosen.action === "direct" && proposed) setProvisional(proposed);
      setMessage("По расчёту — " + (proposed?.day ?? intent.day) + ". Проверяем перенос…");
      try {
        await drain();
        let replaces: string | undefined;
        for (let attempt = 0; attempt < 3; attempt++) {
          const generation = readEditGeneration();
          const source = proposedFrom.current;
          const version =
            source && source.generation === generation ? await loadProjectRevision(projectId) : null;
          const unchanged = Boolean(source && version && version.projectRevision === source.revision);
          const loaded = unchanged ? null : await loadProjectState(projectId);
          if (scope.current !== prefix) return;
          if (!unchanged && !loaded?.state) throw new Error("Не удалось проверить актуальный план.");
          const options = loaded?.state
            ? await calculate(moveCalculationInput(loaded.state), intent)
            : [chosen];
          if (scope.current !== prefix) return;
          if (generation !== readEditGeneration()) {
            await drain();
            continue;
          }
          const current = options.find((o) => o.action === chosen.action);
          if (!current || current.blocks.length || moveConsequences(current) !== moveConsequences(chosen)) {
            if (loaded?.state) apply(loaded.state, loaded.revision.projectRevision);
            if (replaces) {
              await closeManualMoveAttempt(projectId, replaces);
              localStorage.removeItem(prefix + replaces);
            }
            recordCommand("moveReview", "rejected", { code: "PROJECT_REVISION_CONFLICT" });
            setDraft({ intent, options, previous: chosen });
            setMessage("");
            return;
          }
          const id = "manual-move-" + crypto.randomUUID();
          const action = { direct: "moveDirect", nearest: "moveNearest", chain: "moveChain",
            release: "moveRelease", prepare: "movePrepare", detach: "moveDetach" }[chosen.action];
          const moved = current.dates.find(row => row.id === intent.taskId);
          recordDiagnosticAction({ event: "workspace.edit", outcome: "started", action, entity: "tasks",
            affected: current.writes.length, conflicts: current.risks.length, removed: current.removed.length,
            omitted: Math.max(0, current.writes.length - 6),
            shiftDays: moved ? (Date.parse(moved.day) - Date.parse(moved.before)) / 86400000 : undefined },
            projectId, current.writes.slice(0, 6).map(task => task.id), id);
          const receipt = JSON.stringify({ rows: current.writes.map(savedPlacement), replaces });
          localStorage.setItem(prefix + id, receipt);
          setMessage("Сохраняем перенос…");
          try {
            await saveProjectChanges(
              {
                write: {
                  changeId: id,
                  replacesManualMoveId: replaces,
                  baseProjectRevision: loaded?.revision.projectRevision ?? source!.revision,
                  businessTouched: true,
                },
                project: {
                  name: loaded?.state?.projectName ?? source!.name,
                  startDate: loaded?.state?.projectStartDate ?? source!.startDate,
                },
                changes: { tasks: { upsert: current.writes } },
              },
              projectId,
              { transportFallback: false },
            );
            if (replaces) localStorage.removeItem(prefix + replaces);
          } catch (error) {
            if (error instanceof ProjectWriteError && error.status >= 400 && error.status < 500) {
              if (error.code === "PROJECT_REVISION_CONFLICT") {
                if (replaces) localStorage.removeItem(prefix + replaces);
                localStorage.setItem(
                  prefix + id,
                  JSON.stringify({ rows: current.writes.map(savedPlacement), revisionConflict: true }),
                );
                replaces = id;
                continue;
              }
              localStorage.removeItem(prefix + id);
              if (error.code === "MANUAL_MOVE_CLOSED") {
                setMessage("Попытку переноса уже завершили в другой вкладке.");
                return;
              }
              throw error;
            }
          }
          if (scope.current !== prefix) return;
          busy.current = false;
          await recover(false, { id, receipt });
          return;
        }
        if (replaces) {
          await closeManualMoveAttempt(projectId, replaces);
          localStorage.removeItem(prefix + replaces);
        }
        setMessage("Проект меняется во время переноса. Выберите дату ещё раз.");
      } catch (error) {
        if (scope.current === prefix)
          setMessage(error instanceof Error ? error.message : "Не удалось сохранить перенос.");
      } finally {
        busy.current = false;
        if (scope.current === prefix) setProvisional(null);
      }
    },
    [apply, calculate, drain, pendingIds, prefix, projectId, readEditGeneration, recover],
  );

  const begin = useCallback(
    (intent: MoveIntent, input: ProjectCalculationInputSnapshot, baseline: ProjectCalculationResult) => {
      if (busy.current || pendingIds().length) {
        setMessage("Проверяем сохранение предыдущего переноса.");
        void recover();
        return;
      }
      busy.current = true;
      proposedFrom.current = {
        ...readProjectMeta(),
        generation: readEditGeneration(),
        startDate: input.projectStartDate,
      };
      setRetryIntent(null);
      setMessage("Выбранная дата — " + intent.day + ". Проверяем последствия…");
      const operationId = recordCommand("moveReview");
      void calculate(input, intent, baseline)
        .then((options) => {
          if (scope.current !== prefix) return;
          busy.current = false;
          recordCommand("moveReview", options.every(item => item.blocks.length) ? "rejected" : "success",
            { operationId, affected: options.length });
          const first = options[0];
          if (
            options.length === 1 &&
            first.action === "direct" &&
            !first.blocks.length &&
            !first.risks.length &&
            !first.warnings.length
          )
            void commit(intent, first);
          else {
            setMessage("");
            setDraft({ intent, options });
          }
        })
        .catch((error) => {
          busy.current = false;
          if (scope.current === prefix) {
            setMessage(error instanceof Error ? error.message : "Не удалось рассчитать перенос.");
            recordCommand("moveReview", "error", { operationId, code: "CLIENT_ERROR" });
            setRetryIntent(intent);
          }
        });
    },
    [calculate, commit, pendingIds, prefix, recover, readEditGeneration, readProjectMeta],
  );
  return { draft, setDraft, provisional, message, setMessage, pending, recover, commit, begin, retryIntent };
}

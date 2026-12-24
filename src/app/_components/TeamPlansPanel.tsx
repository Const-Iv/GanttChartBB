"use client";

import { recordCommand } from "@/lib/diagnostics";
import { LockedControl } from "@/app/_components/ProjectAccess";
import { READ_ONLY_MESSAGE } from "@/lib/projectAccess";

import { useCallback, useEffect, useMemo, useState } from "react";

import InlineDatePicker from "@/app/_components/InlineDatePicker";
import {
  deletePeriodPlanVersion,
  generatePeriodPlanVersion,
  listPeriodPlanVersions,
  loadPeriodPlanVersion,
  publishPeriodPlanVersion,
} from "@/lib/api";
import { resolveTeamPlanRange, selectPreferredPeriodPlanVersion } from "@/lib/periodPlans";
import { parseDateKey } from "@/lib/schedule/dates";
import type { PeriodPlanKind, PeriodPlanVersion, PeriodPlanVersionSummary, ReportingPeriod } from "@/lib/types";
import { formatWorkHours } from "@/lib/workHoursFormat";

type TeamPlansPanelProps = {
  readOnly?: boolean;
  projectId?: string;
  reportingPeriods: ReportingPeriod[];
};

const formatHours = (value: number) => `${formatWorkHours(value)} ч`;
const formatShortDate = (date: Date | null) => {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("ru-RU");
};
const formatTelegramTag = (value?: string) => {
  const normalized = String(value || "").trim().replace(/^@+/, "");
  return normalized ? `@${normalized}` : "—";
};

const statusLabel: Record<string, string> = {
  draft: "Черновик",
  published: "Опубликован",
  archived: "Архив",
};

const formatDateValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export default function TeamPlansPanel({ projectId, reportingPeriods, readOnly = false }: TeamPlansPanelProps) {
  const [kind, setKind] = useState<PeriodPlanKind>("cycle");
  const [dayDate, setDayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [periodId, setPeriodId] = useState("");
  const [versions, setVersions] = useState<PeriodPlanVersionSummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [selectedVersion, setSelectedVersion] = useState<PeriodPlanVersion | null>(null);
  const [loading, setLoading] = useState(false);
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const usesPeriodSelect = kind === "cycle" || kind === "quarter";

  const periodOptions = useMemo(
    () =>
      reportingPeriods
        .filter((period) => period.kind === kind)
        .slice()
        .sort((left, right) => (left.order || 0) - (right.order || 0)),
    [kind, reportingPeriods]
  );

  useEffect(() => {
    if (!usesPeriodSelect) {
      if (periodId) setPeriodId("");
      return;
    }
    if (periodOptions.length === 0) {
      if (periodId) setPeriodId("");
      return;
    }
    if (!periodOptions.some((period) => period.id === periodId)) {
      setPeriodId(periodOptions[0].id);
    }
  }, [periodId, periodOptions, usesPeriodSelect]);

  const selectedRange = useMemo(() => {
    return resolveTeamPlanRange({
      kind,
      reportingPeriods,
      periodId: usesPeriodSelect ? periodId || undefined : undefined,
      dayDate: /^(?:\d{4}-\d{2}-\d{2})$/.test(dayDate) ? parseDateKey(dayDate) : null,
    });
  }, [dayDate, kind, periodId, reportingPeriods, usesPeriodSelect]);

  const assignedEmployeeRows = useMemo(
    () => (selectedVersion?.payload.employeeRows || []).filter(employee => !employee.isUnassigned),
    [selectedVersion]
  );
  const unassignedEmployeeRow = useMemo(
    () => selectedVersion?.payload.employeeRows.find(employee => employee.isUnassigned) || null,
    [selectedVersion]
  );
  const visibleGroupRows = useMemo(
    () => (selectedVersion?.payload.groupRows || []).filter(row => !row.isServiceRow),
    [selectedVersion]
  );

  const refreshVersions = useCallback(
    async (preferredId?: string) => {
      const items = (await listPeriodPlanVersions(kind, projectId)).filter((item) => item.source === "generated");
      setVersions(items);

      const nextSummary =
        (preferredId ? items.find((item) => item.id === preferredId) : null) ||
        (selectedId ? items.find((item) => item.id === selectedId) : null) ||
        selectPreferredPeriodPlanVersion(items);

      if (!nextSummary) {
        setSelectedId("");
        setSelectedVersion(null);
        return;
      }

      setSelectedId(nextSummary.id);
      const loaded = await loadPeriodPlanVersion(nextSummary.id, projectId);
      setSelectedVersion(loaded);
    },
    [kind, projectId, selectedId]
  );

  useEffect(() => {
    void refreshVersions();
  }, [refreshVersions]);

  const handleSelectVersion = async (id: string) => {
    setSelectedId(id);
    setError(null);
    const loaded = await loadPeriodPlanVersion(id, projectId);
    setSelectedVersion(loaded);
  };

  const handleGenerate = async () => {
    if (!selectedRange) {
      setError("Не удалось определить период для генерации.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const item = await generatePeriodPlanVersion(
        {
          kind,
          periodId: usesPeriodSelect ? periodId || undefined : undefined,
          dayDate: usesPeriodSelect ? undefined : dayDate,
        },
        projectId
      );
      if (!item) {
        setError("Не удалось сгенерировать черновик плана.");
        return;
      }
      await refreshVersions(item.id);
    } finally {
      setLoading(false);
    }
  };

  const handlePublish = async () => {
    if (!selectedVersion || selectedVersion.status !== "draft") return;
    setLoading(true);
    setError(null);
    try {
      const published = await publishPeriodPlanVersion(selectedVersion.id, projectId);
      if (!published) {
        setError("Не удалось опубликовать план.");
        return;
      }
      setSelectedVersion(published);
      await refreshVersions(published.id);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedVersion || selectedVersion.status === "published") return;
    setLoading(true);
    setError(null);
    try {
      const ok = await deletePeriodPlanVersion(selectedVersion.id, projectId);
      if (!ok) {
        setError("Не удалось удалить версию плана.");
        return;
      }
      await refreshVersions();
    } finally {
      setLoading(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!selectedVersion?.markdown) return;
    setCopying(true);
    setError(null);
    try {
      await navigator.clipboard.writeText(selectedVersion.markdown);
      recordCommand("periodCopy", "success");
    } catch (copyError) {
      recordCommand("periodCopy", "error", { code: "CLIENT_ERROR" });
      console.warn("Не удалось скопировать markdown плана команды.", copyError);
      setError("Не удалось скопировать Markdown.");
    } finally {
      setCopying(false);
    }
  };

  return (
    <div className="bb-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
        <span>Планы команды</span>
        <span className="text-[10px] font-normal text-brand-black/60">
          Черновик -&gt; публикация -&gt; копирование Markdown
        </span>
      </div>

      <div className="p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          <label className="flex items-center gap-1">
            <span className="text-brand-black/60">Тип периода</span>
            <select
              value={kind}
              onChange={(event) => setKind(event.target.value as PeriodPlanKind)}
              className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
            >
              <option value="day">Daily</option>
              <option value="week">Weekly</option>
              <option value="cycle">Cycle</option>
              <option value="quarter">Quarter</option>
            </select>
          </label>

          {usesPeriodSelect ? (
            <label className="flex items-center gap-1">
              <span className="text-brand-black/60">Период</span>
              <select
                value={periodId}
                onChange={(event) => setPeriodId(event.target.value)}
                className="min-w-44 rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
              >
                {periodOptions.map((period) => (
                  <option key={period.id} value={period.id}>
                    {period.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="flex items-center gap-1">
              <span className="text-brand-black/60">{kind === "week" ? "Дата недели" : "Дата"}</span>
              <InlineDatePicker
                value={/^(?:\d{4}-\d{2}-\d{2})$/.test(dayDate) ? parseDateKey(dayDate) : null}
                onChange={(date) => setDayDate(date ? formatDateValue(date) : "")}
                ariaLabel={kind === "week" ? "Дата внутри отчетной недели" : "Дата периода"}
                triggerClassName="min-w-[128px] justify-between rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                textClassName="text-[10px] text-brand-black"
                format="long"
              />
            </label>
          )}

          <span className="text-brand-black/50">{selectedRange ? selectedRange.label : "Период не определен"}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><button
            type="button"
            onClick={handleGenerate}
            disabled={loading || !selectedRange}
            className="inline-flex items-center gap-2 rounded border border-brand-yellow/70 bg-brand-yellow/30 px-3 py-1.5 text-[10px] text-brand-black hover:bg-brand-yellow/50 disabled:opacity-50"
          >
            <span>Сгенерировать черновик</span>
          </button></LockedControl>
          <LockedControl locked={readOnly} label="Опубликовать" message={READ_ONLY_MESSAGE}><button
            type="button"
            onClick={handlePublish}
            disabled={loading || !selectedVersion || selectedVersion.status !== "draft"}
            className="rounded border border-brand-gray px-3 py-1.5 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
          >
            Опубликовать
          </button></LockedControl>
          <button
            type="button"
            onClick={handleCopyMarkdown}
            disabled={copying || !selectedVersion?.markdown}
            className="rounded border border-brand-gray px-3 py-1.5 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
          >
            {copying ? "Копирование..." : "Скопировать Markdown"}
          </button>
          <LockedControl locked={readOnly} label="Удалить черновик" message={READ_ONLY_MESSAGE}><button
            type="button"
            onClick={handleDelete}
            disabled={loading || !selectedVersion || selectedVersion.status === "published"}
            className="rounded border border-brand-gray px-3 py-1.5 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
          >
            Удалить черновик
          </button></LockedControl>
          {loading && <span className="text-[10px] text-brand-black/60">Обновление...</span>}
          {error && <span className="text-[10px] text-red-600">{error}</span>}
        </div>

        <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <div className="rounded border border-brand-gray/60 bg-white">
            <div className="border-b border-brand-gray/60 px-3 py-2 text-xs font-semibold text-brand-black">
              Версии плана
            </div>
            <div className="max-h-[420px] overflow-y-auto p-2">
              <div className="space-y-2">
                {versions.map((version) => {
                  const isSelected = version.id === selectedId;
                  return (
                    <button
                      key={version.id}
                      type="button"
                      onClick={() => void handleSelectVersion(version.id)}
                      className={`w-full rounded border px-3 py-2 text-left text-[10px] ${
                        isSelected ? "border-brand-black bg-brand-gray/10" : "border-brand-gray/60 hover:bg-brand-gray/10"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-brand-black">{version.label}</span>
                        <span className="text-brand-black/60">{statusLabel[version.status] || version.status}</span>
                      </div>
                      <div className="mt-1 text-brand-black/60">
                        {formatShortDate(version.startDate)} - {formatShortDate(version.endDate)}
                      </div>
                      <div className="mt-1 text-brand-black/50">
                        Создан: {formatShortDate(version.createdAt)}
                        {version.publishedAt ? ` • Опубликован: ${formatShortDate(version.publishedAt)}` : ""}
                      </div>
                    </button>
                  );
                })}
                {versions.length === 0 && (
                  <div className="rounded border border-dashed border-brand-gray/60 px-3 py-4 text-center text-[10px] text-brand-black/50">
                    Для этого типа периода пока нет версий.
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {selectedVersion ? (
              <>
                <div className="grid gap-3 md:grid-cols-3 text-[10px]">
                  <div className="rounded border border-brand-gray/60 bg-white p-3">
                    <div className="mb-1 text-brand-black/60">План</div>
                    <div className="text-brand-black">{formatHours(selectedVersion.payload.summary.plannedHours)}</div>
                  </div>
                  <div className="rounded border border-brand-gray/60 bg-white p-3">
                    <div className="mb-1 text-brand-black/60">Прогресс периода</div>
                    <div className="text-brand-black">
                      {selectedVersion.payload.summary.plannedProgressStart === null ||
                      selectedVersion.payload.summary.plannedProgressEnd === null ||
                      selectedVersion.payload.summary.plannedProgressDelta === null
                        ? "—"
                        : `${selectedVersion.payload.summary.plannedProgressStart.toFixed(2)}% -> ${selectedVersion.payload.summary.plannedProgressEnd.toFixed(2)}%`}
                    </div>
                  </div>
                  <div className="rounded border border-brand-gray/60 bg-white p-3">
                    <div className="mb-1 text-brand-black/60">Сотрудников в плане</div>
                    <div className="text-brand-black">{assignedEmployeeRows.length}</div>
                  </div>
                </div>

                <div className="rounded border border-brand-gray overflow-hidden">
                  <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                    Кто что делает
                  </div>
                  <div className="space-y-3 p-3">
                    {assignedEmployeeRows.map(employee => (
                      <div key={employee.resourceId || employee.resourceLabel} className="rounded border border-brand-gray/60 bg-white">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-gray/60 px-3 py-2">
                          <div>
                            <div className="text-xs font-semibold text-brand-black">{employee.resourceLabel}</div>
                            <div className="text-[10px] text-brand-black/60">
                              Telegram: {formatTelegramTag(employee.telegramTag)}
                            </div>
                          </div>
                          <div className="text-[10px] text-brand-black/60">{formatHours(employee.plannedHours)}</div>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-brand-gray/60 bg-white">
                                <th className="px-3 py-2 text-left">Дата</th>
                                <th className="px-3 py-2 text-left">Задача</th>
                                <th className="px-3 py-2 text-left">Группа</th>
                                <th className="px-3 py-2 text-right">План, ч</th>
                              </tr>
                            </thead>
                            <tbody>
                              {employee.taskRows.map(taskRow => (
                                <tr
                                  key={`${employee.resourceLabel}-${taskRow.taskId}-${taskRow.date}`}
                                  className="border-b border-brand-gray/60"
                                >
                                  <td className="px-3 py-2 text-brand-black/70">{taskRow.dateLabel}</td>
                                  <td className="px-3 py-2 text-brand-black">{taskRow.taskLabel}</td>
                                  <td className="px-3 py-2 text-brand-black/70">{taskRow.groupLabel}</td>
                                  <td className="px-3 py-2 text-right text-brand-black/70">{formatWorkHours(taskRow.plannedHours)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                    {assignedEmployeeRows.length === 0 && (
                      <div className="px-3 py-4 text-center text-xs text-brand-black/40">
                        Нет назначенных задач на выбранный период.
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded border border-brand-gray overflow-hidden">
                  <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                    По группам
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-brand-gray/60 bg-white">
                          <th className="px-3 py-2 text-left">Группа</th>
                          <th className="px-3 py-2 text-right">План, ч</th>
                          <th className="px-3 py-2 text-right">Прогресс</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleGroupRows.map((row) => (
                          <tr key={row.groupId} className="border-b border-brand-gray/60">
                            <td className="px-3 py-2 text-brand-black">{row.groupLabel}</td>
                            <td className="px-3 py-2 text-right text-brand-black/70">{formatWorkHours(row.plannedHours)}</td>
                            <td className="px-3 py-2 text-right text-brand-black/70">
                              {row.plannedProgressStart === null ||
                              row.plannedProgressEnd === null ||
                              row.plannedProgressDelta === null
                                ? "—"
                                : `${row.plannedProgressStart.toFixed(2)}% -> ${row.plannedProgressEnd.toFixed(2)}%`}
                            </td>
                          </tr>
                        ))}
                        {visibleGroupRows.length === 0 && (
                          <tr>
                            <td colSpan={3} className="px-3 py-4 text-center text-brand-black/40">
                              Нет групп с задачами на выбранный период.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {unassignedEmployeeRow && (
                  <div className="rounded border border-brand-gray overflow-hidden">
                    <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                      Без исполнителя
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-brand-gray/60 bg-white">
                            <th className="px-3 py-2 text-left">Дата</th>
                            <th className="px-3 py-2 text-left">Задача</th>
                            <th className="px-3 py-2 text-left">Группа</th>
                            <th className="px-3 py-2 text-right">План, ч</th>
                          </tr>
                        </thead>
                        <tbody>
                          {unassignedEmployeeRow.taskRows.map(taskRow => (
                            <tr
                              key={`unassigned-${taskRow.taskId}-${taskRow.date}`}
                              className="border-b border-brand-gray/60"
                            >
                              <td className="px-3 py-2 text-brand-black/70">{taskRow.dateLabel}</td>
                              <td className="px-3 py-2 text-brand-black">{taskRow.taskLabel}</td>
                              <td className="px-3 py-2 text-brand-black/70">{taskRow.groupLabel}</td>
                              <td className="px-3 py-2 text-right text-brand-black/70">{formatWorkHours(taskRow.plannedHours)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="rounded border border-brand-gray overflow-hidden">
                  <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                    Markdown
                  </div>
                  <div className="p-3">
                    <textarea
                      value={selectedVersion.markdown}
                      readOnly
                      className="min-h-64 w-full rounded border border-brand-gray bg-white px-3 py-2 font-mono text-[11px] text-brand-black"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded border border-dashed border-brand-gray/60 px-4 py-8 text-center text-sm text-brand-black/50">
                Выберите существующую версию или сгенерируйте новый черновик.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

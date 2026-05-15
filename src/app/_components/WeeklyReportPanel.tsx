"use client";

import { useMemo, useRef, useState } from "react";

import InlineDatePicker from "@/app/_components/InlineDatePicker";
import {
  buildGeneratedWeeklyReportEntry,
  buildSuggestedWeeklyLineConfig,
  buildWeeklyArchiveMarkdown,
  buildWeeklyProfileFromEntry,
  buildWeeklyMarkdown,
  createEmptyWeeklyNarrative,
  parseLegacyWeeklyArchive,
  validateWeeklyReportSetup,
} from "@/lib/reports/weeklyReports";
import type {
  ProjectSnapshot,
  ReportingPeriod,
  WeeklyReportHistoryEntry,
  WeeklyReportLineConfig,
  WeeklyReportNarrativeBlocks,
  WeeklyReportProfile,
} from "@/lib/types";
import { formatWorkHours } from "@/lib/workHoursFormat";

type WeeklyReportPanelProps = {
  projectId?: string;
  snapshot: ProjectSnapshot;
  reportingPeriods: ReportingPeriod[];
  weeklyProfile: WeeklyReportProfile | null;
  weeklyReportHistory: WeeklyReportHistoryEntry[];
  weeklyReportLineConfig: WeeklyReportLineConfig[];
  onWeeklyProfileChange: (profile: WeeklyReportProfile | null) => void;
  onWeeklyReportHistoryChange: (history: WeeklyReportHistoryEntry[]) => void;
  onWeeklyReportLineConfigChange: (config: WeeklyReportLineConfig[]) => void;
};

const mergeHistoryEntries = (
  current: WeeklyReportHistoryEntry[],
  nextEntry: WeeklyReportHistoryEntry
) => {
  const filtered = current.filter(
    (entry) => !(entry.periodId === nextEntry.periodId && entry.source === nextEntry.source)
  );
  return [...filtered, nextEntry].sort((left, right) => right.rangeStartDate.getTime() - left.rangeStartDate.getTime());
};

const mergeImportedLegacyEntries = (
  current: WeeklyReportHistoryEntry[],
  imported: WeeklyReportHistoryEntry[]
) => {
  const generatedPeriods = new Set(
    current.filter((entry) => entry.source === "generated").map((entry) => entry.periodId)
  );
  const legacyByPeriod = new Map(
    current
      .filter((entry) => entry.source === "legacy")
      .map((entry) => [entry.periodId, entry] as const)
  );

  imported.forEach((entry) => {
    if (generatedPeriods.has(entry.periodId)) return;
    legacyByPeriod.set(entry.periodId, entry);
  });

  return [
    ...current.filter((entry) => entry.source !== "legacy"),
    ...Array.from(legacyByPeriod.values()),
  ].sort((left, right) => right.rangeStartDate.getTime() - left.rangeStartDate.getTime());
};

const buildDownload = (filename: string, content: string) => {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};

const buildNextNarrative = (
  base: WeeklyReportNarrativeBlocks,
  key: keyof WeeklyReportNarrativeBlocks,
  value: string
): WeeklyReportNarrativeBlocks => ({
  ...base,
  [key]: value,
});

export default function WeeklyReportPanel({
  projectId,
  snapshot,
  reportingPeriods,
  weeklyProfile,
  weeklyReportHistory,
  weeklyReportLineConfig,
  onWeeklyProfileChange,
  onWeeklyReportHistoryChange,
  onWeeklyReportLineConfigChange,
}: WeeklyReportPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedWeekId, setSelectedWeekId] = useState("");
  const [importError, setImportError] = useState<string | null>(null);

  const weekPeriods = useMemo(
    () =>
      reportingPeriods
        .filter((period) => period.kind === "week")
        .slice()
        .sort((left, right) => (left.order ?? 0) - (right.order ?? 0)),
    [reportingPeriods]
  );

  const resolvedSelectedWeekId = useMemo(() => {
    if (selectedWeekId && weekPeriods.some((period) => period.id === selectedWeekId)) {
      return selectedWeekId;
    }
    return weekPeriods[weekPeriods.length - 1]?.id || "";
  }, [selectedWeekId, weekPeriods]);

  const selectedPeriod = useMemo(
    () => weekPeriods.find((period) => period.id === resolvedSelectedWeekId) || null,
    [resolvedSelectedWeekId, weekPeriods]
  );

  const resolvedProfile = useMemo<WeeklyReportProfile>(() => {
    return (
      weeklyProfile || buildWeeklyProfileFromEntry(null, snapshot.projectStartDate, projectId ? `/p/${projectId}` : "")
    );
  }, [projectId, snapshot.projectStartDate, weeklyProfile]);

  const validationErrors = useMemo(
    () => validateWeeklyReportSetup(snapshot, resolvedProfile, weeklyReportLineConfig),
    [resolvedProfile, snapshot, weeklyReportLineConfig]
  );

  const existingGeneratedEntry = useMemo(
    () =>
      weeklyReportHistory.find(
        (entry) => entry.periodId === selectedPeriod?.id && entry.source === "generated"
      ) || null,
    [selectedPeriod?.id, weeklyReportHistory]
  );

  const existingLegacyEntry = useMemo(
    () =>
      weeklyReportHistory.find(
        (entry) => entry.periodId === selectedPeriod?.id && entry.source === "legacy"
      ) || null,
    [selectedPeriod?.id, weeklyReportHistory]
  );

  const generatedDraftState = useMemo(() => {
    if (!selectedPeriod || validationErrors.length > 0) {
      return { entry: null, error: null as string | null };
    }
    try {
      return {
        entry: buildGeneratedWeeklyReportEntry({
          snapshot,
          period: selectedPeriod,
          profile: resolvedProfile,
          lineConfig: weeklyReportLineConfig,
          history: weeklyReportHistory,
          existingEntry: existingGeneratedEntry,
        }),
        error: null as string | null,
      };
    } catch (error) {
      return {
        entry: null,
        error: error instanceof Error ? error.message : "Не удалось собрать weekly.",
      };
    }
  }, [
    existingGeneratedEntry,
    resolvedProfile,
    selectedPeriod,
    snapshot,
    validationErrors.length,
    weeklyReportHistory,
    weeklyReportLineConfig,
  ]);

  const generatedDraftEntry = generatedDraftState.entry;
  const generatedError = generatedDraftState.error;
  const previewEntry = generatedDraftEntry || existingGeneratedEntry || existingLegacyEntry;

  const syncGeneratedEntry = (entry: WeeklyReportHistoryEntry | null) => {
    if (!entry) return;
    onWeeklyReportHistoryChange(mergeHistoryEntries(weeklyReportHistory, entry));
  };

  const handleNarrativeChange = (key: keyof WeeklyReportNarrativeBlocks, value: string) => {
    if (!generatedDraftEntry?.snapshot) return;
    const nextNarrative = buildNextNarrative(generatedDraftEntry.narrative, key, value);
    syncGeneratedEntry({
      ...generatedDraftEntry,
      narrative: nextNarrative,
      updatedAt: new Date(),
      markdown: buildWeeklyMarkdown(generatedDraftEntry.snapshot, nextNarrative),
    });
  };

  const handleApplyRecommendations = () => {
    if (!generatedDraftEntry?.snapshot) return;
    syncGeneratedEntry({
      ...generatedDraftEntry,
      narrative: generatedDraftEntry.recommendations,
      updatedAt: new Date(),
      markdown: buildWeeklyMarkdown(generatedDraftEntry.snapshot, generatedDraftEntry.recommendations),
    });
  };

  const handleProfileField = (key: keyof WeeklyReportProfile, value: string | Date | null) => {
    onWeeklyProfileChange({
      ...resolvedProfile,
      [key]: value,
    });
  };

  const handleLineConfigChange = (
    lineId: string,
    key: keyof WeeklyReportLineConfig,
    value: string | number
  ) => {
    onWeeklyReportLineConfigChange(
      weeklyReportLineConfig.map((line) => (line.id === lineId ? { ...line, [key]: value } : line))
    );
  };

  const handleAddLineConfig = () => {
    onWeeklyReportLineConfigChange([
      ...weeklyReportLineConfig,
      {
        id: `weekly-line-${Date.now()}`,
        title: "",
        sourceType: "group",
        sourceId: "",
        order: weeklyReportLineConfig.length,
      },
    ]);
  };

  const handleRemoveLineConfig = (lineId: string) => {
    onWeeklyReportLineConfigChange(
      weeklyReportLineConfig
        .filter((line) => line.id !== lineId)
        .map((line, index) => ({ ...line, order: index }))
    );
  };

  const handleImportLegacyFile = async (file: File) => {
    setImportError(null);
    try {
      const content = await file.text();
      const importedEntries = parseLegacyWeeklyArchive(content, reportingPeriods);
      if (importedEntries.length === 0) {
        setImportError("Не удалось распознать weekly-секции в выбранном markdown.");
        return;
      }

      const mergedHistory = mergeImportedLegacyEntries(weeklyReportHistory, importedEntries);
      onWeeklyReportHistoryChange(mergedHistory);

      const latestImported = importedEntries[0] || null;
      if (!weeklyProfile) {
        onWeeklyProfileChange(
          buildWeeklyProfileFromEntry(latestImported, snapshot.projectStartDate, projectId ? `/p/${projectId}` : "")
        );
      }
      if (weeklyReportLineConfig.length === 0) {
        onWeeklyReportLineConfigChange(buildSuggestedWeeklyLineConfig(snapshot, latestImported));
      }
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Не удалось импортировать legacy markdown.");
    }
  };

  const handleDownloadWeekly = () => {
    const entryToDownload = generatedDraftEntry || existingGeneratedEntry || existingLegacyEntry;
    if (!entryToDownload) return;
    if (generatedDraftEntry) {
      syncGeneratedEntry(generatedDraftEntry);
    }
    const filename = `${snapshot.projectName}-weekly-${selectedPeriod?.id || "report"}.md`;
    buildDownload(filename, entryToDownload.markdown);
  };

  const handleDownloadArchive = () => {
    const entries = generatedDraftEntry
      ? mergeHistoryEntries(weeklyReportHistory, generatedDraftEntry)
      : weeklyReportHistory;
    const content = buildWeeklyArchiveMarkdown(entries);
    if (!content.trim()) return;
    buildDownload(`${snapshot.projectName}-weekly-archive.md`, content);
  };

  const sourceOptions = useMemo(() => {
    const groups = snapshot.groups.map((group) => ({
      type: "group" as const,
      id: group.id,
      label: group.name,
    }));
    const milestones = snapshot.tasksData
      .filter((task) => !task.isParent && task.isMilestone === true)
      .map((task) => ({
        type: "milestone" as const,
        id: task.id,
        label: task.name,
      }));
    return {
      group: groups,
      milestone: milestones,
    };
  }, [snapshot.groups, snapshot.tasksData]);

  const displayedNarrative = generatedDraftEntry?.narrative || previewEntry?.narrative || createEmptyWeeklyNarrative();
  const recommendationPreview = generatedDraftEntry?.recommendations || createEmptyWeeklyNarrative();

  return (
    <div className="bb-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
        <span>weekly</span>
        <span className="text-[10px] font-normal text-brand-black/60">
          Импорт legacy md, автосборка метрик и выгрузка weekly/archive
        </span>
      </div>

      <div className="p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          <label className="flex items-center gap-1">
            <span className="text-brand-black/60">Неделя</span>
            <select
              value={resolvedSelectedWeekId}
              onChange={(event) => setSelectedWeekId(event.target.value)}
              className="min-w-44 rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
            >
              {weekPeriods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded border border-brand-gray px-3 py-1.5 text-[10px] text-brand-black hover:bg-brand-gray/20"
          >
            Импортировать legacy md
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,text/markdown"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              await handleImportLegacyFile(file);
              event.currentTarget.value = "";
            }}
          />

          <button
            type="button"
            onClick={handleApplyRecommendations}
            disabled={!generatedDraftEntry}
            className="rounded border border-brand-gray px-3 py-1.5 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
          >
            Подставить рекомендации
          </button>
          <button
            type="button"
            onClick={handleDownloadWeekly}
            disabled={!previewEntry}
            className="rounded border border-brand-yellow/70 bg-brand-yellow/30 px-3 py-1.5 text-[10px] text-brand-black hover:bg-brand-yellow/50 disabled:opacity-50"
          >
            Скачать weekly md
          </button>
          <button
            type="button"
            onClick={handleDownloadArchive}
            disabled={weeklyReportHistory.length === 0 && !generatedDraftEntry}
            className="rounded border border-brand-gray px-3 py-1.5 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
          >
            Скачать archive md
          </button>
        </div>

        {(importError || generatedError || validationErrors.length > 0) && (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-[10px] text-red-700 space-y-1">
            {importError && <div>{importError}</div>}
            {generatedError && <div>{generatedError}</div>}
            {validationErrors.map((error) => (
              <div key={error}>{error}</div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="border border-brand-gray/60 rounded-md p-3 space-y-2">
            <div className="text-[10px] font-semibold text-brand-black">weekly profile</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[10px]">
              <label className="space-y-1">
                <span className="text-brand-black/60">Старт</span>
                <InlineDatePicker
                  value={resolvedProfile.kickoffDate}
                  onChange={(date) => handleProfileField("kickoffDate", date)}
                  ariaLabel="Старт weekly profile"
                  triggerClassName="w-full justify-between rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  textClassName="text-[10px] text-brand-black"
                  format="long"
                />
              </label>
              <label className="space-y-1">
                <span className="text-brand-black/60">Дедлайн</span>
                <InlineDatePicker
                  value={resolvedProfile.deadlineDate}
                  onChange={(date) => handleProfileField("deadlineDate", date)}
                  ariaLabel="Дедлайн weekly profile"
                  triggerClassName="w-full justify-between rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  textClassName="text-[10px] text-brand-black"
                  format="long"
                />
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="text-brand-black/60">Описание финиша</span>
                <input
                  type="text"
                  value={resolvedProfile.finishLabel}
                  onChange={(event) => handleProfileField("finishLabel", event.target.value)}
                  className="w-full rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                />
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="text-brand-black/60">Заголовок прогресса</span>
                <input
                  type="text"
                  value={resolvedProfile.overallProgressLabel}
                  onChange={(event) => handleProfileField("overallProgressLabel", event.target.value)}
                  className="w-full rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                />
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="text-brand-black/60">Проджект</span>
                <input
                  type="text"
                  value={resolvedProfile.projectManagerName}
                  onChange={(event) => handleProfileField("projectManagerName", event.target.value)}
                  className="w-full rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                />
              </label>
              <label className="space-y-1">
                <span className="text-brand-black/60">ИК URL</span>
                <input
                  type="url"
                  value={resolvedProfile.idealConceptUrl}
                  onChange={(event) => handleProfileField("idealConceptUrl", event.target.value)}
                  className="w-full rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                />
              </label>
              <label className="space-y-1">
                <span className="text-brand-black/60">Проект URL</span>
                <input
                  type="url"
                  value={resolvedProfile.projectLinkUrl}
                  onChange={(event) => handleProfileField("projectLinkUrl", event.target.value)}
                  className="w-full rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                />
              </label>
            </div>
          </div>

          <div className="border border-brand-gray/60 rounded-md p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-semibold text-brand-black">Конфиг строк Вехи</div>
              <button
                type="button"
                onClick={handleAddLineConfig}
                className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20"
              >
                Добавить строку
              </button>
            </div>
            <div className="space-y-2">
              {weeklyReportLineConfig.map((line, index) => (
                <div key={line.id} className="grid grid-cols-1 md:grid-cols-[36px_minmax(0,1fr)_120px_minmax(0,1fr)_auto] gap-2">
                  <input
                    type="number"
                    value={index + 1}
                    onChange={(event) => handleLineConfigChange(line.id, "order", Math.max(0, Number(event.target.value) - 1))}
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  />
                  <input
                    type="text"
                    value={line.title}
                    onChange={(event) => handleLineConfigChange(line.id, "title", event.target.value)}
                    placeholder="Название строки"
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  />
                  <select
                    value={line.sourceType}
                    onChange={(event) => handleLineConfigChange(line.id, "sourceType", event.target.value)}
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  >
                    <option value="group">group</option>
                    <option value="milestone">milestone</option>
                  </select>
                  <select
                    value={line.sourceId}
                    onChange={(event) => handleLineConfigChange(line.id, "sourceId", event.target.value)}
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  >
                    <option value="">— выбрать источник —</option>
                    {sourceOptions[line.sourceType].map((option) => (
                      <option key={`${option.type}-${option.id}`} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleRemoveLineConfig(line.id)}
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20"
                  >
                    Удалить
                  </button>
                </div>
              ))}
              {weeklyReportLineConfig.length === 0 && (
                <div className="text-[10px] text-brand-black/40">
                  После импорта legacy md можно автозаполнить строки, либо собрать конфиг вручную.
                </div>
              )}
            </div>
          </div>
        </div>

        {previewEntry?.snapshot && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-[10px]">
              <div className="rounded border border-brand-gray/60 bg-white p-3">
                <div className="text-brand-black/60 mb-1">Прогресс</div>
                <div className="text-brand-black">{previewEntry.snapshot.overallProgressPercent.toFixed(2)}%</div>
              </div>
              <div className="rounded border border-brand-gray/60 bg-white p-3">
                <div className="text-brand-black/60 mb-1">Время до дедлайна</div>
                <div className="text-brand-black">
                  {previewEntry.snapshot.elapsedToDeadlinePercent === null
                    ? "—"
                    : `${previewEntry.snapshot.elapsedToDeadlinePercent.toFixed(2)}%`}
                </div>
              </div>
              <div className="rounded border border-brand-gray/60 bg-white p-3">
                <div className="text-brand-black/60 mb-1">Неделя</div>
                <div className="text-brand-black">
                  План {formatWorkHours(previewEntry.snapshot.weeklyPlannedHours)} ч / факт{" "}
                  {formatWorkHours(previewEntry.snapshot.weeklyActualHours)} ч
                </div>
              </div>
              <div className="rounded border border-brand-gray/60 bg-white p-3">
                <div className="text-brand-black/60 mb-1">Всего факт</div>
                <div className="text-brand-black">{formatWorkHours(previewEntry.snapshot.totalActualHours)} ч</div>
              </div>
            </div>

            <div className="bb-panel">
              <div className="px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
                Вехи
              </div>
              <div className="divide-y divide-brand-gray/60">
                {previewEntry.snapshot.lineSnapshots.map((line) => (
                  <div key={line.configId} className="flex items-center justify-between gap-4 px-4 py-2 text-[10px]">
                    <div className="text-brand-black">
                      <span>{line.status === "done" ? "✅" : "▶️"}</span>{" "}
                      <span>{line.title}</span>
                      <span className="text-brand-black/60"> ({line.comment})</span>
                    </div>
                    <div className="text-brand-black/70">{line.progressPercent.toFixed(1)}%</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-brand-black">Хорошие новости</span>
            <textarea
              value={displayedNarrative.goodNews}
              onChange={(event) => handleNarrativeChange("goodNews", event.target.value)}
              disabled={!generatedDraftEntry}
              rows={6}
              className="w-full rounded border border-brand-gray px-3 py-2 text-[10px] text-brand-black disabled:bg-surface-muted/50"
            />
            {recommendationPreview.goodNews && (
              <div className="text-[10px] text-brand-black/50">Рекомендация: {recommendationPreview.goodNews}</div>
            )}
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-brand-black">С чем справляемся</span>
            <textarea
              value={displayedNarrative.challenges}
              onChange={(event) => handleNarrativeChange("challenges", event.target.value)}
              disabled={!generatedDraftEntry}
              rows={6}
              className="w-full rounded border border-brand-gray px-3 py-2 text-[10px] text-brand-black disabled:bg-surface-muted/50"
            />
            {recommendationPreview.challenges && (
              <div className="text-[10px] text-brand-black/50">Рекомендация: {recommendationPreview.challenges}</div>
            )}
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-brand-black">Ключевые цели</span>
            <textarea
              value={displayedNarrative.nextGoals}
              onChange={(event) => handleNarrativeChange("nextGoals", event.target.value)}
              disabled={!generatedDraftEntry}
              rows={6}
              className="w-full rounded border border-brand-gray px-3 py-2 text-[10px] text-brand-black disabled:bg-surface-muted/50"
            />
            {recommendationPreview.nextGoals && (
              <div className="text-[10px] text-brand-black/50">Рекомендация: {recommendationPreview.nextGoals}</div>
            )}
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-brand-black">Выводы</span>
            <textarea
              value={displayedNarrative.conclusions}
              onChange={(event) => handleNarrativeChange("conclusions", event.target.value)}
              disabled={!generatedDraftEntry}
              rows={6}
              className="w-full rounded border border-brand-gray px-3 py-2 text-[10px] text-brand-black disabled:bg-surface-muted/50"
            />
            {recommendationPreview.conclusions && (
              <div className="text-[10px] text-brand-black/50">Рекомендация: {recommendationPreview.conclusions}</div>
            )}
          </label>
        </div>

        <div className="space-y-1">
          <div className="text-[10px] font-semibold text-brand-black">Preview markdown</div>
          <textarea
            readOnly
            value={previewEntry?.markdown || ""}
            rows={18}
            className="w-full rounded border border-brand-gray bg-surface-muted/30 px-3 py-2 text-[10px] text-brand-black"
          />
        </div>
      </div>
    </div>
  );
}

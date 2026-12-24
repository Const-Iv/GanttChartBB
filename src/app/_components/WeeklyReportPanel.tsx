"use client";
import { recordCommand } from "@/lib/diagnostics";

import { LockedControl } from "@/app/_components/ProjectAccess";
import { READ_ONLY_MESSAGE } from "@/lib/projectAccess";

import { useMemo, useRef, useState } from "react";
import { Trash2 } from "lucide-react";

import InlineDatePicker from "@/app/_components/InlineDatePicker";
import ResponsiveInput, { ResponsiveTextarea } from "@/app/_components/ResponsiveInput";
import {
  alignDateRangeOnBoundaryChange,
  type DateRangeBoundary,
} from "@/lib/dateUtils";
import { normalizeReportingDate } from "@/lib/reportingCalendar";
import {
  buildDefaultCourseWeeklyLineConfig,
  buildGeneratedWeeklyReportEntry,
  buildWeeklyCleanText,
  buildSuggestedWeeklyLineConfig,
  buildWeeklyArchiveMarkdown,
  buildWeeklyProfileFromEntry,
  buildWeeklyMarkdown,
  createEmptyWeeklyNarrative,
  parseLegacyWeeklyArchive,
  resolveDefaultWeeklyProjectManager,
  upsertWeeklyReportHistoryEntry,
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
  readOnly?: boolean;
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

type NewLineDraft = {
  title: string;
  sourceType: WeeklyReportLineConfig["sourceType"];
  sourceId: string;
};

const buildDownload = (filename: string, content: string, contentType = "text/markdown;charset=utf-8") => {
  const blob = new Blob([content], { type: contentType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};

const sanitizeFilename = (value: string) => normalizeFilenamePart(value || "weekly");

const normalizeFilenamePart = (value: string) => value.trim().replace(/[\\/:*?"<>|]+/g, "-") || "weekly";

const formatDateLabel = (date: Date | null) => {
  if (!date || Number.isNaN(date.getTime())) return "";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}.${month}.${date.getFullYear()}`;
};

const parseDateKey = (value: string) => {
  return normalizeReportingDate(value) ?? new Date(Number.NaN);
};

const getReportingDayTime = (date: Date) =>
  normalizeReportingDate(date)?.getTime() ?? Number.NaN;

export const isDateInReportingPeriod = (date: Date, period: ReportingPeriod) => {
  const current = getReportingDayTime(date);
  const start = getReportingDayTime(new Date(period.startDate));
  const end = getReportingDayTime(new Date(period.endDate));
  return current >= start && current <= end;
};

const splitNarrativeLines = (value: string) =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

const mergeImportedLegacyEntries = (
  current: WeeklyReportHistoryEntry[],
  imported: WeeklyReportHistoryEntry[]
) =>
  imported.reduce(
    (history, entry) => upsertWeeklyReportHistoryEntry(history, entry),
    current
  );

const buildNextNarrative = (
  base: WeeklyReportNarrativeBlocks,
  key: keyof WeeklyReportNarrativeBlocks,
  value: string
): WeeklyReportNarrativeBlocks => ({
  ...base,
  [key]: value,
});

export default function WeeklyReportPanel({
  readOnly = false,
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
  const [selectedHistoryEntryId, setSelectedHistoryEntryId] = useState("");
  const [newLineDraft, setNewLineDraft] = useState<NewLineDraft | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [dismissedRecommendations, setDismissedRecommendations] = useState<
    Partial<Record<keyof WeeklyReportNarrativeBlocks, string[]>>
  >({});

  const weekPeriods = useMemo(
    () =>
      reportingPeriods
        .filter((period) => period.kind === "week")
        .slice()
        .sort((left, right) => (left.order ?? 0) - (right.order ?? 0)),
    [reportingPeriods]
  );

  const defaultCourseLineConfig = useMemo(
    () => buildDefaultCourseWeeklyLineConfig(snapshot),
    [snapshot]
  );

  const preferredWeekId = useMemo(() => {
    const effectiveLineConfig = weeklyReportLineConfig.length > 0 ? weeklyReportLineConfig : defaultCourseLineConfig;
    const groupIds = new Set(
      effectiveLineConfig
        .filter((line) => line.sourceType === "group")
        .map((line) => line.sourceId)
    );
    const milestoneIds = new Set(
      effectiveLineConfig
        .filter((line) => line.sourceType === "milestone")
        .map((line) => line.sourceId)
    );
    const reportTaskIds = new Set(
      snapshot.tasksData
        .filter((task) => !task.isParent && (groupIds.has(task.groupId) || milestoneIds.has(task.id)))
        .map((task) => task.id)
    );
    const latestActualDate = snapshot.assignments.reduce<Date | null>((latest, assignment) => {
      if (reportTaskIds.size > 0 && !reportTaskIds.has(assignment.taskId)) return latest;
      if (!assignment.actualDaily || typeof assignment.actualDaily !== "object") return latest;

      return Object.entries(assignment.actualDaily).reduce<Date | null>((innerLatest, [dateKey, hours]) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return innerLatest;
        if (typeof hours !== "number" || !Number.isFinite(hours) || hours <= 0) return innerLatest;
        const date = parseDateKey(dateKey);
        if (Number.isNaN(date.getTime())) return innerLatest;
        if (!innerLatest || date.getTime() > innerLatest.getTime()) return date;
        return innerLatest;
      }, latest);
    }, null);

    const periodWithActual = latestActualDate
      ? weekPeriods.find((period) => isDateInReportingPeriod(latestActualDate, period))
      : null;
    if (periodWithActual) return periodWithActual.id;

    const today = new Date();
    const currentPeriod = weekPeriods.find((period) => isDateInReportingPeriod(today, period));
    if (currentPeriod) return currentPeriod.id;

    const todayTime = getReportingDayTime(today);
    const latestPastPeriod = weekPeriods
      .slice()
      .reverse()
      .find((period) => getReportingDayTime(new Date(period.startDate)) <= todayTime);
    return latestPastPeriod?.id || weekPeriods[0]?.id || "";
  }, [defaultCourseLineConfig, snapshot.assignments, snapshot.tasksData, weekPeriods, weeklyReportLineConfig]);

  const resolvedSelectedWeekId = useMemo(() => {
    if (selectedWeekId && weekPeriods.some((period) => period.id === selectedWeekId)) {
      return selectedWeekId;
    }
    return preferredWeekId;
  }, [preferredWeekId, selectedWeekId, weekPeriods]);

  const selectedPeriod = useMemo(
    () => weekPeriods.find((period) => period.id === resolvedSelectedWeekId) || null,
    [resolvedSelectedWeekId, weekPeriods]
  );

  const resolvedProfile = useMemo<WeeklyReportProfile>(() => {
    const baseProfile =
      weeklyProfile || buildWeeklyProfileFromEntry(null, snapshot.projectStartDate, projectId ? `/p/${projectId}` : "");
    if (baseProfile.projectManagerName.trim()) return baseProfile;
    return {
      ...baseProfile,
      projectManagerName: resolveDefaultWeeklyProjectManager(snapshot),
    };
  }, [projectId, snapshot, weeklyProfile]);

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

  const selectedHistoryEntry = useMemo(
    () => weeklyReportHistory.find((entry) => entry.id === selectedHistoryEntryId) || null,
    [selectedHistoryEntryId, weeklyReportHistory]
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
  const previewEntry = selectedHistoryEntry || generatedDraftEntry || existingGeneratedEntry || existingLegacyEntry;
  const editableGeneratedEntry =
    selectedHistoryEntry && selectedHistoryEntry.source !== "generated"
      ? null
      : selectedHistoryEntry || generatedDraftEntry;
  const inferredDeadlineDate = resolvedProfile.deadlineDate ? null : generatedDraftEntry?.snapshot?.deadlineDate || null;

  const syncGeneratedEntry = (entry: WeeklyReportHistoryEntry | null) => {
    if (readOnly || !entry) return;
    onWeeklyReportHistoryChange(upsertWeeklyReportHistoryEntry(weeklyReportHistory, entry));
    setSelectedHistoryEntryId(entry.id);
  };

  const handleNarrativeChange = (key: keyof WeeklyReportNarrativeBlocks, value: string) => {
    if (!editableGeneratedEntry?.snapshot) return;
    const nextNarrative = buildNextNarrative(editableGeneratedEntry.narrative, key, value);
    syncGeneratedEntry({
      ...editableGeneratedEntry,
      narrative: nextNarrative,
      updatedAt: new Date(),
      markdown: buildWeeklyMarkdown(editableGeneratedEntry.snapshot, nextNarrative),
    });
  };

  const handleSaveGeneratedReport = () => {
    recordCommand("reportSave");
    syncGeneratedEntry(generatedDraftEntry);
  };

  const handleApplyRecommendations = () => {
    recordCommand("reportBuild");
    if (!editableGeneratedEntry?.snapshot) return;
    syncGeneratedEntry({
      ...editableGeneratedEntry,
      narrative: editableGeneratedEntry.recommendations,
      updatedAt: new Date(),
      markdown: buildWeeklyMarkdown(editableGeneratedEntry.snapshot, editableGeneratedEntry.recommendations),
    });
  };

  const handleAddRecommendationLine = (key: keyof WeeklyReportNarrativeBlocks, line: string) => {
    const currentLines = splitNarrativeLines(displayedNarrative[key]);
    if (currentLines.includes(line)) return;
    handleNarrativeChange(key, [...currentLines, line].join("\n"));
  };

  const handleRemoveNarrativeLine = (key: keyof WeeklyReportNarrativeBlocks, line: string) => {
    const nextLines = splitNarrativeLines(displayedNarrative[key]).filter((candidate) => candidate !== line);
    handleNarrativeChange(key, nextLines.join("\n"));
  };

  const handleDismissRecommendationLine = (key: keyof WeeklyReportNarrativeBlocks, line: string) => {
    setDismissedRecommendations((current) => ({
      ...current,
      [key]: [...(current[key] || []), line],
    }));
    handleRemoveNarrativeLine(key, line);
  };

  const handleProfileField = (key: keyof WeeklyReportProfile, value: string | Date | null) => {
    onWeeklyProfileChange({
      ...resolvedProfile,
      [key]: value,
    });
  };

  const applyWeeklyProfileDateRangeBoundary = (boundary: DateRangeBoundary, value: Date | null) => {
    const next = alignDateRangeOnBoundaryChange(
      { start: resolvedProfile.kickoffDate, end: resolvedProfile.deadlineDate },
      boundary,
      value,
    );
    onWeeklyProfileChange({
      ...resolvedProfile,
      kickoffDate: next.start,
      deadlineDate: next.end,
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

  const getEditableLineConfigBase = () =>
    weeklyReportLineConfig.length > 0 ? weeklyReportLineConfig : defaultCourseLineConfig;

  const handleAddLineConfig = () => {
    if (newLineDraft) return;
    setNewLineDraft({
      title: "",
      sourceType: "group",
      sourceId: "",
    });
  };

  const handleSaveNewLineConfig = () => {
    if (!newLineDraft) return;
    const title = newLineDraft.title.trim();
    if (!title || !newLineDraft.sourceId) return;
    const baseConfig = getEditableLineConfigBase();
    onWeeklyReportLineConfigChange([
      ...baseConfig,
      {
        id: `weekly-line-${Date.now()}`,
        title,
        sourceType: newLineDraft.sourceType,
        sourceId: newLineDraft.sourceId,
        order: baseConfig.length,
      },
    ]);
    setNewLineDraft(null);
  };

  const handleRemoveLineConfig = (lineId: string) => {
    onWeeklyReportLineConfigChange(
      weeklyReportLineConfig
        .filter((line) => line.id !== lineId)
        .map((line, index) => ({ ...line, order: index }))
    );
  };

  const handleRemovePreviewLine = (lineId: string) => {
    const baseConfig = getEditableLineConfigBase();
    onWeeklyReportLineConfigChange(
      baseConfig
        .filter((line) => line.id !== lineId)
        .map((line, index) => ({ ...line, order: index }))
    );
  };

  const handleFillCourseLineConfig = () => {
    recordCommand("reportBuild");
    onWeeklyReportLineConfigChange(defaultCourseLineConfig);
  };

  const handleImportLegacyFile = async (file: File) => {
    const operationId = recordCommand("reportImport");
    setImportError(null);
    try {
      const content = await file.text();
      const importedEntries = parseLegacyWeeklyArchive(content, reportingPeriods);
      if (importedEntries.length === 0) {
        recordCommand("reportImport", "rejected", { operationId, code: "INVALID_INPUT" });
        setImportError("Не удалось распознать weekly-секции в выбранном markdown.");
        return;
      }

      onWeeklyReportHistoryChange(mergeImportedLegacyEntries(weeklyReportHistory, importedEntries));

      const latestImported = importedEntries[0] || null;
      if (!weeklyProfile) {
        onWeeklyProfileChange(
          buildWeeklyProfileFromEntry(latestImported, snapshot.projectStartDate, projectId ? `/p/${projectId}` : "")
        );
      }
      if (weeklyReportLineConfig.length === 0) {
        onWeeklyReportLineConfigChange(buildSuggestedWeeklyLineConfig(snapshot, latestImported));
      }
      if (latestImported) {
        setSelectedHistoryEntryId(latestImported.id);
        setSelectedWeekId(latestImported.periodId);
      }
      recordCommand("reportImport", "success", { operationId, affected: importedEntries.length });
    } catch (error) {
      recordCommand("reportImport", "error", { operationId, code: "CLIENT_ERROR" });
      setImportError(error instanceof Error ? error.message : "Не удалось импортировать legacy markdown.");
    }
  };

  const handleOpenHistoryEntry = (entry: WeeklyReportHistoryEntry) => {
    recordCommand("reportOpen");
    setSelectedHistoryEntryId(entry.id);
    setSelectedWeekId(entry.periodId);
  };

  const handleDownloadWeekly = () => {
    recordCommand("reportDownload");
    const entryToDownload = previewEntry;
    if (!entryToDownload) return;
    if (!selectedHistoryEntry && generatedDraftEntry) {
      syncGeneratedEntry(generatedDraftEntry);
    }
    const filename = `${sanitizeFilename(snapshot.projectName)}-weekly-${entryToDownload.periodId || "report"}.md`;
    buildDownload(filename, entryToDownload.markdown);
  };

  const handleDownloadArchive = () => {
    recordCommand("reportArchive");
    const entries = !selectedHistoryEntry && generatedDraftEntry
      ? upsertWeeklyReportHistoryEntry(weeklyReportHistory, generatedDraftEntry)
      : weeklyReportHistory;
    const content = buildWeeklyArchiveMarkdown(entries);
    if (!content.trim()) return;
    buildDownload(`${sanitizeFilename(snapshot.projectName)}-weekly-archive.md`, content);
  };

  const handleDownloadHistoryEntry = (entry: WeeklyReportHistoryEntry) => {
    recordCommand("reportDownload");
    const filename = `${sanitizeFilename(snapshot.projectName)}-weekly-${entry.periodId}.md`;
    buildDownload(filename, entry.markdown);
  };

  const handleDownloadHistoryCleanText = (entry: WeeklyReportHistoryEntry) => {
    recordCommand("reportDownload");
    const filename = `${sanitizeFilename(snapshot.projectName)}-weekly-${entry.periodId}-clean.txt`;
    buildDownload(filename, buildWeeklyCleanText(entry.markdown), "text/plain;charset=utf-8");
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

  const displayedNarrative = previewEntry?.narrative || generatedDraftEntry?.narrative || createEmptyWeeklyNarrative();
  const recommendationPreview =
    editableGeneratedEntry?.recommendations ||
    (!selectedHistoryEntry ? generatedDraftEntry?.recommendations : null) ||
    createEmptyWeeklyNarrative();
  const renderNarrativeEditor = (key: keyof WeeklyReportNarrativeBlocks, label: string) => {
    const narrativeLines = splitNarrativeLines(displayedNarrative[key]);
    const recommendationLines = splitNarrativeLines(recommendationPreview[key]).filter(
      (line) => !(dismissedRecommendations[key] || []).includes(line) && !narrativeLines.includes(line)
    );
    return (
      <label className="space-y-1">
        <span className="text-[10px] font-semibold text-brand-black">{label}</span>
        <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><ResponsiveTextarea
          value={displayedNarrative[key]}
          onChange={(event) => handleNarrativeChange(key, event.target.value)}
          disabled={!editableGeneratedEntry}
          rows={6}
          className="w-full rounded border border-brand-gray px-3 py-2 text-[10px] text-brand-black disabled:bg-surface-muted/50"
        /></LockedControl>
        {narrativeLines.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {narrativeLines.map((line) => (
              <LockedControl locked={readOnly} label="Убрать:" message={READ_ONLY_MESSAGE} key={`remove-${key}-${line}`}><button
                key={`remove-${key}-${line}`}
                type="button"
                onClick={() => handleRemoveNarrativeLine(key, line)}
                disabled={!editableGeneratedEntry}
                className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black/70 hover:bg-brand-gray/20 disabled:opacity-50"
              >
                Убрать: {line.replace(/^[🔥🥲🎯]\s*/u, "").slice(0, 42)}
              </button></LockedControl>
            ))}
          </div>
        )}
        {recommendationLines.length > 0 && (
          <div className="space-y-1 rounded border border-brand-gray/60 bg-surface-muted/40 p-2 text-[10px]">
            <div className="font-semibold text-brand-black/60">Автопредложения</div>
            {recommendationLines.map((line) => (
              <div key={`rec-${key}-${line}`} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-brand-black/70">{line}</span>
                <span className="flex gap-1">
                  <LockedControl locked={readOnly} label="Добавить" message={READ_ONLY_MESSAGE}><button
                    type="button"
                    onClick={() => handleAddRecommendationLine(key, line)}
                    disabled={!editableGeneratedEntry}
                    className="rounded border border-brand-gray bg-white px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
                  >
                    Добавить
                  </button></LockedControl>
                  <LockedControl locked={readOnly} label="Отклонить" message={READ_ONLY_MESSAGE}><button
                    type="button"
                    onClick={() => handleDismissRecommendationLine(key, line)}
                    disabled={!editableGeneratedEntry}
                    className="rounded border border-brand-gray bg-white px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
                  >
                    Отклонить
                  </button></LockedControl>
                </span>
              </div>
            ))}
          </div>
        )}
      </label>
    );
  };

  return (
    <div className="bb-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
        <span>weekly</span>
      </div>

      <div className="p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          <label className="flex items-center gap-1">
            <span className="text-brand-black/60">Неделя</span>
            <select
              value={resolvedSelectedWeekId}
              onChange={(event) => {
                setSelectedHistoryEntryId("");
                setSelectedWeekId(event.target.value);
              }}
              className="min-w-44 rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
            >
              {weekPeriods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.label}
                </option>
              ))}
            </select>
          </label>

          <LockedControl locked={readOnly} label="Импортировать legacy md" message={READ_ONLY_MESSAGE}><button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded border border-brand-gray px-3 py-1.5 text-[10px] text-brand-black hover:bg-brand-gray/20"
          >
            Импортировать legacy md
          </button></LockedControl>
          <input
            ref={fileInputRef}
                disabled={readOnly}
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
                <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><InlineDatePicker
                  value={resolvedProfile.kickoffDate}
                  onChange={(date) => applyWeeklyProfileDateRangeBoundary("start", date)}
                  ariaLabel="Старт weekly profile"
                  triggerClassName="w-full justify-between rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  textClassName="text-[10px] text-brand-black"
                  format="long"
                /></LockedControl>
              </label>
              <label className="space-y-1">
                <span className="text-brand-black/60">Дедлайн</span>
                <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><InlineDatePicker
                  value={resolvedProfile.deadlineDate}
                  onChange={(date) => applyWeeklyProfileDateRangeBoundary("end", date)}
                  ariaLabel="Дедлайн weekly profile"
                  triggerClassName="w-full justify-between rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  textClassName="text-[10px] text-brand-black"
                  format="long"
                /></LockedControl>
                {inferredDeadlineDate && (
                  <div className="text-[10px] text-brand-black/45">
                    Если пусто: {formatDateLabel(inferredDeadlineDate)} по крайней задаче проекта
                  </div>
                )}
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="text-brand-black/60">Описание финиша</span>
                <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><ResponsiveInput
                  type="text"
                  value={resolvedProfile.finishLabel}
                  onChange={(event) => handleProfileField("finishLabel", event.target.value)}
                  className="w-full rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                /></LockedControl>
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="text-brand-black/60">Заголовок прогресса</span>
                <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><ResponsiveInput
                  type="text"
                  value={resolvedProfile.overallProgressLabel}
                  onChange={(event) => handleProfileField("overallProgressLabel", event.target.value)}
                  className="w-full rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                /></LockedControl>
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="text-brand-black/60">Проджект</span>
                <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><ResponsiveInput
                  type="text"
                  value={resolvedProfile.projectManagerName}
                  onChange={(event) => handleProfileField("projectManagerName", event.target.value)}
                  className="w-full rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                /></LockedControl>
              </label>
              <label className="space-y-1">
                <span className="text-brand-black/60">ИК URL</span>
                <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><ResponsiveInput
                  type="url"
                  value={resolvedProfile.idealConceptUrl}
                  onChange={(event) => handleProfileField("idealConceptUrl", event.target.value)}
                  className="w-full rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                /></LockedControl>
              </label>
              <label className="space-y-1">
                <span className="text-brand-black/60">Проект URL</span>
                <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><ResponsiveInput
                  type="url"
                  value={resolvedProfile.projectLinkUrl}
                  onChange={(event) => handleProfileField("projectLinkUrl", event.target.value)}
                  className="w-full rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                /></LockedControl>
              </label>
            </div>
          </div>

          <div className="border border-brand-gray/60 rounded-md p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[10px] font-semibold text-brand-black">Конфиг строк «Прогресс по курсам»</div>
              <div className="flex flex-wrap gap-1">
                <LockedControl locked={readOnly} label="Добавить строку" message={READ_ONLY_MESSAGE}><button
                  type="button"
                  onClick={handleAddLineConfig}
                  disabled={Boolean(newLineDraft)}
                  className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
                >
                  Добавить строку
                </button></LockedControl>
                <LockedControl locked={readOnly} label="Заполнить курсы с прогрессом" message={READ_ONLY_MESSAGE}><button
                  type="button"
                  onClick={handleFillCourseLineConfig}
                  className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20"
                >
                  Заполнить курсы с прогрессом
                </button></LockedControl>
              </div>
            </div>
            <div className="space-y-2">
              {weeklyReportLineConfig.length === 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] text-brand-black/50">
                    Сейчас отчёт автоматически использует первые 22 группы, но добавляет в прогресс только курсы с прогрессом больше 0%. Кнопка выше сохранит этот список в конфиг.
                  </div>
                  <div className="max-h-44 overflow-auto rounded border border-brand-gray/60 bg-surface-muted/30">
                    {defaultCourseLineConfig.map((line) => {
                      const sourceLabel = sourceOptions.group.find((option) => option.id === line.sourceId)?.label || line.sourceId;
                      return (
                        <div key={line.id} className="grid grid-cols-[36px_minmax(0,1fr)_minmax(0,2fr)] gap-2 border-b border-brand-gray/40 px-2 py-1 text-[10px] last:border-b-0">
                          <span className="text-brand-black/50">{line.order + 1}</span>
                          <span className="font-semibold text-brand-black">{line.title}</span>
                          <span className="truncate text-brand-black/60">{sourceLabel}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {newLineDraft && (
                <div className="grid grid-cols-1 gap-2 rounded border border-brand-yellow/70 bg-brand-yellow/10 p-2 md:grid-cols-[36px_minmax(0,1fr)_120px_minmax(0,1fr)_auto]">
                  <div className="rounded border border-brand-gray bg-white px-2 py-1 text-[10px] text-brand-black/50">
                    {getEditableLineConfigBase().length + 1}
                  </div>
                  <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><ResponsiveInput
                    type="text"
                    value={newLineDraft.title}
                    onChange={(event) => setNewLineDraft({ ...newLineDraft, title: event.target.value })}
                    placeholder="Название строки"
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  /></LockedControl>
                  <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><select
                    value={newLineDraft.sourceType}
                    onChange={(event) =>
                      setNewLineDraft({
                        ...newLineDraft,
                        sourceType: event.target.value as WeeklyReportLineConfig["sourceType"],
                        sourceId: "",
                      })
                    }
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  >
                    <option value="group">group</option>
                    <option value="milestone">milestone</option>
                  </select></LockedControl>
                  <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><select
                    value={newLineDraft.sourceId}
                    onChange={(event) => setNewLineDraft({ ...newLineDraft, sourceId: event.target.value })}
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  >
                    <option value="">— выбрать источник —</option>
                    {sourceOptions[newLineDraft.sourceType].map((option) => (
                      <option key={`new-${option.type}-${option.id}`} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select></LockedControl>
                  <div className="flex gap-1">
                    <LockedControl locked={readOnly} label="Сохранить" message={READ_ONLY_MESSAGE}><button
                      type="button"
                      onClick={handleSaveNewLineConfig}
                      disabled={!newLineDraft.title.trim() || !newLineDraft.sourceId}
                      className="rounded border border-brand-gray bg-white px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
                    >
                      Сохранить
                    </button></LockedControl>
                    <LockedControl locked={readOnly} label="Отмена" message={READ_ONLY_MESSAGE}><button
                      type="button"
                      onClick={() => setNewLineDraft(null)}
                      className="rounded border border-brand-gray bg-white px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20"
                    >
                      Отмена
                    </button></LockedControl>
                  </div>
                </div>
              )}
              {weeklyReportLineConfig.map((line, index) => (
                <div key={line.id} className="grid grid-cols-1 md:grid-cols-[36px_minmax(0,1fr)_120px_minmax(0,1fr)_auto] gap-2">
                  <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><ResponsiveInput
                    type="number"
                    value={index + 1}
                    onChange={(event) => handleLineConfigChange(line.id, "order", Math.max(0, Number(event.target.value) - 1))}
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  /></LockedControl>
                  <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><ResponsiveInput
                    type="text"
                    value={line.title}
                    onChange={(event) => handleLineConfigChange(line.id, "title", event.target.value)}
                    placeholder="Название строки"
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  /></LockedControl>
                  <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><select
                    value={line.sourceType}
                    onChange={(event) => handleLineConfigChange(line.id, "sourceType", event.target.value)}
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black"
                  >
                    <option value="group">group</option>
                    <option value="milestone">milestone</option>
                  </select></LockedControl>
                  <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><select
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
                  </select></LockedControl>
                  <LockedControl locked={readOnly} label="Удалить" message={READ_ONLY_MESSAGE}><button
                    type="button"
                    onClick={() => handleRemoveLineConfig(line.id)}
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20"
                  >
                    Удалить
                  </button></LockedControl>
                </div>
              ))}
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
                Прогресс по курсам
              </div>
              <div className="divide-y divide-brand-gray/60">
                {previewEntry.snapshot.lineSnapshots.map((line) => (
                  <div
                    key={line.configId}
                    className="grid grid-cols-[minmax(0,1fr)_56px_28px] items-center gap-2 px-4 py-2 text-[10px]"
                  >
                    <div className="min-w-0 text-brand-black">
                      <span>{line.status === "done" ? "✅" : "▶️"}</span>{" "}
                      <span>{line.title}</span>
                    </div>
                    <div className="text-right text-brand-black/70">{line.progressPercent.toFixed(1)}%</div>
                    <LockedControl locked={readOnly} label="Удалить строку прогресса" message={READ_ONLY_MESSAGE}><button
                      type="button"
                      onClick={() => handleRemovePreviewLine(line.configId)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded border border-brand-gray text-brand-black/60 hover:bg-red-50 hover:text-red-600"
                      title="Удалить строку прогресса"
                      aria-label={`Удалить строку прогресса ${line.title}`}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button></LockedControl>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <LockedControl locked={readOnly} label="Обновить рекомендации" message={READ_ONLY_MESSAGE}><button
            type="button"
            onClick={handleApplyRecommendations}
            disabled={!editableGeneratedEntry}
            className="rounded border border-brand-gray px-3 py-1.5 text-[10px] text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
          >
            Обновить рекомендации
          </button></LockedControl>
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {renderNarrativeEditor("goodNews", "Хорошие новости")}
          {renderNarrativeEditor("challenges", "С чем справляемся")}
          {renderNarrativeEditor("nextGoals", "Ключевые цели")}
          {renderNarrativeEditor("conclusions", "Выводы")}
        </div>

        <div className="bb-panel">
          <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-xs font-semibold text-brand-black bg-surface-muted">
            <span>История weekly</span>
            <LockedControl locked={readOnly} label="Сохранить отчет в историю" message={READ_ONLY_MESSAGE}><button
              type="button"
              onClick={handleSaveGeneratedReport}
              disabled={!generatedDraftEntry}
              className="rounded border border-brand-gray bg-white px-3 py-1.5 text-[10px] font-normal text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
            >
              Сохранить отчет в историю
            </button></LockedControl>
          </div>
          <div className="divide-y divide-brand-gray/60">
            {weeklyReportHistory.length === 0 && (
              <div className="px-4 py-2 text-[10px] text-brand-black/50">
                Сохраненных weekly-отчетов пока нет.
              </div>
            )}
            {weeklyReportHistory.map((entry) => (
              <div key={`${entry.source}-${entry.periodId}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-[10px]">
                <div className="text-brand-black">
                  <span className="font-semibold">{entry.periodLabel}</span>{" "}
                  <span className="text-brand-black/50">({entry.source === "generated" ? "generated" : "legacy"})</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => handleOpenHistoryEntry(entry)}
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20"
                  >
                    Открыть
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadHistoryEntry(entry)}
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20"
                  >
                    Скачать md
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadHistoryCleanText(entry)}
                    className="rounded border border-brand-gray px-2 py-1 text-[10px] text-brand-black hover:bg-brand-gray/20"
                  >
                    Скачать очищенный txt
                  </button>
                </div>
              </div>
            ))}
          </div>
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

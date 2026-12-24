"use client";
import { recordCommand } from "@/lib/diagnostics";

import { Loader2, Pin, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEventHandler } from "react";
import { createPortal } from "react-dom";

import InlineDatePicker from "@/app/_components/InlineDatePicker";
import ResponsiveInput from "@/app/_components/ResponsiveInput";
import {
  buildSavedStateDownloadUrl,
  createCurrentSavedState,
  createSavedStateCaptureId,
  deleteSavedState,
  listSavedStates,
  loadSavedState,
  preflightProjectWorkspaceText,
  preflightSavedStateDownload,
  ProjectWriteError,
  SavedStateClientError,
  setSavedStatePin,
  type SavedStateMutationResult,
  type SavedStatePolicy,
  type SavedStateSummary,
  type WorkspaceImportManifest,
} from "@/lib/api";
import {
  inspectWorkspaceResourceRateNormalization,
  type ResourceRateNormalizationNotice,
} from "@/lib/resourceRateNormalization";
import { buildSavedStateName } from "@/lib/savedStateName";
import { parseDateKey } from "@/lib/schedule/dates";
import {
  formatProjectDateInput,
  formatProjectDateTimeStamp,
} from "@/lib/schedule/projectTimeZone";

type LoadResult =
  | { ok: true; rateNormalizations?: ResourceRateNormalizationNotice[] }
  | { ok: false; error: string };

type PreparedImportedWorkspace = {
  text: string;
  sourceHash: string;
  sizeBytes: number;
  manifest: WorkspaceImportManifest;
};

type SavedStatesDialogControllerProps = {
  initialDialog?: "save" | "load" | null;
  projectId: string;
  projectName: string;
  disabled: boolean;
  triggerClassName: string;
  onTriggerMouseDown: MouseEventHandler<HTMLButtonElement>;
  prepareConfirmedProjectRevision: () => Promise<number>;
  onProjectRevisionConflict: (message: string) => void;
  getWeekCycleLabelByDate: (date: Date) => string;
  hasProjectData: boolean;
  onRestoreWorkspace: (
    payload: unknown,
    importedFile?: PreparedImportedWorkspace,
  ) => Promise<LoadResult>;
  onRestoreComplete?: () => void;
  onDownloadCurrentWorkspace: () => Promise<void>;
};

type SavedStateBoundaryPrompt =
  | {
      kind: "replace-oldest-pin";
      target: SavedStateSummary;
      candidate: SavedStateSummary;
    }
  | {
      kind: "unpin-delete-oldest";
      target: SavedStateSummary;
      candidate: SavedStateSummary;
    }
  | {
      kind: "delete";
      target: SavedStateSummary;
    };

type PendingSavedStateCaptureIntent = {
  draftName: string;
  name: string;
  captureId: string;
  expectedProjectRevision: number;
};

const DEFAULT_SAVED_STATE_POLICY: SavedStatePolicy = {
  status: "retention_pending",
  enabledAt: null,
  ordinaryLimit: 20,
  pinnedLimit: 10,
  ordinaryCount: 0,
  pinnedCount: 0,
  totalCount: 0,
};

const isSavedStateSummary = (value: unknown): value is SavedStateSummary => {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<SavedStateSummary>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.name === "string" &&
    typeof candidate.createdAt === "string" &&
    typeof candidate.isPinned === "boolean"
  );
};

const updateCatalogAfterMutation = (
  items: SavedStateSummary[],
  result: SavedStateMutationResult,
) => {
  const replacements = new Map<string, SavedStateSummary>([[result.item.id, result.item]]);
  if (result.displacedItem) replacements.set(result.displacedItem.id, result.displacedItem);
  const next = items
    .filter(item => item.id !== result.deletedItem?.id)
    .map(item => replacements.get(item.id) ?? item);
  if (!next.some(item => item.id === result.item.id)) next.unshift(result.item);
  return next;
};

export default function SavedStatesDialogController({
  initialDialog = null,
  projectId,
  projectName,
  disabled,
  triggerClassName,
  onTriggerMouseDown,
  prepareConfirmedProjectRevision,
  onProjectRevisionConflict,
  getWeekCycleLabelByDate,
  hasProjectData,
  onRestoreWorkspace,
  onRestoreComplete,
  onDownloadCurrentWorkspace,
}: SavedStatesDialogControllerProps) {
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [loadDialogOpen, setLoadDialogOpen] = useState(false);
  const [saveNameDraft, setSaveNameDraft] = useState("");
  const [savedStates, setSavedStates] = useState<SavedStateSummary[]>([]);
  const [savedStatePolicy, setSavedStatePolicy] = useState(DEFAULT_SAVED_STATE_POLICY);
  const [savedStateFeedback, setSavedStateFeedback] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);
  const [savedStateBoundaryPrompt, setSavedStateBoundaryPrompt] =
    useState<SavedStateBoundaryPrompt | null>(null);
  const [savedStateDateFilter, setSavedStateDateFilter] = useState("");
  const [loadFileError, setLoadFileError] = useState<string | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [busyActions, setBusyActions] = useState<Record<string, boolean>>({});
  const [pendingLoadAction, setPendingLoadAction] = useState<{
    payload: unknown;
    label: string;
    replacesExistingData: boolean;
    rateNormalizations: ResourceRateNormalizationNotice[];
    importedFile?: PreparedImportedWorkspace;
  } | null>(null);
  const [pendingLoadError, setPendingLoadError] = useState<string | null>(null);
  const loadFileInputRef = useRef<HTMLInputElement | null>(null);
  const savedStateCaptureIntentRef = useRef<PendingSavedStateCaptureIntent | null>(null);

  const isActionBusy = useCallback((action: string) => Boolean(busyActions[action]), [busyActions]);
  const runWithBusy = useCallback(async (action: string, work: () => Promise<void>) => {
    setBusyActions(previous => ({ ...previous, [action]: true }));
    try {
      await work();
    } finally {
      setBusyActions(previous => {
        const next = { ...previous };
        delete next[action];
        return next;
      });
    }
  }, []);

  const refreshSavedStates = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const catalog = await listSavedStates(projectId);
      setSavedStates(catalog.items);
      setSavedStatePolicy(catalog.policy);
      return true;
    } catch (error) {
      setSavedStateFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Не удалось загрузить список сохранений.",
      });
      return false;
    } finally {
      setCatalogLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!initialDialog) return;
    savedStateCaptureIntentRef.current = null;
    setSavedStateFeedback(null);
    setSavedStateDateFilter("");
    setLoadFileError(null);
    setSaveNameDraft("");
    setSaveDialogOpen(initialDialog === "save");
    setLoadDialogOpen(initialDialog === "load");
    void refreshSavedStates();
  }, [initialDialog, refreshSavedStates]);

  const openSaveDialog = () => {
    savedStateCaptureIntentRef.current = null;
    setSavedStateFeedback(null);
    setSavedStateDateFilter("");
    setSaveNameDraft("");
    setLoadDialogOpen(false);
    void runWithBusy("header-open-save-dialog", async () => {
      await refreshSavedStates();
      setSaveDialogOpen(true);
    });
  };

  const openLoadDialog = () => {
    savedStateCaptureIntentRef.current = null;
    setSavedStateFeedback(null);
    setSavedStateDateFilter("");
    setLoadFileError(null);
    setSaveDialogOpen(false);
    void runWithBusy("header-open-load-dialog", async () => {
      await refreshSavedStates();
      setLoadDialogOpen(true);
    });
  };

  const closeSaveDialog = () => {
    savedStateCaptureIntentRef.current = null;
    setSaveDialogOpen(false);
  };

  const handleDownloadSavedState = (item: SavedStateSummary) => {
    void runWithBusy(`dialog-download-saved-state:${item.id}`, async () => {
      setSavedStateFeedback(null);
      try {
        await preflightSavedStateDownload(item.id, projectId);
        const downloadAnchor = document.createElement("a");
        downloadAnchor.href = buildSavedStateDownloadUrl(item.id, projectId);
        downloadAnchor.download = "";
        downloadAnchor.click();
      } catch (error) {
        setSavedStateFeedback({
          kind: "error",
          message: error instanceof Error ? error.message : "Не удалось скачать сохранение.",
        });
      }
    });
  };

  const handleSaveState = () => {
    const trimmed = saveNameDraft.trim();
    if (!trimmed) return;
    void runWithBusy("dialog-save-state", async () => {
      setSavedStateFeedback(null);
      try {
        const expectedProjectRevision = await prepareConfirmedProjectRevision();
        const previousIntent = savedStateCaptureIntentRef.current;
        const intent =
          previousIntent?.draftName === trimmed &&
          previousIntent.expectedProjectRevision === expectedProjectRevision
            ? previousIntent
            : {
                draftName: trimmed,
                name: buildSavedStateName(trimmed, projectName, new Date()),
                captureId: createSavedStateCaptureId(),
                expectedProjectRevision,
              };
        savedStateCaptureIntentRef.current = intent;
        const result = await createCurrentSavedState({
          name: intent.name,
          captureId: intent.captureId,
          expectedProjectRevision: intent.expectedProjectRevision,
          projectId,
        });
        if (result.capture.replayed) {
          const refreshed = await refreshSavedStates();
          if (!refreshed) return;
        } else {
          setSavedStatePolicy(result.policy);
          setSavedStates(previous => [
            result.item,
            ...previous.filter(
              item => item.id !== result.item.id && item.id !== result.replacedItem?.id,
            ),
          ]);
        }
        savedStateCaptureIntentRef.current = null;
        setSaveNameDraft("");
        setSavedStateDateFilter("");
        setSavedStateFeedback({
          kind: "success",
          message: result.replacedItem
            ? `Сохранено. Заменён самый старый снимок «${result.replacedItem.name}».`
            : "Состояние проекта сохранено.",
        });
      } catch (error) {
        if (error instanceof SavedStateClientError) {
          if (error.status >= 400 && error.status < 500) {
            savedStateCaptureIntentRef.current = null;
          }
        }
        if (
          (error instanceof SavedStateClientError || error instanceof ProjectWriteError) &&
          error.code === "PROJECT_REVISION_CONFLICT"
        ) {
          savedStateCaptureIntentRef.current = null;
          onProjectRevisionConflict(error.message);
          setSaveDialogOpen(false);
        }
        setSavedStateFeedback({
          kind: "error",
          message: error instanceof Error ? error.message : "Не удалось сохранить состояние проекта.",
        });
      }
    });
  };

  const handleSavedStatePin = (item: SavedStateSummary) => {
    void runWithBusy(`dialog-pin-saved-state:${item.id}`, async () => {
      setSavedStateFeedback(null);
      try {
        const result = await setSavedStatePin(item.id, !item.isPinned, projectId);
        setSavedStatePolicy(result.policy);
        setSavedStates(previous => updateCatalogAfterMutation(previous, result));
        setSavedStateFeedback({
          kind: "success",
          message: result.item.isPinned ? "Сохранение закреплено." : "Закрепление снято.",
        });
      } catch (error) {
        if (error instanceof SavedStateClientError) {
          const oldestPinned = error.details?.oldestPinned;
          if (error.code === "SAVED_STATE_PIN_LIMIT" && isSavedStateSummary(oldestPinned)) {
            setSavedStateBoundaryPrompt({
              kind: "replace-oldest-pin",
              target: item,
              candidate: oldestPinned,
            });
            return;
          }
          const oldestOrdinary = error.details?.oldestOrdinary;
          if (
            error.code === "SAVED_STATE_UNPIN_REQUIRES_DELETE" &&
            isSavedStateSummary(oldestOrdinary)
          ) {
            setSavedStateBoundaryPrompt({
              kind: "unpin-delete-oldest",
              target: item,
              candidate: oldestOrdinary,
            });
            return;
          }
        }
        setSavedStateFeedback({
          kind: "error",
          message: error instanceof Error ? error.message : "Не удалось изменить закрепление.",
        });
      }
    });
  };

  const cancelSavedStateBoundary = () => {
    recordCommand("snapshotCancel", "cancelled");
    setSavedStateBoundaryPrompt(null);
  };

  const confirmSavedStateBoundary = () => {
    const prompt = savedStateBoundaryPrompt;
    if (!prompt) return;
    void runWithBusy("dialog-confirm-saved-state-boundary", async () => {
      setSavedStateFeedback(null);
      try {
        if (prompt.kind === "delete") {
          const result = await deleteSavedState(prompt.target.id, projectId);
          setSavedStatePolicy(result.policy);
          setSavedStates(previous => previous.filter(item => item.id !== result.deletedItem.id));
          setSavedStateFeedback({ kind: "success", message: "Сохранение удалено." });
        } else if (prompt.kind === "replace-oldest-pin") {
          const result = await setSavedStatePin(prompt.target.id, true, projectId, {
            replaceOldestPinned: true,
            expectedOldestPinnedId: prompt.candidate.id,
          });
          setSavedStatePolicy(result.policy);
          setSavedStates(previous => updateCatalogAfterMutation(previous, result));
          setSavedStateFeedback({
            kind: "success",
            message: `Сохранение закреплено вместо «${prompt.candidate.name}».`,
          });
        } else {
          const result = await setSavedStatePin(prompt.target.id, false, projectId, {
            deleteOldestOrdinary: true,
            expectedDeleteId: prompt.candidate.id,
          });
          setSavedStatePolicy(result.policy);
          setSavedStates(previous => updateCatalogAfterMutation(previous, result));
          setSavedStateFeedback({
            kind: "success",
            message: `Закрепление снято; удалён снимок «${prompt.candidate.name}».`,
          });
        }
        setSavedStateBoundaryPrompt(null);
      } catch (error) {
        setSavedStateBoundaryPrompt(null);
        await refreshSavedStates();
        setSavedStateFeedback({
          kind: "error",
          message: error instanceof Error
            ? error.message
            : "Список сохранений изменился. Повторите действие.",
        });
      }
    });
  };

  const handleLoadState = (id: string) => {
    void runWithBusy(`dialog-load-saved-state:${id}`, async () => {
      setSavedStateFeedback(null);
      try {
        const loaded = await loadSavedState(id, projectId);
        const rateNormalizations = inspectWorkspaceResourceRateNormalization(loaded).notices;
        if (hasProjectData || rateNormalizations.length > 0) {
          setPendingLoadAction({
            payload: loaded,
            label: hasProjectData
              ? "Загрузка сохранения заменит текущие данные проекта."
              : "Сохранение готово к безопасной загрузке.",
            replacesExistingData: hasProjectData,
            rateNormalizations,
          });
          setPendingLoadError(null);
          setLoadDialogOpen(false);
          return;
        }
        const result = await onRestoreWorkspace(loaded);
        if (result.ok) {
          setLoadDialogOpen(false);
          onRestoreComplete?.();
        } else {
          setSavedStateFeedback({ kind: "error", message: result.error });
        }
      } catch (error) {
        setSavedStateFeedback({
          kind: "error",
          message: error instanceof Error ? error.message : "Не удалось загрузить сохранение.",
        });
      }
    });
  };

  const handleLoadFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const selection = recordCommand("fileSelected");
    setLoadFileError(null);
    try {
      const text = await file.text();
      recordCommand("fileSelected", "success", { operationId: selection });
      const preflight = await preflightProjectWorkspaceText(text, projectId);
      if (!preflight.ok) {
        setLoadFileError(preflight.error);
        return;
      }
      const importedFile = {
        text,
        sourceHash: preflight.sourceHash,
        sizeBytes: preflight.sizeBytes,
        manifest: preflight.manifest,
      };
      const fileSizeMb = (preflight.sizeBytes / (1024 * 1024)).toFixed(1);
      if (hasProjectData || preflight.manifest.rateNormalizations.length > 0) {
        setPendingLoadAction({
          payload: null,
          importedFile,
          label: `Файл проверен: ${preflight.manifest.taskCount} задач, ${fileSizeMb} МБ, SHA-256 ${preflight.sourceHash.slice(0, 12)}…. ${
            hasProjectData ? "Загрузка заменит текущие данные проекта." : "Файл готов к безопасной загрузке."
          }`,
          replacesExistingData: hasProjectData,
          rateNormalizations: preflight.manifest.rateNormalizations,
        });
        setPendingLoadError(null);
        setLoadDialogOpen(false);
        return;
      }
      const result = await onRestoreWorkspace(null, importedFile);
      if (result.ok) {
        setLoadDialogOpen(false);
        onRestoreComplete?.();
      } else {
        setLoadFileError(result.error);
      }
    } catch (error) {
      recordCommand("fileSelected", "error", { operationId: selection, code: "CLIENT_ERROR" });
      console.warn("Не удалось загрузить файл проекта.", error);
      setLoadFileError("Не удалось загрузить файл. Проверьте формат JSON.");
    } finally {
      event.target.value = "";
    }
  };

  const confirmPendingLoad = () => {
    if (!pendingLoadAction) return;
    void runWithBusy("dialog-confirm-pending-load", async () => {
      setPendingLoadError(null);
      const operationId = recordCommand("restoreConfirm");
      const restored = await onRestoreWorkspace(
        pendingLoadAction.payload,
        pendingLoadAction.importedFile,
      );
      recordCommand("restoreConfirm", restored.ok ? "success" : "unknown", { operationId });
      if (restored.ok) {
        setPendingLoadAction(null);
        onRestoreComplete?.();
      } else {
        setPendingLoadError(restored.error);
      }
    });
  };

  const cancelPendingLoad = () => {
    recordCommand("restoreCancel", "cancelled");
    setPendingLoadAction(null);
    setPendingLoadError(null);
  };

  const filteredSavedStates = useMemo(() => {
    if (!savedStateDateFilter) return savedStates;
    return savedStates.filter(item => item.createdAt.startsWith(savedStateDateFilter));
  }, [savedStateDateFilter, savedStates]);

  const renderBusySpinner = (busy: boolean, className = "h-3.5 w-3.5") =>
    busy ? <Loader2 className={`${className} animate-spin`} aria-hidden="true" /> : null;
  const busyButtonClassName = (busy: boolean) => (busy ? " cursor-wait" : "");

  const renderFeedback = () => savedStateFeedback && (
    <div
      role={savedStateFeedback.kind === "error" ? "alert" : "status"}
      className={`mb-2 rounded border px-2 py-1 text-[10px] ${
        savedStateFeedback.kind === "error"
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-emerald-200 bg-emerald-50 text-emerald-700"
      }`}
    >
      {savedStateFeedback.message}
    </div>
  );

  const renderDateFilter = (ariaLabel: string) => (
    <div className="mb-2 flex items-center gap-2 text-[10px] text-brand-black/60">
      <span>Фильтр по дате</span>
      <InlineDatePicker
        value={savedStateDateFilter ? parseDateKey(savedStateDateFilter) : null}
        onChange={date => setSavedStateDateFilter(date ? formatProjectDateInput(date) : "")}
        ariaLabel={ariaLabel}
        triggerClassName="min-w-[132px] justify-between rounded border border-brand-gray px-2 py-1 text-xs text-brand-black"
        textClassName="text-xs text-brand-black"
        format="long"
        getRowLabel={getWeekCycleLabelByDate}
        clearable
      />
      {savedStateDateFilter && (
        <button
          onClick={() => setSavedStateDateFilter("")}
          className="text-[10px] text-brand-black/60 hover:text-brand-black"
        >
          Сбросить
        </button>
      )}
    </div>
  );

  const renderCatalog = (mode: "save" | "load") => (
    <div className={`${mode === "save" ? "max-h-64" : "max-h-72"} overflow-y-auto rounded-md border border-brand-gray`}>
      {filteredSavedStates.map(item => {
        const pinBusy = isActionBusy(`dialog-pin-saved-state:${item.id}`);
        const loadBusy = isActionBusy(`dialog-load-saved-state:${item.id}`);
        const downloadBusy = isActionBusy(`dialog-download-saved-state:${item.id}`);
        return (
          <div
            key={item.id}
            className="flex items-center justify-between border-b border-brand-gray/60 px-3 py-2"
            data-testid="saved-state-row"
          >
            <div className="min-w-0 flex-1 pr-2">
              <div className="truncate text-xs text-brand-black">{item.name}</div>
              <div className="text-[10px] text-brand-black/60">
                {formatProjectDateTimeStamp(new Date(item.createdAt))}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleSavedStatePin(item)}
                disabled={pinBusy}
                aria-label={item.isPinned ? `Снять закрепление «${item.name}»` : `Закрепить «${item.name}»`}
                aria-pressed={item.isPinned}
                title={item.isPinned ? "Снять закрепление" : "Закрепить"}
                className={`inline-flex h-7 w-7 items-center justify-center rounded border bg-white hover:bg-brand-yellow/10 disabled:opacity-50 ${
                  item.isPinned ? "border-brand-yellow text-brand-black" : "border-brand-gray text-brand-black/45"
                }`}
              >
                <Pin className="h-3.5 w-3.5" fill={item.isPinned ? "currentColor" : "none"} />
              </button>
              {mode === "save" ? (
                <button
                  type="button"
                  onClick={() => handleDownloadSavedState(item)}
                  disabled={downloadBusy}
                  aria-busy={downloadBusy}
                  className={`inline-flex items-center gap-2 rounded-md border border-brand-gray bg-white px-2 py-1 text-xs text-brand-black hover:bg-brand-yellow/10 disabled:cursor-not-allowed disabled:opacity-50${busyButtonClassName(downloadBusy)}`}
                >
                  {renderBusySpinner(downloadBusy, "h-3 w-3")}
                  <span>Скачать</span>
                </button>
              ) : (
                <button
                  onClick={() => handleLoadState(item.id)}
                  disabled={loadBusy}
                  aria-busy={loadBusy}
                  className={`inline-flex items-center gap-2 rounded-md border border-brand-gray bg-white px-2 py-1 text-xs text-brand-black hover:bg-brand-yellow/10 disabled:cursor-not-allowed disabled:opacity-50${busyButtonClassName(loadBusy)}`}
                >
                  {renderBusySpinner(loadBusy, "h-3 w-3")}
                  <span>Загрузить</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSavedStateBoundaryPrompt({ kind: "delete", target: item })}
                aria-label={`Удалить сохранение «${item.name}»`}
                title="Удалить сохранение"
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-brand-gray bg-white text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        );
      })}
      {!catalogLoading && filteredSavedStates.length === 0 && (
        <div className="px-3 py-4 text-center text-xs text-brand-black/40">
          Нет сохраненных состояний
        </div>
      )}
    </div>
  );

  return (
    <>
      <button
        type="button"
        onMouseDown={onTriggerMouseDown}
        onClick={openSaveDialog}
        disabled={disabled || isActionBusy("header-open-save-dialog")}
        aria-busy={isActionBusy("header-open-save-dialog")}
        className={`${triggerClassName}${busyButtonClassName(isActionBusy("header-open-save-dialog"))}`}
      >
        {renderBusySpinner(isActionBusy("header-open-save-dialog"))}
        <span>Сохранить</span>
      </button>
      <button
        type="button"
        onMouseDown={onTriggerMouseDown}
        onClick={openLoadDialog}
        disabled={disabled || isActionBusy("header-open-load-dialog")}
        aria-busy={isActionBusy("header-open-load-dialog")}
        className={`${triggerClassName}${busyButtonClassName(isActionBusy("header-open-load-dialog"))}`}
      >
        {renderBusySpinner(isActionBusy("header-open-load-dialog"))}
        <span>Загрузить</span>
      </button>

      {saveDialogOpen && createPortal(
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40">
          <div
            className="w-full max-w-md rounded-lg border border-brand-gray bg-white p-4 shadow-lg"
            role="dialog"
            aria-modal="true"
            aria-label="Сохранить состояние"
            data-testid="save-state-dialog"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-brand-black">Сохранить состояние</span>
              <button onClick={closeSaveDialog} className="text-xs text-brand-black/60 hover:text-brand-black">
                Закрыть
              </button>
            </div>
            <label className="text-[10px] text-brand-black/60">Название</label>
            <ResponsiveInput
              value={saveNameDraft}
              onChange={event => {
                savedStateCaptureIntentRef.current = null;
                setSaveNameDraft(event.target.value);
              }}
              autoFocus
              className="mt-2 w-full rounded border border-brand-gray px-3 py-2 text-xs"
              placeholder="Например: Итоги спринта"
            />
            <div className="mt-2 text-[10px] text-brand-black/60">
              Итоговое имя:{" "}
              {saveNameDraft.trim()
                ? savedStateCaptureIntentRef.current?.draftName === saveNameDraft.trim()
                  ? savedStateCaptureIntentRef.current.name
                  : buildSavedStateName(saveNameDraft, projectName, new Date())
                : "—"}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={closeSaveDialog}
                className="rounded-md border border-brand-gray bg-white px-3 py-1.5 text-xs text-brand-black hover:bg-brand-gray/20"
              >
                Отмена
              </button>
              <button
                onClick={handleSaveState}
                disabled={!saveNameDraft.trim() || isActionBusy("dialog-save-state")}
                aria-busy={isActionBusy("dialog-save-state")}
                className={`inline-flex items-center gap-2 rounded-md bg-brand-black px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50${busyButtonClassName(isActionBusy("dialog-save-state"))}`}
                data-testid="save-state-submit"
              >
                {renderBusySpinner(isActionBusy("dialog-save-state"))}
                <span>Сохранить</span>
              </button>
            </div>
            <div className="mt-4 border-t border-brand-gray/60 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-brand-black">Сохранения проекта</span>
                <div className="flex items-center gap-2 text-[10px] text-brand-black/60">
                  <span>Обычные {savedStatePolicy.ordinaryCount}/{savedStatePolicy.ordinaryLimit}</span>
                  <span>Закреплённые {savedStatePolicy.pinnedCount}/{savedStatePolicy.pinnedLimit}</span>
                </div>
              </div>
              {savedStatePolicy.status === "retention_pending" && (
                <div className="mb-2 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] text-amber-800">
                  Для существующего проекта лимит ещё не активирован; текущие снимки не удаляются автоматически.
                </div>
              )}
              {renderFeedback()}
              {renderDateFilter("Фильтр сохранений по дате")}
              {renderCatalog("save")}
            </div>
          </div>
        </div>,
        document.body,
      )}

      {loadDialogOpen && createPortal(
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40">
          <div
            className="w-full max-w-lg rounded-lg border border-brand-gray bg-white p-4 shadow-lg"
            data-testid="load-state-dialog"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-brand-black">Загрузить состояние</span>
              <button onClick={() => setLoadDialogOpen(false)} className="text-xs text-brand-black/60 hover:text-brand-black">
                Закрыть
              </button>
            </div>
            <div className="mb-2 flex items-center gap-2 text-[10px] text-brand-black/60">
              <span>Обычные {savedStatePolicy.ordinaryCount}/{savedStatePolicy.ordinaryLimit}</span>
              <span>Закреплённые {savedStatePolicy.pinnedCount}/{savedStatePolicy.pinnedLimit}</span>
            </div>
            {savedStatePolicy.status === "retention_pending" && (
              <div className="mb-2 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] text-amber-800">
                Лимит ещё не активирован; текущие снимки не удаляются автоматически.
              </div>
            )}
            {renderFeedback()}
            <div className="mb-3 flex items-center gap-2 text-[10px] text-brand-black/60">
              <input
                ref={loadFileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleLoadFileChange}
              />
              <button
                type="button"
                onClick={() => loadFileInputRef.current?.click()}
                className="rounded-md border border-brand-gray bg-white px-2 py-1 text-[10px] text-brand-black hover:bg-brand-yellow/10"
              >
                Загрузить файл
              </button>
              {loadFileError && <span className="text-[10px] text-red-600">{loadFileError}</span>}
            </div>
            {renderDateFilter("Фильтр загрузки по дате")}
            {renderCatalog("load")}
          </div>
        </div>,
        document.body,
      )}

      {pendingLoadAction && createPortal(
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40" data-testid="pending-load-dialog">
          <div className="w-full max-w-md rounded-lg border border-brand-gray bg-white p-4 shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-brand-black">Подтвердить загрузку</span>
              <button
                onClick={cancelPendingLoad}
                className="text-xs text-brand-black/60 hover:text-brand-black"
              >
                Закрыть
              </button>
            </div>
            <div className="mb-3 text-xs text-brand-black/70">
              {pendingLoadAction.label}
            </div>
            {pendingLoadAction.rateNormalizations.length > 0 && (
              <div
                className="mb-4 rounded border border-blue-200 bg-blue-50 p-3 text-xs text-brand-black/75"
                data-testid="resource-rate-normalization-notice"
              >
                <div className="font-medium text-brand-black">Ставки приведены к одной записи на день</div>
                <div className="mt-1 text-[10px] leading-relaxed text-brand-black/60">
                  Для legacy-записей сохранена последняя ставка по исходному времени.
                </div>
                <ul className="mt-2 space-y-1">
                  {pendingLoadAction.rateNormalizations.map(notice => {
                    const [year, month, day] = notice.dateKey.split("-");
                    return (
                      <li key={`${notice.resourceId}-${notice.dateKey}`} className="tabular-nums">
                        {notice.resourceName || notice.resourceId} · {day}.{month}.{year} · сохранено{" "}
                        {new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(notice.keptRate)} ₽/ч
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {pendingLoadAction.replacesExistingData && (
              <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-600">
                Замена сотрет все данные текущего проекта. Рекомендуем сохранить данные на компьютер.
              </div>
            )}
            {pendingLoadError && (
              <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-600">
                {pendingLoadError}
              </div>
            )}
            <div className="flex items-center justify-between">
              <button
                onClick={() => {
                  void runWithBusy("dialog-download-current-workspace", async () => {
                    setPendingLoadError(null);
                    try {
                      await onDownloadCurrentWorkspace();
                    } catch (error) {
                      setPendingLoadError(
                        error instanceof Error ? error.message : "Не удалось скачать текущие данные.",
                      );
                    }
                  });
                }}
                disabled={isActionBusy("dialog-download-current-workspace")}
                aria-busy={isActionBusy("dialog-download-current-workspace")}
                className={`inline-flex items-center gap-2 rounded-md border border-brand-gray bg-white px-3 py-1.5 text-xs text-brand-black hover:bg-brand-yellow/10 disabled:opacity-50${busyButtonClassName(isActionBusy("dialog-download-current-workspace"))}`}
              >
                {renderBusySpinner(isActionBusy("dialog-download-current-workspace"), "h-3 w-3")}
                <span>Скачать текущие данные</span>
              </button>
              <div className="flex gap-2">
                <button
                  onClick={cancelPendingLoad}
                  disabled={isActionBusy("dialog-confirm-pending-load")}
                  className="rounded-md border border-brand-gray bg-white px-3 py-1.5 text-xs text-brand-black hover:bg-brand-gray/20"
                >
                  Отмена
                </button>
                <button
                  onClick={confirmPendingLoad}
                  disabled={isActionBusy("dialog-confirm-pending-load")}
                  aria-busy={isActionBusy("dialog-confirm-pending-load")}
                  className={`inline-flex items-center gap-2 rounded-md bg-brand-yellow px-3 py-1.5 text-xs font-semibold text-brand-black disabled:cursor-not-allowed disabled:opacity-50${busyButtonClassName(isActionBusy("dialog-confirm-pending-load"))}`}
                >
                  {renderBusySpinner(isActionBusy("dialog-confirm-pending-load"), "h-3 w-3")}
                  Продолжить
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {savedStateBoundaryPrompt && createPortal(
        <div className="fixed inset-0 z-[2100] flex items-center justify-center bg-black/45">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="saved-state-boundary-title"
            onKeyDown={event => {
              if (event.key === "Escape" && !isActionBusy("dialog-confirm-saved-state-boundary")) {
                cancelSavedStateBoundary();
              }
            }}
            className="w-full max-w-md rounded-lg border border-brand-gray bg-white p-4 shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <span id="saved-state-boundary-title" className="text-sm font-semibold text-brand-black">
                {savedStateBoundaryPrompt.kind === "replace-oldest-pin"
                  ? "Лимит закреплений достигнут"
                  : savedStateBoundaryPrompt.kind === "unpin-delete-oldest"
                    ? "Снять закрепление"
                    : "Удалить сохранение"}
              </span>
              <button
                type="button"
                autoFocus
                onClick={cancelSavedStateBoundary}
                disabled={isActionBusy("dialog-confirm-saved-state-boundary")}
                className="text-xs text-brand-black/60 hover:text-brand-black disabled:opacity-50"
              >
                Закрыть
              </button>
            </div>

            {savedStateBoundaryPrompt.kind === "replace-oldest-pin" && (
              <>
                <p className="mb-3 text-xs text-brand-black/70">
                  Уже закреплено {savedStatePolicy.pinnedLimit} сохранений. Можно закрепить
                  «{savedStateBoundaryPrompt.target.name}» вместо самого старого закреплённого.
                  Ни один снимок не будет удалён.
                </p>
                <div className="mb-4 rounded border border-brand-gray bg-brand-gray/10 p-3 text-xs text-brand-black/75">
                  <div className="font-medium">Будет откреплено: {savedStateBoundaryPrompt.candidate.name}</div>
                  <div className="mt-1 text-[10px] text-brand-black/55">
                    {formatProjectDateTimeStamp(new Date(savedStateBoundaryPrompt.candidate.createdAt))}
                  </div>
                </div>
              </>
            )}

            {savedStateBoundaryPrompt.kind === "unpin-delete-oldest" && (
              <>
                <p className="mb-3 text-xs text-brand-black/70">
                  После снятия закрепления обычных снимков стало бы больше {savedStatePolicy.ordinaryLimit}.
                  Для продолжения нужно удалить указанный самый старый обычный снимок.
                </p>
                <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  <div className="font-medium">Будет удалено: {savedStateBoundaryPrompt.candidate.name}</div>
                  <div className="mt-1 text-[10px] text-red-600">
                    {formatProjectDateTimeStamp(new Date(savedStateBoundaryPrompt.candidate.createdAt))}
                  </div>
                </div>
              </>
            )}

            {savedStateBoundaryPrompt.kind === "delete" && (
              <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                Сохранение «{savedStateBoundaryPrompt.target.name}» будет удалено без возможности
                восстановить его из интерфейса.
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={cancelSavedStateBoundary}
                disabled={isActionBusy("dialog-confirm-saved-state-boundary")}
                className="rounded-md border border-brand-gray bg-white px-3 py-1.5 text-xs text-brand-black hover:bg-brand-gray/20 disabled:opacity-50"
              >
                {savedStateBoundaryPrompt.kind === "replace-oldest-pin" ? "Отказаться" : "Отмена"}
              </button>
              <button
                type="button"
                onClick={confirmSavedStateBoundary}
                disabled={isActionBusy("dialog-confirm-saved-state-boundary")}
                aria-busy={isActionBusy("dialog-confirm-saved-state-boundary")}
                className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                  savedStateBoundaryPrompt.kind === "replace-oldest-pin"
                    ? "bg-brand-yellow text-brand-black"
                    : "bg-red-600 text-white hover:bg-red-700"
                }${busyButtonClassName(isActionBusy("dialog-confirm-saved-state-boundary"))}`}
              >
                {renderBusySpinner(isActionBusy("dialog-confirm-saved-state-boundary"), "h-3 w-3")}
                <span>
                  {savedStateBoundaryPrompt.kind === "replace-oldest-pin"
                    ? "Закрепить вместо самого старого"
                    : savedStateBoundaryPrompt.kind === "unpin-delete-oldest"
                      ? "Снять закрепление и удалить снимок"
                      : "Удалить сохранение"}
                </span>
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

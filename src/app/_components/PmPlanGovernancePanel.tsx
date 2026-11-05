"use client";

import { LockedControl } from "@/app/_components/ProjectAccess";
import { READ_ONLY_MESSAGE } from "@/lib/projectAccess";

import { ArrowUp, Calculator, Check, Loader2, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import InlineDatePicker from "@/app/_components/InlineDatePicker";
import PmCostBreakdownDialog from "@/app/_components/PmCostBreakdownDialog";
import {
  approvePmPlanVersion,
  createPmPlanDraft,
  deletePmPlanVersion,
  listPmPlanVersions,
  loadPmPlanCostBreakdown,
  selectCorrectPmPlanVersion,
} from "@/lib/api";
import { normalizeReportingDate } from "@/lib/reportingCalendar";
import {
  PM_PLAN_UPDATED_EVENT,
  readPmPlanUpdatedDetail,
} from "@/lib/pmPlanUpdatedEvent";
import type {
  PmPlanCostBreakdownResponse,
  PmPlanScopeKind,
  PmPlanVersion,
  ProjectSnapshot,
  ReportingPeriod,
} from "@/lib/types";

type Props = {
  readOnly?: boolean;
  projectId?: string;
  snapshot: ProjectSnapshot;
  reportingPeriods?: ReportingPeriod[];
  disabled?: boolean;
};

type VersionAction = { kind: "approve" | "correct"; version: PmPlanVersion } | null;
type DraftNameScope = "project" | "period";

type PeriodScopeKind = Exclude<PmPlanScopeKind, "project">;

const PERIOD_KINDS: Array<{ value: PeriodScopeKind; label: string }> = [
  { value: "day", label: "День" },
  { value: "week", label: "Неделя" },
  { value: "cycle", label: "Цикл" },
  { value: "quarter", label: "Квартал" },
  { value: "custom", label: "Свои даты" },
];

const formatMoney = (value: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value || 0);

const formatDate = (value: string | null) =>
  value ? new Date(value).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" }) : "—";

const formatLocalDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const getStatusLabel = (version: PmPlanVersion) => {
  if (version.isCorrect) return "Корректная";
  if (version.status === "approved") return "Утверждена";
  if (version.status === "archived") return "Архив";
  return "Черновик";
};

const getStatusClass = (version: PmPlanVersion) => {
  if (version.isCorrect) return "border-green-300 bg-green-50 text-green-800";
  if (version.status === "approved") return "border-blue-200 bg-blue-50 text-blue-800";
  if (version.status === "archived") return "border-brand-gray bg-surface-muted text-brand-black/50";
  return "border-amber-200 bg-amber-50 text-amber-800";
};

export const resolvePmPlanDraftRange = ({
  periodKind,
  dayDate,
  selectedPeriod,
}: {
  periodKind: Exclude<PmPlanScopeKind, "project" | "custom">;
  dayDate: string;
  selectedPeriod: ReportingPeriod | null;
}) => {
  const start = normalizeReportingDate(periodKind === "day" ? dayDate : selectedPeriod?.startDate);
  const end = normalizeReportingDate(periodKind === "day" ? dayDate : selectedPeriod?.endDate);
  return {
    rangeStart: start?.toISOString() ?? null,
    rangeEnd: end?.toISOString() ?? null,
  };
};

export default function PmPlanGovernancePanel({
  projectId,
  snapshot,
  reportingPeriods = snapshot.reportingPeriods,
  disabled = false,
  readOnly = false,
}: Props) {
  const [periodKind, setPeriodKind] = useState<PeriodScopeKind>("cycle");
  const periodOptions = useMemo(
    () => reportingPeriods.filter((period) => period.kind === periodKind),
    [periodKind, reportingPeriods]
  );
  const [periodKey, setPeriodKey] = useState("");
  const [dayDate, setDayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const effectivePeriodKey = periodKind === "day" ? `day-${dayDate}` : periodKey;
  const selectedPeriod = periodOptions.find((period) => period.id === periodKey) || null;

  const [projectVersions, setProjectVersions] = useState<PmPlanVersion[]>([]);
  const [periodVersions, setPeriodVersions] = useState<PmPlanVersion[]>([]);
  const [projectName, setProjectName] = useState("");
  const [periodName, setPeriodName] = useState("");
  const projectNameInputRef = useRef<HTMLInputElement>(null);
  const periodNameInputRef = useRef<HTMLInputElement>(null);
  const [draftNameError, setDraftNameError] = useState<DraftNameScope | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<VersionAction>(null);
  const [actionReason, setActionReason] = useState("");
  const [deleteVersion, setDeleteVersion] = useState<PmPlanVersion | null>(null);
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [deleteName, setDeleteName] = useState("");
  const [deleteChecked, setDeleteChecked] = useState(false);
  const [costBreakdown, setCostBreakdown] = useState<PmPlanCostBreakdownResponse | null>(null);
  const [costBreakdownLoadingId, setCostBreakdownLoadingId] = useState<string | null>(null);
  const [pendingFocusVersionId, setPendingFocusVersionId] = useState<string | null>(null);
  const [focusedVersionId, setFocusedVersionId] = useState<string | null>(null);
  const [refreshRevision, setRefreshRevision] = useState(0);

  useEffect(() => {
    if (periodKind === "day" || periodKind === "custom") return;
    if (periodOptions.some((period) => period.id === periodKey)) return;
    setPeriodKey(periodOptions[0]?.id || "");
  }, [periodKey, periodKind, periodOptions]);

  const refresh = useCallback(async () => {
    const [projectItems, periodItems] = await Promise.all([
      listPmPlanVersions("project", "project", projectId),
      effectivePeriodKey ? listPmPlanVersions(periodKind, effectivePeriodKey, projectId) : Promise.resolve([]),
    ]);
    setProjectVersions(projectItems);
    setPeriodVersions(periodItems);
  }, [effectivePeriodKey, periodKind, projectId]);

  useEffect(() => {
    void refresh();
  }, [refresh, refreshRevision]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handlePlanUpdate = (event: Event) => {
      const detail = readPmPlanUpdatedDetail(event);
      if (!detail) {
        setRefreshRevision((value) => value + 1);
        return;
      }
      setPendingFocusVersionId(detail.versionId);
      if (detail.scopeKind === "day") {
        setPeriodKind("day");
        setDayDate(detail.scopeKey.replace(/^day-/, ""));
      } else if (detail.scopeKind !== "project") {
        setPeriodKind(detail.scopeKind);
        setPeriodKey(detail.scopeKey);
      }
      setRefreshRevision((value) => value + 1);
    };
    window.addEventListener(PM_PLAN_UPDATED_EVENT, handlePlanUpdate);
    return () => window.removeEventListener(PM_PLAN_UPDATED_EVENT, handlePlanUpdate);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const targetId = pendingFocusVersionId || window.sessionStorage.getItem("gantt-bb:pm-plan-focus");
    if (!targetId) return;
    const target = document.getElementById(`pm-plan-version-${targetId}`);
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setFocusedVersionId(targetId);
    setPendingFocusVersionId((current) => current === targetId ? null : current);
    window.sessionStorage.removeItem("gantt-bb:pm-plan-focus");
    const timer = window.setTimeout(() => setFocusedVersionId((current) => current === targetId ? null : current), 5000);
    return () => window.clearTimeout(timer);
  }, [pendingFocusVersionId, projectVersions, periodVersions]);

  const run = async (work: () => Promise<{ ok: boolean; error?: string }>, successMessage: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await work();
      if (!result.ok) {
        setError(result.error || "Операция не выполнена.");
        return;
      }
      setNotice(successMessage);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const createDraft = async (scopeKind: PmPlanScopeKind) => {
    const isProject = scopeKind === "project";
    const draftScope: DraftNameScope = isProject ? "project" : "period";
    const name = (isProject ? projectName : periodName).trim();
    if (!name) {
      setDraftNameError(draftScope);
      setError(null);
      setNotice(null);
      const input = isProject ? projectNameInputRef.current : periodNameInputRef.current;
      input?.focus();
      input?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setDraftNameError(null);
    if (periodKind === "custom") return;
    const draftRange = resolvePmPlanDraftRange({ periodKind, dayDate, selectedPeriod });
    await run(async () => createPmPlanDraft({
      scopeKind,
      scopeKey: isProject ? "project" : effectivePeriodKey,
      name,
      rangeStart: isProject ? null : draftRange.rangeStart,
      rangeEnd: isProject ? null : draftRange.rangeEnd,
    }, projectId), "Черновик создан. Проверьте состав перед утверждением.");
    if (isProject) setProjectName("");
    else setPeriodName("");
  };

  const confirmVersionAction = async () => {
    if (!action || !actionReason.trim()) {
      setError("Укажите причину управленческого решения.");
      return;
    }
    const request = action.kind === "approve" ? approvePmPlanVersion : selectCorrectPmPlanVersion;
    await run(
      async () => request(action.version.id, { reason: actionReason.trim() }, projectId),
      action.kind === "approve" ? "Версия утверждена и больше не изменяется." : "Корректная версия для сравнения обновлена."
    );
    setAction(null);
    setActionReason("");
  };

  const confirmDeletion = async () => {
    if (!deleteVersion) return;
    await run(
      async () => deletePmPlanVersion(deleteVersion.id, deleteName, projectId),
      deleteVersion.isReferenced ? "Версия архивирована: историческая ссылка сохранена." : "Версия удалена; rollback-backup сохранён."
    );
    setDeleteVersion(null);
    setDeleteStep(1);
    setDeleteName("");
    setDeleteChecked(false);
  };

  const openCostBreakdown = async (version: PmPlanVersion) => {
    setCostBreakdownLoadingId(version.id);
    setError(null);
    try {
      const loaded = await loadPmPlanCostBreakdown(version.id, projectId);
      if (!loaded) {
        setError("Не удалось загрузить расшифровку стоимости версии.");
        return;
      }
      setCostBreakdown(loaded);
    } finally {
      setCostBreakdownLoadingId(null);
    }
  };

  const renderVersion = (version: PmPlanVersion) => (
    <div
      id={`pm-plan-version-${version.id}`}
      key={version.id}
      tabIndex={-1}
      aria-label={`Версия плана ${version.name}, статус ${getStatusLabel(version)}`}
      className={`rounded-lg border p-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-black ${focusedVersionId === version.id ? "border-brand-yellow bg-brand-yellow/10 ring-2 ring-brand-yellow" : version.isCorrect ? "border-green-300 ring-1 ring-green-200" : "border-brand-gray/70"}`}
      data-testid={`pm-plan-version-${version.id}`}
      data-focused={focusedVersionId === version.id ? "true" : undefined}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-brand-black">{version.name}</span>
            <span className={`rounded border px-2 py-0.5 text-[9px] font-semibold ${getStatusClass(version)}`}>
              {getStatusLabel(version)}
            </span>
          </div>
          <div className="mt-1 text-[9px] text-brand-black/50">
            {version.id} · создана {formatDate(version.createdAt)}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {version.status === "draft" && (
            <LockedControl locked={readOnly} label="Утвердить" message={READ_ONLY_MESSAGE}><button type="button" onClick={() => setAction({ kind: "approve", version })} disabled={busy || disabled}
              className="rounded border border-brand-yellow bg-brand-yellow/25 px-2.5 py-1 text-[10px] font-medium hover:bg-brand-yellow/40 disabled:opacity-50">
              Утвердить
            </button></LockedControl>
          )}
          {version.status === "approved" && !version.isCorrect && (
            <LockedControl locked={readOnly} label="Назначить корректной" message={READ_ONLY_MESSAGE}><button type="button" onClick={() => setAction({ kind: "correct", version })} disabled={busy || disabled}
              className="inline-flex items-center gap-1 rounded border border-green-300 bg-green-50 px-2.5 py-1 text-[10px] font-medium text-green-800 hover:bg-green-100 disabled:opacity-50">
              <Check className="h-3 w-3" /> Назначить корректной
            </button></LockedControl>
          )}
          {version.status !== "archived" && (
            <LockedControl locked={readOnly} label={version.isCorrect ? "Сначала назначьте корректной другую версию" : "Удалить или архивировать"} message={READ_ONLY_MESSAGE}><button type="button" onClick={() => { setDeleteVersion(version); setDeleteStep(1); }} disabled={busy || disabled || version.isCorrect}
              title={version.isCorrect ? "Сначала назначьте корректной другую версию" : "Удалить или архивировать"}
              className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-[10px] text-red-700 hover:bg-red-50 disabled:opacity-40">
              <Trash2 className="h-3 w-3" /> Удалить
            </button></LockedControl>
          )}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] md:grid-cols-4">
        <div><span className="text-brand-black/50">Задачи</span><div className="font-medium">{version.manifest.tasks.length}</div></div>
        <div><span className="text-brand-black/50">Плановые часы</span><div className="font-medium">{version.manifest.plannedHours.toLocaleString("ru-RU")} ч</div></div>
        <div><span className="text-brand-black/50">Труд в версии</span><div className="font-medium">{formatMoney(version.manifest.plannedLaborCost)}</div><button type="button" onClick={() => void openCostBreakdown(version)} disabled={costBreakdownLoadingId === version.id} className="mt-1 inline-flex items-center gap-1 text-[9px] text-blue-700 underline underline-offset-2 disabled:opacity-50"><Calculator className="h-3 w-3" />{costBreakdownLoadingId === version.id ? "Загрузка…" : "Проверить расчёт"}</button></div>
        <div><span className="text-brand-black/50">Сервисы</span><div className="font-medium">{formatMoney(version.manifest.plannedServiceCost)}</div></div>
      </div>
      {version.reason && <div className="mt-2 text-[9px] text-brand-black/60">Причина: {version.reason}</div>}
    </div>
  );

  const renderSection = ({
    title,
    description,
    versions,
    name,
    setName,
    scopeKind,
    disabledCreate = false,
  }: {
    title: string;
    description: string;
    versions: PmPlanVersion[];
    name: string;
    setName: (value: string) => void;
    scopeKind: PmPlanScopeKind;
    disabledCreate?: boolean;
  }) => {
    const draftScope: DraftNameScope = scopeKind === "project" ? "project" : "period";
    const hasNameError = draftNameError === draftScope;
    const inputRef = scopeKind === "project" ? projectNameInputRef : periodNameInputRef;
    const errorId = `pm-plan-${draftScope}-name-error`;
    return (
    <section className="rounded-lg border border-brand-gray/70 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-xs font-semibold text-brand-black">{title}</h4>
          <p className="mt-1 max-w-3xl text-[10px] text-brand-black/60">{description}</p>
        </div>
        <div className="min-w-[330px]">
          <div className="flex items-center justify-end gap-2">
            <LockedControl locked={readOnly} label="Изменить данные проекта" message={READ_ONLY_MESSAGE}><input
              ref={inputRef}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (hasNameError) setDraftNameError(null);
              }}
              placeholder="Название версии"
              aria-invalid={hasNameError}
              aria-describedby={hasNameError ? errorId : undefined}
              data-testid={`pm-plan-${draftScope}-name`}
              className={`w-44 rounded border px-2 py-1.5 text-[10px] outline-none transition ${hasNameError ? "border-red-500 bg-red-50 ring-2 ring-red-200" : "border-brand-gray focus:border-brand-yellow focus:ring-2 focus:ring-brand-yellow/30"}`}
            /></LockedControl>
            <LockedControl locked={readOnly} label="Создать черновик" message={READ_ONLY_MESSAGE}><button type="button" onClick={() => void createDraft(scopeKind)} disabled={busy || disabled || disabledCreate}
              data-testid={`pm-plan-${draftScope}-create`}
              className="inline-flex items-center gap-1.5 rounded border border-brand-yellow bg-brand-yellow/30 px-3 py-1.5 text-[10px] font-medium hover:bg-brand-yellow/50 disabled:opacity-50">
              {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Создать черновик
            </button></LockedControl>
          </div>
          {hasNameError && (
            <div id={errorId} role="alert" data-testid={errorId} className="mt-1.5 flex items-center justify-end gap-1 text-[10px] font-medium text-red-700">
              <ArrowUp className="h-3 w-3" aria-hidden="true" /> Введите название версии в это поле.
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 space-y-2">
        {versions.map(renderVersion)}
        {versions.length === 0 && <div className="rounded border border-dashed border-brand-gray p-4 text-center text-[10px] text-brand-black/50">Версий пока нет.</div>}
      </div>
    </section>
    );
  };

  return (
    <div id="pm-plans" className="space-y-4 p-4 xl:p-6" data-testid="pm-plan-governance">
      <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-blue-900"><ShieldCheck className="h-4 w-4" /> Утверждённые планы и версии</div>
        <p className="mt-1 text-[10px] text-blue-900/70">Здесь создаётся план. Analytics только читает выбранную корректную версию и никогда не подставляет текущее состояние вместо плана.</p>
      </div>

      {renderSection({
        title: "План всего проекта",
        description: "Фиксирует полный объём, часы, трудовую стоимость и плановые сервисы. Эта версия задаёт плановую стоимость 1% проекта.",
        versions: projectVersions,
        name: projectName,
        setName: setProjectName,
        scopeKind: "project",
      })}

      <section className="space-y-3 rounded-lg border border-brand-gray/70 bg-surface-muted/30 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="mr-auto text-xs font-semibold">Планы периодов</h4>
          <label className="flex items-center gap-1 text-[10px]">Тип
            <select value={periodKind} onChange={(event) => {
              const nextKind = event.target.value as typeof periodKind;
              setPeriodKind(nextKind);
              if (nextKind === "custom") setPeriodKey("");
            }} className="rounded border border-brand-gray px-2 py-1">
              {PERIOD_KINDS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          {periodKind === "day" ? (
            <InlineDatePicker
              value={dayDate ? new Date(`${dayDate}T00:00:00`) : null}
              onChange={(date) => setDayDate(date ? formatLocalDateKey(date) : "")}
              ariaLabel="Дата плана задач"
              triggerClassName="rounded border border-brand-gray px-2 py-1 text-[10px]"
              textClassName="text-[10px]"
              format="long"
            />
          ) : periodKind === "custom" ? (
            <span className="max-w-full break-all rounded border border-brand-gray bg-white px-2 py-1 text-[10px]" data-testid="pm-plan-custom-scope-key">
              {periodKey || "Выберите произвольный период через ручную фиксацию"}
            </span>
          ) : (
            <select value={periodKey} onChange={(event) => setPeriodKey(event.target.value)} className="min-w-56 rounded border border-brand-gray px-2 py-1 text-[10px]">
              {periodOptions.map((period) => <option key={period.id} value={period.id}>{period.label}</option>)}
            </select>
          )}
        </div>
        {renderSection({
          title: periodKind === "day" ? `План задач на ${dayDate}` : `План задач: ${selectedPeriod?.label || "период не выбран"}`,
          description: "Главное обещание PM на период: какие leaf-задачи и milestones должны быть завершены. Новая утверждённая версия не затирает предыдущую.",
          versions: periodVersions,
          name: periodName,
          setName: setPeriodName,
          scopeKind: periodKind,
          disabledCreate: !effectivePeriodKey || periodKind === "custom",
        })}
      </section>

      {notice && <div className="rounded border border-green-200 bg-green-50 px-3 py-2 text-[10px] text-green-800">{notice}</div>}
      {error && <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-[10px] text-red-800">{error}</div>}

      {action && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/35 p-4" role="dialog" aria-modal="true" aria-label="Подтверждение версии плана">
          <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div><h4 className="text-sm font-semibold">{action.kind === "approve" ? "Утвердить неизменяемую версию" : "Назначить корректной для сравнения"}</h4><p className="mt-1 text-[10px] text-brand-black/60">{action.version.name} · {action.version.manifest.tasks.length} задач · {action.version.manifest.plannedHours} ч</p></div>
              <button type="button" onClick={() => setAction(null)} aria-label="Закрыть"><X className="h-4 w-4" /></button>
            </div>
            <label className="mt-4 block text-[10px] font-medium">Причина решения
              <textarea autoFocus value={actionReason} onChange={(event) => setActionReason(event.target.value)} className="mt-1 min-h-20 w-full rounded border border-brand-gray p-2 text-xs" placeholder="Например: исправлена оценка до старта проекта" />
            </label>
            <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setAction(null)} className="rounded border border-brand-gray px-3 py-1.5 text-[10px]">Отмена</button><button type="button" onClick={() => void confirmVersionAction()} disabled={busy || !actionReason.trim()} className="rounded bg-brand-yellow px-3 py-1.5 text-[10px] font-semibold disabled:opacity-50">Подтвердить</button></div>
          </div>
        </div>
      )}

      {deleteVersion && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/35 p-4" role="dialog" aria-modal="true" aria-label="Двойное подтверждение удаления">
          <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
            <h4 className="text-sm font-semibold">Удаление версии · шаг {deleteStep} из 2</h4>
            {deleteStep === 1 ? (
              <><div className="mt-3 rounded border border-red-200 bg-red-50 p-3 text-[10px] text-red-800"><div className="font-semibold">{deleteVersion.name}</div><div className="mt-1">{deleteVersion.manifest.tasks.length} задач · {deleteVersion.manifest.plannedHours} ч · {deleteVersion.isReferenced ? "использовалась в истории и будет архивирована" : "будет удалена после backup"}</div></div><div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setDeleteVersion(null)} className="rounded border border-brand-gray px-3 py-1.5 text-[10px]">Отмена</button><button type="button" onClick={() => setDeleteStep(2)} className="rounded border border-red-300 px-3 py-1.5 text-[10px] text-red-700">Я проверил версию</button></div></>
            ) : (
              <><label className="mt-3 block text-[10px]">Введите точное имя <b>{deleteVersion.name}</b><input autoFocus value={deleteName} onChange={(event) => setDeleteName(event.target.value)} className="mt-1 w-full rounded border border-brand-gray px-2 py-1.5 text-xs" /></label><label className="mt-3 flex items-start gap-2 text-[10px]"><input type="checkbox" checked={deleteChecked} onChange={(event) => setDeleteChecked(event.target.checked)} /> Я понимаю, что версия исчезнет из активного списка; rollback-backup будет сохранён.</label><div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setDeleteStep(1)} className="rounded border border-brand-gray px-3 py-1.5 text-[10px]">Назад</button><button type="button" onClick={() => void confirmDeletion()} disabled={busy || !deleteChecked || deleteName !== deleteVersion.name} className="rounded bg-red-600 px-3 py-1.5 text-[10px] font-semibold text-white disabled:opacity-40">Удалить версию</button></div></>
            )}
          </div>
        </div>
      )}

      {costBreakdown && (
        <PmCostBreakdownDialog
          title={`Расчёт стоимости · ${costBreakdown.versionName}`}
          subtitle={`Версия ${costBreakdown.versionId} · baseline ${costBreakdown.baselineId}. Итог собирается на backend из утверждённого снимка.`}
          notice={Math.abs(costBreakdown.manifestLaborCost - costBreakdown.breakdown.laborCost) >= 0.01
            ? `В утверждённой версии зафиксировано ${formatMoney(costBreakdown.manifestLaborCost)}, а контрольный пересчёт по ставкам на даты работ даёт ${formatMoney(costBreakdown.breakdown.laborCost)}. История версии не изменена: для использования исправленного итога создайте и утвердите новую версию.`
            : undefined}
          columns={[{ label: "План", value: costBreakdown.breakdown }]}
          onClose={() => setCostBreakdown(null)}
        />
      )}
    </div>
  );
}

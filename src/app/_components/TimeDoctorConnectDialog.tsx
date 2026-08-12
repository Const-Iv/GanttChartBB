"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import InlineDatePicker from "@/app/_components/InlineDatePicker";
import {
  alignDateRangeOnBoundaryChange,
  type DateRangeBoundary,
} from "@/lib/dateUtils";
import type {
  TimeDoctorCompanyOption,
  TimeDoctorProjectOption,
} from "@/lib/timeDoctorCompanion";
import type { TimeDoctorConnectionStatus } from "@/lib/timeDoctorConnection";
import {
  formatProjectDateKey,
  parseProjectDateKey,
} from "@/lib/schedule/projectTimeZone";

type Props = {
  connectionStatus: TimeDoctorConnectionStatus;
  companies: TimeDoctorCompanyOption[];
  projects: TimeDoctorProjectOption[];
  companyId: string;
  projectId: string;
  from: string;
  to: string;
  loadingConnection: boolean;
  loadingCatalog: boolean;
  loadingReport: boolean;
  mutatingConnection: boolean;
  error: string | null;
  onCompanyChange: (value: string) => void;
  onProjectChange: (value: string) => void;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onConnect: (token: string) => Promise<boolean>;
  onDisconnect: () => Promise<void>;
  onRetryCatalog: () => void;
  onClose: () => void;
  onSubmit: () => void;
};

export const parseTimeDoctorDateKey = (value: string) => {
  const parsed = parseProjectDateKey(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const formatTimeDoctorDateKey = (value: Date | null) =>
  value ? formatProjectDateKey(value) : "";

export const TIME_DOCTOR_PROJECT_SEARCH_LIMIT = 8;

const normalizeProjectSearchText = (value: string) =>
  value.trim().replace(/\s+/g, " ").toLocaleLowerCase("ru");

export const filterTimeDoctorProjects = (
  projects: TimeDoctorProjectOption[],
  query: string,
  limit = TIME_DOCTOR_PROJECT_SEARCH_LIMIT
) => {
  const normalizedQuery = normalizeProjectSearchText(query);
  if (!normalizedQuery) return [];

  return projects
    .map((project, index) => ({
      project,
      index,
      normalizedName: normalizeProjectSearchText(project.name),
    }))
    .filter(candidate => candidate.normalizedName.includes(normalizedQuery))
    .sort((left, right) => {
      const rankDifference = Number(!left.normalizedName.startsWith(normalizedQuery))
        - Number(!right.normalizedName.startsWith(normalizedQuery));
      return rankDifference || left.index - right.index;
    })
    .slice(0, limit)
    .map(candidate => candidate.project);
};

export default function TimeDoctorConnectDialog({
  connectionStatus,
  companies,
  projects,
  companyId,
  projectId,
  from,
  to,
  loadingConnection,
  loadingCatalog,
  loadingReport,
  mutatingConnection,
  error,
  onCompanyChange,
  onProjectChange,
  onFromChange,
  onToChange,
  onConnect,
  onDisconnect,
  onRetryCatalog,
  onClose,
  onSubmit,
}: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const tokenRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [token, setToken] = useState("");
  const [replaceMode, setReplaceMode] = useState(false);
  const availableProjects = useMemo(
    () => projects.filter(project => project.companyId === companyId && !project.archived),
    [companyId, projects]
  );
  const selectedProject = availableProjects.find(project => project.id === projectId) || null;
  const [projectSearch, setProjectSearch] = useState(() => selectedProject?.name || "");
  const [projectSearchOpen, setProjectSearchOpen] = useState(false);
  const [activeProjectIndex, setActiveProjectIndex] = useState(-1);
  const matchingProjects = useMemo(
    () => filterTimeDoctorProjects(availableProjects, projectSearch),
    [availableProjects, projectSearch]
  );
  const busy = loadingReport || mutatingConnection;
  const showTokenForm = connectionStatus.status !== "connected" || replaceMode;
  const showCatalog = connectionStatus.status === "connected" && !replaceMode;
  const canSubmit = Boolean(companyId && projectId && from && to && from <= to && !loadingCatalog && !busy);

  const applyTimeDoctorDateRangeBoundary = (boundary: DateRangeBoundary, value: Date | null) => {
    const next = alignDateRangeOnBoundaryChange(
      { start: parseTimeDoctorDateKey(from), end: parseTimeDoctorDateKey(to) },
      boundary,
      value,
    );
    const nextFrom = formatTimeDoctorDateKey(next.start);
    const nextTo = formatTimeDoctorDateKey(next.end);
    if (nextFrom !== from) onFromChange(nextFrom);
    if (nextTo !== to) onToChange(nextTo);
  };

  const chooseProject = (project: TimeDoctorProjectOption) => {
    setProjectSearch(project.name);
    setProjectSearchOpen(false);
    setActiveProjectIndex(-1);
    onProjectChange(project.id);
  };

  useEffect(() => {
    if (loadingConnection) return;
    if (showTokenForm) tokenRef.current?.focus();
    else closeRef.current?.focus();
  }, [loadingConnection, showTokenForm]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && projectSearchOpen) {
        event.preventDefault();
        setProjectSearchOpen(false);
        setActiveProjectIndex(-1);
        return;
      }
      if (event.key === "Escape" && !busy) {
        if (calendarOpen) return;
        onClose();
      }
      if (event.key === "Tab") {
        const focusable = Array.from(
          dialogRef.current?.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          ) || []
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, calendarOpen, onClose, projectSearchOpen]);

  return (
    <div
      className="fixed inset-0 z-[72] flex items-center justify-center bg-black/40 p-4"
      data-testid="time-doctor-connect-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="time-doctor-connect-title"
        className="w-full max-w-[460px] rounded-lg border border-brand-gray/70 bg-white p-5 shadow-xl"
        data-testid="time-doctor-connect-dialog"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 id="time-doctor-connect-title" className="text-base font-semibold text-brand-black">
              Connect Time Doctor
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-brand-black/60">
              Подключите личный API-токен, затем выберите проект и период. Токен не возвращается в браузер после сохранения.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Закрыть подключение Time Doctor"
            className="rounded border border-brand-gray px-2 py-1 text-xs text-brand-black hover:bg-surface-muted disabled:opacity-50"
          >
            ×
          </button>
        </div>

        {loadingConnection ? (
          <div className="mt-5 flex items-center gap-2 rounded-md border border-brand-gray/60 bg-surface-muted p-3 text-xs text-brand-black/70" role="status">
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            Проверяю подключение Time Doctor…
          </div>
        ) : showTokenForm ? (
          <div className="mt-5 space-y-4">
            <div className={`rounded-md border px-3 py-2 text-[11px] ${
              connectionStatus.status === "reconnect_required"
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-brand-gray/60 bg-surface-muted text-brand-black/70"
            }`} role="status">
              {connectionStatus.status === "reconnect_required"
                ? "Требуется переподключение"
                : replaceMode
                  ? "Подключено — введите новый токен для замены"
                  : "Не подключено"}
            </div>
            <label className="block text-xs font-medium text-brand-black">
              Личный Time Doctor API-токен
              <input
                ref={tokenRef}
                type="password"
                value={token}
                onChange={event => setToken(event.target.value)}
                autoComplete="new-password"
                spellCheck={false}
                disabled={mutatingConnection}
                data-testid="time-doctor-connect-token"
                className="mt-1 w-full rounded-md border border-brand-gray bg-white px-3 py-2 text-xs"
              />
            </label>
            <p className="text-[10px] leading-relaxed text-brand-black/55">
              Нужен legacy JWT пользователя Time Doctor с доступом к Open API. Пароль и код 2FA сюда вводить нельзя.
            </p>
            <div className="flex justify-end gap-2">
              {replaceMode && (
                <button
                  type="button"
                  onClick={() => {
                    setToken("");
                    setReplaceMode(false);
                  }}
                  disabled={mutatingConnection}
                  className="rounded-md border border-brand-gray px-3 py-2 text-[11px] text-brand-black"
                >
                  Отмена замены
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  const connected = await onConnect(token);
                  if (connected) {
                    setToken("");
                    setReplaceMode(false);
                  }
                }}
                disabled={!token.trim() || mutatingConnection}
                aria-busy={mutatingConnection}
                data-testid="time-doctor-connect-save-token"
                className="inline-flex items-center gap-2 rounded-md border border-brand-yellow bg-brand-yellow px-3 py-2 text-[11px] font-medium text-brand-black disabled:opacity-50"
              >
                {mutatingConnection && <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />}
                {connectionStatus.status === "reconnect_required"
                  ? "Переподключить"
                  : replaceMode
                    ? "Заменить"
                    : "Подключить"}
              </button>
            </div>
          </div>
        ) : showCatalog ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
              <div>
                <div className="font-medium">Подключено</div>
                {connectionStatus.accountLabel && <div>{connectionStatus.accountLabel}</div>}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setReplaceMode(true)}
                  disabled={busy}
                  className="underline underline-offset-2 disabled:opacity-50"
                >
                  Заменить токен
                </button>
                <button
                  type="button"
                  onClick={() => void onDisconnect()}
                  disabled={busy}
                  className="text-red-700 underline underline-offset-2 disabled:opacity-50"
                >
                  Отключить
                </button>
              </div>
            </div>

            {loadingCatalog ? (
              <div className="flex items-center gap-2 rounded-md border border-brand-gray/60 bg-surface-muted p-3 text-xs text-brand-black/70" role="status">
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                Загружаю доступные проекты Time Doctor…
              </div>
            ) : (
              <>
            {companies.length > 1 && (
              <label className="block text-xs font-medium text-brand-black">
                Компания Time Doctor
                <select
                  value={companyId}
                  onChange={event => {
                    setProjectSearch("");
                    setProjectSearchOpen(false);
                    setActiveProjectIndex(-1);
                    onCompanyChange(event.target.value);
                  }}
                  disabled={busy}
                  data-testid="time-doctor-connect-company"
                  className="mt-1 w-full rounded-md border border-brand-gray bg-white px-3 py-2 text-xs"
                >
                  <option value="">Выберите компанию</option>
                  {companies.map(company => (
                    <option key={company.id} value={company.id}>{company.name}</option>
                  ))}
                </select>
              </label>
            )}

            <div className="block text-xs font-medium text-brand-black">
              <div id="time-doctor-project-label">Проект Time Doctor</div>
              <div
                className="relative mt-1"
                onBlur={event => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    setProjectSearchOpen(false);
                    setActiveProjectIndex(-1);
                  }
                }}
              >
                <input
                  type="search"
                  role="combobox"
                  aria-labelledby="time-doctor-project-label"
                  aria-autocomplete="list"
                  aria-expanded={projectSearchOpen}
                  aria-controls="time-doctor-project-search-results"
                  aria-activedescendant={
                    projectSearchOpen && activeProjectIndex >= 0
                      ? `time-doctor-project-option-${matchingProjects[activeProjectIndex]?.id}`
                      : undefined
                  }
                  value={projectSearch}
                  onChange={event => {
                    const nextValue = event.target.value;
                    const nextMatches = filterTimeDoctorProjects(availableProjects, nextValue);
                    setProjectSearch(nextValue);
                    setProjectSearchOpen(Boolean(nextValue.trim()));
                    setActiveProjectIndex(nextMatches.length > 0 ? 0 : -1);
                  }}
                  onFocus={() => {
                    if (projectSearch.trim()) setProjectSearchOpen(true);
                  }}
                  onKeyDown={event => {
                    if (event.key === "Escape" && projectSearchOpen) {
                      event.preventDefault();
                      event.stopPropagation();
                      setProjectSearchOpen(false);
                      setActiveProjectIndex(-1);
                      return;
                    }
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      setProjectSearchOpen(true);
                      setActiveProjectIndex(index => Math.min(index + 1, matchingProjects.length - 1));
                      return;
                    }
                    if (event.key === "ArrowUp") {
                      event.preventDefault();
                      setProjectSearchOpen(true);
                      setActiveProjectIndex(index => matchingProjects.length > 0 ? Math.max(index - 1, 0) : -1);
                      return;
                    }
                    if (event.key === "Enter" && projectSearchOpen && activeProjectIndex >= 0) {
                      const project = matchingProjects[activeProjectIndex];
                      if (project) {
                        event.preventDefault();
                        chooseProject(project);
                      }
                    }
                  }}
                  placeholder="Введите название проекта"
                  disabled={!companyId || busy}
                  data-testid="time-doctor-connect-project-search"
                  className="w-full rounded-md border border-brand-gray bg-white px-3 py-2 text-xs font-normal disabled:bg-surface-muted"
                />
                {projectSearchOpen && (
                  <div
                    id="time-doctor-project-search-results"
                    role="listbox"
                    aria-label="Подходящие проекты Time Doctor"
                    className="absolute z-20 mt-1 max-h-52 w-full overflow-auto rounded-md border border-brand-gray bg-white p-1 shadow-lg"
                    data-testid="time-doctor-connect-project-results"
                  >
                    {matchingProjects.length > 0 ? matchingProjects.map((project, index) => (
                      <button
                        key={project.id}
                        id={`time-doctor-project-option-${project.id}`}
                        type="button"
                        role="option"
                        aria-selected={index === activeProjectIndex}
                        onMouseDown={event => event.preventDefault()}
                        onMouseEnter={() => setActiveProjectIndex(index)}
                        onClick={() => chooseProject(project)}
                        className={`block w-full rounded px-2 py-1.5 text-left text-xs font-normal ${
                          index === activeProjectIndex ? "bg-yellow-50" : "hover:bg-surface-muted"
                        }`}
                      >
                        {project.name}
                      </button>
                    )) : (
                      <div className="px-2 py-2 text-[11px] font-normal text-brand-black/55" role="status">
                        Подходящих проектов не найдено
                      </div>
                    )}
                  </div>
                )}
              </div>
              <select
                value={projectId}
                onChange={event => {
                  const nextProjectId = event.target.value;
                  const nextProject = availableProjects.find(project => project.id === nextProjectId) || null;
                  setProjectSearch(nextProject?.name || "");
                  setProjectSearchOpen(false);
                  setActiveProjectIndex(-1);
                  onProjectChange(nextProjectId);
                }}
                disabled={!companyId || busy}
                aria-labelledby="time-doctor-project-label"
                data-testid="time-doctor-connect-project"
                className="mt-1 w-full rounded-md border border-brand-gray bg-white px-3 py-2 text-xs disabled:bg-surface-muted"
              >
                <option value="">Выберите проект</option>
                {availableProjects.map(project => (
                  <option key={project.id} value={project.id}>{project.name}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="block text-xs font-medium text-brand-black">
                Дата с
                <InlineDatePicker
                  value={parseTimeDoctorDateKey(from)}
                  onChange={value => applyTimeDoctorDateRangeBoundary("start", value)}
                  disabled={busy}
                  clearable={false}
                  format="iso"
                  ariaLabel="Дата начала отчёта Time Doctor"
                  className="mt-1 w-full"
                  triggerClassName="w-full justify-start px-3 py-2"
                  dayKeyPrefix="time-doctor-connect-from"
                  triggerProps={{ "data-testid": "time-doctor-connect-from" }}
                  onOpenChange={setCalendarOpen}
                />
              </div>
              <div className="block text-xs font-medium text-brand-black">
                Дата по
                <InlineDatePicker
                  value={parseTimeDoctorDateKey(to)}
                  onChange={value => applyTimeDoctorDateRangeBoundary("end", value)}
                  disabled={busy}
                  clearable={false}
                  format="iso"
                  ariaLabel="Дата окончания отчёта Time Doctor"
                  className="mt-1 w-full"
                  triggerClassName="w-full justify-start px-3 py-2"
                  dayKeyPrefix="time-doctor-connect-to"
                  triggerProps={{ "data-testid": "time-doctor-connect-to" }}
                  onOpenChange={setCalendarOpen}
                />
              </div>
            </div>
            {from && to && from > to && (
              <p className="text-[11px] text-red-600">Дата начала не может быть позже даты окончания.</p>
            )}
              </>
            )}
          </div>
        ) : null}

        {error && (
          <div role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11px] leading-relaxed text-red-700">
            {error}
          </div>
        )}

        <div className="mt-5 flex items-center justify-between gap-3">
          {showCatalog && (
            <button
              type="button"
              onClick={() => {
                setProjectSearch("");
                setProjectSearchOpen(false);
                setActiveProjectIndex(-1);
                onRetryCatalog();
              }}
              disabled={loadingCatalog || busy}
              className="text-[10px] text-brand-black/60 underline underline-offset-2 disabled:opacity-50"
            >
              Обновить список
            </button>
          )}
          {!showCatalog && <span />}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-md border border-brand-gray px-3 py-2 text-[11px] text-brand-black hover:bg-surface-muted disabled:opacity-50"
            >
              Отмена
            </button>
            {showCatalog && <button
              type="button"
              onClick={onSubmit}
              disabled={!canSubmit}
              aria-busy={loadingReport}
              data-testid="time-doctor-connect-submit"
              className="inline-flex items-center gap-2 rounded-md border border-brand-yellow bg-brand-yellow px-3 py-2 text-[11px] font-medium text-brand-black hover:bg-brand-yellow/80 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loadingReport && <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />}
              Загрузить отчёт
            </button>}
          </div>
        </div>
      </div>
    </div>
  );
}

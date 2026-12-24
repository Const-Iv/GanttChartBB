"use client";
import { recordCommand } from "@/lib/diagnostics";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderOpen, Loader2, Plus, RefreshCw, Trash2, Users } from "lucide-react";
import { AppShell, Button, DataTableShell, Dialog, StateBlock } from "@/app/_components/ui";

import { createProject, listProjects, setProjectArchived, deleteProject, type ProjectSummary } from "@/lib/api";
import { bindProjectListAutoRefresh } from "@/lib/projectListAutoRefresh";
import { LockedControl, useProjectAccess } from "./ProjectAccess";

type ProjectArchiveIntent = {
  project: ProjectSummary;
  nextArchived: boolean;
};

type ProjectDeleteIntent = {
  project: ProjectSummary;
};

type StatusFilter = "all" | "active" | "archived";

const formatStartDate = (value: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("ru-RU");
};

export default function ProjectsList() {
  const { access } = useProjectAccess();
  const restricted = access.kind !== "full";
  const router = useRouter();
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const loadingRef = useRef(true);

  const [projectFilter, setProjectFilter] = useState("");
  const [startFilter, setStartFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [newProjectNameDraft, setNewProjectNameDraft] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const newProjectDialogRef = useRef<HTMLDialogElement | null>(null);
  const newProjectNameInputRef = useRef<HTMLInputElement | null>(null);
  const newProjectTriggerRef = useRef<HTMLButtonElement | null>(null);

  const [confirmIntent, setConfirmIntent] = useState<ProjectArchiveIntent | null>(null);
  const [confirmAcknowledged, setConfirmAcknowledged] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [deleteIntent, setDeleteIntent] = useState<ProjectDeleteIntent | null>(null);
  const [deleteAcknowledged, setDeleteAcknowledged] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const busyButtonClassName = useCallback((isBusy: boolean) => (isBusy ? " opacity-60 cursor-wait" : ""), []);
  const renderBusySpinner = useCallback((isBusy: boolean, size = "h-3.5 w-3.5") => {
    if (!isBusy) return null;
    return <Loader2 className={`${size} animate-spin`} aria-hidden="true" />;
  }, []);

  const refresh = useCallback(() => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    setRefreshToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    void listProjects()
      .then((items) => {
        if (cancelled) return;
        setProjects(items);
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        const message = loadError instanceof Error ? loadError.message : "Не удалось загрузить проекты.";
        setError(message);
      })
      .finally(() => {
        if (cancelled) return;
        loadingRef.current = false;
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  useEffect(() => {
    return bindProjectListAutoRefresh({
      windowTarget: window,
      documentTarget: document,
      onRefreshRequested: refresh,
    });
  }, [refresh]);

  const normalizedProjectFilter = projectFilter.trim().toLowerCase();
  const normalizedStartFilter = startFilter.trim().toLowerCase();

  const filteredProjects = useMemo(() => {
    return projects.filter(project => {
      const isArchived = Boolean(project.archivedAt);
      if (statusFilter === "active" && isArchived) return false;
      if (statusFilter === "archived" && !isArchived) return false;

      if (normalizedProjectFilter) {
        const haystack = `${project.name} ${project.id}`.toLowerCase();
        if (!haystack.includes(normalizedProjectFilter)) return false;
      }

      if (normalizedStartFilter) {
        const formatted = formatStartDate(project.startDate).toLowerCase();
        if (!formatted.includes(normalizedStartFilter)) return false;
      }

      return true;
    });
  }, [normalizedProjectFilter, normalizedStartFilter, projects, statusFilter]);

  const openNewDialog = useCallback((event: ReactMouseEvent<HTMLButtonElement>) => {
    newProjectTriggerRef.current = event.currentTarget;
    setNewProjectNameDraft("");
    setNewDialogOpen(true);
  }, []);

  const closeNewDialog = useCallback(() => {
    if (createBusy) return;
    const dialog = newProjectDialogRef.current;
    if (dialog?.open) {
      dialog.close();
      return;
    }
    setNewDialogOpen(false);
  }, [createBusy]);

  const handleNewDialogClose = useCallback(() => {
    setNewDialogOpen(false);
    newProjectTriggerRef.current?.focus();
    newProjectTriggerRef.current = null;
  }, []);

  useEffect(() => {
    const dialog = newProjectDialogRef.current;
    if (!dialog) return;

    if (newDialogOpen && !dialog.open) {
      dialog.showModal();
      newProjectNameInputRef.current?.focus();
      return;
    }

    if (!newDialogOpen && dialog.open) {
      dialog.close();
    }
  }, [newDialogOpen]);

  const handleCreateNewProject = useCallback(async () => {
    if (createBusy) return;
    const trimmed = newProjectNameDraft.trim();
    if (!trimmed) return;
    setCreateBusy(true);
    try {
      const newProjectId = `project-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const created = await createProject({
        id: newProjectId,
        name: trimmed,
        startDate: new Date(),
      });
      if (!created) {
        setError("Не удалось создать проект.");
        return;
      }
      const projectPath = `/p/${encodeURIComponent(newProjectId)}/`;
      const params = new URLSearchParams({ new: "1", name: trimmed });
      router.push(`${projectPath}?${params.toString()}`);
      setNewDialogOpen(false);
      setNewProjectNameDraft("");
    } catch (createError: unknown) {
      const message = createError instanceof Error ? createError.message : "Не удалось создать проект.";
      setError(message);
    } finally {
      setCreateBusy(false);
    }
  }, [createBusy, newProjectNameDraft, router]);

  const requestToggleArchived = useCallback((project: ProjectSummary) => {
    recordCommand(project.archivedAt ? "unarchiveRequest" : "archiveRequest", "started", undefined, project.id);
    const nextArchived = !project.archivedAt;
    setConfirmIntent({ project, nextArchived });
    setConfirmAcknowledged(false);
  }, []);

  const cancelConfirm = useCallback(() => {
    setConfirmIntent(null);
    setConfirmAcknowledged(false);
    setConfirmBusy(false);
  }, []);

  const confirmToggle = useCallback(async () => {
    if (!confirmIntent) return;
    if (!confirmAcknowledged) return;
    if (confirmBusy) return;
    setConfirmBusy(true);
    try {
      const updated = await setProjectArchived(confirmIntent.project.id, confirmIntent.nextArchived);
      if (!updated) {
        setError("Не удалось обновить статус проекта.");
        return;
      }
      refresh();
      cancelConfirm();
    } catch (archiveError: unknown) {
      const message =
        archiveError instanceof Error ? archiveError.message : "Не удалось обновить статус проекта.";
      setError(message);
    } finally {
      setConfirmBusy(false);
    }
  }, [cancelConfirm, confirmAcknowledged, confirmBusy, confirmIntent, refresh]);

  const requestDeleteProject = useCallback((project: ProjectSummary) => {
    recordCommand("deleteRequest", "started", undefined, project.id);
    setDeleteIntent({ project });
    setDeleteAcknowledged(false);
  }, []);

  const cancelDelete = useCallback(() => {
    setDeleteIntent(null);
    setDeleteAcknowledged(false);
    setDeleteBusy(false);
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!deleteIntent) return;
    if (!deleteAcknowledged) return;
    if (deleteBusy) return;
    setDeleteBusy(true);
    try {
      const deleted = await deleteProject(deleteIntent.project.id);
      if (!deleted) {
        setError("Не удалось удалить проект.");
        return;
      }
      refresh();
      cancelDelete();
    } catch (deleteError: unknown) {
      const message = deleteError instanceof Error ? deleteError.message : "Не удалось удалить проект.";
      setError(message);
    } finally {
      setDeleteBusy(false);
    }
  }, [cancelDelete, deleteAcknowledged, deleteBusy, deleteIntent, refresh]);

  const emptyState = useMemo(() => {
    if (loading) {
      return {
        title: "Загружаю проекты…",
        description: "Список появится после загрузки.",
        action: null as null | "create" | "clear",
      };
    }
    if (projects.length === 0) {
      return {
        title: "Проектов пока нет",
        description: "Создайте первый проект, чтобы собрать план и команду в одном месте.",
        action: "create" as const,
      };
    }
    return {
      title: "Проекты не найдены",
      description: "Измените запрос или сбросьте фильтры, чтобы увидеть весь список.",
      action: "clear" as const,
    };
  }, [loading, projects.length]);

  const clearFilters = useCallback(() => {
    recordCommand("projectFilter");
    setProjectFilter("");
    setStartFilter("");
    setStatusFilter("all");
  }, []);

  return (
    <AppShell
      className="bb-design-scope"
      header={<header className="bb-app-header sticky top-0 z-30 px-4 py-3 xl:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src={`${basePath}/logo-bb.png`}
              alt="Business Booster Logo"
              width={110}
              height={50}
              priority
              className="bb-logo-mark"
              style={{ width: 110, height: "auto" }}
            />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold text-brand-black">Проекты</h1>
              <div className="text-[11px] font-medium text-brand-black/60">
                Всего: {projects.length} · После фильтра: {filteredProjects.length}
              </div>
            </div>
          </div>

          <div className="bb-toolbar flex flex-wrap items-center gap-1 p-1">
            <LockedControl locked={restricted} label="Загрузка по сотрудникам"><Link
              href="/workload/"
              className="inline-flex h-8 items-center gap-2 rounded px-3 text-xs font-medium text-brand-black/70 hover:bg-surface-muted hover:text-brand-black"
              title="Загрузка сотрудников по всем проектам"
            >
              <Users className="w-4 h-4" aria-hidden="true" />
              Загрузка по сотрудникам
            </Link></LockedControl>
            <LockedControl locked={restricted} label="Новый проект"><Button
              tone="primary"
              onClick={openNewDialog}
              title="Новый проект"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Новый проект
            </Button></LockedControl>
            <button
              type="button"
              onClick={() => { recordCommand("projectRefresh"); refresh(); }}
              disabled={loading}
              aria-busy={loading}
              className={`inline-flex h-8 items-center gap-2 rounded px-3 text-xs font-medium text-brand-black/70 hover:bg-surface-muted hover:text-brand-black disabled:cursor-not-allowed disabled:opacity-50${busyButtonClassName(loading)}`}
              title="Обновить список"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="w-4 h-4" />}
              Обновить
            </button>
          </div>
        </div>
      </header>}
      mainClassName="w-full"
      testId="projects-app-shell"
    >

      <div className="mx-auto max-w-6xl space-y-4 p-4 xl:p-6">

        {error && <StateBlock tone="danger" title="Проекты не загрузились" reason={error} action={<Button onClick={refresh}>Повторить</Button>} />}

        <div className="mb-2 grid grid-cols-2 gap-2 md:hidden" data-testid="projects-mobile-filters">
          <input
            type="text"
            value={startFilter}
            onChange={(event) => setStartFilter(event.target.value)}
            placeholder="Дата старта"
            className="w-full rounded-md border border-brand-gray px-2 py-2 text-base text-brand-black placeholder:text-brand-black/40"
            aria-label="Мобильный фильтр по дате старта"
          />
          <select
            value={statusFilter}
            onChange={(event) => { recordCommand("projectFilter"); setStatusFilter(event.target.value as StatusFilter); }}
            className="w-full rounded-md border border-brand-gray px-2 py-2 text-base text-brand-black"
            aria-label="Мобильный фильтр по статусу"
          >
            <option value="all">Все статусы</option>
            <option value="active">Активные</option>
            <option value="archived">Архив</option>
          </select>
        </div>

        <div className="bb-panel">
          <DataTableShell>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-brand-gray bg-white">
                  <th scope="col" className="text-left py-2 px-3 text-brand-black/60 font-medium">
                    Проект
                  </th>
                  <th scope="col" className="hidden text-left py-2 px-3 text-brand-black/60 font-medium md:table-cell">
                    Старт
                  </th>
                  <th scope="col" className="hidden text-left py-2 px-3 text-brand-black/60 font-medium md:table-cell">
                    Статус
                  </th>
                  <th scope="col" className="hidden text-left py-2 px-3 text-brand-black/60 font-medium w-20 md:table-cell">
                    Действия
                  </th>
                </tr>
                <tr className="border-b border-brand-gray bg-white">
                  <th className="py-2 px-3">
                    <input
                      type="text"
                      value={projectFilter}
                      onChange={(event) => setProjectFilter(event.target.value)}
                      placeholder="Название или ID"
                      className="w-full rounded-md border border-brand-gray px-2 py-1 text-base text-brand-black placeholder:text-brand-black/40 sm:text-sm"
                      aria-label="Фильтр по названию или ID"
                    />
                  </th>
                  <th className="hidden py-2 px-3 md:table-cell">
                    <input
                      type="text"
                      value={startFilter}
                      onChange={(event) => setStartFilter(event.target.value)}
                      placeholder="Дата старта"
                      className="w-full rounded-md border border-brand-gray px-2 py-1 text-base text-brand-black placeholder:text-brand-black/40 sm:text-sm"
                      aria-label="Фильтр по дате старта"
                    />
                  </th>
                  <th className="hidden py-2 px-3 md:table-cell">
                    <select
                      value={statusFilter}
                      onChange={(event) => { recordCommand("projectFilter"); setStatusFilter(event.target.value as StatusFilter); }}
                      className="w-full rounded-md border border-brand-gray px-2 py-1 text-base text-brand-black sm:text-sm"
                      aria-label="Фильтр по статусу"
                    >
                      <option value="all">Все статусы</option>
                      <option value="active">Активные</option>
                      <option value="archived">Архив</option>
                    </select>
                  </th>
                  <th className="hidden py-2 px-3 md:table-cell"></th>
                </tr>
              </thead>
              <tbody>
                {filteredProjects.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-10 text-center text-sm">
                      <div className="mx-auto flex max-w-md flex-col items-center gap-2" data-testid="projects-empty-state">
                        <h2 className="font-semibold text-brand-black">{emptyState.title}</h2>
                        <p className="text-xs leading-5 text-brand-black/60">{emptyState.description}</p>
                        {emptyState.action === "create" && (
                          <button
                            type="button"
                            onClick={openNewDialog}
                            className="mt-1 inline-flex h-8 items-center gap-1.5 rounded bg-brand-black px-3 text-xs font-semibold text-white hover:bg-brand-black/85"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Создать проект
                          </button>
                        )}
                        {emptyState.action === "clear" && (
                          <button
                            type="button"
                            onClick={clearFilters}
                            className="mt-1 inline-flex h-8 items-center rounded border border-brand-gray bg-white px-3 text-xs font-semibold text-brand-black hover:bg-surface-muted"
                          >
                            Сбросить фильтры
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
                {filteredProjects.map(project => {
                  const isActive = !project.archivedAt;
                  return (
                    <tr key={project.id} className="border-b border-brand-gray last:border-b-0">
                      <td className="py-3 px-3">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className="font-medium text-brand-black">{project.name}</div>
                            <div className="text-[10px] text-brand-black/50">{project.id}</div>
                          </div>
                          <Link
                            href={`/p/${encodeURIComponent(project.id)}/`}
                            onClick={() => recordCommand("projectSelect", "started", undefined, project.id)}
                            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded bg-brand-black px-2.5 text-xs font-semibold text-white hover:bg-brand-black/85"
                            title="Открыть проект"
                          >
                            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                            Открыть
                          </Link>
                        </div>
                        <details className="mt-2 rounded-md border border-brand-gray bg-surface-muted/40 px-2 py-1.5 md:hidden" data-testid={`project-details-${project.id}`}>
                          <summary className="cursor-pointer text-xs font-semibold text-brand-black/70">Детали проекта</summary>
                          <dl className="mt-2 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-xs">
                            <dt className="text-brand-black/55">Старт</dt><dd className="tabular-nums">{formatStartDate(project.startDate)}</dd>
                            <dt className="text-brand-black/55">Статус</dt><dd><LockedControl locked={restricted} label="Изменить статус проекта"><label className="inline-flex items-center gap-2"><input type="checkbox" checked={isActive} onChange={() => requestToggleArchived(project)} className="h-4 w-4 accent-brand-yellow" aria-label={`Изменить статус: ${project.name}`} /><span>{isActive ? "Активный" : "Архив"}</span></label></LockedControl></dd>
                            <dt className="text-brand-black/55">Действие</dt><dd><LockedControl locked={restricted} label="Удалить проект"><button type="button" onClick={() => requestDeleteProject(project)} className="inline-flex h-7 items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 text-xs text-red-700" aria-label={`Удалить проект ${project.name}`}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />Удалить</button></LockedControl></dd>
                          </dl>
                        </details>
                      </td>
                      <td className="hidden py-3 px-3 text-brand-black tabular-nums md:table-cell">
                        {formatStartDate(project.startDate)}
                      </td>
                      <td className="hidden py-3 px-3 md:table-cell">
                        <LockedControl locked={restricted} label="Изменить статус проекта">
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isActive}
                            onChange={() => requestToggleArchived(project)}
                            className="w-4 h-4 accent-brand-yellow"
                            aria-label="Статус проекта"
                          />
                          <span className="text-[11px] text-brand-black/70">
                            {isActive ? "Активный" : "Архив"}
                          </span>
                        </label>
                        </LockedControl>
                      </td>
                      <td className="hidden py-3 px-3 md:table-cell">
                        <LockedControl locked={restricted} label="Удалить проект">
                        <button
                          type="button"
                          onClick={() => requestDeleteProject(project)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-red-200 bg-red-50 text-red-600 transition-colors hover:bg-red-100"
                          title="Удалить проект"
                          aria-label={`Удалить проект ${project.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        </LockedControl>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataTableShell>
        </div>
      </div>

      {confirmIntent && (
        <div className="fixed inset-0 bg-black/40 z-[70] flex items-center justify-center">
          <div className="bb-modal-surface bg-white p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-brand-black mb-2">
              {confirmIntent.nextArchived ? "Архивировать проект?" : "Вернуть проект в активные?"}
            </h3>
            <p className="text-sm text-brand-black/70 mb-3">
              Проект: <span className="font-semibold text-brand-black">{confirmIntent.project.name}</span>
            </p>

            {confirmIntent.nextArchived ? (
              <div className="bg-red-50 border border-red-200 rounded p-3 mb-4 text-xs text-red-600">
                После архивирования любые изменения будут запрещены. Проект останется доступен для просмотра.
              </div>
            ) : (
              <div className="bg-brand-yellow/10 border border-brand-yellow/30 rounded p-3 mb-4 text-xs text-brand-black/70">
                После возврата в активные проект снова станет доступен для редактирования.
              </div>
            )}

            <label className="flex items-start gap-2 text-xs text-brand-black mb-4">
              <input
                type="checkbox"
                checked={confirmAcknowledged}
                onChange={(e) => setConfirmAcknowledged(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-brand-yellow"
              />
              <span>Понимаю последствия и хочу продолжить.</span>
            </label>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => { recordCommand("archiveCancel", "cancelled", undefined, confirmIntent?.project.id); cancelConfirm(); }}
                className="px-4 py-2 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-gray/20"
                disabled={confirmBusy}
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={confirmToggle}
                disabled={!confirmAcknowledged || confirmBusy}
                aria-busy={confirmBusy}
                className={`px-4 py-2 text-xs rounded-md font-semibold ${
                  confirmIntent.nextArchived
                    ? "bg-red-500 text-white hover:bg-red-600 disabled:opacity-50 disabled:cursor-not-allowed"
                    : "bg-brand-black text-white hover:bg-brand-black/85 disabled:opacity-50 disabled:cursor-not-allowed"
                } inline-flex items-center gap-2${busyButtonClassName(confirmBusy)}`}
              >
                {renderBusySpinner(confirmBusy)}
                Подтвердить
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteIntent && (
        <div className="fixed inset-0 bg-black/40 z-[70] flex items-center justify-center">
          <div className="bb-modal-surface bg-white p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-red-600 mb-2">
              Удалить проект?
            </h3>
            <p className="text-sm text-brand-black/70 mb-3">
              Проект: <span className="font-semibold text-brand-black">{deleteIntent.project.name}</span>
            </p>

            <div className="bg-red-50 border border-red-200 rounded p-3 mb-4 text-xs text-red-600">
              <strong>Внимание!</strong> Это действие необратимо. Будут удалены все данные проекта:
              <ul className="mt-2 ml-4 list-disc space-y-1">
                <li>Задачи и группы</li>
                <li>Ресурсы и назначения</li>
                <li>Справочники (роли, типы задач, нормы)</li>
                <li>Сценарии и планы</li>
                <li>Все сохранённые состояния</li>
              </ul>
            </div>

            <label className="flex items-start gap-2 text-xs text-brand-black mb-4">
              <input
                type="checkbox"
                checked={deleteAcknowledged}
                onChange={(e) => setDeleteAcknowledged(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-red-500"
              />
              <span>Понимаю, что все данные будут удалены безвозвратно.</span>
            </label>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => { recordCommand("projectCancel", "cancelled", undefined, deleteIntent?.project.id); cancelDelete(); }}
                className="px-4 py-2 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-gray/20"
                disabled={deleteBusy}
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={!deleteAcknowledged || deleteBusy}
                aria-busy={deleteBusy}
                className={`px-4 py-2 text-xs rounded-md font-semibold bg-red-500 text-white hover:bg-red-600 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2${busyButtonClassName(deleteBusy)}`}
              >
                {renderBusySpinner(deleteBusy)}
                Удалить проект
              </button>
            </div>
          </div>
        </div>
      )}

      <Dialog
        ref={newProjectDialogRef}
        onClose={handleNewDialogClose}
        onCancel={(event) => {
          if (createBusy) event.preventDefault();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeNewDialog();
        }}
        aria-labelledby="new-project-dialog-title"
        className="bb-modal-surface m-auto w-[calc(100%-2rem)] max-w-md border border-brand-gray bg-white p-0 text-brand-black backdrop:bg-black/40 [z-index:2000]"
        data-testid="new-project-dialog"
      >
        <form
          className="p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreateNewProject();
          }}
        >
            <div className="mb-3 flex items-center justify-between">
              <h2 id="new-project-dialog-title" className="text-sm font-semibold text-brand-black">
                Новый проект
              </h2>
              <button
                type="button"
                onClick={closeNewDialog}
                disabled={createBusy}
                className="text-xs text-brand-black/60 hover:text-brand-black disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Закрыть
              </button>
            </div>
            <label htmlFor="new-project-name" className="text-xs font-medium text-brand-black/70">
              Название проекта
            </label>
            <input
              ref={newProjectNameInputRef}
              id="new-project-name"
              name="projectName"
              value={newProjectNameDraft}
              onChange={(e) => setNewProjectNameDraft(e.target.value)}
              disabled={createBusy}
              className="mt-2 w-full rounded border border-brand-gray px-3 py-2 text-base disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
              placeholder="Введите название"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeNewDialog}
                disabled={createBusy}
                className="px-3 py-1.5 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-gray/20 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={!newProjectNameDraft.trim() || createBusy}
                aria-busy={createBusy}
                className={`px-3 py-1.5 text-xs rounded-md bg-brand-black text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2${busyButtonClassName(createBusy)}`}
              >
                {renderBusySpinner(createBusy)}
                Создать
              </button>
            </div>
        </form>
      </Dialog>
    </AppShell>
  );
}

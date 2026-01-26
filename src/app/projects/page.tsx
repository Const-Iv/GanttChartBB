"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArrowLeft, FolderOpen, RefreshCw } from "lucide-react";

import { withBasePath } from "@/lib/assetPath";
import { listProjects, setProjectArchived, type ProjectSummary } from "@/lib/api";

type ProjectArchiveIntent = {
  project: ProjectSummary;
  nextArchived: boolean;
};

const formatStartDate = (value: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("ru-RU");
};

export default function ProjectsPage() {
  const router = useRouter();

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"active" | "archived">("active");

  const [confirmIntent, setConfirmIntent] = useState<ProjectArchiveIntent | null>(null);
  const [confirmAcknowledged, setConfirmAcknowledged] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const items = await listProjects();
    setProjects(items);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const filteredProjects = useMemo(() => {
    const isArchived = (p: ProjectSummary) => Boolean(p.archivedAt);
    return projects.filter(p => (tab === "archived" ? isArchived(p) : !isArchived(p)));
  }, [projects, tab]);

  const openProject = useCallback(
    (projectId: string) => {
      router.push(withBasePath(`/p/${encodeURIComponent(projectId)}/`));
    },
    [router]
  );

  const requestToggleArchived = useCallback((project: ProjectSummary) => {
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
    setConfirmBusy(true);
    const updated = await setProjectArchived(confirmIntent.project.id, confirmIntent.nextArchived);
    if (!updated) {
      setError("Не удалось обновить статус проекта.");
      setConfirmBusy(false);
      return;
    }
    await refresh();
    cancelConfirm();
  }, [cancelConfirm, confirmAcknowledged, confirmIntent, refresh]);

  return (
    <div className="min-h-screen bg-white">
      <div className="mx-auto max-w-5xl p-6 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.push(withBasePath("/"))}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-brand-gray bg-white text-brand-black text-xs hover:bg-brand-gray/20"
              title="Назад"
            >
              <ArrowLeft className="w-4 h-4" />
              Назад
            </button>
            <h1 className="text-lg font-semibold text-brand-black">Проекты</h1>
          </div>

          <button
            type="button"
            onClick={refresh}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-brand-gray bg-white text-brand-black text-xs hover:bg-brand-yellow/10"
            title="Обновить список"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Обновить
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("active")}
              className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
                tab === "active"
                  ? "bg-accent-soft border-brand-yellow/70 text-brand-black"
                  : "border-brand-gray/80 text-brand-black/60 hover:bg-surface-muted hover:text-brand-black"
              }`}
            >
              Активные
            </button>
            <button
              type="button"
              onClick={() => setTab("archived")}
              className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
                tab === "archived"
                  ? "bg-accent-soft border-brand-yellow/70 text-brand-black"
                  : "border-brand-gray/80 text-brand-black/60 hover:bg-surface-muted hover:text-brand-black"
              }`}
            >
              Архив
            </button>
          </div>

          <div className="text-[11px] text-brand-black/60">
            Всего: {projects.length} · {tab === "active" ? "Активные" : "Архив"}: {filteredProjects.length}
          </div>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-600">
            {error}
          </div>
        )}

        <div className="border border-brand-gray rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-brand-gray bg-white">
                  <th scope="col" className="text-left py-2 px-3 text-brand-black/60 font-medium">
                    Проект
                  </th>
                  <th scope="col" className="text-left py-2 px-3 text-brand-black/60 font-medium">
                    Старт
                  </th>
                  <th scope="col" className="text-left py-2 px-3 text-brand-black/60 font-medium">
                    Активный
                  </th>
                  <th scope="col" className="text-left py-2 px-3 text-brand-black/60 font-medium">
                    Действия
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredProjects.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 px-3 text-center text-brand-black/50 text-sm">
                      {loading ? "Загружаю…" : tab === "archived" ? "Архив пуст." : "Нет активных проектов."}
                    </td>
                  </tr>
                )}
                {filteredProjects.map(project => {
                  const isActive = !project.archivedAt;
                  return (
                    <tr key={project.id} className="border-b border-brand-gray last:border-b-0">
                      <td className="py-3 px-3">
                        <div className="font-medium text-brand-black">{project.name}</div>
                        <div className="text-[10px] text-brand-black/50">{project.id}</div>
                      </td>
                      <td className="py-3 px-3 text-brand-black">
                        {formatStartDate(project.startDate)}
                      </td>
                      <td className="py-3 px-3">
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isActive}
                            onChange={() => requestToggleArchived(project)}
                            className="w-4 h-4 accent-brand-yellow"
                            aria-label="Активный проект"
                          />
                          <span className="text-[11px] text-brand-black/70">
                            {isActive ? "Да" : "Нет"}
                          </span>
                        </label>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openProject(project.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-brand-gray bg-white text-brand-black hover:bg-accent-soft"
                            title="Открыть проект"
                          >
                            <FolderOpen className="w-4 h-4" />
                            Открыть
                          </button>
                          {!isActive && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-brand-black/50">
                              <Archive className="w-4 h-4" />
                              Архив
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {confirmIntent && (
        <div className="fixed inset-0 bg-black/40 z-[70] flex items-center justify-center">
          <div className="bg-white rounded-lg p-6 shadow-xl max-w-md w-full mx-4">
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
                onClick={cancelConfirm}
                className="px-4 py-2 text-xs rounded-md border border-brand-gray bg-white text-brand-black hover:bg-brand-gray/20"
                disabled={confirmBusy}
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={confirmToggle}
                disabled={!confirmAcknowledged || confirmBusy}
                className={`px-4 py-2 text-xs rounded-md font-semibold ${
                  confirmIntent.nextArchived
                    ? "bg-red-500 text-white hover:bg-red-600 disabled:opacity-50"
                    : "bg-brand-yellow text-brand-black hover:bg-brand-yellow/80 disabled:opacity-50"
                }`}
              >
                {confirmBusy ? "Обновляю…" : "Подтвердить"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


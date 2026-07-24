"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import InlineDatePicker from "@/app/_components/InlineDatePicker";
import type {
  TimeDoctorCompanyOption,
  TimeDoctorProjectOption,
} from "@/lib/timeDoctorCompanion";

type Props = {
  companies: TimeDoctorCompanyOption[];
  projects: TimeDoctorProjectOption[];
  companyId: string;
  projectId: string;
  from: string;
  to: string;
  loadingCatalog: boolean;
  loadingReport: boolean;
  error: string | null;
  onCompanyChange: (value: string) => void;
  onProjectChange: (value: string) => void;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onRetryCatalog: () => void;
  onClose: () => void;
  onSubmit: () => void;
};

const parseIsoDate = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return year && month && day ? new Date(year, month - 1, day) : null;
};

const formatIsoDate = (value: Date | null) =>
  value
    ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`
    : "";

export default function TimeDoctorConnectDialog({
  companies,
  projects,
  companyId,
  projectId,
  from,
  to,
  loadingCatalog,
  loadingReport,
  error,
  onCompanyChange,
  onProjectChange,
  onFromChange,
  onToChange,
  onRetryCatalog,
  onClose,
  onSubmit,
}: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const availableProjects = useMemo(
    () => projects.filter(project => project.companyId === companyId && !project.archived),
    [companyId, projects]
  );
  const canSubmit = Boolean(companyId && projectId && from && to && from <= to && !loadingCatalog && !loadingReport);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loadingReport) {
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
  }, [calendarOpen, loadingReport, onClose]);

  return (
    <div
      className="fixed inset-0 z-[72] flex items-center justify-center bg-black/40 p-4"
      data-testid="time-doctor-connect-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !loadingReport) onClose();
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
              Выберите проект Time Doctor и даты. Данные будут проверены в существующем окне импорта.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            disabled={loadingReport}
            aria-label="Закрыть подключение Time Doctor"
            className="rounded border border-brand-gray px-2 py-1 text-xs text-brand-black hover:bg-surface-muted disabled:opacity-50"
          >
            ×
          </button>
        </div>

        {loadingCatalog ? (
          <div className="mt-5 flex items-center gap-2 rounded-md border border-brand-gray/60 bg-surface-muted p-3 text-xs text-brand-black/70" role="status">
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            Подключаюсь к локальному companion…
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {companies.length > 1 && (
              <label className="block text-xs font-medium text-brand-black">
                Компания Time Doctor
                <select
                  value={companyId}
                  onChange={event => onCompanyChange(event.target.value)}
                  disabled={loadingReport}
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

            <label className="block text-xs font-medium text-brand-black">
              Проект Time Doctor
              <select
                value={projectId}
                onChange={event => onProjectChange(event.target.value)}
                disabled={!companyId || loadingReport}
                data-testid="time-doctor-connect-project"
                className="mt-1 w-full rounded-md border border-brand-gray bg-white px-3 py-2 text-xs disabled:bg-surface-muted"
              >
                <option value="">Выберите проект</option>
                {availableProjects.map(project => (
                  <option key={project.id} value={project.id}>{project.name}</option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div className="block text-xs font-medium text-brand-black">
                Дата с
                <InlineDatePicker
                  value={parseIsoDate(from)}
                  onChange={value => onFromChange(formatIsoDate(value))}
                  disabled={loadingReport}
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
                  value={parseIsoDate(to)}
                  onChange={value => onToChange(formatIsoDate(value))}
                  disabled={loadingReport}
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
          </div>
        )}

        {error && (
          <div role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11px] leading-relaxed text-red-700">
            {error}
          </div>
        )}

        <div className="mt-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onRetryCatalog}
            disabled={loadingCatalog || loadingReport}
            className="text-[10px] text-brand-black/60 underline underline-offset-2 disabled:opacity-50"
          >
            Обновить список
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loadingReport}
              className="rounded-md border border-brand-gray px-3 py-2 text-[11px] text-brand-black hover:bg-surface-muted disabled:opacity-50"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={onSubmit}
              disabled={!canSubmit}
              aria-busy={loadingReport}
              data-testid="time-doctor-connect-submit"
              className="inline-flex items-center gap-2 rounded-md border border-brand-yellow bg-brand-yellow px-3 py-2 text-[11px] font-medium text-brand-black hover:bg-brand-yellow/80 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loadingReport && <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />}
              Загрузить отчёт
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

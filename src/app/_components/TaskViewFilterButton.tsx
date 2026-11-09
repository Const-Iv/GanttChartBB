import { Filter } from "lucide-react";
import type { TaskViewFilterIndicator } from "@/lib/gantt/taskViewFilterIndicator";

export function TaskViewFilterButton({ indicator, onClick, className }: {
  indicator: TaskViewFilterIndicator;
  onClick: () => void;
  className: string;
}) {
  const active = indicator !== "none";
  const filtered = indicator === "filtered";
  const description = indicator === "completed" ? "Фильтр: скрыты завершённые задачи и группы"
    : filtered ? "Фильтр: активен" : "Фильтр: ограничений нет";
  return <button type="button" onClick={onClick} className={className}
    title={description} aria-label={description} data-testid="task-view-filter-button" data-filter-active={active} data-filter-kind={indicator}>
    <span aria-hidden="true" className="relative inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center">
      {filtered && <span className="absolute -inset-[3px] rounded bg-brand-yellow" />}
      <Filter className={`relative h-3.5 w-3.5 ${filtered ? "text-black" : ""}`} fill={filtered ? "currentColor" : "none"} />
      {indicator === "completed" && <span data-testid="task-view-filter-dot" className="absolute right-0 top-0 h-2 w-2 rounded-full border border-white bg-black" />}
    </span>
    <span>Фильтр</span>
  </button>;
}

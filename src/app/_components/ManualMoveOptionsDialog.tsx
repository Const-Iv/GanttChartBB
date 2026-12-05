import { useEffect, useRef, useState } from "react";
import type { MoveOption } from "@/lib/gantt/manualMove";

type Props = {
  options: MoveOption[];
  previous?: MoveOption;
  suspended: boolean;
  onClose: () => void;
  onApply: (option: MoveOption) => void;
  onReason: (id: string) => void;
};

const actionNames: Record<MoveOption["action"], string> = {
  direct: "Только эту задачу",
  detach: "Сохранить даты соседей",
  chain: "Всю цепочку",
  release: "Снять прежнюю дату ASAP",
  nearest: "Ближайший допустимый день",
  prepare: "Перенести подготовку",
};
const formatHours = (hours: number) => hours.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
export default function ManualMoveOptionsDialog({ options, previous, onClose, onApply, onReason, suspended }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const dialog = ref.current;
    if (!suspended) {
      dialog?.showModal();
      returnFocus.current?.focus();
    }
    return () => dialog?.close();
  }, [suspended]);
  const jump = (id: string, button: HTMLButtonElement) => {
    returnFocus.current = button;
    onReason(id);
  };
  return (
    <dialog
      data-manual-move-layer
      ref={ref}
      aria-labelledby="manual-move-heading"
      onCancel={onClose}
      className="fixed inset-0 m-auto max-h-[88dvh] w-[min(94vw,48rem)] overflow-auto rounded-md border border-brand-gray bg-white p-4 text-sm text-brand-black backdrop:bg-black/40"
    >
      <h2 id="manual-move-heading" className="text-lg font-semibold">
        Перенос работы
      </h2>
      {previous && (
        <div role="status">
          Условия изменились. Сверьте новый расчёт перед сохранением. Прежний выбор:{" "}
          {actionNames[previous.action]}.
          {previous.risks
            .map((r) => r.person + " · " + r.day + " · " + formatHours(r.after) + " ч")
            .join(", ")}
          <details>
            <summary>Посмотреть прежние последствия</summary>
            {previous.legacyDate && <p>Прежняя дата ASAP · {previous.legacyDate}</p>}
            {previous.removed.map((e) => (
              <p className="break-all" key={JSON.stringify(e)}>
                Снятие связи · {e.predecessorId} → {e.successorId} · {e.type}, {e.lag ?? 0} дн.
              </p>
            ))}
            {previous.dates.map((t) => (
              <p key={t.id} className="break-all">
                {t.name} · {t.location} · {t.before} → {t.day} — {t.finish}
              </p>
            ))}
            {previous.loads.map((l) => (
              <p key={l.resourceId + l.day}>
                {l.person} · {l.day} · {formatHours(l.before)} → {formatHours(l.after)} ч при доступных{" "}
                {formatHours(l.capacity)} ч
              </p>
            ))}
          </details>
        </div>
      )}
      {options.some((o) => o.dates.length > 12) && (
        <label className="my-2 block">
          Найти работу или причину запрета
          <input
            className="block w-full rounded border p-1"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      )}
      {options.map((option) => {
        const match = (s: string) => s.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
        const dateById = new Map(option.dates.map((t) => [t.id, t]));
        return (
          <section key={option.action} className="my-3 border-t border-brand-gray pt-2">
            <h3 className="font-semibold">{actionNames[option.action]}</h3>
            {option.legacyDate && (
              <p>Прежняя дата {option.legacyDate} будет снята. Рабочие сроки и часы сохранятся.</p>
            )}
            {option.blocks
              .filter((b) => match(b.message + " " + b.taskId))
              .map((b, i) => (
                <p key={i} className="text-red-800">
                  {b.message}{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={(e) => jump(b.taskId, e.currentTarget)}
                  >
                    Открыть задачу
                  </button>
                </p>
              ))}
            {option.removed.length > 0 ? (
              <div>
                <b>Будут сняты связи</b>
                <ul>
                  {option.removed.map((e) => (
                    <li key={JSON.stringify(e)}>
                      {[e.predecessorId, e.successorId].map((id, i) => (
                        <span key={id}>
                          {i === 1 && " → "}
                          <button
                            type="button"
                            title={id}
                            className="underline"
                            onClick={(ev) => jump(id, ev.currentTarget)}
                          >
                            {dateById.get(id)?.name ?? id}
                          </button>
                          <small className="block break-all">{dateById.get(id)?.location}</small>
                        </span>
                      ))}
                      {e.type}, задержка {e.lag ?? 0} дн. {option.removedReasons?.[JSON.stringify(e)]}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p>Все связи сохраняются.</p>
            )}
            <ul className="max-h-64 overflow-y-auto">
              {option.dates
                .filter((t) => match(t.name + " " + t.location))
                .map((t) => (
                  <li key={t.id} className="mt-1">
                    <button
                      type="button"
                      data-inspect-task-id={t.id}
                      className="underline"
                      onClick={(ev) => jump(t.id, ev.currentTarget)}
                    >
                      {t.name}
                    </button>
                    {" · "}
                    {t.before}
                    {t.beforeFinish !== t.before && " — " + t.beforeFinish}
                    {t.before === t.day && t.beforeFinish === t.finish
                      ? " · остаётся"
                      : " → " + t.day + (t.day !== t.finish ? " — " + t.finish : "")}
                    {t.selected && t.selected !== t.day && " · остаток с " + t.selected}
                    <small className="block break-all">{t.location}</small>
                    {(t.beforeHours || t.afterHours) && (
                      <details>
                        <summary>
                          {t.estimatedHours ? "Расчёт часов по рабочим дням" : "Часы работы по дням"}
                        </summary>
                        {[
                          ...new Set([
                            ...Object.keys(t.beforeHours ?? {}),
                            ...Object.keys(t.afterHours ?? {}),
                          ]),
                        ]
                          .sort()
                          .map((day) => (
                            <p key={day}>
                              {day} · {formatHours(t.beforeHours?.[day] ?? 0)} →{" "}
                              {formatHours(t.afterHours?.[day] ?? 0)} ч
                            </p>
                          ))}
                      </details>
                    )}
                  </li>
                ))}
            </ul>
            {option.loads.length > 0 && (
              <details open={option.risks.length > 0}>
                <summary>Часы по исполнителям и дням</summary>
                {option.loads.map((r) => (
                  <p key={r.resourceId + r.day}>
                    {r.person} · {r.day} · было {formatHours(r.before)} ч, станет {formatHours(r.after)} ч при
                    доступных {formatHours(r.capacity)} ч
                    {r.after > r.capacity && " · превышение " + formatHours(r.after - r.capacity) + " ч"}
                  </p>
                ))}
              </details>
            )}
            {!option.risks.length && <p>Новой перегрузки нет.</p>}
            {option.warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
            {!option.blocks.length && (
              <button
                type="button"
                className="mt-2 rounded bg-brand-yellow px-3 py-1"
                onClick={() => onApply(option)}
              >
                {option.action === "release"
                  ? "Подтвердить снятие даты"
                  : option.action === "chain"
                    ? "Перенести всю цепочку"
                    : option.action === "detach"
                      ? "Снять перечисленные связи и перенести"
                      : option.action === "nearest"
                        ? "Принять допустимую дату"
                        : option.action === "prepare"
                          ? "Перенести вместе с подготовкой"
                          : option.risks.length
                            ? "Перенести с перегрузкой"
                            : "Перенести только эту задачу"}
                {option.action !== "direct" && option.risks.length > 0 && " с перегрузкой"}
              </button>
            )}
          </section>
        );
      })}
      <button type="button" className="rounded border px-3 py-1" onClick={onClose}>
        Отмена
      </button>
    </dialog>
  );
}

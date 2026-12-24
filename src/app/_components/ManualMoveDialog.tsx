import { recordCommand } from "@/lib/diagnostics";
import { useImperativeHandle, useRef, type Ref } from "react";
import dynamic from "next/dynamic";
import { parseDateKey } from "@/lib/schedule/dates";
import { getProjectCalendarDayDiff } from "@/lib/schedule/projectTimeZone";
import { createPortal } from "react-dom";
import { useManualMove } from "@/lib/gantt/useManualMove";
import type { MoveIntent } from "@/lib/gantt/manualMove";

const ManualMoveDialog = dynamic(() => import("./ManualMoveOptionsDialog"), {
  ssr: false,
  loading: () => <span role="status">Открываем варианты переноса…</span>,
});

type MoveController = ReturnType<typeof useManualMove>;
export type ManualMoveHandle = Pick<MoveController, "begin" | "setMessage"> & { closeInspection: () => void };
type ControllerProps = Parameters<typeof useManualMove>[0] & {
  ref: Ref<ManualMoveHandle>;
  drawerId: string | null;
  dayWidth: number;
  inspecting: string | null;
  onRetry: (intent: MoveIntent) => void;
  onInspect: (id: string | null, drawer: string | null) => void;
};

export default function ManualMoveControls({
  ref,
  drawerId,
  onInspect,
  onRetry,
  dayWidth,
  inspecting,
  ...props
}: ControllerProps) {
  const move = useManualMove(props);
  const originalDrawer = useRef<string | null>(null);
  const leaveInspection = () => onInspect(null, originalDrawer.current);
  const drawer =
    move.message && drawerId && typeof document !== "undefined"
      ? document.querySelector<HTMLElement>(
          '[data-testid="task-drawer"][data-task-id="' + CSS.escape(drawerId) + '"]',
        )
      : null;
  useImperativeHandle(ref, () => ({
    begin: move.begin,
    setMessage: move.setMessage,
    closeInspection: leaveInspection,
  }));
  const status = move.message && (
    <div role="status" className="order-20 shrink-0 px-4 py-1 text-xs">
      {move.message}
      {move.retryIntent && (
        <button className="ml-2 underline" onClick={() => move.retryIntent && onRetry(move.retryIntent)}>
          Повторить расчёт переноса
        </button>
      )}
      {move.pending && (
        <>
          <button className="ml-2 underline" onClick={() => void move.recover()}>
            Проверить исход попытки
          </button>
          <button className="ml-2 underline" onClick={() => void move.recover(true)}>
            Завершить недоставленную попытку
          </button>
        </>
      )}
    </div>
  );
  const planned = move.provisional;
  const offset = planned
    ? getProjectCalendarDayDiff(parseDateKey(planned.before), parseDateKey(planned.day)) * dayWidth
    : 0;
  return (
    <>
      {planned && (
        <div
          role="status"
          data-manual-working-day={planned.day}
          data-manual-task-id={planned.id}
          className="order-20 px-4 py-1 text-xs"
        >
          {planned.name} · рабочая дата {planned.day} · сохраняется
          {offset !== 0 && (
            <style>{`[data-task-row-id="${CSS.escape(planned.id)}"] [data-gantt-bar][data-working-day="${CSS.escape(planned.before)}"] { transform: translateX(${offset}px); }`}</style>
          )}
        </div>
      )}
      {status && (drawer && drawerId ? createPortal(status, drawer) : status)}
      {inspecting && (
        <button
          data-manual-move-layer
          type="button"
          className="fixed bottom-4 right-4 z-[9999] rounded border bg-brand-yellow px-3 py-2"
          onClick={leaveInspection}
        >
          Вернуться к вариантам
        </button>
      )}
      {move.draft && (
        <ManualMoveDialog
          suspended={Boolean(inspecting)}
          options={move.draft.options}
          previous={move.draft.previous}
          onClose={() => { recordCommand("taskMove", "cancelled"); move.setDraft(null); }}
          onApply={(option) => {
            if (move.draft) void move.commit(move.draft.intent, option);
          }}
          onReason={(id) => {
            originalDrawer.current = drawerId;
            onInspect(id, id);
          }}
        />
      )}
    </>
  );
}

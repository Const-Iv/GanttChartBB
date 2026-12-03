import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { createPortal } from "react-dom";
import { useManualMove } from "@/lib/gantt/useManualMove";
import type { MoveIntent, MoveOption } from "@/lib/gantt/manualMove";

type Props = {
  options: MoveOption[];
  previous?: MoveOption;
  onClose: () => void;
  onApply: (option: MoveOption) => void;
  onReason: (id: string) => void;
};

function ManualMoveDialog({ options, previous, onClose, onApply, onReason }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} aria-labelledby="manual-move-heading" onCancel={onClose}
    className="fixed inset-0 m-auto max-h-[85dvh] w-[min(94vw,42rem)] overflow-auto rounded-md border border-brand-gray bg-white p-4 text-sm text-brand-black backdrop:bg-black/40">
    <h2 id="manual-move-heading" className="font-semibold">Перенос работы</h2>
    {previous && <div role="status">Условия изменились. При первом выборе {previous.risks.map(r => r.person + " · " + r.day + " · " + r.after + " ч").join(", ") || "перегрузки не было"}.</div>}
    {options.map(option => <section key={String(option.chain)} className="my-3 border-t border-brand-gray pt-2">
      <h3 className="font-semibold">{option.chain ? "Всю цепочку" : "Только эту задачу"}</h3>
      <ul>{option.dates.map(t => <li key={t.id}>{t.name} · {t.day}{t.day !== t.finish && " — " + t.finish}
        {t.selected && t.selected !== t.day && " · выбрано " + t.selected}</li>)}</ul>
      {option.risks.map(r => <p key={r.resourceId + r.day} className="text-red-700">{r.person} · {r.day} · было {r.before} ч, станет {r.after} ч при доступных {r.capacity} ч</p>)}
      {option.loads.length > 0 && <details><summary>Часы по исполнителям и дням</summary>
        {option.loads.map(r => <p key={r.resourceId + r.day}>{r.person} · {r.day} · {r.before} → {r.after} ч · доступно {r.capacity} ч</p>)}</details>}
      {option.warnings.map(w => <p key={w}>{w}</p>)}
      {option.blocks.map((b, i) => <p key={i}>{b.message} <button type="button" className="underline" onClick={() => onReason(b.taskId)}>Открыть задачу</button></p>)}
      {!option.blocks.length && <button type="button" className="mt-2 rounded bg-brand-yellow px-3 py-1" onClick={() => onApply(option)}>
        {option.chain ? "Перенести всю цепочку" : option.risks.length ? "Перенести с перегрузкой" : "Перенести только эту задачу"}
      </button>}
    </section>)}
    <button type="button" className="rounded border px-3 py-1" onClick={onClose}>Отмена</button>
  </dialog>;
}

type MoveController = ReturnType<typeof useManualMove>;
export type ManualMoveHandle = Pick<MoveController, "begin" | "setMessage">;
type ControllerProps = Parameters<typeof useManualMove>[0] & {
  ref: Ref<ManualMoveHandle>;
  drawerId: string | null;
  onRetry: (intent: MoveIntent) => void;
  onReason: (id: string) => void;
};

export default function ManualMoveControls({ ref, drawerId, onReason, onRetry, ...props }: ControllerProps) {
  const move = useManualMove(props);
  const drawer = move.message && drawerId && typeof document !== "undefined"
    ? document.querySelector<HTMLElement>('[data-testid="task-drawer"][data-task-id="' + CSS.escape(drawerId) + '"]')
    : null;
  useImperativeHandle(ref, () => ({ begin: move.begin, setMessage: move.setMessage }), [move.begin, move.setMessage]);
  const status = move.message && <div role="status" className="order-20 shrink-0 px-4 py-1 text-xs">{move.message}
      {move.retryIntent && <button className="ml-2 underline" onClick={() => move.retryIntent && onRetry(move.retryIntent)}>Повторить расчёт переноса</button>}
      {move.pending && <button className="ml-2 underline" onClick={() => void move.recover()}>Проверить исход попытки</button>}</div>;
  return <>
    {status && (drawer && drawerId ? createPortal(status,drawer) : status)}
    {move.draft && <ManualMoveDialog options={move.draft.options} previous={move.draft.previous}
      onClose={() => move.setDraft(null)}
      onApply={option => { if (move.draft) void move.commit(move.draft.intent, option); }}
      onReason={id => { move.setDraft(null); onReason(id); }} />}
  </>;
}

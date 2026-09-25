"use client";

import { useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { Button } from "@/app/_components/ui/Button";
import { Dialog } from "@/app/_components/ui/Dialog";
import { StateBlock } from "@/app/_components/ui/StateBlock";
import {
  buildPeriodPlanRollbackReviewPrompt,
  normalizePeriodPlanRollbackSelection,
  periodPlanRollbackEvidence as evidence,
  periodPlanRollbackPlanPath,
  periodPlanRollbackReviewStorageKey,
  type PeriodPlanRollbackReviewSelection,
} from "@/lib/design-review/periodPlanRollbackReview";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const subscribeHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;
type PreviewScenario = "unchanged" | "changed";

function PlanningFragment({ proposed = false, blocked = false, rolledBack = false, onRollback }: {
  proposed?: boolean;
  blocked?: boolean;
  rolledBack?: boolean;
  onRollback?: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const action = (location: string) => proposed && (
    <Button
      tone="secondary"
      disabled={blocked || rolledBack}
      onClick={onRollback}
      aria-describedby={blocked ? "rollback-blocked-reason" : undefined}
      className={`min-h-10 max-w-full whitespace-normal py-2 disabled:cursor-not-allowed disabled:opacity-50 ${focus}`}
      data-testid={`rollback-${location}`}
    >Отменить применение плана</Button>
  );
  return (
    <div className="min-w-0 space-y-3 rounded-lg border border-brand-gray bg-surface-muted/30 p-3">
      <StateBlock
        tone="success"
        title={rolledBack ? "Применение отменено · пример поведения" : "Планирование обновлено"}
        reason={rolledBack ? "В макете показан результат возврата. Рабочий проект не изменён." : `План периода «План: ${evidence.periodLabel}» утверждён и назначен корректным.`}
        action={action("notice")}
      />
      <div className="bb-panel min-w-0">
        <div className="border-b border-brand-gray/60 px-4 py-3">
          <div className="text-xs font-semibold text-brand-black">История replan</div>
          <div className="mt-1 text-[10px] leading-4 text-brand-black/55">
            {proposed
              ? "Отмена последнего применения возвращает состояние перед этой операцией."
              : "Replan хранит операцию и связанные версии плана; восстановление состояния остается в общем save/load."}
          </div>
        </div>
        <div className="max-w-full overflow-x-auto" tabIndex={0} aria-label={proposed ? "История в предлагаемом варианте" : "Фрагмент текущей истории"}>
          <table className="w-full min-w-[380px] text-xs">
            <thead><tr className="border-b border-brand-gray/60 bg-surface-muted/50 text-brand-black/60">
              <th className="px-3 py-2 text-left">Дата</th>
              <th className="px-3 py-2 text-left">Период</th>
              <th className="px-3 py-2 text-left">Статус</th>
            </tr></thead>
            <tbody><tr className="border-b border-brand-gray/50">
              <td className="px-3 py-2 text-brand-black/65">03.09.2026<br />09:16:03</td>
              <td className="px-3 py-2 text-brand-black">{evidence.periodLabel}<div className="mt-1 text-[10px] text-brand-black/50">{evidence.periodRange}</div></td>
              <td className="px-3 py-2 text-brand-black/65">{rolledBack ? "Применение отменено" : "Применен"}{proposed && <div className="mt-2">{action("history")}</div>}</td>
            </tr></tbody>
          </table>
        </div>
      </div>
      <p className="text-[11px] leading-5 text-brand-black/60">Фрагмент истории: дата, период и статус одной операции. В рабочей таблице также есть бюджет и дедлайн.</p>
    </div>
  );
}

export default function PeriodPlanRollbackReviewPage() {
  const hydrated = useSyncExternalStore(subscribeHydration, clientSnapshot, serverSnapshot);
  const [editedSelection, setEditedSelection] = useState<PeriodPlanRollbackReviewSelection | null>(null);
  const [scenario, setScenario] = useState<PreviewScenario>("unchanged");
  const [rolledBack, setRolledBack] = useState(false);
  const [status, setStatus] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const scenarioRef = useRef<HTMLSelectElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const persisted = useMemo(() => {
    const fallback = { selection: normalizePeriodPlanRollbackSelection(null), error: "" };
    if (!hydrated) return fallback;
    try {
      const raw = localStorage.getItem(periodPlanRollbackReviewStorageKey);
      return raw ? { selection: normalizePeriodPlanRollbackSelection(JSON.parse(raw)), error: "" } : fallback;
    } catch {
      return { ...fallback, error: "Не удалось загрузить выбор. Его можно задать заново." };
    }
  }, [hydrated]);
  const selection = editedSelection ?? persisted.selection;
  const prompt = useMemo(() => buildPeriodPlanRollbackReviewPrompt(selection), [selection]);
  const blocked = scenario === "changed";

  const setSelection = (next: PeriodPlanRollbackReviewSelection) => {
    setEditedSelection(next);
    try { localStorage.setItem(periodPlanRollbackReviewStorageKey, JSON.stringify(next)); }
    catch { setStatus("Браузер не сохранил выбор. Скопируйте prompt до закрытия страницы."); }
  };
  const clearSelection = () => {
    setEditedSelection(normalizePeriodPlanRollbackSelection(null));
    try { localStorage.removeItem(periodPlanRollbackReviewStorageKey); setStatus("Выбор и комментарий очищены."); }
    catch { setStatus("Выбор очищен на странице, но браузер не удалил сохранённую копию."); }
  };
  const openDialog = (event: MouseEvent<HTMLButtonElement>) => {
    triggerRef.current = event.currentTarget;
    dialogRef.current?.showModal();
    cancelRef.current?.focus();
  };
  const closeDialog = () => dialogRef.current?.close();
  const restoreFocus = () => {
    const target = triggerRef.current;
    if (target?.isConnected && !target.disabled) target.focus();
    else scenarioRef.current?.focus();
  };
  const confirmPreview = () => {
    if (blocked || rolledBack) return;
    setRolledBack(true);
    closeDialog();
  };
  const selectPrompt = () => {
    const field = promptRef.current;
    if (!field) return;
    field.focus();
    field.select();
    field.setSelectionRange(0, field.value.length);
  };
  const copyPrompt = async () => {
    if (!selection.enabled) return;
    selectPrompt();
    try {
      await navigator.clipboard.writeText(prompt);
      selectPrompt();
      setStatus("Prompt скопирован и выделен целиком.");
    } catch {
      selectPrompt();
      setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать вручную.");
    }
  };

  return (
    <main className="min-h-screen bg-surface-muted px-3 py-5 text-brand-black sm:px-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="rounded-lg border border-brand-gray bg-white p-4 sm:p-5">
          <p className="text-xs font-semibold text-brand-black/65">GanttBB · согласование изменения</p>
          <h1 className="mt-2 text-2xl font-semibold">Вернуть план до последнего применения</h1>
          <p className="mt-3 text-sm leading-6"><a className={`underline underline-offset-2 ${focus}`} href="#review-sources">Связь с charter</a>: безопасно менять сроки и загрузку, сохраняя данные проекта и возможность вернуться к предыдущему состоянию.</p>
          <p className="mt-2 text-sm leading-6 text-brand-black/65">Обезличенный исторический пример от 03.09.2026: названия и идентификаторы заменены, числа сохранены. Это отдельный макет: кнопки демонстрируют поведение и не изменяют рабочий проект.</p>
        </header>

        <section className="rounded-lg border border-brand-gray bg-white p-4 sm:p-5" aria-labelledby="rollback-decision-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="rollback-decision-title" className="text-lg font-semibold">Сейчас → 1 вариант</h2>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-brand-gray px-3 text-sm font-semibold">
              <input type="checkbox" checked={selection.enabled} onChange={event => setSelection({ ...selection, enabled: event.target.checked })} className={`h-5 w-5 accent-black ${focus}`} />Взять в работу
            </label>
          </div>
          <label className="mt-4 flex items-start gap-2 text-sm leading-6">
            <input type="radio" name="rollback-review-option" value="last-application-rollback" checked={selection.enabled} disabled={!selection.enabled} onChange={() => setSelection({ ...selection, option: "last-application-rollback" })} className={`mt-1 h-4 w-4 shrink-0 accent-black ${focus}`} />
            <span><b>Рекомендую: одно действие в сообщении об успехе и в последней строке истории.</b> Оно доступно сразу после применения и позже, когда сообщение закрыто. Компромисс: при новых правках возврат блокируется, чтобы не затереть их.</span>
          </label>
          <p className="mt-3 text-sm leading-6 text-brand-black/65">Возвращаются даты, распределение работ и ресурсов, ограничения и прежняя утверждённая версия. Это отмена конкретного применения, а не выбор старой карточки плана.</p>

          <div className="mt-5 rounded-md border border-brand-gray bg-surface-muted/50 p-3">
            <label htmlFor="rollback-preview-scenario" className="block text-sm font-semibold">Проверить сценарий макета</label>
            <select id="rollback-preview-scenario" ref={scenarioRef} value={scenario} onChange={event => { setScenario(event.target.value as PreviewScenario); setRolledBack(false); }} className={`mt-2 min-h-11 w-full min-w-0 max-w-full rounded-md border border-brand-gray bg-white px-2 text-sm ${focus}`}>
              <option value="unchanged">После применения, новых правок нет</option>
              <option value="changed">После применения проект изменился</option>
            </select>
            <p className="mt-2 text-xs leading-5 text-brand-black/60">Это переключение примеров поведения, а не проверка текущего проекта.</p>
            {blocked && <div className="mt-3">
              <p id="rollback-blocked-reason" className="text-sm leading-6"><b>Отмена недоступна.</b> После применения появились новые правки. Автоматический возврат затёр бы их; проект остаётся без изменений.</p>
              <Button onClick={openDialog} className={`mt-2 min-h-10 ${focus}`}>Посмотреть окно защиты в макете</Button>
            </div>}
            {rolledBack && <Button className={`mt-3 min-h-10 ${focus}`} onClick={() => setRolledBack(false)}>Повторить сценарий макета</Button>}
          </div>

          <div className="mt-5 grid min-w-0 gap-5 xl:grid-cols-2">
            <section className="min-w-0" aria-label="Сейчас"><h3 className="mb-2 text-sm font-semibold">Сейчас · кнопки возврата нет</h3><PlanningFragment /></section>
            <section className="min-w-0" aria-label="Предлагаемый вариант"><h3 className="mb-2 text-sm font-semibold">Вариант · отмена последнего применения</h3><PlanningFragment proposed blocked={blocked} rolledBack={rolledBack} onRollback={openDialog} /></section>
          </div>

          <details id="review-sources" className="mt-5 text-xs leading-5 text-brand-black/65">
            <summary className={`cursor-pointer font-semibold ${focus}`}>Источники и область изменения</summary>
            <div className="mt-2 space-y-2 break-words [overflow-wrap:anywhere]">
              <p>Charter: .memory-bank/product-charter.md — безопасное сохранение состояния и одинаковые данные в интерфейсе и хранилище. Единый план: {periodPlanRollbackPlanPath}.</p>
              <p>Область: сообщение об успехе, последняя строка истории, единое подтверждение и проверка доступности возврата. На этой странице изменяются только состояние макета, выбор и комментарий в localStorage.</p>
              <p>Текущий вид: скриншот владельца и src/app/_components/PeriodPlanningPanel.tsx; зелёный блок использует тот же StateBlock. История показана фрагментом. Операция {evidence.operationId}, run {evidence.runId}, проект {evidence.projectId}. Исторические данные зафиксированы {evidence.capturedAt}; это не live-проверка права на возврат.</p>
              <p>Применённый вариант: WIP 1; финиш {evidence.appliedFinish}; полная плановая стоимость проекта {evidence.appliedProjectCost}; бюджет периода {evidence.periodBudget}. Это показатели применённого плана, а не обещанные показатели возврата.</p>
              <p>Сохранённый снимок до операции содержит дедлайн 24.09.2026, исходная карточка — 09.10.2026. Поэтому макет не обещает дату возврата. В продукте результат должен опираться на проверенный снимок одной операции.</p>
              <p>Операция возврата уже есть: src/lib/api.ts::rollbackPeriodReplan → backend/src/routes/periodReplans.js → backend/src/db.js::rollbackPeriodReplan. Есть beforeSnapshot и проверки ревизии/назначения версии. Сохранность import history и повторного запроса требует отдельной проверки перед подключением кнопки. При существенном изменении кода или поведения review нужно обновить.</p>
            </div>
          </details>
          <label htmlFor="rollback-review-comment" className="mt-5 block text-sm font-semibold">Комментарий владельца</label>
          <textarea id="rollback-review-comment" rows={3} value={selection.comment} onChange={event => setSelection({ ...selection, comment: event.target.value })} className={`mt-2 w-full min-w-0 max-w-full rounded-md border border-brand-gray bg-white p-3 text-base leading-6 text-black ${focus}`} />
        </section>

        <section className="rounded-lg border border-brand-gray bg-white p-4 sm:p-5" aria-labelledby="rollback-prompt-title">
          <h2 id="rollback-prompt-title" className="text-xl font-semibold">Готовый prompt для нового чата</h2>
          <p className="mt-2 text-sm leading-6 text-brand-black/65">Выбор и копирование сохраняют решение. Реализация выбранного среза начнётся после отправки prompt в новый чат этого же worktree. Весь единый план этим не утверждается.</p>
          <label htmlFor="rollback-implementation-prompt" className="mt-4 block text-sm font-semibold">Prompt для реализации</label>
          <textarea id="rollback-implementation-prompt" ref={promptRef} value={prompt} readOnly rows={selection.enabled ? 17 : 3} spellCheck={false} className={`mt-2 block w-full min-w-0 max-w-full resize-y rounded-md border border-brand-gray bg-white p-3 text-[14px] leading-6 text-black ${focus}`} style={{ color: "#000", backgroundColor: "#fff", overflowWrap: "anywhere" }} />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button tone="selected" disabled={!selection.enabled} onClick={() => void copyPrompt()} className={`min-h-11 disabled:cursor-not-allowed disabled:opacity-50 ${focus}`}>Скопировать prompt</Button>
            <Button onClick={clearSelection} className={`min-h-11 ${focus}`}>Очистить выбор и комментарий</Button>
          </div>
          <p className="mt-2 min-h-6 text-sm leading-6" role="status">{status || persisted.error}</p>
        </section>
      </div>

      <Dialog
        ref={dialogRef}
        aria-labelledby="rollback-dialog-title"
        aria-describedby="rollback-dialog-description"
        onClose={restoreFocus}
        className="max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-lg overflow-y-auto overscroll-contain rounded-lg"
        onKeyDown={event => {
          if (event.key !== "Tab") return;
          const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
          const first = buttons[0];
          const last = buttons[buttons.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }}
      >
        <div className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 id="rollback-dialog-title" className="text-lg font-semibold">{blocked ? "Отмена применения недоступна" : "Отменить последнее применение плана?"}</h2>
            <Button aria-label="Закрыть подтверждение" onClick={closeDialog} className={`min-h-10 min-w-10 shrink-0 ${focus}`}>×</Button>
          </div>
          <p className="mt-1 text-xs text-brand-black/60">Пример поведения · рабочий проект не меняется</p>
          <p id="rollback-dialog-description" className="mt-4 text-sm leading-6">{blocked ? "После применения проект изменился. Возврат заменил бы новые правки, поэтому операция заблокирована. Ничего не будет изменено." : "Проект вернётся к состоянию непосредственно перед этой операцией. Сохранённые карточки других вариантов не выбираются и не применяются."}</p>
          <dl className="mt-4 space-y-3 rounded-md border border-brand-gray bg-surface-muted/40 p-3 text-sm leading-6">
            <div><dt className="text-xs text-brand-black/60">Проект</dt><dd className="font-semibold">{evidence.project}</dd></div>
            <div><dt className="text-xs text-brand-black/60">Период</dt><dd className="font-semibold">{evidence.periodLabel}</dd><dd>{evidence.periodRange}</dd></div>
            <div><dt className="text-xs text-brand-black/60">Применение</dt><dd>{evidence.appliedAt}</dd></div>
          </dl>
          {!blocked && <div className="mt-4 text-sm leading-6">
            <h3 className="font-semibold">Что вернётся</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5"><li>Даты задач, распределение работ и ресурсов.</li><li>Ограничения, действовавшие перед применением.</li><li>Прежняя утверждённая версия, если она была. Иначе — отсутствие назначенной версии.</li></ul>
          </div>}
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-brand-gray pt-4">
            <Button ref={cancelRef} onClick={closeDialog} className={`min-h-11 ${focus}`}>{blocked ? "Закрыть" : "Оставить план"}</Button>
            {!blocked && <Button tone="selected" onClick={confirmPreview} className={`min-h-11 ${focus}`}>Отменить применение</Button>}
          </div>
        </div>
      </Dialog>
    </main>
  );
}

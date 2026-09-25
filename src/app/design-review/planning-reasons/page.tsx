"use client";

import { useEffect, useRef, useState } from "react";
import { buildReasonsReviewPrompt, reasonsDecisions, reasonsReviewStorageKey } from "@/lib/design-review/planningReasonsReview";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const button = `min-h-10 rounded border border-gray-300 px-3 py-2 text-sm ${focus}`;
type Choices = { enabled: boolean[]; comments: string[] };
const initial: Choices = { enabled: [false, false], comments: ["", ""] };

export default function PlanningReasonsReview() {
  const [choices, setChoices] = useState(initial);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved: unknown = JSON.parse(localStorage.getItem(reasonsReviewStorageKey) ?? "null");
        if (saved && typeof saved === "object" && "enabled" in saved && "comments" in saved && Array.isArray(saved.enabled) && Array.isArray(saved.comments)) {
          const flags = saved.enabled, comments = saved.comments;
          setChoices({ enabled: [0, 1].map(i => flags[i] === true), comments: [0, 1].map(i => typeof comments[i] === "string" ? comments[i] : "") });
        }
      } catch { setStatus("Не удалось восстановить выбор. Отметьте решения заново."); }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const save = (next: Choices) => {
    setChoices(next);
    try { localStorage.setItem(reasonsReviewStorageKey, JSON.stringify(next)); }
    catch { setStatus("Выбор не удалось сохранить в этом браузере."); }
  };
  const prompt = buildReasonsReviewPrompt(choices.enabled, choices.comments);
  const copy = async () => {
    if (!field.current || !prompt) return;
    field.current.focus(); field.current.select(); field.current.setSelectionRange(0, prompt.length);
    try { await navigator.clipboard.writeText(prompt); setStatus("Prompt скопирован. Весь текст выделен."); }
    catch { setStatus("Автокопирование недоступно. Текст выделен — нажмите Cmd/Ctrl+C."); }
  };
  return <main className="mx-auto max-w-6xl space-y-5 p-4 text-black sm:p-6">
    <header className="space-y-2">
      <p className="text-sm">GanttBB · Согласование изменений</p>
      <h1 className="text-2xl font-semibold">Продолжить поиск и понять причины</h1>
      <p>Связь с charter: руководитель понимает сроки, затраты и ограничения до применения плана.</p>
      <p className="text-sm text-gray-600">Обезличенный пример сохранённого расчёта: названия и имена заменены, числа сохранены. Здесь меняются только ваш выбор и демонстрация кнопки; проект и поиск не изменяются.</p>
    </header>
    {reasonsDecisions.map((decision, index) => <section key={decision.title} className="space-y-3 rounded border border-gray-300 p-3" aria-label={decision.title}>
      <h2 className="text-lg font-semibold">{index + 1}. {decision.title}</h2>
      <div className="grid min-w-0 gap-3 md:grid-cols-2">
        <div className="min-w-0 space-y-3 rounded border border-gray-200 p-3">
          <h3 className="font-semibold">Сейчас</h3>
          {index === 0 ? <><p className="text-sm">Поиск остановлен. Результаты сохранены</p><p className="text-sm">Проверено 81 из 91 · Допустимых 81 · WIP 12 из 15</p><div className="border-t border-gray-200 pt-3 text-sm">Сохранить черновик · Применить вариант</div><p className="text-sm">Действия для продолжения нет. Восстановление ссылки с выбранной карточкой блокирует автоматическое продолжение.</p></> : <>
            <p className="font-semibold">Срок · +31 дн.</p><p>09.10.2026 → 09.11.2026</p>
            <p className="font-semibold">Почему изменился результат</p>
            <p className="text-sm">Последовательные изменения складываются в общий итог. Порядок сохранён в расчёте.</p>
            <p className="text-sm">Пересборка прежней очереди: +24 дн.; 0,50 $.</p>
            <p className="text-sm">WIP 5 → 10: 0 дн.; 0,00 $.<br />Отпуск: Сотрудник Б: 0 дн.; 0,00 $.<br />Учебный год · 2.3.2: лимит не задан → $100.00: +7 дн.; 0,00 $.<br />Изменение очереди и размещения: 0 дн.; 0,00 $.</p>
          </>}
        </div>
        <div className="min-w-0 space-y-3 rounded border border-yellow-500 p-3" data-testid={`proposal-${index}`}>
          <h3 className="font-semibold">Предлагается · {decision.optionTitle}</h3>
          {index === 0 ? <>
            <p className="text-sm" role="status">{running ? "Поиск продолжается" : "Поиск остановлен. Результаты сохранены"}</p>
            <p className="text-sm">Проверено 81 из 91 · Допустимых 81 · WIP 12 из 15</p>
            <div className="flex flex-wrap gap-2 border-t border-gray-200 pt-3"><button className={`${button} bg-yellow-300`} disabled={running} onClick={() => setRunning(true)}>Продолжить</button><button className={button} disabled={!running} onClick={() => setRunning(false)}>Остановить</button></div>
            <p className="text-xs">Пример доступности кнопок. Счётчики здесь не растут: настоящий расчёт не запускается. В рабочем интерфейсе «Продолжить» появляется при остановке, «Остановить» — во время вычисления.</p>
            <p className="text-sm">После reload сохраняются прогресс, выбранный вариант и явная остановка. После завершения продолжать нечего. Устаревший расчёт не возобновляется.</p>
          </> : <>
            <h4 className="font-semibold">Срок увеличился на 31 календарный день</h4>
            <ul className="space-y-2 text-sm">
              <li><b>+7 дней — лимит $100 на 23–29.09.2026.</b> Без лимита проверенный план заканчивается 02.11, с лимитом — 09.11.</li>
              <li><b>+24 дня — причина по отдельным работам пока не доказана.</b> Пересчёт прежнего плана дал 09.10 → 02.11. Старое расписание содержит 18 нарушений зависимостей и 2 превышения WIP; их отдельный вклад в дни не записан.</li>
              <li><b>0 дней — отпуск сотрудника Б 23.09.</b> Доступность уменьшилась на 3 часа; в проверенном сравнении работ на день отпуска нет.</li>
              <li><b>0 дней — WIP 5 → 10 и выбор очереди.</b> Вклад в дату окончания в этом расчёте нулевой.</li>
            </ul>
            <p className="border-t border-gray-200 pt-2 text-sm"><b>Стоимость выросла на $0,50</b><br />«Администрирование» · Сотрудник А · остаток 1 час.<br />Старый план: 23.04, ставка $7,50/ч.<br />Выбранный план: 22–23.10, ставка $8/ч.<br /><b>1 ч × ($8 − $7,50) = +$0,50.</b></p>
            <details className="text-sm"><summary className={`cursor-pointer ${focus}`}>Что нужно раскрыть для оставшихся 24 дней</summary><p className="mt-2">В новом расчёте — конкретное ограничение, работа и исполнитель, прежние/новые даты и измеренный вклад в срок. В конце контрольного плана 02.11 стоят работы урока 7.1.13, включая «Монтаж» и «Доработка монтаж»; сам факт их переноса ещё не доказывает причину 24 дней. Пересекающиеся задержки нельзя складывать. Если условия действуют совместно, нужна одна проверенная общая строка.</p></details>
            <p className="text-xs">Это честное отображение доступных доказательств для старого расчёта. Выбранное решение требует дополнить расчёт доказательствами для новых вариантов; нерасшифрованный остаток не считается полной реализацией объяснений.</p>
          </>}
        </div>
      </div>
      <p className="text-sm">Рекомендация: {index === 0 ? "дать явное продолжение с сохранённой точки. Компромисс: в остановленном состоянии появляется ещё одна кнопка; двойной запуск запрещён." : "показывать конкретные доказанные причины, а неизвестное явно отмечать. Компромисс: для полной разбивки 24 дней нужно дополнить доказательства расчёта; одной замены текста недостаточно."}</p>
      <div className="space-y-2 border-t border-gray-200 pt-3">
        <label className="flex min-h-10 items-center gap-2 font-semibold"><input type="checkbox" className={focus} checked={choices.enabled[index]} onChange={event => save({ ...choices, enabled: choices.enabled.map((v, i) => i === index ? event.target.checked : v) })} />Взять в работу</label>
        <label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" className={focus} name={`variant-${index}`} checked={choices.enabled[index]} disabled={!choices.enabled[index]} onChange={() => undefined} />{decision.optionTitle}</label>
        <label className="block text-sm">Комментарий владельца<textarea className={`mt-1 block min-h-20 w-full rounded border border-gray-400 bg-white p-2 text-black ${focus}`} value={choices.comments[index]} onChange={event => save({ ...choices, comments: choices.comments.map((v, i) => i === index ? event.target.value : v) })} /></label>
      </div>
    </section>)}
    <details className="rounded border border-gray-300 p-3 text-sm"><summary className={`cursor-pointer ${focus}`}>Источники, границы и приёмка</summary>
      <p className="mt-2 break-words">Скриншоты владельца и read-only чтение planning-demo-reasons, checkpoint 11, revision проекта 39, вариант period-bottleneck-wip-10. Подтверждены исходные/новые даты и ставки, цепочка влияний и отдельные контрольные сравнения. Снимок: tmp/planning-reasons-20260922/evidence.json.</p>
      <p className="mt-2">Приёмка: продолжение того же run, без двойного запуска и потери счётчиков; работа ссылки с выбранной карточкой и reload; разница стоимости сведена по работам; сумма вкладов в срок совпадает с итогом без двойного счёта. Для новых расчётов нет необъяснённого общего шага. Общие фразы удалены. Пользовательские данные, ограничения, выбор плана и применение не меняются.</p>
    </details>
    <section className="space-y-3 rounded border border-gray-300 p-3">
      <h2 className="text-lg font-semibold">Готовый prompt для нового чата</h2>
      <p className="text-sm">Отметьте решения, скопируйте prompt и отправьте в чате этого worktree. Это отдельное разрешение на реализацию выбранных изменений.</p>
      <label className="block text-sm">Prompt для реализации<textarea ref={field} readOnly value={prompt} className={`mt-1 block min-h-64 w-full min-w-0 rounded border border-gray-400 bg-white p-3 text-black ${focus}`} style={{ color: "#000", backgroundColor: "#fff", fontSize: 14, lineHeight: "24px", overflowWrap: "anywhere" }} /></label>
      <div className="flex flex-wrap gap-2"><button className={`${button} bg-yellow-300`} disabled={!prompt} onClick={() => void copy()}>Скопировать prompt</button><button className={button} onClick={() => { save(initial); setStatus(""); }}>Очистить выбор и комментарии</button></div>
      <p role="status" className="text-sm">{status}</p>
    </section>
  </main>;
}

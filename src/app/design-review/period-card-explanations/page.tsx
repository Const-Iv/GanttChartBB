"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  buildPrompt, date, decisions, describeChange, describePermission, evidence, money,
  normalizeSelection, number, planPath, reviewStorageKey, type Selection,
} from "@/lib/design-review/periodCardExplanationReview";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;
const assetRoot = "/gant/design-review/period-card-explanations";
const tlDr = "TL;DR: В текущем расчёте те же работы размещены плотнее, поэтому проект заканчивается 27 января вместо 4 февраля.";
const saving = "Экономия $518,40 полностью приходится на шесть рабочих дней административных расходов; объём задач сохранился.";

function NarrativeDetails() {
  return <div className="space-y-5 text-sm leading-6" data-testid="narrative-details">
    <section aria-label="Откуда взялась экономия">
      <h4 className="font-semibold">Откуда взялась экономия</h4>
      <p className="mt-2">Стоимость задач осталась {money(evidence.taskCost)}, услуг — {money(evidence.serviceCost)}. Административные расходы уменьшились с {money(evidence.beforeAdminCost)} до {money(evidence.afterAdminCost)}: после нового финиша не начисляются расходы за 28–29 января и 1–4 февраля.</p>
      <p className="mt-2 font-medium">6 рабочих дней × {money(evidence.dailyAdminCost)} = {money(evidence.beforeCost - evidence.afterCost)}.</p>
      <p className="mt-2">Это уменьшение полной стоимости проекта. Недельные лимиты бюджета остались прежними.</p>
    </section>
    <section aria-label="Что дал WIP">
      <h4 className="font-semibold">Снижение WIP здесь не дало выигрыша</h4>
      <p className="mt-2">Выбран «План с WIP 1», но «План по выбранным ограничениям» с WIP 3 даёт те же срок и стоимость: {date(evidence.wipComparison.finish)}, {money(evidence.wipComparison.cost)}. WIP — ограничение числа одновременно открытых блоков работы у исполнителя.</p>
      <p className="mt-2">Это сравнение двух рассчитанных вариантов. Экономия выше посчитана относительно текущего проекта.</p>
    </section>
    <section aria-label="Все изменения работ">
      <h4 className="font-semibold">Все изменения работ · {evidence.changes.length}</h4>
      <p className="mt-2">45 работ перенесены, у трёх перераспределены часы внутри прежних границ. Всего 52 работы и 537 часов: {number(evidence.work.actualHours)} ч факта + {number(evidence.work.remainingHours)} ч остатка. Объём каждой работы сохранён.</p>
      <p className="mt-2">Для всех этих работ стоит ASAP: начинать как можно раньше при соблюдении условий, а не в фиксированную прежнюю дату. Новый вариант прошёл проверку связей, доступности исполнителей, нагрузки, бюджета и сохранности зафиксированной работы — нарушений нет. Ниже для каждой работы указаны её собственные предшественники и разрешённая дата начала.</p>
      <ol className="mt-4 space-y-5">
        {evidence.changes.map((row, index) => <li key={row.id} data-testid="work-change" className="border-t border-slate-200 pt-4">
          <h5 className="font-semibold">{index + 1}. {row.name}</h5>
          <p className="mt-1 text-xs text-slate-600">{row.resources.join(", ")}</p>
          <p className="mt-2">{describeChange(row)}</p>
          <p className="mt-2">{describePermission(row)}</p>
          <details className="mt-2 text-xs leading-5">
            <summary className={`cursor-pointer py-1 font-medium ${focus}`}>Проверить точные даты и часы</summary>
            <p className="mt-2">Было: {Object.entries(row.before).map(([day, value]) => `${date(day)}: ${number(value)} ч`).join("; ")}.</p>
            <p className="mt-2">Стало: {Object.entries(row.after).map(([day, value]) => `${date(day)}: ${number(value)} ч`).join("; ")}.</p>
          </details>
        </li>)}
      </ol>
      <p className="mt-5">Без изменений: {evidence.unchanged.map(row => `«${row.name}»`).join(", ")}.</p>
    </section>
    <details className="border-t border-slate-200 pt-3">
      <summary className={`cursor-pointer py-1 font-semibold ${focus}`}>Что подтверждено и что пока неизвестно</summary>
      <p className="mt-2">Сохранённые даты, часы, связи, денежные статьи и отсутствие нарушений проверены по конкретному варианту. Все связи этого учебного примера — начало после окончания с отступом один рабочий день, все правила начала — ASAP.</p>
      <p className="mt-2">Перемещения подтверждают новое размещение. Вклад каждого ограничения в общий срок не измерен; восемь календарных дней не приписываются одной настройке. Лучший из всех возможных планов этим расчётом не доказан.</p>
      <p className="mt-2">В реализации техническая цепочка, промежуточные сравнения и источники остаются доступными на этом втором уровне. Этот макет показывает проверенные сведения первого учебного сценария.</p>
    </details>
  </div>;
}

function ProposedCard({ summary, details }: { summary: boolean; details: boolean }) {
  return <article className="min-w-0 rounded-md border border-slate-300 bg-white text-sm leading-6" aria-label="Предлагаемая карточка">
    <div className="p-4">
      <p className="text-xs text-slate-600">Лучший по балансу · Самый быстрый · Самый дешёвый</p>
      <h3 className="mt-1 text-base font-semibold">План с WIP 1</h3>
      <p className="mt-1 text-xs text-slate-600">Прошлое до 14.10 не меняется. Пересчитаны 48 незавершённых задач.</p>
      <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-xs">
        <div><dt className="text-slate-600">Финиш проекта</dt><dd className="mt-1 font-semibold">27.01.2027</dd><dd className="mt-1 text-slate-600">на 8 дн. раньше</dd></div>
        <div><dt className="text-slate-600">Полная стоимость проекта</dt><dd className="mt-1 font-semibold">{money(evidence.afterCost)}</dd><dd className="mt-1 text-slate-600">на {money(evidence.beforeCost - evidence.afterCost)} меньше</dd></div>
      </dl>
      {summary && <div className="mt-4 border-l-2 border-[#ffd200] pl-3" data-testid="card-tldr"><p>{tlDr}</p><p className="mt-2">{saving}</p></div>}
      <p className="mt-3 text-xs font-medium text-green-800">Готов к применению</p>
    </div>
    <details className="border-t border-slate-200 p-4" data-testid="proposed-details">
      <summary className={`cursor-pointer py-1 font-semibold ${focus}`}>Подробности</summary>
      <div className="mt-4">{details ? <NarrativeDetails /> : <p>В этом решении меняется только TL;DR. Подробности отдельно показаны в решении 2.</p>}</div>
    </details>
  </article>;
}

export default function PeriodCardExplanationsReviewPage() {
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const [edited, setEdited] = useState<Selection | null>(null);
  const [status, setStatus] = useState("");
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const persisted = useMemo(() => {
    if (!hydrated) return { value: normalizeSelection(null), error: "" };
    try { return { value: normalizeSelection(JSON.parse(localStorage.getItem(reviewStorageKey) ?? "null")), error: "" }; }
    catch { return { value: normalizeSelection(null), error: "Не удалось прочитать выбор; задайте его заново." }; }
  }, [hydrated]);
  const selection = edited ?? persisted.value;
  const update = (next: Selection) => {
    setEdited(next);
    try { localStorage.setItem(reviewStorageKey, JSON.stringify(next)); setStatus("Выбор и комментарии сохранены в этом браузере."); }
    catch { setStatus("Выбор не сохранён браузером. Скопируйте prompt до закрытия страницы."); }
  };
  const prompt = buildPrompt(selection);
  const anyEnabled = decisions.some(item => selection[item.id].enabled);
  const selectPrompt = () => {
    const field = promptRef.current;
    if (!field) return null;
    field.focus(); field.select(); field.setSelectionRange(0, field.value.length);
    return field;
  };
  const copy = async () => {
    if (!anyEnabled) return;
    const field = selectPrompt();
    if (!field) return;
    const text = field.value;
    try { await navigator.clipboard.writeText(text); selectPrompt(); setStatus("Prompt скопирован и выделен целиком."); }
    catch { selectPrompt(); setStatus("Prompt выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать вручную."); }
  };
  return <main className="min-h-screen bg-[#f4f5f7] px-3 py-6 text-slate-950 sm:px-6">
    <div className="mx-auto max-w-6xl space-y-6 [overflow-wrap:anywhere]">
      <header className="rounded-md border border-slate-200 bg-white p-4 sm:p-6">
        <p className="text-xs text-slate-600">Согласование · 14.10.2026 · текущий worktree avtoplan3</p>
        <h1 className="mt-2 text-xl font-semibold">Карточка плана: краткий вывод и понятные подробности</h1>
        <p className="mt-3 text-sm leading-6">Связь с charter: руководитель понимает сроки, зависимости и стоимость до переноса варианта в проект. <a className={`underline ${focus}`} href={evidence.sourceUrl}>Исходный расчёт Cedar</a>.</p>
        <p className="mt-2 text-sm leading-6">Два решения ниже. Отметьте нужные, оставьте комментарии и скопируйте prompt. Отправка prompt в новый чат этой рабочей папки согласует продуктовый scope и разрешает реализацию выбранного.</p>
        <p className="mt-2 text-xs leading-5 text-slate-600">Снимок из первого сценария: 52 работы, 537 часов, 48 изменений. Макет хранит только выбор в браузере и не применяет план. <a href="#review-product-plan" className={`underline ${focus}`}>Критерии результата</a>.</p>
      </header>
      {decisions.map((item, index) => <section key={item.id} className="min-w-0 rounded-md border border-slate-200 bg-white p-4 sm:p-6" aria-labelledby={`decision-${item.id}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id={`decision-${item.id}`} className="text-lg font-semibold">{index + 1}. {item.title}</h2>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded border border-slate-300 px-3 text-sm font-semibold"><input type="checkbox" className={`h-5 w-5 accent-black ${focus}`} checked={selection[item.id].enabled} onChange={event => update({ ...selection, [item.id]: { ...selection[item.id], enabled: event.target.checked } })} aria-label={`Взять в работу: ${item.title}`} />Взять в работу</label>
        </div>
        <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-2">
          <div className="min-w-0">
            <h3 className="mb-3 text-sm font-semibold">Сейчас · реальный экран</h3>
            <div className="relative rounded border border-slate-300 bg-white">
              <span className="absolute left-2 top-2 rounded bg-[#ffd200] px-2 py-1 text-xs font-bold text-black">{index + 1}</span>
              {/* Native screenshots preserve the exact current runtime state. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${assetRoot}/${item.id === "summary" ? "current-card" : "current-details"}.png`} alt={item.id === "summary" ? "Текущая карточка: срок и стоимость, TL;DR отсутствует" : "Начало текущих подробностей: денежные итоги и техническая цепочка"} className="h-auto w-full max-w-full rounded" />
            </div>
            <p className="mt-3 text-sm leading-6">{item.id === "summary" ? "Есть финиш и стоимость, но нет короткого ответа о причинах и сохранности объёма." : "Статьи экономии помечены как нерасшифрованные. Перечни дневных часов и промежуточные сравнения разбросаны между раскрываемыми блоками."}</p>
            <details className="mt-3 text-xs leading-5"><summary className={`cursor-pointer py-1 ${focus}`}>Источник и область изменения</summary><p className="mt-2">Реальный UI: {evidence.sourceUrl}. Снимок 14.10.2026. {item.id === "summary" ? "PlanningOptimizationWorkspace.tsx: карточки вариантов периода." : "PeriodCandidateDetails.tsx: содержимое подробностей вариантов периода."} Checkpoint {evidence.checkpointRevision}, project revision {evidence.projectRevision}.</p><p className="mt-2">Исходные данные — src/lib/design-review/periodCardExplanationEvidence.json. SHA-256 checkpoint: {evidence.checkpointSha256}.</p></details>
          </div>
          <div className="min-w-0">
            <label className="mb-3 flex min-h-11 cursor-pointer items-center gap-2 text-sm"><input type="radio" name={`variant-${item.id}`} value="narrative" checked readOnly className={`h-5 w-5 accent-black ${focus}`} aria-label={item.option} /><span><b>Вариант: {item.option}</b> · рекомендую</span></label>
            <ProposedCard summary={item.id === "summary" || selection.summary.enabled} details={item.id === "details"} />
            <p className="mt-3 text-sm leading-6"><b>Компромисс:</b> {item.tradeoff}</p>
            {item.id === "details" && <p className="mt-2 text-sm leading-6">Раскройте «Подробности»: показаны все 48 изменений без ограничения количества. В обоих макетах дата и деньги совпадают с сохранённым вариантом.</p>}
          </div>
        </div>
        <label htmlFor={`comment-${item.id}`} className="mt-5 block text-sm font-semibold">Комментарий владельца · решение {index + 1}</label>
        <textarea id={`comment-${item.id}`} rows={3} value={selection[item.id].comment} onChange={event => update({ ...selection, [item.id]: { ...selection[item.id], comment: event.target.value } })} className={`mt-2 w-full min-w-0 max-w-full rounded border border-slate-300 bg-white p-3 text-[16px] leading-6 text-black ${focus}`} />
      </section>)}
      <section id="review-product-plan" className="rounded-md border border-slate-200 bg-white p-4 text-sm leading-6 sm:p-6">
        <h2 className="text-lg font-semibold">Проверяемый результат</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5"><li>TL;DR виден до раскрытия и честно объясняет срок, полную стоимость и объём.</li><li>Все 48 изменений и все 69 связей Cedar доступны; факт 29,1 ч сохранён, остаток 507,9 ч не изменён.</li><li>Каждый перенос имеет проверяемое объяснение допустимости; отсутствие доказательств не заменяется догадкой.</li><li>Экономия сходится до цента; WIP 1 не получает заслугу за одинаковый итог с WIP 3.</li><li>Рост, отсутствие эффекта, изменённый объём и старый расчёт получают свои честные пояснения. Применение и алгоритм сохраняются.</li><li>Реальная браузерная проверка desktop и 390px, тесты, qa:agent и сверка выбранных критериев с планом.</li></ul>
        <p className="mt-3 text-xs text-slate-600">Продуктовый план: {planPath}. Каждый opt-in согласует только соответствующее решение; неотмеченное в реализацию не попадает.</p>
      </section>
      <section className="min-w-0 rounded-md border border-slate-300 bg-white p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Готовый prompt для нового чата</h2>
        <div className="mt-4 flex flex-wrap gap-3"><button type="button" onClick={copy} disabled={!anyEnabled} className={`min-h-11 rounded bg-[#ffd200] px-4 text-sm font-semibold disabled:opacity-40 ${focus}`}>Скопировать prompt</button><button type="button" onClick={() => { update(normalizeSelection(null)); setStatus("Выбор и комментарии очищены."); }} className={`min-h-11 rounded border border-slate-300 px-4 text-sm ${focus}`}>Очистить</button></div>
        <label htmlFor="implementation-prompt" className="mt-5 block text-sm font-semibold">Prompt для реализации</label>
        <textarea ref={promptRef} id="implementation-prompt" readOnly value={prompt} rows={18} className={`mt-2 w-full min-w-0 max-w-full rounded border border-slate-300 bg-white p-3 font-mono text-[14px] leading-6 text-black ${focus}`} />
        <p role="status" className="mt-3 min-h-6 text-sm leading-6">{status || persisted.error || "Выбор и комментарии сохраняются локально. Рабочая карточка пока не изменена."}</p>
      </section>
    </div>
  </main>;
}

"use client";

import { useMemo, useState } from "react";
import type { PlanningOptimizationReceipt } from "@/lib/planning-optimization/types";
import { readPeriodExplanationTaskChanges } from "@/lib/period-planning/candidateExplanations";
import { explainPeriodCostChanges } from "@/lib/period-planning/concreteExplanation";
import type { ProjectSnapshot } from "@/lib/types";
import { createCandidateNarrativeReader, type CandidateNarrativeReader } from "@/lib/period-planning/candidateNarrative";
import { formatNarrativeProfile } from "@/lib/period-planning/taskChangeNarrative";

const money = (value: number | null | undefined) => value == null ? "Неизвестно" : new Intl.NumberFormat("ru-RU", {
  style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2,
}).format(value);
const date = (value: string | null | undefined) => value ? value.split("-").reverse().join(".") : "Неизвестно";
const days = (value: number | null | undefined) => value == null ? "Не измерено" : `${value > 0 ? "+" : ""}${value} дн.`;
const focus = "cursor-pointer rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const hours = (value: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value);
const profile = (value: Record<string, number>) => Object.entries(value).filter(([, value]) => value > 1e-8)
  .map(([day, value]) => `${date(day)}: ${value < 0.005 ? "<0,01" : hours(value)} ч`).join("; ") || "Нет плановых часов";

function TechnicalPeriodCandidateDetails({ receipt, candidateId, source, fullCostsReconciled = false }: {
  receipt: PlanningOptimizationReceipt; candidateId: string; source?: ProjectSnapshot; fullCostsReconciled?: boolean;
}) {
  const cache = receipt.periodExplanations;
  const explanation = cache?.explanations[candidateId === "baseline" ? Object.values(cache.candidates)[0] : cache.candidates[candidateId]];
  const [workOpen, setWorkOpen] = useState(false);
  const rows = useMemo(() => cache && explanation ? readPeriodExplanationTaskChanges(cache, explanation) : [], [cache, explanation]);
  const concrete = useMemo(() => candidateId === "baseline" ? null : explanation?.concreteEvidence ??
    (source && cache && explanation ? { capacity: null, costs: explainPeriodCostChanges(source, cache, explanation) } : null),
  [source, cache, explanation, candidateId]);
  if (candidateId === "baseline") {
    const baseline = receipt.comparisonBaselines?.publishedBaseline;
    const labels: Record<string, string> = {
      dependency_violation: "Нарушена зависимость между работами", manual_constraint_violation: "Нарушена заданная дата",
      resource_overload: "Превышено доступное время исполнителя", wip_exceeded: "Слишком много параллельных этапов",
      budget_exceeded: "Превышен бюджет периода", resource_unavailable: "Работа назначена на отсутствие или нерабочий день",
      frozen_task_changed: "Изменена зафиксированная работа", remaining_hours_changed: "Не совпадает остаток работы",
      unknown_service_cost: "Неизвестна стоимость сервиса", unknown_cost: "Неизвестна ставка исполнителя",
      missing_assignment: "Не назначен исполнитель", inactive_resource: "Исполнитель неактивен", missing_resource: "Исполнитель не найден",
      unsupported_task_window: "Не удалось определить даты работы", calendar_changes_mismatch: "Календарь не соответствует условиям",
      unsupported_availability: "Отсутствие задано некорректно", missing_predecessor: "Предыдущая работа не найдена",
      unsupported_dependency: "Связь между работами задана некорректно", unsupported_lag: "Задержка связи задана некорректно",
      unsupported_constraint: "Ограничение даты не поддерживается", movable_work_before_period: "Незавершённая работа находится до начала пересчёта",
      dependency_cycle: "Работы зависят друг от друга по кругу", unknown_capacity: "Неизвестно доступное время исполнителя",
      invalid_wip: "Лимит параллельных этапов задан некорректно", invalid_budget: "Бюджет задан некорректно",
    };
    return <div className="space-y-2 text-sm leading-6">
      <p>Исходный сохранённый план. {baseline?.validation.valid ? "Проходит проверку новых условий." : "Не проходит проверку новых условий."}</p>
      <p>Дедлайн {date(baseline?.financials.deadline)}. Полная стоимость {money(baseline?.financials.forecastAtCompletion?.totalCost)}.</p>
      <p>Исходный план служит основой сравнения; эта карточка не применяет изменения.</p>
      {baseline?.validation.violations.map((issue, index) => <p key={index}>{labels[issue.code] ?? `Не пройдена проверка: ${issue.code}`}.
        {issue.taskId ? ` Работа: ${rows.find(row => row.taskId === issue.taskId)?.name ?? issue.taskId}.` : ""}{issue.date ? ` Дата: ${date(issue.date)}.` : ""}
        {issue.budgetLabel ? ` Период: ${issue.budgetLabel}.` : ""}
        {issue.expected != null && issue.actual != null ? ` Требуется: ${issue.expected}; в плане: ${issue.actual}.` : ""}</p>)}
    </div>;
  }
  if (!cache || !explanation) return <p>Объяснение этого варианта ещё не подготовлено.</p>;
  const before = cache.states[explanation.publishedKey];
  const after = cache.states[explanation.candidateKey];
  const taskNames = new Map(rows.map(row => [row.taskId, row.name]));
  const inputName = (id: string) => explanation.changedInputs.find(input => input.id === id)?.label ?? "Изменённое условие";
  const totals = explanation.reconciliation;
  const stepWork = (beforeKey: string, afterKey: string) => {
    const left = cache.states[beforeKey], right = cache.states[afterKey];
    const beforeProfiles = left.profiles ?? cache.profileSets[left.profileSetKey ?? ""];
    const afterProfiles = right.profiles ?? cache.profileSets[right.profileSetKey ?? ""];
    if (!beforeProfiles || !afterProfiles) return <p>Даты работ для этого сравнения не сохранены.</p>;
    const changed = rows.filter(row => {
      const before = beforeProfiles[row.taskId] ?? {}, after = afterProfiles[row.taskId] ?? {};
      return Object.keys(before).length !== Object.keys(after).length || Object.entries(before).some(([day, value]) => after[day] !== value);
    });
    if (!changed.length) return <p>Даты и часы работ в этом сравнении не изменились.</p>;
    return <details><summary className={focus}>Работы в этом сравнении · {changed.length}</summary>
      <p>Изменения дат показаны для всего условия. Задержки отдельных работ пересекаются и не складываются в дни проекта.</p>
      {changed.map(row => <div key={row.taskId}><b>{row.name}</b>
        <p>Было: {profile(beforeProfiles[row.taskId] ?? {})}.</p><p>Стало: {profile(afterProfiles[row.taskId] ?? {})}.</p>
      </div>)}
    </details>;
  };
  const unresolvedSteps = explanation.chain.flatMap((step, index) => {
    if (explanation.jointEffects.some(joint => index > joint.firstStep && index <= joint.lastStep)) return [];
    const joint = explanation.jointEffects.find(joint => joint.firstStep === index);
    const delta = joint?.delta ?? step.delta;
    const containsUnexplainedPlacement = joint ? explanation.chain.slice(joint.firstStep, joint.lastStep + 1).some(item => item.kind !== "input")
      : step.kind === "optimization" || step.kind === "rebuild" && !concrete?.capacity;
    return delta?.calendarDays !== 0 && (containsUnexplainedPlacement || delta?.calendarDays == null)
      ? [{ index, days: delta?.calendarDays ?? null }] : [];
  });
  return <div className="min-w-0 space-y-3 break-words text-sm leading-6" data-testid="period-candidate-explanation">
    {explanation.status !== "ready" && <p role="alert">Проверка причин не завершена. Вариант нельзя применить.</p>}
    <section aria-label="Срок"><h4 className="font-semibold">Срок · {days(totals.total.calendarDays)}</h4>
      <p>{date(before.outcome.deadline)} → {date(after.outcome.deadline)}</p></section>
    <section className="border-t border-brand-gray pt-3" aria-label="Стоимость"><h4 className="font-semibold">Стоимость · {money(totals.total.fullCost)}</h4>
      <p>Полная стоимость: {money(before.outcome.forecastAtCompletion)} → {money(after.outcome.forecastAtCompletion)}.</p>
      {concrete?.costs.rows.map(row => <div className="mt-2 border-l-2 border-brand-yellow pl-2" key={row.taskId}>
        <p className="font-medium">{row.name} · {row.resourceName ?? "Назначенные исполнители"}: {money(row.delta)}</p>
        <p>Незавершённый остаток: {row.remainingHours} ч. Было {date(row.beforeDates[0])} → стало {row.afterDates.map(date).join(", ")}.</p>
        {row.oldRate !== null && row.newRate !== null && Math.round(row.remainingHours * (row.newRate - row.oldRate) * 100) / 100 === row.delta ? <p>{row.remainingHours} ч × ({money(row.newRate)}/ч − {money(row.oldRate)}/ч) = {money(row.delta)}.</p>
          : <p>Прогноз стоимости остатка: {money(row.oldCost)} → {money(row.newCost)}.</p>}
        {row.historicalRate && <p>В прежнем плане остаток стоял в прошлом и оценивался по ставке той даты. Теперь он запланирован на будущие даты и оценён по действующей тогда ставке. Объём остатка не увеличен; выполненная работа и её стоимость не переносятся.</p>}
      </div>)}
      {(!concrete || !concrete.costs.reconciled) && <p>Не расшифровано по статьям: {money(totals.total.fullCost == null ? null
        : Math.round((totals.total.fullCost - (concrete?.costs.rows.reduce((sum, row) => sum + row.delta, 0) ?? 0)) * 100) / 100)}.
        {fullCostsReconciled ? "Это остаток прежней расшифровки только по работам; полная сверка задач, услуг и административных расходов приведена выше." : "Разница по перечисленным работам не объясняет всю стоимость. Остальные статьи требуют отдельной проверки."}</p>}
      <p>Записанный факт {money(after.outcome.actualCost)} + прогноз остатка {money(after.outcome.remainingForecastCost)}.</p>
      <p>Плановые расходы: {money(after.outcome.plannedCost)}.</p>
      {after.outcome.periods.length ? after.outcome.periods.map(period => {
        const budget = after.materialization.request.budgetRows.find(row => row.id === period.id);
        return <p key={period.id}>{budget?.label ?? "Период"}: полный прогноз {money(period.forecastAtCompletion)}, лимит {money(budget?.budget)}.</p>;
      }) : <p>Лимит периода не задан.</p>}
      <p>{explanation.accountingCorrection.corrections.length
        ? `Коррекция старого учёта: ${money(explanation.accountingCorrection.accountingCostDelta)}. Она отделена от изменения стоимости расписания.`
        : "Коррекция старого учёта не требуется."}</p>
      {explanation.accountingCorrection.corrections.length > 0 && <details><summary className={focus}>Какие работы затронула коррекция</summary>
        {explanation.accountingCorrection.corrections.map(row => <p key={row.taskId}>{taskNames.get(row.taskId) ?? row.taskId}: ранее учтено {row.accountedHours} ч, согласованный объём {row.canonicalHours} ч, разница {row.deltaHours} ч.</p>)}
      </details>}
    </section>
    <section className="border-t border-brand-gray pt-3" aria-label="Причины"><h4 className="font-semibold">Почему изменился результат</h4>
      {!explanation.concreteEvidence && <p>В старом расчёте подробные доказательства причин не сохранены. Ниже показаны доступные контрольные сравнения; недоказанная часть отмечена отдельно.</p>}
      <ol className="mt-2 space-y-2">{explanation.chain.map((step, index) => {
        if (explanation.jointEffects.some(joint => index > joint.firstStep && index <= joint.lastStep)) return null;
        const joint = explanation.jointEffects.find(joint => joint.firstStep === index);
        const delta = joint?.delta ?? step.delta;
        if (step.kind === "rebuild" && !joint && concrete?.capacity) {
          const proof = concrete.capacity;
          return <li key={index}><b>{days(proof.days)} — доступное время: {proof.resourceName}.</b>
            <p>Осталось {proof.hours} ч по {proof.tasks.length} работам. С {date(proof.start)} по прежний финиш {date(proof.oldFinish)} доступно {proof.availableBefore} ч. Не помещается {proof.shortage} ч — нужно ещё {proof.workingDaysAfter} рабочих дней, до {date(proof.finish)}.</p>
            {proof.manualBefore > 0 && <p>Из них {proof.regularBefore} ч по обычному календарю и до {proof.manualBefore} ч на вручную разрешённых датах, доступных после предыдущих работ.</p>}
            <p>Это граница для сохранённой очереди и дат предыдущих работ. Построенный план достигает этой даты; лучшая из всех возможных очередей этим сравнением не доказывается.</p>
            <details><summary className={focus}>Какие работы занимают это время · {proof.tasks.length}</summary>
              {proof.tasks.map(task => <div key={task.id}><b>{task.name}: {hours(task.hours)} ч.</b>
                <p>Было: {profile(task.before)}.</p><p>В контрольном плане: {profile(task.after)}.</p></div>)}
            </details>
          </li>;
        }
        const input = step.inputIds.length === 1 ? explanation.changedInputs.find(item => item.id === step.inputIds[0]) : null;
        if (!joint && input?.kind === "budget" && delta?.calendarDays != null) {
          const left = cache.states[step.beforeKey], right = cache.states[step.afterKey];
          const budget = right.materialization.request.budgetRows.find(row => `budget:${row.id}` === input.id);
          if (budget) return <li key={index}><b>{days(delta.calendarDays)} — лимит {money(budget.budget)} на {date(budget.startDate)}–{date(budget.endDate)}.</b>
            <p>{input.before === null ? "Без лимита" : "С прежним лимитом"} проверенный план заканчивается {date(left.outcome.deadline)}, с новым — {date(right.outcome.deadline)}. Изменение стоимости: {money(delta.fullCost)}.</p>
            {stepWork(step.beforeKey, step.afterKey)}</li>;
        }
        const label = joint ? `Совместное влияние: ${joint.inputIds.map(inputName).join(", ")}`
          : step.kind === "rebuild" ? "Контрольное размещение: причина разницы не расшифрована" : step.kind === "optimization" ? "Изменение очереди и размещения"
            : step.inputIds.map(inputName).join(", ");
        return <li key={index}>{label}: {days(delta?.calendarDays)}; {money(delta?.fullCost)}.
          <p>{date(cache.states[joint?.beforeKey ?? step.beforeKey].outcome.deadline)} → {date(cache.states[joint?.afterKey ?? step.afterKey].outcome.deadline)}</p>
          {unresolvedSteps.some(item => item.index === index) && <p>Не расшифровано: {days(delta?.calendarDays)}. Разница расписаний измерена, но вклад конкретных ограничений не доказан.</p>}
          {stepWork(joint?.beforeKey ?? step.beforeKey, joint?.afterKey ?? step.afterKey)}
          {joint && <p className="text-xs leading-5">Отдельные промежуточные условия несовместимы: не хватает доступного времени до ограничения по сроку. Эффект проверен для совместного изменения.</p>}</li>;
      })}</ol>
      <p className="mt-2 font-medium">Итого: {days(totals.sum.calendarDays)}; {money(totals.sum.fullCost)}. Арифметика итогов: {totals.matches ? "совпадает" : "не подтверждена"}.</p>
      {unresolvedSteps.length > 0 && <p>Нерасшифрованная часть итога: {days(unresolvedSteps.every(item => item.days !== null)
        ? unresolvedSteps.reduce((sum, item) => sum + item.days!, 0) : null)}. Совпадение итоговой суммы не доказывает её причины.</p>}
      <details className="mt-3"><summary className={`${focus} font-medium`}>Сравнения с одним отменённым условием</summary>
        <p>Эти эффекты могут зависеть друг от друга и не суммируются.</p>
        {explanation.marginalEffects.map(effect => <div className="mt-3" key={effect.inputId}><b>{inputName(effect.inputId)}</b>
          <p>С условием: {date(cache.states[effect.withKey].outcome.deadline)}. {cache.states[effect.withoutKey].valid
            ? `Без него: ${date(cache.states[effect.withoutKey].outcome.deadline)}. Разница ${days(effect.delta?.calendarDays)}; ${money(effect.delta?.fullCost)}.`
            : "Без него допустимое сравнение не построено. Отдельная разница не приписывается этому условию; проверенный совместный эффект показан выше."}</p>
          {effect.absence && <><p>Потеря доступного времени: {effect.absence.lostCapacityHours} ч.</p>
            <p>{effect.absence.capacityByDate.map(row => `${date(row.date)}: ${row.beforeHours} → ${row.afterHours} ч`).join("; ")}</p>
            <p>Затронуты: {effect.absence.tasks.map(row => `${taskNames.get(row.taskId) ?? row.taskId} (${row.beforeHours} → ${row.afterHours} ч в даты отсутствия)`).join("; ") || "назначенных работ на эти дни нет"}.</p></>}
        </div>)}
      </details>
    </section>
    <details className="border-t border-brand-gray pt-3" onToggle={event => setWorkOpen(event.currentTarget.open)}>
      <summary className={`${focus} font-semibold`}>Изменения работ · {rows.filter(row => row.change !== "unchanged").length}</summary>
      <p>Состав сохранён: {rows.length} работ, {explanation.work.remainingHours} ч остатка. Новых задач: {explanation.addedTaskIds.length}, удалённых: {explanation.removedTaskIds.length}.</p>
      {workOpen && rows.map(row => <div className="mt-3" key={row.taskId}><b>{row.name}</b>
        <p>{row.change === "unchanged" ? "Распределение сохранено." : row.change === "resplit" ? "Изменено распределение часов внутри прежних дат." : "Изменены даты и распределение существующей работы."}
          {row.change !== "unchanged" && " Размещение получено из проверенной очереди при условиях этого варианта; измеренные влияния условий показаны выше."}</p>
        <p>Было: {profile(row.before)}.</p><p>Стало: {profile(row.after)}.</p>
        <p>Оценка {row.estimateHours} ч · факт {row.actualHours} ч · остаток {row.remainingHours} ч.</p></div>)}
      <p className="mt-2 text-xs leading-5">Сведения об авторе и времени создания работ не записаны в этом журнале.</p>
    </details>
    <details className="border-t border-brand-gray pt-3"><summary className={`${focus} font-semibold`}>Что проверено</summary>
      <p>Состав и объём работ, оценки и факты, назначения, все типы зависимостей и задержки, календари и отсутствия, мощность ресурсов, параллельные этапы, ручные даты, бюджеты, ставки и фиксация прошлого.</p>
      <p>Нарушений выбранного расписания: {after.validation.violations.length}. Контрольные сравнения: {explanation.status === "ready" ? "завершены" : "не завершены"}.</p>
      <p>Проверено {receipt.searchQuality?.checkedCandidateCount ?? 0} из {receipt.searchQuality?.plannedCandidateCount ?? 0} вариантов. Поиск {receipt.searchQuality?.complete ? "завершён в заданных пределах" : "не завершён"}. Глобальный оптимум не доказан; расстояние до него неизвестно.</p>
      <p>{receipt.selectedByMode && Object.values(receipt.selectedByMode).includes(candidateId) ? "Вариант выбран по одному из приоритетов среди проверенных." : "Этот допустимый вариант не является текущей рекомендацией поиска."}</p>
    </details>
  </div>;
}

export default function PeriodCandidateDetails({ receipt, candidateId, source, reader }: {
  receipt: PlanningOptimizationReceipt; candidateId: string; source?: ProjectSnapshot; reader?: CandidateNarrativeReader;
}) {
  const localReader = useMemo(() => reader ?? createCandidateNarrativeReader(receipt, source), [reader, receipt, source]);
  const narrative = useMemo(() => localReader.get(candidateId), [localReader, candidateId]);
  const changes = useMemo(() => narrative ? localReader.tasksFor(narrative) : [], [localReader, narrative]);
  const [technicalOpen, setTechnicalOpen] = useState(false);
  if (candidateId === "baseline") return <TechnicalPeriodCandidateDetails receipt={receipt} candidateId={candidateId} source={source} />;
  if (!narrative) return <p>Сохранённые доказательства этого варианта отсутствуют или повреждены. Причины и допустимость изменений подтвердить нельзя.</p>;
  return <div className="min-w-0 space-y-5 break-words text-sm leading-6" data-testid="period-candidate-explanation">
    {!narrative.ready && <p role="alert">Проверка причин не завершена. Вариант нельзя применить.</p>}
    {!narrative.explanation.concreteEvidence && <p className="text-amber-950">В старом расчёте подробные доказательства причин не сохранены. Ниже — сохранённые перемещения и доступная сверка статей; вклад отдельных ограничений в срок не приписывается.</p>}
    <section aria-label="Откуда взялась разница стоимости">
      <h4 className="font-semibold">Откуда взялась разница стоимости</h4>
      <p className="mt-2">Полная стоимость: {money(narrative.before.outcome.forecastAtCompletion)} → {money(narrative.after.outcome.forecastAtCompletion)}.</p>
      {narrative.constraints.paragraphs.map((paragraph, index) => <p key={`constraint-${index}`} className="mt-2">{paragraph}</p>)}
      {narrative.costs?.paragraphs.map((paragraph, index) => <p key={index} className="mt-2">{paragraph}</p>)}
      {narrative.costIssue && <p className="mt-2 text-amber-950">{narrative.costIssue}</p>}
    </section>
    {narrative.wipComparison && <section aria-label="Что дал WIP"><h4 className="font-semibold">Что дал WIP</h4>
      <p className="mt-2">{narrative.wipComparison}</p></section>}
    <section aria-label="Все изменения работ">
      <h4 className="font-semibold">Все изменения работ · {changes.length}</h4>
      <p className="mt-2">{narrative.volume}</p>
      <p className="mt-2">Ниже — все изменения относительно текущего сохранённого проекта. Допустимость размещения и вклад отдельного условия в общий срок — разные проверки: дни отдельных переносов не складываются в дни проекта.</p>
      {changes.every(row => row.verified) && changes.length > 0 && <p className="mt-2">Сохранённая проверка подтверждает ограничения календаря, загрузки и бюджета. Все показанные границы дат и связей соблюдены.</p>}
      <ol className="mt-4 space-y-5">
        {changes.map((row, index) => <li key={row.taskId} className="border-t border-brand-gray pt-4" data-testid="period-task-change">
          <h5 className="font-semibold">{index + 1}. {row.name}</h5>
          <p className="mt-1 text-xs text-brand-black/65">{row.resourceNames.join(", ") || "Исполнитель не сохранён"}</p>
          <p className="mt-2">{row.text}</p>
          <p className={`mt-2 ${row.issues.length ? "text-amber-950" : ""}`}>{row.permission}</p>
          <details className="mt-2 text-xs leading-5">
            <summary className={`${focus} py-1 font-medium`}>Проверить точные даты и часы</summary>
            <p className="mt-2">Было: {formatNarrativeProfile(row.before)}.</p>
            <p className="mt-2">Стало: {formatNarrativeProfile(row.after)}.</p>
            {row.calendarEvidence.map((paragraph, index) => <p key={index} className="mt-2">{paragraph}</p>)}
          </details>
        </li>)}
      </ol>
      {narrative.rows.some(row => row.change === "unchanged") && <details className="mt-4 text-xs leading-5">
        <summary className={`${focus} py-1 font-medium`}>Работы без изменений · {narrative.rows.filter(row => row.change === "unchanged").length}</summary>
        <p className="mt-2">{narrative.rows.filter(row => row.change === "unchanged").map(row => `«${row.name}»`).join(", ")}.</p>
      </details>}
    </section>
    <details className="border-t border-brand-gray pt-3" onToggle={event => setTechnicalOpen(event.currentTarget.open)}>
      <summary className={`${focus} py-1 font-semibold`}>Технические проверки и источники</summary>
      {technicalOpen && <div className="mt-3"><TechnicalPeriodCandidateDetails receipt={receipt} candidateId={candidateId} source={narrative.sourceAvailable ? source : undefined} fullCostsReconciled={Boolean(narrative.costs)} /></div>}
    </details>
  </div>;
}

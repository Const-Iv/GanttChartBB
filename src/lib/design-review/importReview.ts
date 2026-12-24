import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const route = "/gant/design-review/import-review";
export const storage = "ganttbb:20261224-092348-8bf3:import-review:v1";
const page = "src/app/page.tsx";
const planner = "src/lib/import/timeDoctorImportPlanner.ts";

export const topics = [
  {
    id: "issues", title: "Поиск конфликтов", option: "Все вопросы на текущем шаге",
    current: "При подтверждении появляется общая ошибка. В списке только завершённые задачи.",
    summary: "Проверять весь импорт после каждого выбора. Разделить блокировки, существенные изменения и готовые записи, показать правильный источник, группу, эпик, задачу, строки и действия на месте. Разрешать одинаковые вопросы группой, не сбрасывая остальные решения.",
    cost: "Панель занимает место над списком. Готовые записи свёрнуты.",
    source: page + " · finalizeTimeDoctorImport, confirmTimeDoctorResolve. Снимок владельца за 19–22.12.2026 и tests/e2e/pr-smoke.spec.ts · ambiguousCsvText.",
  },
  {
    id: "people", title: "Исполнители", option: "Часы и плановые назначения отдельно",
    current: "Для каждой строки задачу выбирают отдельно. Две ручные привязки разных сотрудников приводят к остановке.",
    summary: "Сохранить часы и начисления каждого. Дать выбрать одного или нескольких текущих исполнителей, показать нагрузку без удвоения плана, переназначить строку на существующую или новую задачу либо явно исключить. Проверить похожие задачи и место создания.",
    cost: "Если в плане остаются несколько человек, нужно также проверить их загрузку.",
    source: planner + " · findTimeDoctorManualTargetAssigneeConflict, applyTimeDoctorCurrentAssigneePolicy. tests/e2e/pr-smoke.spec.ts · 7.3.1 Актуализация слайдов.",
  },
  {
    id: "dates", title: "Статус и график", option: "Одно решение на задачу",
    current: "Действие выбирают по каждой карточке. Противоречие может обнаружиться только при сохранении.",
    summary: "Собрать действия по задаче. Показать автостарт, завершение, переоткрытие и прогресс. Сохранять план по умолчанию. Отдельно разрешать перестроение с предварительным расчётом дат, сегментов, загрузки и зависимых задач.",
    cost: "При изменении графика потребуется проверить всю затронутую цепочку.",
    source: planner + " · deriveTimeDoctorCompletedConflicts. src/lib/import/timeDoctorActualWindow.ts · applyTimeDoctorActualSegments. backend/src/db.js · implicitlyStartedTaskIds.",
  },
  {
    id: "cuts", title: "Уменьшения и удаления", option: "Явное подтверждение снятия часов",
    current: "Сводка показывает разницу. Исчезнувшая запись полного отчёта Time Tracker попадает в расчёт с нулём часов.",
    summary: "Показать каждое уменьшение и удаление по человеку, задаче, дню и сумме. Требовать подтверждения по строке или указанной группе, разрешить оставить старый факт. Не удалять по неполному отчёту или отсутствию строки в файле. Повторы не начислять.",
    cost: "Пока есть нерешённые уменьшения, применение недоступно.",
    source: "src/lib/import/timeTrackerReview.ts · previous, records. src/lib/import/timeTrackerReviewPlanner.test.ts · zero-hour removal.",
  },
  {
    id: "mix", title: "Пересечения и переносы", option: "Состав дня до и после",
    current: "При пересечении выбирают суммирование или замену. Сумма проекта может не измениться при переносе.",
    summary: "Раскрыть источники дня, включая ручной ввод, Time Doctor и административные часы. Показать стоимость и обе стороны переноса, защитить чужие и исключённые записи. Разрешать только согласованные действия для одной ячейки.",
    cost: "При замене нужно проверить снимаемый вклад. Защищённые часы заменить нельзя.",
    source: page + " · renderTimeDoctorDecisionCard. backend/tests/contracts/time-tracker-review-proof.test.mjs · mixed, moves own TT.",
  },
  {
    id: "rates", title: "Сотрудники и ставки", option: "Сопоставление с проверкой стоимости",
    current: "Можно выбрать сотрудника или создать нового. Новая ставка по умолчанию равна нулю.",
    summary: "Показать новые записи каталога, имена и совпадения. После объединения пересчитать конфликты. Проверить ставку на день работы. Разрешить ввод с периодом действия или осознанное подтверждение нуля. Показывать все затронутые начисления.",
    cost: "Нулевая ставка требует отдельного согласия. Изменение ставки может затронуть другие дни.",
    source: page + " · updateTimeDoctorNewResource, resourceRatesNext. " + planner + " · getEffectiveTimeDoctorRate.",
  },
  {
    id: "draft", title: "Возврат к черновику", option: "Автосохранение личного черновика",
    current: "«Назад» сохраняет ответы в открытом окне. «Отменить» сбрасывает принятые решения.",
    summary: "Восстанавливать черновик после закрытия браузера. Разделить по пользователю, проекту, источнику и отчёту. Не хранить ключи. Проверять права, данные и версию, сохранять актуальные ответы и повторно показывать только затронутые вопросы. Сообщать о сбое автосохранения.",
    cost: "При возврате нужна проверка актуальности. Общий проект остаётся без изменений.",
    source: page + " · cancelTimeDoctorImport, backTimeDoctorResolve, captureTimeTrackerSnapshot.",
  },
  {
    id: "result", title: "Итог и сверка", option: "Один результат от проверки до сохранения",
    current: "Последний шаг содержит сводку и подтверждение. История и суммы проверяются, полной сверки всех полей с показанным планом нет.",
    summary: "Сформировать единый точный результат для просмотра, утверждения, записи и проверки. Показать все изменения и исключения с секундами и центами. Проверить полноту источника и версию. При расхождении до фиксации отменить всю запись. После чтения сравнить каждую строку и поля проекта, отделить неизвестный исход от отказа, исключить повторную отправку, сохранить историю и безопасный откат.",
    cost: "Дополнительная проверка перед применением и чтение после него. При неизвестном исходе повтор недоступен.",
    source: page + " · applyTimeTrackerImport, commitProjectImportTransaction. backend/src/timeTrackerImportValidation.js, tests/e2e/time-tracker-restore.flow.ts.",
  },
] as const;

export type Topic = typeof topics[number]["id"];
export type Selection = Partial<Record<Topic, { enabled: boolean; comment: string }>>;

export function loadChoices(raw: string | null): Selection {
  if (!raw) return {};
  const saved = JSON.parse(raw);
  const choices: Selection = {};
  for (const { id } of topics) {
    const item = saved?.[id];
    if (typeof item?.enabled === "boolean" && typeof item.comment === "string") choices[id] = item;
  }
  return choices;
}

export function importPrompt(choices: Selection) {
  const decisions = topics.filter(({id}) => choices[id]?.enabled).map(item => ({
    title: item.title, optionTitle: item.option, summary: item.summary, source: item.source,
    ownerComment: choices[item.id]?.comment,
  }));
  if (!decisions.length) return "";
  return buildDesignReviewImplementationPrompt({
    decisions, reviewRoute: route,
    worktreeContext: "codex/20261224-092348-8bf3-timetracker · ~/.codex/worktrees/20261111-153751-1ff3/gantt-bb-timetracker",
    goal: "Применить выбранные части согласованного плана plans/2026-12-24-0924-import-review.md для Time Tracker API и общего мастера Time Doctor. Проверять решения до записи, сохранять подтверждённый результат без скрытых изменений.",
    additionalBoundary: "Не применяй импорт к рабочим данным. Проверь оба источника на изолированных данных, включая повтор, откат, точность до секунды и цента и неизменность остальных полей. Действия в учебных примерах не являются решениями владельца.",
  });
}

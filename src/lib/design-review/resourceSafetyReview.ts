import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type ResourceSafetyReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type ResourceSafetyReviewItem = {
  id: string;
  severity: "HIGH" | "MEDIUM";
  domain: "Import" | "Identity" | "Deletion" | "Merge" | "Payments" | "Layout";
  title: string;
  source: string;
  current: string;
  why: string;
  evidence: string;
  options: ResourceSafetyReviewOption[];
};

export type ResourceSafetyReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const RESOURCE_SAFETY_REVIEW_STORAGE_KEY = "gantt-bb:resource-safety-review:v3";

export const resourceSafetyReviewItems: ResourceSafetyReviewItem[] = [
  {
    id: "selected-import-materialization",
    severity: "HIGH",
    domain: "Import",
    title: "Выключенные строки не создают сотрудников",
    source: "src/lib/import/timeDoctorImportPlanner.ts:2129-2214,2389; src/app/page.tsx:7691-7735; runtime MBA RUS 04.08.2026",
    current:
      "Строка чужого проекта выключена, но временная карточка сотрудника уже попала в newResources и сохраняется вместе со ставкой, загрузкой и календарём.",
    why: "Preview-решение и фактическое изменение каталога должны иметь один scope: выключенное не материализуется.",
    evidence:
      "Локальный JSON и SQLite подтвердили шесть карточек без задач и выплат, созданных пачками Time Doctor; finalizer обходит все preview.newResources без фильтра include.",
    options: [
      {
        id: "effective-decisions-only",
        title: "Только применённые решения",
        summary:
          "Общий materialization plan создаёт или меняет сотрудника только если хотя бы одна итоговая decision включена и применима; preview, счётчики, история и finalize используют один результат.",
        tradeoff: "Нужно перевести несколько consumers на общий helper, зато устраняется весь класс рассинхронизации preview/apply.",
        recommended: true,
      },
    ],
  },
  {
    id: "order-independent-identity",
    severity: "HIGH",
    domain: "Identity",
    title: "ФИО сопоставляется без учёта порядка слов",
    source: "src/lib/nameMatch.ts:258-280; src/lib/import/paymentImportPlanner.ts:509-526; runtime score evidence 04.08.2026",
    current:
      "«Гудзовский Игорь» и «Igor Gudzovkiy» получают score 0.676 и расходятся в две карточки; платёжный импорт использует отдельное точное сравнение токенов.",
    why: "Один человек должен разрешаться одинаково в Time Doctor и платёжном импорте независимо от языка и порядка имени/фамилии.",
    evidence:
      "Та же пара после перестановки в «Gudzovkiy Igor» даёт score 0.943; значит текущий штраф порядка слов, а не различие людей, ломает match.",
    options: [
      {
        id: "shared-token-identity",
        title: "Общий order-independent resolver",
        summary:
          "Сравнивать нормализованные токены без генерации N! перестановок, учитывать транслитерацию, unique-confidence и сохранённые aliases; неоднозначность оставлять на ручной выбор.",
        tradeoff: "Потребуется общий alias contract и миграция, но повторные импорты перестанут заново угадывать человека.",
        recommended: true,
      },
    ],
  },
  {
    id: "empty-resource-preflight",
    severity: "HIGH",
    domain: "Deletion",
    title: "Явная проверка перед удалением пустой карточки",
    source: "src/app/page.tsx:12059-12089,22521-22547; runtime Catalog → Andrey Salkov → Удалить, 04.08.2026",
    current:
      "Модалка сообщает только «не был задействован» и не показывает, какие связи проверены и какие технические записи будут удалены.",
    why: "Project Manager должен видеть доказательство безопасного удаления, а не доверять общей фразе.",
    evidence:
      "Runtime: у Andrey Salkov модалка содержит только имя, одну фразу и кнопки; SQLite показывает 0 assignments/payments/task refs и по одной rate/load/calendar записи.",
    options: [
      {
        id: "verified-safe-delete",
        title: "Проверено: можно удалить",
        summary:
          "Показать зелёный статус, нулевые бизнес-связи, список автоматически очищаемых rate/load/calendar и разрешить hard delete только после повторной серверной проверки.",
        tradeoff: "Модалка станет немного выше, зато решение будет объяснимым и защищённым от устаревшего client state.",
        recommended: true,
      },
    ],
  },
  {
    id: "linked-resource-block-and-merge",
    severity: "HIGH",
    domain: "Merge",
    title: "Связанные данные блокируют удаление и ведут к объединению",
    source: "src/app/page.tsx:12075-12099,22521-22624; runtime Catalog → Igor Gudzovkiy → Удалить, 04.08.2026",
    current:
      "Модалка показывает задачи и 5:30 факта, но не говорит прямо «удаление запрещено», не показывает выплаты основной карточки и не предлагает объединить дубль.",
    why: "Исторические задачи, фактические часы и выплаты нельзя удалять; дубль должен ремонтироваться переносом связей на выбранную основную карточку.",
    evidence:
      "Runtime: Igor Gudzovkiy имеет 7 назначений и 5:30 факта; локальная русская карточка «Гудзовский Игорь» содержит 2 выплаты на 58. Владелец выбрал русскую карточку основной.",
    options: [
      {
        id: "block-delete-merge-russian-primary",
        title: "Запретить удаление и объединить в русскую карточку",
        summary:
          "Явно заблокировать hard delete, оставить деактивацию и предложить merge: основной «Гудзовский Игорь», перенос assignments/actual/provenance, сохранение выплат и alias «Igor Gudzovkiy».",
        tradeoff: "Merge требует отдельного dry-run конфликтов ставок/календарей и транзакционного backend guard, но сохраняет все бизнес-данные.",
        recommended: true,
      },
    ],
  },
  {
    id: "team-payment-interval-clarity",
    severity: "HIGH",
    domain: "Payments",
    title: "Выплаты за интервал не выглядят потерянными",
    source:
      "src/app/page.tsx:16848-16904,24743-24781,24846,25024; backend/src/resourceSafety.js:58-74; local /api/state project-1785930347065-bfro8 05.08.2026; plans/2026-08-05-1450-team-payment-interval-sticky-header.md",
    current:
      "Модалка удаления показывает 2 выплаты за всю историю, а таблица — $0.0 за сохранённый интервал 23.04.26-23.04.26. Обе июльские выплаты корректно исключены, но экран не помогает быстро понять причину.",
    why:
      "Руководитель должен отличать историю карточки от выбранного интервала без подозрения на потерю финансовых данных.",
    evidence:
      "Read-back: у «Гудзовский Игорь» выплаты $47 и $11, всего $58; даты относятся к июлю. Workspace view хранит start/end 23.04.2026, поэтому intervalPaid закономерно равен нулю.",
    options: [
      {
        id: "project-start-through-today",
        title: "С начала проекта по сегодня",
        summary:
          "Быстрое действие выставляет обе границы: старт проекта и сегодня. Рядом с интервальными колонками явно показывается активный диапазон; модалка поясняет, что её 2 выплаты относятся ко всей истории.",
        tradeoff:
          "Конец диапазона станет динамическим только после явного выбора preset; сохранённый ручной интервал остаётся неизменным, пока пользователь его не меняет.",
        recommended: true,
      },
      {
        id: "total-and-interval-columns",
        title: "Всего и за интервал рядом",
        summary:
          "Оставить текущий ручной диапазон, но добавить отдельное «Выплачено всего» рядом с «Выплачено интервал», чтобы одновременно видеть $58 и $0.",
        tradeoff:
          "Самое прямое сравнение, но таблица станет ещё шире и потребует дополнительной горизонтальной прокрутки.",
      },
    ],
  },
  {
    id: "team-table-sticky-header",
    severity: "MEDIUM",
    domain: "Layout",
    title: "Заголовки команды остаются видимыми при прокрутке",
    source:
      "src/app/page.tsx:24829-24849; runtime Catalog -> Команда, 1901x1226, 05.08.2026; plans/2026-08-05-1450-team-payment-interval-sticky-header.md",
    current:
      "Таблица прокручивается вместе со страницей, а обычный thead уходит вверх. На нижних строках невозможно уверенно отличить начислено, выплачено и разницу.",
    why:
      "Плотная таблица из 17 столбцов сохраняет смысл только пока заголовки остаются над соответствующими колонками.",
    evidence:
      "Реальный desktop runtime: после вертикального смещения заголовок «Цвет» и остальные column headers больше не видны; горизонтальный scroll уже принадлежит обёртке таблицы.",
    options: [
      {
        id: "sticky-table-head",
        title: "Sticky-шапка в текущем скролле",
        summary:
          "Закрепить thead в существующей обёртке с непрозрачным фоном, контролируемым z-index и нижней границей; порядок, ширина и плотность столбцов не меняются.",
        tradeoff:
          "Нужно точно согласовать top/z-index с project header и проверить горизонтальный scroll, зато не появляется вложенная вертикальная прокрутка.",
        recommended: true,
      },
      {
        id: "bounded-table-viewport",
        title: "Отдельное окно прокрутки таблицы",
        summary:
          "Ограничить высоту таблицы и прокручивать строки внутри неё, оставив шапку сверху контейнера.",
        tradeoff:
          "Шапка технически стабильнее, но появляется вложенный скролл и на больших экранах используется меньше доступной высоты.",
      },
    ],
  },
];

export const createDefaultResourceSafetyReviewSelection = (): ResourceSafetyReviewSelection => ({
  enabledItemIds: [],
  optionByItemId: Object.fromEntries(
    resourceSafetyReviewItems.map((item) => [
      item.id,
      item.options.find((option) => option.recommended)?.id ?? item.options[0]?.id ?? "",
    ]),
  ),
  commentByItemId: Object.fromEntries(resourceSafetyReviewItems.map((item) => [item.id, ""])),
});

export const normalizeResourceSafetyReviewSelection = (value: unknown): ResourceSafetyReviewSelection => {
  const defaults = createDefaultResourceSafetyReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<ResourceSafetyReviewSelection>;
  const validItemIds = new Set(resourceSafetyReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(candidate.enabledItemIds)
    ? [...new Set(candidate.enabledItemIds.filter((id): id is string => typeof id === "string" && validItemIds.has(id)))]
    : [];

  const optionByItemId = { ...defaults.optionByItemId };
  const commentByItemId = { ...defaults.commentByItemId };
  for (const item of resourceSafetyReviewItems) {
    const optionId = candidate.optionByItemId?.[item.id];
    if (typeof optionId === "string" && item.options.some((option) => option.id === optionId)) {
      optionByItemId[item.id] = optionId;
    }
    const comment = candidate.commentByItemId?.[item.id];
    if (typeof comment === "string") commentByItemId[item.id] = comment.slice(0, 2000);
  }

  return { enabledItemIds, optionByItemId, commentByItemId };
};

export const buildResourceSafetyReviewPrompt = (selection: ResourceSafetyReviewSelection): string => {
  const normalized = normalizeResourceSafetyReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = resourceSafetyReviewItems.filter((item) => enabled.has(item.id));

  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  const decisions = selectedItems.map((item) => {
    const option = item.options.find((candidate) => candidate.id === normalized.optionByItemId[item.id]);
    return {
      title: item.title,
      optionTitle: option?.title ?? "вариант не выбран",
      summary: option?.summary ?? "",
      ownerComment: normalized.commentByItemId[item.id],
      source: item.source,
    };
  });

  return buildDesignReviewImplementationPrompt({
    goal:
      "Сделать каталог команды объяснимым и безопасным: сохранять identity и связанные данные, однозначно показывать период выплат и удерживать контекст столбцов при прокрутке.",
    reviewRoute: "/gant/design-review/resource-safety/",
    decisions,
    additionalBoundary:
      "Не изменяй production-данные в implementation-чате: подготовь guarded dry-run/repair path, но остановись перед production apply для свежего read-back, backup и отдельного подтверждения владельца.",
  });
};

import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type DataConsistencyReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type DataConsistencyReviewItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  options: DataConsistencyReviewOption[];
};

export type DataConsistencyReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const DATA_CONSISTENCY_PLAN_PATH =
  "plans/2026-08-10-1613-ssot-dates-versions-progress.md";
export const DATA_CONSISTENCY_REVIEW_ROUTE =
  "/gant/design-review/data-consistency/";
export const DATA_CONSISTENCY_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:data-consistency:20260810:v1";

export const dataConsistencyReviewItems: DataConsistencyReviewItem[] = [
  {
    id: "calendar-timezone-visibility",
    title: "Как показывать единый календарь UTC+3",
    current:
      "Один reporting period отображается как 05.08–11.08 у владельца и 04.08–10.08 у коллеги. В интерфейсе не видно, какой timezone считается источником правды.",
    source:
      "Три owner screenshot 10.08.2026; API period reporting-week-2026-08-05; src/lib/api.ts date hydration; backend/src/lib/reportingCalendar.js; src/lib/schedule/projectTimeZone.ts.",
    scope:
      "Только видимое подтверждение уже согласованного UTC+3 contract. Выбор не меняет решение владельца: все business calendar dates остаются UTC+3.",
    options: [
      {
        id: "utc3-near-dates",
        title: "UTC+3 рядом с датами",
        summary:
          "Показывать компактный badge «UTC+3» в header рядом со стартом/дедлайном и в подписи периода Analytics. Tooltip раскрывает: «Все даты проекта рассчитаны по UTC+3». Значения остаются плотными и сразу проверяемыми.",
        tradeoff:
          "Самый прозрачный вариант; добавляет один небольшой повторяющийся badge в двух местах.",
        recommended: true,
      },
      {
        id: "utc3-provenance-strip",
        title: "UTC+3 в строке источника",
        summary:
          "Показывать timezone один раз в компактной строке provenance над KPI: «Источник: UTC+3 · ревизия · baseline · cutoff». Даты в строках таблицы остаются без отдельного badge.",
        tradeoff:
          "Меньше визуального шума, но связь конкретной даты с timezone заметна только после взгляда на общую строку источника.",
      },
    ],
  },
  {
    id: "version-conflict-recovery",
    title: "Что видеть при конфликте business revision",
    current:
      "Красный «Конфликт версии» может одновременно соседствовать с зелёным «Расчёт актуален» и числовыми KPI. Пользователь видит stale-цифры без безопасного шага для локальных изменений.",
    source:
      "Owner screenshots 10.08.2026; src/app/page.tsx workspaceSaveStatus conflict; projectCalculationState freshness; plans/2026-08-10-1613-ssot-dates-versions-progress.md AC-3/AC-4.",
    scope:
      "Только fail-closed presentation и recovery actions. Optimistic locking остаётся строгим; автоматическое слияние business changes не добавляется.",
    options: [
      {
        id: "inline-stale-gate",
        title: "Постоянный блок «Данные устарели»",
        summary:
          "Заменить KPI на «—» и показать в header постоянный красный блок: «Данные устарели». Без локальных business-изменений доступно «Загрузить актуальную версию»; при изменениях сначала доступно «Скачать локальную копию», затем reload.",
        tradeoff:
          "Состояние всегда видно и не прерывает работу модальным окном, но занимает одну компактную строку до разрешения конфликта.",
        recommended: true,
      },
      {
        id: "recovery-dialog",
        title: "Диалог восстановления поверх проекта",
        summary:
          "При первом обнаружении конфликта открыть модальный диалог с теми же безопасными действиями. KPI под ним заблокированы и помечены как stale; после закрытия остаётся красный status-chip для повторного открытия.",
        tradeoff:
          "Сильнее останавливает ошибочное решение, но прерывает текущий контекст и требует корректного focus trap/restore.",
      },
    ],
  },
  {
    id: "progress-metric-separation",
    title: "Как разделить выполнение и затраченные часы",
    current:
      "Header показывает 69,14% выполнения задач, а Analytics называет прогрессом 73,88% → 78,93% фактических часов относительно baseline-hours. Значения выглядят как одна метрика, хотя имеют разные формулы.",
    source:
      "Runtime MBA RUS 10.08.2026; src/lib/progress/projectProgress.ts; src/lib/reports/periodReports.ts; src/lib/analytics/keyMetrics.ts.",
    scope:
      "Только структура и названия уже согласованных метрик. Канонический earned progress использует immutable baseline; historical progress без событий остаётся «—».",
    options: [
      {
        id: "separate-columns",
        title: "Отдельные колонки выполнения и часов",
        summary:
          "В Analytics показать «План выполнения», «Факт выполнения» и отдельную колонку «Затрачено часов». Header называется «Выполнение проекта». Над таблицей видна строка источника: baseline, revision, cutoff, UTC+3.",
        tradeoff:
          "Самое однозначное чтение и простая сверка; таблица получает одну дополнительную колонку и требует аккуратной плотной сетки.",
        recommended: true,
      },
      {
        id: "grouped-metric-cell",
        title: "Одна группа с двумя строками",
        summary:
          "Сохранить ширину таблицы: внутри одной группы показать первую строку «Выполнение: план / факт», вторую — «Часы: план / затрачено». Header всё равно называется «Выполнение проекта», provenance остаётся над таблицей.",
        tradeoff:
          "Сохраняет ширину, но строки становятся выше и сканировать длинную таблицу сложнее, чем отдельные выровненные колонки.",
      },
    ],
  },
];

export const createDefaultDataConsistencyReviewSelection =
  (): DataConsistencyReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      dataConsistencyReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ??
          item.options[0]?.id ??
          "",
      ]),
    ),
    commentByItemId: Object.fromEntries(
      dataConsistencyReviewItems.map((item) => [item.id, ""]),
    ),
  });

export const normalizeDataConsistencyReviewSelection = (
  value: unknown,
): DataConsistencyReviewSelection => {
  const defaults = createDefaultDataConsistencyReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<DataConsistencyReviewSelection>;
  const validItemIds = new Set(dataConsistencyReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(candidate.enabledItemIds)
    ? [
        ...new Set(
          candidate.enabledItemIds.filter(
            (id): id is string =>
              typeof id === "string" && validItemIds.has(id),
          ),
        ),
      ]
    : [];
  const optionByItemId = { ...defaults.optionByItemId };
  const commentByItemId = { ...defaults.commentByItemId };

  for (const item of dataConsistencyReviewItems) {
    const optionId = candidate.optionByItemId?.[item.id];
    if (
      typeof optionId === "string" &&
      item.options.some((option) => option.id === optionId)
    ) {
      optionByItemId[item.id] = optionId;
    }

    const comment = candidate.commentByItemId?.[item.id];
    if (typeof comment === "string") {
      commentByItemId[item.id] = comment.slice(0, 2000);
    }
  }

  return { enabledItemIds, optionByItemId, commentByItemId };
};

export const buildDataConsistencyReviewPrompt = (
  selection: DataConsistencyReviewSelection,
): string => {
  const normalized = normalizeDataConsistencyReviewSelection(selection);
  const enabledItemIds = new Set(normalized.enabledItemIds);
  const selectedItems = dataConsistencyReviewItems.filter((item) =>
    enabledItemIds.has(item.id),
  );

  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      `Реализовать согласованный продуктовый план \`${DATA_CONSISTENCY_PLAN_PATH}\`: все business dates работают по UTC+3, stale business revision не выдаёт KPI как актуальные, а earned progress отделён от затраченных часов.`,
    reviewRoute: DATA_CONSISTENCY_REVIEW_ROUTE,
    decisions: selectedItems.map((item) => {
      const option =
        item.options.find(
          (candidate) => candidate.id === normalized.optionByItemId[item.id],
        ) ?? item.options[0];
      return {
        title: item.title,
        optionTitle: option.title,
        summary: option.summary,
        source: item.source,
        ownerComment: normalized.commentByItemId[item.id],
      };
    }),
    additionalBoundary:
      "UTC+3 — фиксированный business contract, а не новая настройка. Не ослабляй optimistic locking, не выполняй production migration/deploy и не выдумывай historical progress без append-only событий. Сначала сделай backup-first dry-run на изолированной SQLite-копии. Сохрани посторонние изменения активного saved-state performance scope и остановись при material conflict общего workspace contract.",
  });
};

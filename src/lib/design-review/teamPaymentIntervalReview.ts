import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type TeamPaymentIntervalReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type TeamPaymentIntervalReviewItem = {
  id: string;
  title: string;
  current: string;
  why: string;
  scope: string;
  source: string;
  evidence: string;
  options: TeamPaymentIntervalReviewOption[];
};

export type TeamPaymentIntervalReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const TEAM_PAYMENT_INTERVAL_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:team-payment-interval-sticky-header:v1";

export const TEAM_PAYMENT_INTERVAL_REVIEW_ROUTE =
  "/gant/design-review/team-payment-interval-sticky-header/";

export const TEAM_PAYMENT_INTERVAL_PLAN_PATH =
  "plans/2026-08-05-1450-team-payment-interval-sticky-header.md";

export const teamPaymentIntervalReviewItems: TeamPaymentIntervalReviewItem[] = [
  {
    id: "project-start-through-today",
    title: "Кнопка выставляет полный период",
    current:
      "Кнопка «С начала проекта» меняет только начальную дату. Конец остаётся прежним, поэтому после нажатия диапазон может не включить актуальные выплаты.",
    why:
      "Быстрое действие должно давать предсказуемый готовый диапазон, а не оставлять вторую границу скрытой зависимостью от прошлого фильтра.",
    scope:
      "Только preset «С начала проекта» и отображаемые границы интервала в Каталог → Команда; ручной выбор дат и другие отчётные периоды не меняются.",
    source:
      "src/app/page.tsx:24743-24782; src/lib/schedule/projectTimeZone.ts; runtime MBA RUS 05.08.2026",
    evidence:
      "В текущем UI сохранён диапазон 23.04.26–23.04.26, а обработчик кнопки вызывает только setTeamIntervalStart. Каноничная проектная отчётная зона — UTC+3.",
    options: [
      {
        id: "inclusive-project-start-to-today",
        title: "Старт проекта → сегодня включительно",
        summary:
          "Одно нажатие выставляет начало 23.04.2026 и конец текущим календарным днём в проектной зоне UTC+3. Обе даты входят в расчёт до конца дня и сразу видны в полях.",
        tradeoff:
          "Сохранённый ручной конец заменяется только после явного нажатия preset; без нажатия пользовательский диапазон не меняется.",
        recommended: true,
      },
    ],
  },
  {
    id: "deletion-payment-total",
    title: "В модалке видна сумма выплат",
    current:
      "В блоке связанных данных показано число «2» с подписью «Выплаты». Денежный объём обязательств приходится искать в истории выплат.",
    why:
      "Перед объединением или деактивацией важна сохраняемая денежная сумма, а не только количество платёжных записей.",
    scope:
      "Только метрика выплат в модалке удаления/объединения сотрудника; история выплат, расчёт интервала и сами платёжные записи не меняются.",
    source:
      "backend/src/resourceSafety.js:58-74; src/app/page.tsx:22521-22624; local /api/state project-1785930347065-bfro8 05.08.2026",
    evidence:
      "У карточки «Гудзовский Игорь» две выплаты: $47 + $11 = $58. Модалка сейчас показывает только количество 2.",
    options: [
      {
        id: "payment-total-only",
        title: "Сумма выплат",
        summary:
          "Заменить значение 2 на канонично отформатированную сумму $58 и подписать метрику «Сумма выплат». Сумма считается по всем связанным выплатам карточки, независимо от фильтра таблицы.",
        tradeoff:
          "Количество операций уходит из первого экрана, зато ключевой финансовый риск читается сразу; подробности остаются в истории выплат.",
        recommended: true,
      },
      {
        id: "payment-total-with-count",
        title: "Сумма и количество",
        summary:
          "Показать $58 как основное значение и добавить вторичную подпись «2 операции», не смешивая сумму за всю историю с интервальным значением таблицы.",
        tradeoff:
          "Сохраняет обе величины, но делает компактную метрику выше и визуально плотнее.",
      },
    ],
  },
  {
    id: "team-table-sticky-header",
    title: "Заголовки остаются видимыми при прокрутке",
    current:
      "Обычный thead уходит выше viewport вместе со страницей. На нижних строках нельзя уверенно отличить начислено, выплачено и разницу.",
    why:
      "Плотная таблица из 17 столбцов сохраняет смысл только пока заголовки остаются над соответствующими данными.",
    scope:
      "Только thead существующей таблицы Каталог → Команда; состав, порядок, ширина столбцов и строки не меняются.",
    source:
      "src/app/page.tsx:24829-24849; runtime Catalog → Команда, desktop 05.08.2026",
    evidence:
      "На реальном экране MBA RUS после вертикальной прокрутки заголовок «Цвет» и остальные названия столбцов больше не видны; горизонтальный scroll уже принадлежит обёртке таблицы.",
    options: [
      {
        id: "sticky-in-page-scroll",
        title: "Sticky-шапка в текущей прокрутке",
        summary:
          "Закрепить thead в текущем page/table scroll с непрозрачным фоном, нижней границей и z-index ниже project header. Порядок и ширина столбцов не меняются.",
        tradeoff:
          "Нужно точно проверить top-offset и слои, зато сохраняется одна привычная вертикальная прокрутка.",
        recommended: true,
      },
      {
        id: "bounded-table-scroll",
        title: "Отдельная прокрутка строк",
        summary:
          "Ограничить высоту таблицы и прокручивать строки внутри неё, оставив шапку в верхней части контейнера.",
        tradeoff:
          "Шапка стабильнее технически, но появляется вложенный скролл и на больших экранах используется меньше высоты.",
      },
    ],
  },
];

export const createDefaultTeamPaymentIntervalReviewSelection =
  (): TeamPaymentIntervalReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      teamPaymentIntervalReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0]?.id ?? "",
      ]),
    ),
    commentByItemId: Object.fromEntries(
      teamPaymentIntervalReviewItems.map((item) => [item.id, ""]),
    ),
  });

export const normalizeTeamPaymentIntervalReviewSelection = (
  value: unknown,
): TeamPaymentIntervalReviewSelection => {
  const defaults = createDefaultTeamPaymentIntervalReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<TeamPaymentIntervalReviewSelection>;
  const validItemIds = new Set(teamPaymentIntervalReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(candidate.enabledItemIds)
    ? [
        ...new Set(
          candidate.enabledItemIds.filter(
            (id): id is string => typeof id === "string" && validItemIds.has(id),
          ),
        ),
      ]
    : [];
  const optionByItemId = { ...defaults.optionByItemId };
  const commentByItemId = { ...defaults.commentByItemId };

  for (const item of teamPaymentIntervalReviewItems) {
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

export const buildTeamPaymentIntervalReviewPrompt = (
  selection: TeamPaymentIntervalReviewSelection,
): string => {
  const normalized = normalizeTeamPaymentIntervalReviewSelection(selection);
  const enabledItemIds = new Set(normalized.enabledItemIds);
  const selectedItems = teamPaymentIntervalReviewItems.filter((item) =>
    enabledItemIds.has(item.id),
  );

  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      `Реализовать согласованный продуктовый план \`${TEAM_PAYMENT_INTERVAL_PLAN_PATH}\`: понятный включительный период выплат, денежную сумму в модалке удаления и читаемую длинную таблицу команды.`,
    reviewRoute: TEAM_PAYMENT_INTERVAL_REVIEW_ROUTE,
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
      "Не изменяй существующие выплаты, сотрудников, назначения, ставки, факты или SQLite state. Для границы «сегодня» используй каноничную проектную отчётную дату UTC+3, а не process-local или raw UTC дату.",
  });
};

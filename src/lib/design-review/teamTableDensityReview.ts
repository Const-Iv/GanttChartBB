import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type TeamTableDensityReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type TeamTableDensityReviewItem = {
  id: string;
  title: string;
  current: string;
  why: string;
  scope: string;
  source: string;
  evidence: string;
  options: TeamTableDensityReviewOption[];
};

export type TeamTableDensityReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const TEAM_TABLE_DENSITY_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:team-table-density:v1";

export const TEAM_TABLE_DENSITY_REVIEW_ROUTE =
  "/gant/design-review/team-table-density/";

export const TEAM_TABLE_DENSITY_PLAN_PATH =
  "plans/2026-08-05-1606-team-table-density.md";

export const teamTableDensityReviewItems: TeamTableDensityReviewItem[] = [
  {
    id: "team-row-density-strategy",
    title: "Как уплотнить строку команды",
    current:
      "Каждая строка постоянно показывает 17 ячеек и 21 control, включая три полных редактора «текущее / новое / дата / обновить». Даже при обычном просмотре строка занимает 140px, а таблица — 2017px по ширине.",
    why:
      "Большую часть времени руководитель читает загрузку и деньги, а не меняет их. Обзорные значения должны быть первичными, а редакторы — появляться по явному действию без потери контекста.",
    scope:
      "Только представление и взаимодействие строк `Каталог → Команда`: группировка существующих значений, плотность строки и доступ к текущим редакторам/действиям. Формулы, backend, API, данные и sticky-поведение не меняются.",
    source:
      "src/app/page.tsx:24860-25624; runtime MBA RUS 05.08.2026; plans/2026-08-05-1606-team-table-density.md",
    evidence:
      "Browser geometry: строка 140px, header 37px, 17 cells, 21 controls, scrollWidth 2017px. Колонки загрузки, ставки и выплаты занимают суммарно около 763px.",
    options: [
      {
        id: "summary-row-with-disclosure",
        title: "Сводная строка + раскрываемое редактирование",
        summary:
          "Сделать обзорную строку высотой 44–52px: сотрудник и роль; загрузка и ставка; блок «Проект»; блок «Интервал»; выплачено и баланс. Кнопка «Изменить» раскрывает под выбранной строкой существующие редакторы загрузки, ставки и выплаты, а меню «Ещё» — календарь, истории, удаление и активность.",
        tradeoff:
          "Лучший баланс плотности и информативности; для правки добавляется одно явное раскрытие. Массовый ввод чуть медленнее, зато обычный обзор примерно втрое компактнее.",
        recommended: true,
      },
      {
        id: "compact-inline-popovers",
        title: "Компактные значения + редакторы по клику",
        summary:
          "Сохранить почти все текущие колонки, но показывать в строке только значения. Клик по загрузке, ставке или выплате открывает небольшой привязанный редактор с датой и подтверждением; вторичные действия собираются в одно меню.",
        tradeoff:
          "Минимально меняет привычную структуру и даёт строку около 48–56px, но таблица остаётся широкой, а большое число кликабельных чисел требует особенно ясных focus/hover-состояний.",
      },
      {
        id: "view-edit-mode",
        title: "Режимы «Обзор / Редактирование»",
        summary:
          "Добавить общий переключатель над таблицей. В «Обзоре» строки максимально компактны и read-only; в «Редактировании» возвращаются поля ввода и действия для всех сотрудников.",
        tradeoff:
          "Даёт максимальную плотность обзора и быстрый массовый ввод в отдельном режиме, но создаёт глобальное состояние: пользователь должен помнить текущий режим, а высота таблицы заметно меняется при переключении.",
      },
    ],
  },
];

export const createDefaultTeamTableDensityReviewSelection =
  (): TeamTableDensityReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      teamTableDensityReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0]?.id ?? "",
      ]),
    ),
    commentByItemId: Object.fromEntries(
      teamTableDensityReviewItems.map((item) => [item.id, ""]),
    ),
  });

export const normalizeTeamTableDensityReviewSelection = (
  value: unknown,
): TeamTableDensityReviewSelection => {
  const defaults = createDefaultTeamTableDensityReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<TeamTableDensityReviewSelection>;
  const validItemIds = new Set(teamTableDensityReviewItems.map((item) => item.id));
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

  for (const item of teamTableDensityReviewItems) {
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

export const buildTeamTableDensityReviewPrompt = (
  selection: TeamTableDensityReviewSelection,
): string => {
  const normalized = normalizeTeamTableDensityReviewSelection(selection);
  const enabledItemIds = new Set(normalized.enabledItemIds);
  const selectedItems = teamTableDensityReviewItems.filter((item) =>
    enabledItemIds.has(item.id),
  );

  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      `Реализовать согласованный продуктовый план \`${TEAM_TABLE_DENSITY_PLAN_PATH}\`: уменьшить занимаемое таблицей место и повысить информативность обзорной строки без изменения данных и расчётов.`,
    reviewRoute: TEAM_TABLE_DENSITY_REVIEW_ROUTE,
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
      "Сохрани текущие sticky-шапку, закреплённые имя/фамилию, формулы, форматирование денег/часов и все существующие действия. Не меняй сотрудников, выплаты, ставки, загрузки, факты или SQLite state.",
  });
};

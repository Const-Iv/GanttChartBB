import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type AdminWorkloadReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type AdminWorkloadReviewItem = {
  id: string;
  title: string;
  current: string;
  why: string;
  scope: string;
  source: string;
  evidence: string;
  options: AdminWorkloadReviewOption[];
};

export type AdminWorkloadReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const ADMIN_WORKLOAD_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:admin-workload:20260818:v2";

export const ADMIN_WORKLOAD_REVIEW_ROUTE =
  "/gant/design-review/admin-workload/";

export const adminWorkloadReviewItems: AdminWorkloadReviewItem[] = [
  {
    id: "admin-workload-entry",
    title: "Как настраивать админку отдельно от производственных задач",
    current:
      "Админка живёт как обычные задачи: для Daily и Weekly создаются строки с датами, назначением и прогрессом. На длинном проекте их приходится добавлять, переносить и закрывать.",
    why:
      "В каталоге нужна самостоятельная вкладка «Админка», где для каждого сотрудника можно выбрать удобную точность планирования без создания строк на Ганте.",
    scope:
      "Новая вкладка «Админка» в существующем каталоге проекта: сотрудник, дата начала действия и один из режимов «% от нагрузки / часы в неделю / подробно по категориям». Прошлые недели не пересчитываются.",
    source:
      "Owner decision 18.08.2026; src/lib/types.ts:207-240; src/lib/import/timeDoctorImportPlanner.ts:477-487,2334-2354; src/lib/resources/resourceCalendar.ts:28-83",
    evidence:
      "Task не имеет отдельного overhead-kind; Time Doctor уже распознаёт Daily/дейли как «Админку», но новый день уходит в recurring task instance. Недельная доступность сотрудника уже имеет effective-date семантику.",
    options: [
      {
        id: "catalog-admin-tab",
        title: "Отдельная вкладка «Админка» в каталоге",
        summary:
          "Добавить в «Каталог» вкладку «Админка». Для каждого сотрудника доступны три режима: процент от эффективной недельной нагрузки, фиксированные часы в неделю или подробная разбивка на Daily, Weekly и прочую админку. Каждая настройка имеет «Действует с»: на новом проекте — с его начала, при добавлении в середине проекта — с выбранной даты до конца проекта.",
        tradeoff:
          "Отдельная вкладка добавляет один пункт в каталог, зато не раздувает таблицу команды и даёт место для точной разбивки. Внутри это административные нормы и категории, а не задачи Ганта.",
        recommended: true,
      },
    ],
  },
  {
    id: "admin-workload-reporting",
    title: "Где смотреть общую аналитику и детализацию по сотрудникам",
    current:
      "Часы и стоимость админки видны только через обычные задачи и назначения. Они смешиваются с производственным scope, поэтому отдельный остаток мощности и административное отклонение за неделю не читаются напрямую.",
    why:
      "PM должен сначала увидеть общую административную нагрузку проекта, бюджет и отклонение, а затем по необходимости раскрыть сотрудников и категории.",
    scope:
      "Новый блок «Админка» в существующей «Аналитике»: общая сводка проекта, раскрытие по сотрудникам и категориям, план-факт часов и стоимости. Прогресс курсов, task count, critical path и зависимости не получают административные строки.",
    source:
      "Owner decision 18.08.2026; src/lib/progress/projectProgress.ts:27-70; src/lib/reports/periodReports.ts:301-370; src/lib/metrics/registry.json:20-97",
    evidence:
      "Текущий progress rollup включает все leaf-задачи с плановыми часами, а period budget строится из task assignments. Значит, новый административный контур должен входить в часы/стоимость, но явно исключаться из production-progress denominator.",
    options: [
      {
        id: "analytics-admin-overview",
        title: "Общая аналитика с раскрытием по сотрудникам",
        summary:
          "В «Аналитике» добавить блок «Админка» за выбранный период. Сверху — план, факт, отклонение часов и бюджета по проекту. Ниже — свёрнутые строки сотрудников; раскрытие показывает Daily, Weekly и прочую админку. Общий бюджет и доступная мощность учитывают админку, прогресс курсов остаётся отдельным.",
        tradeoff:
          "Общий уровень остаётся компактным, а детализация не перегружает экран. Для разбора причины отклонения требуется раскрыть нужного сотрудника, что соответствует редкому аналитическому сценарию.",
        recommended: true,
      },
    ],
  },
];

export const createDefaultAdminWorkloadReviewSelection =
  (): AdminWorkloadReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      adminWorkloadReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0]?.id ?? "",
      ]),
    ),
    commentByItemId: Object.fromEntries(
      adminWorkloadReviewItems.map((item) => [item.id, ""]),
    ),
  });

export const normalizeAdminWorkloadReviewSelection = (
  value: unknown,
): AdminWorkloadReviewSelection => {
  const defaults = createDefaultAdminWorkloadReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<AdminWorkloadReviewSelection>;
  const validItemIds = new Set(adminWorkloadReviewItems.map((item) => item.id));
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

  for (const item of adminWorkloadReviewItems) {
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

export const buildAdminWorkloadReviewPrompt = (
  selection: AdminWorkloadReviewSelection,
): string => {
  const normalized = normalizeAdminWorkloadReviewSelection(selection);
  const enabledItemIds = new Set(normalized.enabledItemIds);
  const selectedItems = adminWorkloadReviewItems.filter((item) =>
    enabledItemIds.has(item.id),
  );

  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Отделить административную нагрузку от производства курсов: настраивать её по сотрудникам во вкладке «Каталог → Админка», учитывать в будущей мощности, бюджете, планировании и аналитике, но не создавать задачи Ганта и не включать в прогресс, task count и critical path курсов.",
    reviewRoute: ADMIN_WORKLOAD_REVIEW_ROUTE,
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
      "Утверждённая продуктовая граница: настройка относится только к текущему проекту и хранится как версионная норма «Действует с». На новом проекте первая норма начинается с даты старта проекта; при добавлении или изменении на идущем проекте она применяется только с выбранной даты до конца проекта и не пересчитывает прошлые планы/факт. Доступны режимы «% от effective weekly project capacity», «часы в неделю» и «подробно: Daily / Weekly / прочая админка»; все режимы нормализуются в часы. Эти часы уменьшают доступность для курсов и входят в бюджет, планирование и аналитику, но не создают Task/Assignment на Ганте. Time Doctor Daily/Weekly пишет факт в административный контур без recurring tasks. Не менять эти решения без нового product approval.",
    worktreeContext:
      "/Users/constantine.ivshin/.codex/worktrees/20260818-093225-37c2/gantt-bb-admin",
  });
};

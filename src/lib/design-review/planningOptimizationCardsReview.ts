import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type PlanningOptimizationCardsReviewOption = {
  id: string;
  title: string;
  summary: string;
  benefit: string;
  tradeoff: string;
  recommended?: boolean;
};

export type PlanningOptimizationCardsReviewItem = {
  id: string;
  title: string;
  current: string;
  source: string;
  scope: string;
  ownerApproved?: boolean;
  ownerApprovalNote?: string;
  options: PlanningOptimizationCardsReviewOption[];
};

export type PlanningOptimizationCardsReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const PLANNING_OPTIMIZATION_CARDS_REVIEW_ROUTE =
  "/gant/design-review/planning-optimization-cards/";

export const PLANNING_OPTIMIZATION_CARDS_REVIEW_STORAGE_KEY =
  "ganttbb:design-review:planning-optimization-cards:20260826:v3";

export const planningOptimizationCardsReviewItems: PlanningOptimizationCardsReviewItem[] = [
  {
    id: "card-structure",
    title: "Как читать один вариант",
    current:
      "Большая карточка смешивает срок остатка, стоимость остатка, технические риски и внутренний вклад расчёта. Главный пользовательский вывод приходится собирать по нескольким строкам.",
    source:
      "Runtime Учебный проект, run planning-demo-cards; PlanningOptimizationWorkspace.tsx:355-376; owner annotation 2026-08-25.",
    scope:
      "Порядок, размер и видимые поля карточки. Формулы, optimizer run, применение и данные проекта не меняются на этапе review.",
    options: [
      {
        id: "decision-first-compact",
        title: "Короткий вывод → три главные метрики → статус",
        summary:
          "Сверху одна человеческая фраза: что пересчитано и что осталось неизменным. Ниже — финиш с дельтой, полная плановая стоимость проекта с дельтой и статус готовности расчёта. Остаток, WIP и технические метрики раскрываются по кнопке «Подробности».",
        benefit:
          "За один просмотр понятно, что произойдёт с проектом и можно ли использовать результат.",
        tradeoff:
          "Для проверки технических деталей нужен один дополнительный клик.",
        recommended: true,
      },
      {
        id: "compact-metric-grid",
        title: "Сетка из шести коротких граф",
        summary:
          "Карточка сразу показывает финиш, дельту срока, стоимость проекта, дельту стоимости, объём пересчёта и статус готовности. Человеческий вывод остаётся одной короткой строкой под заголовком.",
        benefit:
          "Все числа видны без раскрытия и выровнены одинаково во всех вариантах.",
        tradeoff:
          "Карточка плотнее и требует внимательнее читать подписи граф.",
      },
    ],
  },
  {
    id: "budget-hierarchy",
    title: "Какие стоимости показывать на карточке",
    current:
      "Карточка показывает `$3 199` стоимости пересчитанного остатка под общим названием «Бюджет». Текущий план при незавершённом comparison показывает fallback `$0`.",
    source:
      "Isolated runtime refresh 2026-08-26, revision 10: current project planned cost $20,670.72; candidate dry-run $20,538.76; delta -$131.96; candidate tail $3,198.60; period limit $850. Working SQLite was not changed.",
    scope:
      "Во всех вариантах полная плановая стоимость проекта и дельта обязательны. Выбирается только место вторичных денежных показателей.",
    options: [
      {
        id: "project-total-primary",
        title: "Стоимость проекта и дельта — на виду; остаток и лимит — в деталях",
        summary:
          "Главная строка: «Плановая стоимость проекта $20 538,76 · −$131,96 к текущему». В деталях: «Пересчитанный остаток $3 198,60» и «Лимит периода $850». Неизвестное значение показывается как «Нет данных сравнения», а не `$0`.",
        benefit:
          "Решение принимается по влиянию на весь проект, а разные денежные scope не смешиваются.",
        tradeoff:
          "Стоимость остатка и лимит периода не видны до раскрытия подробностей.",
        recommended: true,
      },
      {
        id: "all-costs-visible",
        title: "Стоимость проекта, остатка и лимит периода — все на виду",
        summary:
          "Карточка показывает полную стоимость проекта с дельтой, стоимость пересчитанного остатка и лимит выбранного периода отдельными подписанными строками.",
        benefit:
          "Все денежные значения доступны без дополнительных действий.",
        tradeoff:
          "Карточка становится выше и сложнее для быстрого сравнения нескольких вариантов.",
      },
    ],
  },
  {
    id: "visible-card-count",
    title: "Сколько вариантов показывать сразу",
    current:
      "На первом экране показаны текущий план и восемь кандидатов. WIP 13, 14 и 15 имеют одинаковые пользовательские метрики, но занимают три отдельные карточки.",
    source:
      "Isolated fresh checkpoint 2026-08-26: runCounters.uniqueCandidates=8; first screen=3 cards; WIP 13/14/15: 31 days, $20,538.76 full-project cost, $3,198.60 remaining-scope cost, 25.09.2026, -14 days.",
    scope:
      "Число карточек первого экрана, правило дедупликации и явное раскрытие полного списка. Все проверенные варианты сохраняются.",
    ownerApproved: true,
    ownerApprovalNote:
      "Согласовано владельцем 26.08.2026: максимум 4 роли — текущий, рекомендуемый, самый быстрый и самый дешёвый вариант; совпадающие роли объединяются в одну карточку.",
    options: [
      {
        id: "max-four-deduped",
        title: "До 4 карточек: текущий, рекомендуемый, самый быстрый, самый дешёвый",
        summary:
          "Первым всегда идёт текущий план. Затем — рекомендация выбранного режима и крайние уникальные варианты по сроку и стоимости. Если рекомендация одновременно самая быстрая или самая дешёвая, роли объединяются и карточек становится меньше четырёх. Кнопка «Показать все 8 вариантов» раскрывает полный список.",
        benefit:
          "На экране остаются только варианты, которые реально отличаются для решения.",
        tradeoff:
          "Промежуточные варианты скрыты до раскрытия полного списка.",
        recommended: true,
      },
      {
        id: "max-three-deduped",
        title: "До 3 карточек: текущий, рекомендуемый и одна альтернатива",
        summary:
          "Показываются текущий план, рекомендация и наиболее отличающийся уникальный вариант. Остальные доступны по кнопке раскрытия.",
        benefit:
          "Самый спокойный экран и минимальная нагрузка на сравнение.",
        tradeoff:
          "Одновременно нельзя увидеть оба края — по сроку и по стоимости.",
      },
      {
        id: "max-five-deduped",
        title: "До 5 карточек с дедупликацией",
        summary:
          "Кроме текущего, рекомендации и двух крайних вариантов показывается последний выбранный пользователем уникальный вариант.",
        benefit:
          "Больше контекста сохраняется при возврате к расчёту.",
        tradeoff:
          "На ноутбуке снова появляется заметная прокрутка и запоминание значений.",
      },
    ],
  },
  {
    id: "calculation-status",
    title: "Что показывать о ходе и причине остановки",
    current:
      "Статус говорит только «расчёт остановился после улучшения» и сводит всё к «8 вариантов · 8 проверок». Нельзя понять, исчерпан поиск или закончился лимит блока, сколько было проходов и можно ли продолжать.",
    source:
      "Isolated fresh checkpoint 2026-08-26: executionState=paused_progress; capWasPauseReason=true; uniqueCandidates=8; totalRepairAttempts=8; totalCompactionPasses=8; continuationCount=0; candidateBlocksPerRun=8.",
    scope:
      "Верхний статус расчёта: причина паузы, счётчики проверенной работы и возможность продолжить. Алгоритм и лимиты не меняются на этапе review.",
    ownerApproved: true,
    ownerApprovalNote:
      "Согласовано владельцем 26.08.2026: явно показывать число вариантов, попыток перестроения, проходов уплотнения и точную причину остановки. Возле каждого из четырёх счётчиков нужна доступная кнопка «?» с утверждённым пояснением простым языком.",
    options: [
      {
        id: "exact-block-pause-status",
        title: "Причина паузы и четыре счётчика на виду",
        summary:
          "Статус: «Пауза: достигнут лимит текущего блока». Рядом: 8 вариантов, 8 попыток перестроения, 8 проходов уплотнения, 0 продолжений. Отдельно сказано, что следующий блок можно запустить с сохранённой точки. Возле каждого счётчика есть отдельная кнопка «?»; подсказка открывается при наведении, фокусе и нажатии, а закрывается при уходе фокуса, клике снаружи и Escape.",
        benefit:
          "Сразу понятно, сколько реально проверено, почему расчёт прервался и является ли остановка содержательным пределом поиска.",
        tradeoff:
          "Статус занимает больше вертикального места, чем одна строка.",
        recommended: true,
      },
      {
        id: "compact-pause-status",
        title: "Причина на виду, счётчики компактной сеткой",
        summary:
          "Причина паузы остаётся в заголовке, а четыре счётчика собраны в более плотную сетку без дополнительного пояснения каждого термина.",
        benefit:
          "Сохраняет точные данные при меньшей высоте блока.",
        tradeoff:
          "Термины «перестроение» и «уплотнение» придётся раскрывать отдельно новым пользователям.",
      },
    ],
  },
  {
    id: "recommendation-selection",
    title: "Как определять рекомендованный вариант",
    current:
      "Режим «Баланс» активен, но экран начинает с жёстко заданного period-current-policy. В текущем run он имеет ту же основную стоимость, что WIP 13–15, но заканчивается позже: 01.10 вместо 25.09.",
    source:
      "Isolated fresh checkpoint: period-current-policy balanceScore=1.816, finish=01.10, full-project cost=$20,538.76; period-wip-13 balanceScore=1.683, finish=25.09, full-project cost=$20,538.76. The implemented UI selects the shared mode result instead of hardcoding period-current-policy.",
    scope:
      "Начальный выбор карточки, маркировка рекомендации и объединение совпадающих ролей. Общие веса срока/стоимости для неоднозначных Pareto-tradeoff требуют отдельной проверки при реализации.",
    ownerApproved: true,
    ownerApprovalNote:
      "Согласовано владельцем 26.08.2026 для однозначного случая: более медленный вариант при той же стоимости не может быть рекомендованным.",
    options: [
      {
        id: "mode-score-dominance",
        title: "Лучший по выбранному режиму; доминируемый вариант не рекомендуем",
        summary:
          "При «Балансе» выбирается минимальный score среди проверенного frontier. Если один вариант не дороже и быстрее другого, он получает рекомендацию. В текущем run это WIP 13–15; роли «рекомендуемый» и «самый быстрый» объединяются.",
        benefit:
          "Карточка рекомендации соответствует рассчитанным метрикам и не проигрывает соседней карточке без объяснимого tradeoff.",
        tradeoff:
          "Для разных срока и стоимости формула balance должна иметь один проверяемый источник и явные веса.",
        recommended: true,
      },
      {
        id: "withhold-partial-recommendation",
        title: "Не выбирать общую рекомендацию до полного расчёта",
        summary:
          "Пока run частичный, показываются только «самый быстрый» и «самый дешёвый среди проверенных», без общего рекомендованного варианта.",
        benefit:
          "Не создаёт ощущения окончательного победителя до полного обхода пространства поиска.",
        tradeoff:
          "Даже однозначно доминирующий текущий кандидат не получает полезной рекомендации.",
      },
    ],
  },
  {
    id: "period-overrun",
    title: "Нужно ли отдельно объяснять продолжение работ после недели",
    current:
      "Карточки и общий блок повторяют, что после выбранной недели проект продолжается, хотя дата финиша уже показана основной метрикой. Отдельное пояснение не влияет на решение.",
    source:
      "Owner annotations 2026-08-26: удалить отдельные блоки на всех карточках и последнюю фразу общего пояснения. Request range и freeze boundary остаются в техническом контексте расчёта.",
    scope:
      "Видимые пояснения на лицевой стороне карточек. Реальный отдельно заданный дедлайн по-прежнему показывается как ограничение, если нарушен.",
    ownerApproved: true,
    ownerApprovalNote:
      "Согласовано владельцем 26.08.2026: удалить повторяющиеся блоки о продолжении работ; финиш уже показан выше.",
    options: [
      {
        id: "hide-redundant-period-copy",
        title: "Не показывать отдельное пояснение на карточках",
        summary:
          "На карточке остаётся одна основная метрика «Финиш проекта». Неделя видна только в контексте запуска расчёта; отдельного блока про продолжение работ нет.",
        benefit:
          "Карточка короче и не повторяет очевидное содержание даты финиша.",
        tradeoff:
          "Новому пользователю не объясняется модель окна планирования прямо на карточке.",
        recommended: true,
      },
      {
        id: "period-details-only",
        title: "Оставить неделю только в «Подробностях»",
        summary:
          "На лицевой стороне дополнительных строк нет. Техническая строка с окном расчёта 26.08–01.09 доступна после раскрытия подробностей.",
        benefit:
          "Контекст сохраняется для проверки, не занимая место в сравнении.",
        tradeoff:
          "Добавляет вторичную строку, полезность которой может быть низкой.",
      },
    ],
  },
];

export const createDefaultPlanningOptimizationCardsReviewSelection =
  (): PlanningOptimizationCardsReviewSelection => ({
    enabledItemIds: planningOptimizationCardsReviewItems
      .filter((item) => item.ownerApproved)
      .map((item) => item.id),
    optionByItemId: Object.fromEntries(
      planningOptimizationCardsReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ?? item.options[0].id,
      ]),
    ),
    commentByItemId: {},
  });

export const normalizePlanningOptimizationCardsReviewSelection = (
  candidate: unknown,
): PlanningOptimizationCardsReviewSelection => {
  const fallback = createDefaultPlanningOptimizationCardsReviewSelection();
  if (!candidate || typeof candidate !== "object") return fallback;
  const value = candidate as Partial<PlanningOptimizationCardsReviewSelection>;
  const validIds = new Set(planningOptimizationCardsReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(value.enabledItemIds)
    ? value.enabledItemIds.filter(
        (id): id is string => typeof id === "string" && validIds.has(id),
      )
    : [];
  const optionByItemId = { ...fallback.optionByItemId };
  const commentByItemId: Record<string, string> = {};

  for (const item of planningOptimizationCardsReviewItems) {
    const optionId = value.optionByItemId?.[item.id];
    if (
      typeof optionId === "string" &&
      item.options.some((option) => option.id === optionId)
    ) {
      optionByItemId[item.id] = optionId;
    }
    const comment = value.commentByItemId?.[item.id];
    if (typeof comment === "string") commentByItemId[item.id] = comment;
  }

  return {
    enabledItemIds: [...new Set(enabledItemIds)],
    optionByItemId,
    commentByItemId,
  };
};

export const buildPlanningOptimizationCardsReviewPrompt = (
  selection: PlanningOptimizationCardsReviewSelection,
): string => {
  const normalized = normalizePlanningOptimizationCardsReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = planningOptimizationCardsReviewItems.filter((item) =>
    enabled.has(item.id),
  );
  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Сделать варианты расчёта компактными и сопоставимыми: карточка показывает только данные, влияющие на решение; статус честно объясняет объём и причину паузы; рекомендация соответствует выбранному режиму; первый экран содержит только уникальные варианты.",
    reviewRoute: PLANNING_OPTIMIZATION_CARDS_REVIEW_ROUTE,
    worktreeContext:
      "/Users/constantine.ivshin/.codex/worktrees/20260821-111528-63a7/gantt-bb-avtoplan",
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
    selectedScopeBoundary:
      "- Реализуй только выбранные решения для planning optimization cards, диагностики периода и видимого набора вариантов. Сохрани весь список результатов и текущий partial/stale/apply safety contract.",
    additionalBoundary:
      "Источник продуктового scope: `plans/2026-08-25-1812-planning-optimization-card-clarity.md`. Не подставляй числовой fallback вместо неизвестной метрики. Current/candidate и delta должны считаться одной канонической формулой для одинакового scope. Не добавляй на карточки повторяющееся пояснение о продолжении работ после недели. Причина pause выводится из capWasPauseReason/stopCode, а не из догадки. Начальная рекомендация берётся из общего mode-selector и не может быть доминируемым вариантом; отдельно проверь дефект budget-нормализации balanceScore, где totalBudget делится на самого себя. Для четырёх счётчиков используй один reusable tooltip: «Проверено вариантов» — кнопка `Что означает «Проверено вариантов»`, popup `Сколько разных настроек плана система уже рассчитала и сравнила.`; «Попытки перестроения» — кнопка `Что означает «Попытки перестроения»`, popup `Сколько раз система заново распределяла задачи, чтобы убрать найденные конфликты.`; «Проходы уплотнения» — кнопка `Что означает «Проходы уплотнения»`, popup `Сколько раз система сдвигала работы ближе друг к другу, чтобы сократить пустые промежутки.`; «Продолжения расчёта» — кнопка `Что означает «Продолжения расчёта»`, popup `Сколько раз расчёт запускали дальше с того места, где он остановился.` Подсказка открывается по hover/focus/click/tap, закрывается по blur/outside click/Escape, имеет `role=tooltip`, `aria-describedby`, нативный button и не закрывает workspace по Escape. Можно изменить shared metric/API seam только если без этого точность невозможна; сохрани `/api/*` и `/gant/api/*` parity, не меняй SQLite schema и не применяй текущий partial run.",
  });
};

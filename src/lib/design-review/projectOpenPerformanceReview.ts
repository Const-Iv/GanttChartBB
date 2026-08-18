import type { InterfaceReviewOption } from "./interfaceReview";
import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type ProjectOpenPerformanceReviewItem = {
  id: string;
  title: string;
  current: string;
  why: string;
  scope: string;
  source: string;
  evidence: string;
  options: InterfaceReviewOption[];
};

export type ProjectOpenPerformanceReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
  commentByItemId: Record<string, string>;
};

export const PROJECT_OPEN_PERFORMANCE_REVIEW_STORAGE_KEY =
  "gantt-bb:design-review:project-open-performance:20260818:v1";
export const PROJECT_OPEN_PERFORMANCE_REVIEW_ROUTE =
  "/gant/design-review/project-open-performance/";
export const PROJECT_OPEN_PERFORMANCE_PLAN =
  "plans/2026-08-18-1151-large-project-open-performance.md";
export const PROJECT_OPEN_PERFORMANCE_WORKTREE =
  "`codex/20260813-110043-7430-sqlite` at `/Users/constantine.ivshin/.codex/worktrees/20260813-110043-7430/gantt-bb-sqlite`";

export const projectOpenPerformanceReviewItems: ProjectOpenPerformanceReviewItem[] = [
  {
    id: "initial-calculation-state",
    title: "Первый расчёт после открытия проекта",
    current:
      "После появления shell синхронный schedule/allocation занимает главный поток. Отдельного статуса нет: Gantt уже виден, но интерфейс временно не отвечает.",
    why:
      "Пользователю нужен честный признак продолжающегося расчёта и ясная граница между доступным shell и действиями, которым нужны свежие даты.",
    scope:
      "Project header, вкладки, локальный статус расчёта и временная доступность schedule-dependent контролов. Сами даты, задачи, порядок и сохранение не меняются.",
    source:
      "src/app/page.tsx:8766-8842; plan AC-1, AC-2, AC-5; browser baseline 2592 tasks / 2426 assignments",
    evidence:
      "Cold open делает один bootstrap GET и не возвращает full-page loader, но синхронный post-paint расчёт создаёт длинную блокировку без видимой причины.",
    options: [
      {
        id: "compact-calculation-status",
        title: "Компактная строка под header",
        summary:
          "Сразу показать shell, а под вкладками — статус «Рассчитываем проект…». Навигация и чтение доступны; только действия, которым нужны свежие даты, временно недоступны с коротким объяснением.",
        tradeoff:
          "Сохраняет максимум рабочего пространства и не маскирует shell. Нужно точно классифицировать schedule-dependent действия, чтобы не заблокировать лишнее.",
        recommended: true,
      },
      {
        id: "gantt-panel-preparing-state",
        title: "Подготовка внутри области Gantt",
        summary:
          "Header и вкладки доступны, а вместо строк Gantt показана локальная поверхность «Готовим расписание…» с прогрессом этапов до первого корректного результата.",
        tradeoff:
          "Состояние заметнее и проще объясняет отсутствие строк, но Gantt нельзя читать до первого результата и возникает более крупная визуальная смена.",
      },
    ],
  },
  {
    id: "last-good-stale-state",
    title: "Предыдущий корректный результат во время пересчёта",
    current:
      "Текущий экран не различает последний корректный расчёт и уже устаревшие derived-данные, пока проект изменился или новый расчёт ещё выполняется.",
    why:
      "Скрыто устаревшие даты выглядят актуальными, а глобальный loader уничтожил бы полезный last-good результат. Нужен ненавязчивый, но однозначный статус.",
    scope:
      "Статус над Gantt и schedule-dependent действия во время `stale/computing`. Last-good строки остаются видимыми; сохранённые данные не изменяются.",
    source:
      "src/lib/calculation/projectCalculationState.ts; plan AC-3, AC-5; scenario «Изменение проекта во время расчёта»",
    evidence:
      "План требует revision acceptance и запрещает zero/empty fallback. Значит UI должен явно сообщать, что видимый результат сохранён, но пересчитывается.",
    options: [
      {
        id: "inline-stale-status",
        title: "Янтарный статус над Gantt",
        summary:
          "Оставить last-good Gantt видимым и показать над ним «Обновляем расчёт · показан предыдущий результат». Рядом — revision/время результата; рискованные действия временно недоступны.",
        tradeoff:
          "Минимально прерывает работу и честно маркирует данные. Требует компактной формулировки, чтобы статус не потерялся в плотном toolbar.",
        recommended: true,
      },
      {
        id: "persistent-stale-banner",
        title: "Полноширинный информационный banner",
        summary:
          "Сохранить last-good Gantt, но закрепить между вкладками и рабочей областью постоянный banner с причиной устаревания, временем результата и статусом пересчёта.",
        tradeoff:
          "Статус труднее пропустить, зато banner постоянно забирает вертикальное пространство и сильнее конкурирует с рабочими контролами.",
      },
    ],
  },
  {
    id: "virtualized-gantt-state",
    title: "Быстрый scroll по виртуализированному Gantt",
    current:
      "Gantt ограничивает первый batch, но строки не привязаны к viewport. При большом проекте пользователь не видит, какая область реально построена, а зависимости за экраном не имеют явного направления.",
    why:
      "Виртуализация должна ощущаться как непрерывный Gantt: без скачка позиции, исчезающего выбора и загадочных обрывов dependency-линий.",
    scope:
      "Только визуальная обратная связь viewport window, overscan и offscreen dependencies. Порядок задач, collapse, drag, selection и математика остаются прежними.",
    source:
      "src/app/page.tsx:9082-9410, 13060-13186; plan AC-6; baseline 180 grouped / 300 flat rows",
    evidence:
      "Текущий staged limit не является viewport virtualization. Target oracle требует top/middle/end scroll и не более 250 task rows в test viewport.",
    options: [
      {
        id: "continuous-window-with-edge-status",
        title: "Непрерывное окно с edge-status",
        summary:
          "Сохранять высоту и scroll position через spacer-области, рендерить viewport + overscan, а при очень быстром scroll показывать тонкий edge-status «Готовим строки…». Зависимости за экраном получают метку направления.",
        tradeoff:
          "В обычном scroll состояние почти незаметно и сохраняет плотность. Реализация обязана точно держать offsets, focus и anchors при разной высоте строк.",
        recommended: true,
      },
      {
        id: "visible-window-progress-strip",
        title: "Полоса положения в проекте",
        summary:
          "Над Gantt постоянно показывать диапазон видимых строк и позицию в проекте; во время смены окна — локальный прогресс, offscreen dependencies отмечены у края.",
        tradeoff:
          "Положение и загрузка всегда очевидны, но постоянная служебная полоса добавляет шум и повторяет часть информации scroll/minimap.",
      },
    ],
  },
  {
    id: "lazy-tab-section-state",
    title: "Загрузка данных при первом открытии вкладки",
    current:
      "Полный state и часть optional chunks оплачиваются при холодном входе. Если отложенная область не загрузится, локального состояния вкладки с безопасным retry сейчас нет.",
    why:
      "Переход между вкладками не должен сбрасывать header, выбранный проект и уже загруженные области. Ошибка одной секции должна оставаться внутри этой вкладки.",
    scope:
      "Локальные loading/error/retry states Budget, Planning, Analytics и других отложенных областей. Header, вкладки и уже загруженные sections не сбрасываются.",
    source:
      "src/app/page.tsx optional component boundaries; backend/src/routes/state.js; plan AC-7, AC-8, AC-10, AC-13",
    evidence:
      "Dirty dynamic-import experiment уменьшил decoded JS, но увеличил стартовые resources с 10 до 13 и ухудшил ready median с 934 до 1248 ms.",
    options: [
      {
        id: "tab-local-loading-retry",
        title: "Локальное состояние внутри вкладки",
        summary:
          "Оставить header и tabs на месте, а внутри новой вкладки показать её название, короткий loading-state и данные этапа. При ошибке — спокойное объяснение и кнопка «Повторить загрузку» только для этой секции.",
        tradeoff:
          "Ошибка изолирована и понятна. Для каждой вкладки нужен единый контракт пустого, loading, last-good и error состояния без дублирования логики.",
        recommended: true,
      },
      {
        id: "tab-badge-and-inline-placeholder",
        title: "Статус в tab и компактный placeholder",
        summary:
          "Показывать spinner/error marker прямо в названии вкладки, а в рабочей области — компактный placeholder; retry доступен и в tab, и в области.",
        tradeoff:
          "Статус виден даже после перехода на другую вкладку, но дублирование действия и маленький tab marker усложняют клавиатурную и screen-reader семантику.",
      },
    ],
  },
  {
    id: "worker-failure-state",
    title: "Ошибка расчёта без синхронного freeze",
    current:
      "Канонический расчёт выполняется в main thread; отдельного worker-failure пути и различия между initial error и ошибкой при наличии last-good результата нет.",
    why:
      "Для большого проекта скрытый sync fallback снова заморозит интерфейс. Ошибка должна сохранить shell и last-good, объяснить следующий шаг и не выдавать пустую карту за результат.",
    scope:
      "Initial worker error, recoverable error с last-good и retry. Автоматический large sync fallback, approximate result и изменение сохранённых данных запрещены.",
    source:
      "plan AC-2, AC-3, AC-5; risk «Worker недоступен или падает»; architecture rule «No large sync fallback»",
    evidence:
      "Согласованный safety contract: для большого проекта worker error не возвращает sync calculation; last-good остаётся видимым, а initial no-snapshot state получает отдельное восстановление.",
    options: [
      {
        id: "contextual-worker-recovery",
        title: "Контекстное восстановление",
        summary:
          "Если last-good есть, оставить Gantt и показать красный компактный status с «Повторить расчёт». Если результата ещё нет, оставить shell и показать внутри Gantt спокойную error-поверхность с тем же действием.",
        tradeoff:
          "Точно отражает два разных риска и не стирает полезные данные. Нужно гарантировать единый retry controller и доступное объявление смены состояния.",
        recommended: true,
      },
      {
        id: "single-gantt-error-panel",
        title: "Единая error-поверхность Gantt",
        summary:
          "При любой worker-ошибке заменить рабочую область Gantt общей error-поверхностью с деталями и retry; header и tabs остаются доступны.",
        tradeoff:
          "Проще и заметнее, но скрывает last-good даже когда он безопасно доступен, поэтому сильнее прерывает работу и хуже поддерживает плановый last-good contract.",
      },
    ],
  },
];

export const createDefaultProjectOpenPerformanceReviewSelection =
  (): ProjectOpenPerformanceReviewSelection => ({
    enabledItemIds: [],
    optionByItemId: Object.fromEntries(
      projectOpenPerformanceReviewItems.map((item) => [
        item.id,
        item.options.find((option) => option.recommended)?.id ??
          item.options[0]?.id ??
          "",
      ]),
    ),
    commentByItemId: Object.fromEntries(
      projectOpenPerformanceReviewItems.map((item) => [item.id, ""]),
    ),
  });

export const normalizeProjectOpenPerformanceReviewSelection = (
  value: unknown,
): ProjectOpenPerformanceReviewSelection => {
  const defaults = createDefaultProjectOpenPerformanceReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<ProjectOpenPerformanceReviewSelection>;
  const validItemIds = new Set(
    projectOpenPerformanceReviewItems.map((item) => item.id),
  );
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

  for (const item of projectOpenPerformanceReviewItems) {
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

export const buildProjectOpenPerformanceReviewPrompt = (
  selection: ProjectOpenPerformanceReviewSelection,
): string => {
  const normalized = normalizeProjectOpenPerformanceReviewSelection(selection);
  const enabledItemIds = new Set(normalized.enabledItemIds);
  const selectedItems = projectOpenPerformanceReviewItems.filter((item) =>
    enabledItemIds.has(item.id),
  );

  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного решения.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Реализовать согласованный план быстрого и отзывчивого открытия проектов на 2500–3000 задач: worker calculation, shell-ready lifecycle, viewport Gantt, revision-consistent sections, корректные lazy boundaries и измеримый performance gate без изменения канонической математики.",
    reviewRoute: PROJECT_OPEN_PERFORMANCE_REVIEW_ROUTE,
    worktreeContext: PROJECT_OPEN_PERFORMANCE_WORKTREE,
    decisions: selectedItems.map((item) => {
      const option =
        item.options.find(
          (candidate) =>
            candidate.id === normalized.optionByItemId[item.id],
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
      `Главный источник scope и Definition of Done: \`${PROJECT_OPEN_PERFORMANCE_PLAN}\`. Реализуй T1–T6 по порядку; сохрани unrelated dirty plan и task-relevant dirty diff. Не делай deploy, не меняй production/user SQLite и не добавляй large sync/approximate/zero fallback. Проверки: focused tests после каждого batch, typecheck/build, \`npm run qa:perf:critical\`, \`npm run qa:agent\`, \`npm run task:qa:agent\`; browser oracle — 5 cold runs large fixture, desktop и 390 px, one bootstrap, zero initial writes/console errors, viewport DOM budget и canonical parity.`,
  });
};

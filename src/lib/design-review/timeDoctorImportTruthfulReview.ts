import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export const TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_STORAGE_KEY =
  "gantt-bb:design-review:time-doctor-import-truthful-preview:v1";
export const TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ROUTE =
  "/gant/design-review/time-doctor-import-truthful-preview/";

export const TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ITEMS = [
  {
    id: "source-rows",
    title: "28 строк остаются 28 действиями",
    currentState:
      "Сейчас 28 строк файла объединяются в 22 карточки по сотруднику и задаче, поэтому даты повторов нельзя сверить построчно.",
    source:
      "src/lib/import/timeDoctorImportPlanner.ts; приложенный CSV: 28 строк -> 22 решения; browser replay MBA RUS",
    options: [
      {
        id: "row-cards",
        title: "Отдельная карточка для каждой строки",
        summary:
          "Показать номер строки файла, дату, входящие часы, сотрудника и выбранную целевую задачу. Повторяющиеся задачи остаются отдельными карточками.",
        tradeoff: "Список станет длиннее, но сохранит полную построчную проверяемость.",
        affectedScope: "Карточки проверки, matching и receipts импорта Time Doctor.",
        evidence: "CSV коллеги: 28 строк; повторяются 5.1.7, 7.1.1, 7.1.6, 3.3.8 и запросы по MBA.",
        recommended: true,
      },
      {
        id: "dated-table",
        title: "Плотная таблица строк",
        summary:
          "Показать все строки в таблице с колонками строки, даты, сотрудника, задачи и часов; конфликт раскрывать внутри строки.",
        tradeoff: "Быстрее сканировать 28 строк, но сложнее разместить выбор задачи и политику на узком экране.",
        affectedScope: "Вся центральная область review импорта Time Doctor.",
        evidence: "Текущий modal использует карточки и повторяющиеся select-поля; на 390px таблица потребует раскрываемых строк.",
      },
    ],
  },
  {
    id: "truthful-delta",
    title: "Preview показывает реальное изменение проекта",
    currentState:
      "Сейчас replace обещает 21:35 / $239.4, хотя после применения история показывает +16:18 / +$187.5; sum показывает абсолютный итог 26:52 / $291.4 как добавление.",
    source:
      "buildTimeDoctorImportEffectSummary; TimeDoctorEffectSummaryPanel; browser replay sum/replace; import history MBA RUS",
    options: [
      {
        id: "net-first",
        title: "Чистое изменение — главный итог",
        summary:
          "Первым показать `Изменение проекта`, отдельно — `В файле` и `Станет на затронутых датах`. В конфликтной карточке вывести входящее, текущее, итог и дельту.",
        tradeoff: "Добавляет два поясняющих показателя, зато исключает подмену дельты абсолютным итогом.",
        affectedScope: "Карточка конфликта, сотрудник, общий итог и история импорта.",
        evidence: "Replace: файл 21:35/$239.4, факт +16:18/+$187.5; sum: чистая дельта +21:35/+$239.4.",
        recommended: true,
      },
      {
        id: "equation-first",
        title: "Итог как уравнение до → после",
        summary:
          "Показать `Было + В файле = Станет` для sum и `Было -> Станет` для replace, а чистую дельту выделить последним членом уравнения.",
        tradeoff: "Хорошо объясняет одну карточку, но общий итог с разными политиками читается тяжелее.",
        affectedScope: "Карточки конфликтов и общий блок расчёта.",
        evidence: "Даша 4.4.6: было 2:43; sum станет 3:26, дельта +0:43; replace станет 0:43, дельта -2:00.",
      },
    ],
  },
  {
    id: "progress-forecast",
    title: "Снижение выполнения объясняется до импорта",
    currentState:
      "Сейчас preview не предупреждает, что новые задачи с 0% и переоткрытие завершённых задач могут снизить выполнение с 69.99%.",
    source:
      "canonical project progress rollup; new-task and reopen branches in src/app/page.tsx; screenshot 69.74%",
    options: [
      {
        id: "forecast-with-reasons",
        title: "Процент и причины рядом с итогом",
        summary:
          "Показать `69.99% -> ожидаемое значение`, дельту в процентных пунктах и два счётчика причин: новые 0%-задачи и переоткрытые задачи.",
        tradeoff: "Занимает одну дополнительную строку, но сразу объясняет изменение показателя.",
        affectedScope: "Итог импорта и подтверждение задач.",
        evidence: "JSON до импорта: 69.99%; скриншот после импорта: 69.74%.",
        recommended: true,
      },
      {
        id: "forecast-disclosure",
        title: "Компактный прогноз с раскрытием причин",
        summary:
          "Показать только процент и дельту, а список новых и переоткрытых задач раскрывать по кнопке.",
        tradeoff: "Итог компактнее, но причина снижения скрыта до дополнительного действия.",
        affectedScope: "Итог импорта и раскрываемая диагностическая панель.",
        evidence: "На текущем экране три колонки уже ограничивают вертикальную и горизонтальную плотность.",
      },
    ],
  },
  {
    id: "rate-normalization",
    title: "Одна ставка сотрудника на календарный день",
    currentState:
      "Сейчас legacy-дубли превращаются в одинаковый SQLite natural key и пользователь видит сырую ошибку `uq_resource_rates_natural` после попытки сохранения.",
    source:
      "src/lib/api.ts serializeResourceRate; backend/src/db.js resource_rates unique index; приложенный JSON",
    options: [
      {
        id: "inline-notice",
        title: "Нормализовать и показать результат в сохранении",
        summary:
          "До записи оставить последнюю legacy-ставку дня по исходному timestamp и показать спокойное уведомление со списком сотрудника, даты и сохранённой ставки.",
        tradeoff: "Старое сохранение исправляется без блокировки; уведомление добавляет диагностический блок в modal.",
        affectedScope: "Загрузка legacy snapshot, форма ставки, сохранение проекта и named state.",
        evidence: "Евгения 23.04: $7/$7; Игорь 07.07: $0/$15, предыдущая $15 от 23.06 действует по 06.07.",
        recommended: true,
      },
      {
        id: "review-dialog",
        title: "Показать отдельное подтверждение нормализации",
        summary:
          "Перед первым сохранением legacy-проекта открыть диалог со всеми same-day дублями и заранее выбранной последней ставкой дня.",
        tradeoff: "Даёт максимальный контроль, но добавляет обязательный шаг перед сохранением корректируемого legacy-файла.",
        affectedScope: "Загрузка legacy snapshot и отдельный modal подтверждения ставок.",
        evidence: "В приложенном JSON две конфликтные даты; новые ставки после миграции блокируются ещё в форме.",
      },
    ],
  },
] as const;

type ReviewItem = (typeof TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ITEMS)[number];
type ReviewItemId = ReviewItem["id"];

export type TimeDoctorImportTruthfulReviewItemSelection = {
  optedIn: boolean;
  optionId: string;
  comment: string;
};

export type TimeDoctorImportTruthfulReviewSelection = Record<ReviewItemId, TimeDoctorImportTruthfulReviewItemSelection>;

export const createDefaultTimeDoctorImportTruthfulReviewSelection = (): TimeDoctorImportTruthfulReviewSelection =>
  Object.fromEntries(
    TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ITEMS.map((item) => [
      item.id,
      {
        optedIn: false,
        optionId: item.options.find((option) => "recommended" in option && option.recommended)?.id ?? item.options[0].id,
        comment: "",
      },
    ]),
  ) as TimeDoctorImportTruthfulReviewSelection;

export const normalizeTimeDoctorImportTruthfulReviewSelection = (
  value: unknown,
): TimeDoctorImportTruthfulReviewSelection => {
  const defaults = createDefaultTimeDoctorImportTruthfulReviewSelection();
  if (!value || typeof value !== "object") return defaults;
  const candidate = value as Partial<Record<ReviewItemId, Partial<TimeDoctorImportTruthfulReviewItemSelection>>>;

  return Object.fromEntries(
    TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ITEMS.map((item) => {
      const itemCandidate = candidate[item.id];
      const optionId = item.options.some((option) => option.id === itemCandidate?.optionId)
        ? itemCandidate!.optionId!
        : defaults[item.id].optionId;
      return [
        item.id,
        {
          optedIn: itemCandidate?.optedIn === true,
          optionId,
          comment: typeof itemCandidate?.comment === "string" ? itemCandidate.comment : "",
        },
      ];
    }),
  ) as TimeDoctorImportTruthfulReviewSelection;
};

export const buildTimeDoctorImportTruthfulImplementationPrompt = (
  selection: TimeDoctorImportTruthfulReviewSelection,
): string => {
  const normalized = normalizeTimeDoctorImportTruthfulReviewSelection(selection);
  const decisions = TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ITEMS.flatMap((item) => {
    const itemSelection = normalized[item.id];
    if (!itemSelection.optedIn) return [];
    const option = item.options.find((candidate) => candidate.id === itemSelection.optionId) ?? item.options[0];
    return [
      {
        title: item.title,
        optionTitle: option.title,
        summary: option.summary,
        source: `${item.source}. Scope: ${option.affectedScope}. Tradeoff: ${option.tradeoff}`,
        ownerComment: itemSelection.comment,
      },
    ];
  });

  if (decisions.length === 0) {
    return "Ни одно решение пока не взято в работу. Отметьте нужные решения и выберите по одному варианту.";
  }

  return buildDesignReviewImplementationPrompt({
    goal:
      "Исправить импорт Time Doctor так, чтобы 28 строк оставались наблюдаемыми, preview показывал реальную дельту часов, денег и выполнения, а ставки безопасно подчинялись правилу одной ставки на сотрудника и календарный день.",
    reviewRoute: TIME_DOCTOR_IMPORT_TRUTHFUL_REVIEW_ROUTE,
    worktreeContext:
      "/Users/constantine.ivshin/.codex/worktrees/20260818-092343-7ea1/gantt-bb-bagi-importa (branch codex/20260818-092343-7ea1-bagi-importa)",
    decisions,
    additionalBoundary:
      "Источник продуктового scope: plans/2026-08-18-1218-time-doctor-import-truthful-preview-safe-save.md. Используй приложенные CSV/JSON только в изолированной QA-БД; production и shared SQLite не изменяй.",
  });
};

import type {
  InterfaceReviewDomain,
  InterfaceReviewOption,
  InterfaceReviewSelection,
  InterfaceReviewSeverity,
} from "./interfaceReview";
import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type SystemReviewStage = "foundation" | "shell" | "workspaces";
export type SystemReviewStatus = "open" | "partial";

export type SystemReviewItem = {
  id: string;
  stage: SystemReviewStage;
  severity: InterfaceReviewSeverity;
  domain: InterfaceReviewDomain;
  status: SystemReviewStatus;
  title: string;
  reassessment: string;
  source: string;
  current: string;
  why: string;
  evidence: string;
  options: InterfaceReviewOption[];
};

export const SYSTEM_REVIEW_STORAGE_KEY = "gantt-bb:system-design-review:v1";

export const systemReviewItems: SystemReviewItem[] = [
  {
    id: "semantic-app-shell",
    stage: "shell",
    severity: "HIGH",
    domain: "Accessibility",
    status: "open",
    title: "Каркас приложения и порядок чтения",
    reassessment: "Без изменения: точечная реализация не затрагивала AppShell или программный порядок разделов.",
    source: "src/app/page.tsx:25239-25891,27759-28124; src/app/_components/AuthGate.tsx:149,171",
    current: "После полировки Budget, Planning и Analytics по-прежнему стоят в DOM раньше header и визуально переставляются CSS order; в готовом проекте нет primary <main>.",
    why: "Визуальный и программный порядок расходятся: клавиатура и screen reader получают другой маршрут, а shell сложно последовательно адаптировать.",
    evidence: "Повторный runtime: в Budget и Analytics первый видимый order-30/40 расположен в DOM до banner; source подтверждает content order-30/35/40 перед header order-10.",
    options: [
      {
        id: "header-main-shell",
        title: "Header → main",
        summary: "Вынести AppShell: header и nav первыми в DOM, затем один <main>; sticky-позиционирование не меняет порядок чтения.",
        tradeoff: "Самый надёжный фундамент, но потребует аккуратно перенести conditional panels из 31k-строчного page.tsx.",
        recommended: true,
      },
      {
        id: "landmarks-first",
        title: "Landmarks без перестройки",
        summary: "Добавить main/skip-link и нормализовать focus-route, оставив текущий flex order на первом этапе.",
        tradeoff: "Быстрее, но программный порядок header/content останется хрупким и потребует второй миграции.",
      },
    ],
  },
  {
    id: "adaptive-navigation",
    stage: "shell",
    severity: "HIGH",
    domain: "Layout",
    status: "partial",
    title: "Адаптивная навигация без обрезанного контекста",
    reassessment: "Desktop-header стал ровнее и получил русский vocabulary, но narrow-контракт не решён: системное предложение остаётся приоритетом.",
    source: "src/app/page.tsx:27761-28114; runtime 390×844 after detail polish",
    current: "Новый двухстрочный header хорошо выровнен на desktop, но на 390 px его скрытый canvas равен 700 px: tabs шириной 464 px помещены в колонку 142 px, действия и KPI обрезаются.",
    why: "Владелец теряет текущий раздел и состояние проекта именно на узком экране, где свободного места меньше всего.",
    evidence: "Повторный runtime: project-app-ready client 390 / scroll 700 с overflow hidden; navigation 142 / 464. При исходной позиции видны только первые tabs, Budget/Analytics недоступны без программной прокрутки.",
    options: [
      {
        id: "two-tier-shell",
        title: "Двухуровневый shell",
        summary: "Ряд 1: проект + ключевое состояние + меню действий. Ряд 2: scrollable tabs с auto-center active; KPI сворачиваются в компактную сводку.",
        tradeoff: "Сохраняет привычную верхнюю навигацию; нужно определить приоритеты при ширине 320–480 px.",
        recommended: true,
      },
      {
        id: "desktop-rail-mobile-tabs",
        title: "Rail на desktop",
        summary: "На широком экране разделы уходят в узкую левую rail, на mobile остаются горизонтальные tabs и компактный project bar.",
        tradeoff: "Даёт больше горизонтального места данным, но заметно меняет привычную геометрию всего продукта.",
      },
    ],
  },
  {
    id: "compact-type-system",
    stage: "foundation",
    severity: "MEDIUM",
    domain: "Typography",
    status: "partial",
    title: "Одна шрифтовая система и роли плотности",
    reassessment: "Закрыт iOS-zoom в полях списка проектов: 16 px mobile / 14 px desktop. Общая шрифтовая система пока не внедрена.",
    source: "src/app/layout.tsx:6-14,27-31; src/app/globals.css:37-38,69-73; src/app/_components/ProjectsList.tsx:386-409",
    current: "Поля Projects теперь адаптивны, но Geist загружается без применения к body, который запрашивает незагруженный Inter; в product UI осталось 864 применения 8–11 px без семантических ролей.",
    why: "Случайный fallback и микротекст размывают иерархию: подпись, служебный статус и важное объяснение часто выглядят одинаково.",
    evidence: "Повторный computed body = Inter/system fallback. Static scan после реализации: 637×10 px, 176×11 px, 39×9 px, 12×8 px.",
    options: [
      {
        id: "geist-compact",
        title: "Geist Compact",
        summary: "Фактически применить Geist; роли 20/16/14/12 px, 10 px оставить только шкалам Gantt и вторичной технической метаинформации; числа — tabular.",
        tradeoff: "Читаемость и ритм станут стабильнее, но часть toolbar и таблиц потребует точечной перекомпоновки.",
        recommended: true,
      },
      {
        id: "system-compact",
        title: "System Compact",
        summary: "Удалить лишнюю загрузку Geist и честно зафиксировать system stack с теми же семантическими ролями.",
        tradeoff: "Меньше font-ресурсов, но внешний вид будет немного различаться между macOS и Windows.",
      },
      {
        id: "comfortable-scale",
        title: "Comfortable 14+",
        summary: "Основной UI — 14 px, подписи — 12–13 px, headings — 18–24 px; микротекст только внутри временной шкалы.",
        tradeoff: "Самая высокая читаемость, но меньше строк помещается в Gantt, Каталоге и аналитических таблицах.",
      },
    ],
  },
  {
    id: "semantic-color-roles",
    stage: "foundation",
    severity: "MEDIUM",
    domain: "Colors",
    status: "open",
    title: "Цвет как один понятный сигнал",
    reassessment: "Без изменения по согласованной границе: предыдущая задача намеренно не выполняла миграцию палитры.",
    source: "src/app/globals.css:13-25,40-52; src/app/page.tsx:27806-27940,30239-30360; src/app/_components/ProjectsList.tsx:258-287",
    current: "Жёлтая заливка одновременно означает active tab, primary action, toggle, CP, режим вида и включённую карту загрузки; статусы дополнительно собираются из локальных red/amber/green классов.",
    why: "Когда один акцент обозначает всё важное, он перестаёт показывать, где текущий контекст, а где главное действие.",
    evidence: "Desktop Gantt показывает одновременно 4–5 жёлтых peer controls; static scan находит десятки локальных status-комбинаций поверх существующих semantic tokens.",
    options: [
      {
        id: "yellow-selection-black-action",
        title: "Жёлтый = выбор",
        summary: "Жёлтый оставить active/selected состояниям; единственное primary действие в текущем контексте сделать чёрным, secondary — нейтральными.",
        tradeoff: "Самая ясная семантика и сильный брендовый контекст; primary кнопка станет визуально строже.",
        recommended: true,
      },
      {
        id: "yellow-action-ink-selection",
        title: "Жёлтый = действие",
        summary: "Жёлтой заливкой выделять только primary action; active tabs показывать чёрным текстом, underline и marker без заливки.",
        tradeoff: "CTA виден издалека, но привычное жёлтое выделение текущего раздела исчезнет.",
      },
    ],
  },
  {
    id: "surface-hierarchy",
    stage: "foundation",
    severity: "MEDIUM",
    domain: "UI",
    status: "partial",
    title: "Три уровня поверхностей вместо рамки вокруг всего",
    reassessment: "Добавлены токены 6/8/10 px и общие bb-toolbar/bb-panel/bb-modal-surface. Следующий шаг — миграция оставшихся локальных поверхностей.",
    source: "src/app/globals.css:23-28,86-120,149-151; src/app/page.tsx; src/app/_components/*.tsx",
    current: "45 panel-использований уже подключены к общему классу, но product UI всё ещё содержит 272 локальных rounded-* и 59 shadow-* в нескольких визуальных ролях.",
    why: "Одинаковые рамки делают все блоки равнозначными, а разные локальные радиусы и тени создают ощущение собранных в разное время модулей.",
    evidence: "Повторный scan: 207 rounded-md, 49 rounded-lg, 5 rounded-xl, 10 rounded-sm и 59 shadow-*; Planning и Analytics по-прежнему состоят из равнозначных bordered panels.",
    options: [
      {
        id: "three-surface-levels",
        title: "Canvas / section / overlay",
        summary: "Canvas без рамки; section 8 px с тихим border только где нужна группа; overlay 10 px с единой тенью. Controls сохраняют выбранные 6 px.",
        tradeoff: "Согласуется с уже выбранной компактной глубиной; потребуется постепенно заменить локальные классы токенами.",
        recommended: true,
      },
      {
        id: "flat-workbench",
        title: "Почти плоский workbench",
        summary: "Карточки убрать из рабочих экранов, оставить spacing и separators; тень только у dialog/popover.",
        tradeoff: "Максимальная плотность и спокойствие, но Marketing-like sections и overview могут стать слишком утилитарными.",
      },
    ],
  },
  {
    id: "lean-ui-primitives",
    stage: "foundation",
    severity: "HIGH",
    domain: "UI",
    status: "partial",
    title: "Тонкий набор общих UI-примитивов",
    reassessment: "Новый проект переведён на нативный dialog с подтверждённым focus/Escape. Это доказало паттерн, но пока только на одном сценарии.",
    source: "src/app/_components/ProjectsList.tsx:605-671; src/app/page.tsx:20894-28620; src/app/_components/*Dialog.tsx",
    current: "Один dialog стал нативным, но в page.tsx и компонентах остаётся 41 fixed inset overlay, локальные z-index от 50 до 2100 и повторяющиеся button/field/dialog recipes.",
    why: "Пока базовые controls собираются вручную, любое улучшение фокуса, радиуса, текста или modal behavior придётся повторять десятки раз.",
    evidence: "Повторный scan: 41 overlay declaration; ProjectsList всё ещё содержит два custom confirm overlay рядом с новым native dialog, а общая z-шкала насчитывает более десяти уровней.",
    options: [
      {
        id: "six-primitives",
        title: "6 lean primitives",
        summary: "Button, Field, Segmented/Tabs, Panel, Dialog и DataTableShell — без новой библиотеки, поверх текущего Tailwind и semantic tokens.",
        tradeoff: "Лучший общий рычаг и минимум зависимостей; миграция должна идти по одному экрану с visual regression guards.",
        recommended: true,
      },
      {
        id: "tokens-only",
        title: "Только CSS recipes",
        summary: "Добавить token/utility классы для focus, radius, surface и buttons, не выделяя React-компоненты.",
        tradeoff: "Меньше refactor, но semantics, keyboard contracts и варианты props останутся размазаны по JSX.",
      },
    ],
  },
  {
    id: "action-hierarchy",
    stage: "shell",
    severity: "MEDIUM",
    domain: "Layout",
    status: "partial",
    title: "Иерархия действий и спокойные toolbars",
    reassessment: "Header на desktop получил ясные группы brand / tabs / actions / metrics. Рабочие command bars модулей пока не пересобраны.",
    source: "src/app/page.tsx:27761-28114,30239-30620; src/app/_components/ProjectsList.tsx:289-343",
    current: "Верхний shell структурирован лучше, но Gantt по-прежнему показывает 20+ равнозначных controls несколькими рядами до первой строки данных.",
    why: "Без группировки по Job и важности пользователь сначала разбирает панель управления, а уже потом работает с проектом.",
    evidence: "Повторный runtime: desktop header 102 px; mobile header 187 px, затем шесть Gantt control-групп. До первой строки задачи остаётся почти весь первый экран.",
    options: [
      {
        id: "job-based-command-bar",
        title: "Command bar по задачам",
        summary: "Слева навигация по времени, в центре вид/масштаб, справа фильтры и одно primary действие; редкие команды — в «Ещё».",
        tradeoff: "Быстрее сканируется и лучше складывается; придётся согласовать, какие команды считаются редкими.",
        recommended: true,
      },
      {
        id: "contextual-toolbars",
        title: "Контекстные панели",
        summary: "Показывать часть команд только после выбора задачи/строки, оставляя глобальный toolbar минимальным.",
        tradeoff: "Самый чистый экран, но discoverability редких действий ниже без хороших подсказок.",
      },
    ],
  },
  {
    id: "responsive-data-views",
    stage: "workspaces",
    severity: "HIGH",
    domain: "Layout",
    status: "open",
    title: "Общий responsive-паттерн для таблиц",
    reassessment: "Budget toolbar и project links улучшены, но системный data-view contract не менялся.",
    source: "src/app/_components/ProjectsList.tsx:351-489; src/app/page.tsx:25891-27260; runtime 390×844 after detail polish",
    current: "Projects и Analytics остаются desktop-таблицами в overflow-контейнерах; на narrow значения обрезаются или требуют двумерной прокрутки без явного cue.",
    why: "Данные формально существуют, но сравнение и основные действия становятся труднодоступными на узком экране.",
    evidence: "Повторный runtime: Projects table 474 px в scroller 356 px; Analytics содержит 44-column table шириной 2060 px и десятки экранов repeated metric rows.",
    options: [
      {
        id: "priority-columns-details",
        title: "Priority + details",
        summary: "На narrow оставить идентификатор и 1–2 главных значения; остальные колонки раскрывать в row details/drawer, не меняя desktop table.",
        tradeoff: "Лучший mobile reading flow, но требует определить приоритеты для каждого table contract.",
        recommended: true,
      },
      {
        id: "pinned-scroll-table",
        title: "Pinned + scroll cue",
        summary: "Сохранить таблицу, закрепить первый столбец и header, показать градиент/peek и явный текст «Прокрутите таблицу».",
        tradeoff: "Минимум продуктовых решений, но двумерная навигация на телефоне останется тяжёлой.",
      },
    ],
  },
  {
    id: "gantt-adaptive-workspace",
    stage: "workspaces",
    severity: "HIGH",
    domain: "Layout",
    status: "open",
    title: "Gantt как canvas на desktop и inspector на mobile",
    reassessment: "Без изменения: задача полировки не меняла interaction model Gantt.",
    source: "src/app/page.tsx:30239-31320; runtime desktop + 390×844",
    current: "На desktop Gantt читается как сетка, но mobile показывает одну дату и длинный стек controls; детали задачи остаются в очень узкой левой части.",
    why: "Полноценный двумерный canvas нельзя сделать удобным простым сжатием: на narrow нужен другой режим работы с той же моделью данных.",
    evidence: "Mobile runtime 390 px: после toolbars видна только колонка 23.02; timeline продолжает существовать за границей без мини-карты или выбранного фокуса.",
    options: [
      {
        id: "desktop-canvas-mobile-inspector",
        title: "Canvas + inspector",
        summary: "Desktop сохраняет полный Gantt; mobile показывает task list, выбранную задачу, даты/зависимости и мини-шкалу, а полный canvas открывается отдельным режимом.",
        tradeoff: "Лучший сценарий на телефоне, но это отдельный responsive interaction contract и новые e2e flows.",
        recommended: true,
      },
      {
        id: "same-canvas-minimap",
        title: "Canvas + mini-map",
        summary: "Оставить тот же горизонтальный canvas, добавить sticky task column, mini-map, текущий viewport и быстрый jump к today/deadline.",
        tradeoff: "Меньше логики, но точное редактирование на touch останется сложным.",
      },
    ],
  },
  {
    id: "planning-guided-flow",
    stage: "workspaces",
    severity: "MEDIUM",
    domain: "Layout",
    status: "open",
    title: "Планирование как понятный flow",
    reassessment: "Без изменения: Period Planning не входил в восемь выбранных деталей.",
    source: "src/app/page.tsx:25870-25889; src/app/_components/PeriodPlanningPanel.tsx:622-1493",
    current: "Выбор периода, фиксация, версии, бюджет, отсутствия, preview, apply и история идут длинным стеком равнозначных панелей.",
    why: "Пользователь должен помнить, что уже настроено, почему Apply недоступен и где будет результат, вместо движения по одному явному процессу.",
    evidence: "Desktop runtime: Preview/Apply появляется далеко ниже исходных ограничений; одинаковые borders и headings почти не показывают порядок действий.",
    options: [
      {
        id: "guided-four-step",
        title: "4 шага + sticky итог",
        summary: "1 Период, 2 Ограничения, 3 Preview, 4 Применение; desktop summary/action rail закреплён справа, mobile — снизу после валидного preview.",
        tradeoff: "Самый ясный Job flow, но потребует переразложить текущий panel и сохранить draft между шагами.",
        recommended: true,
      },
      {
        id: "collapsible-sections",
        title: "Сворачиваемые секции",
        summary: "Сохранить одну страницу, но completed sections сворачивать в summary и держать Preview/Apply в sticky footer.",
        tradeoff: "Меньше refactor, но длинная форма останется основной моделью взаимодействия.",
      },
    ],
  },
  {
    id: "analytics-decision-first",
    stage: "workspaces",
    severity: "HIGH",
    domain: "Writing",
    status: "open",
    title: "Аналитика сначала отвечает, потом показывает таблицу",
    reassessment: "Без изменения: Analytics не получил новый decision-first information architecture.",
    source: "src/app/page.tsx:25891-27260; runtime Analytics",
    current: "После auto-report сразу идёт длинная таблица недель с нулями и тире; важные отклонения, причины и следующий шаг не выделены до raw data.",
    why: "Аналитика должна помогать принять решение, а не заставлять владельца визуально искать сигнал в сотнях ячеек.",
    evidence: "Runtime accessibility snapshot Analytics превышает 3000 refs; первый экран и большая часть scroll заняты repeated zero/empty metric rows.",
    options: [
      {
        id: "summary-exceptions-table",
        title: "Summary → исключения → данные",
        summary: "Сверху 3–5 decision metrics, затем отклонения/узкие места с действиями; полный table остаётся раскрываемым evidence layer.",
        tradeoff: "Максимальная скорость решения, но нужно зафиксировать канонический набор owner metrics и правила исключений.",
        recommended: true,
      },
      {
        id: "table-saved-views",
        title: "Table-first + views",
        summary: "Сохранить таблицу первой, добавить saved views «Отклонения», «Текущий цикл», «Все данные», density и скрытие пустых колонок.",
        tradeoff: "Ближе к текущей модели, но ответ всё ещё придётся извлекать из таблицы.",
      },
    ],
  },
  {
    id: "state-language",
    stage: "shell",
    severity: "MEDIUM",
    domain: "Writing",
    status: "partial",
    title: "Единая грамматика состояний",
    reassessment: "Projects получил guided loading/empty/filter states, а header — русские действия. Общий словарь состояний по модулям ещё не создан.",
    source: "src/app/_components/ProjectsList.tsx:260-283,441-479; src/app/page.tsx:27819-28090; src/app/_components/*.tsx",
    current: "Projects теперь следует паттерну status → explanation → action, но остальные fresh/error/empty/disabled/loading состояния остаются локальными и смешивают русский с Preview/Apply vocabulary.",
    why: "Одинаковое состояние должно узнаваемо выглядеть и одинаково объяснять восстановление во всех модулях.",
    evidence: "Повторный source: «Проектов пока нет → Создать проект» и «Проекты не найдены → Сбросить фильтры» закрыты; Planning/Reports всё ещё используют отдельные Preview/Apply/Нет… recipes.",
    options: [
      {
        id: "shared-state-pattern",
        title: "Status + причина + действие",
        summary: "Общий StateBlock/inline-status: короткий статус, одно объяснение, одно действие; русский vocabulary и polite live-region по единому контракту.",
        tradeoff: "Продолжает уже выбранное направление empty states, но требует контент-инвентаризации по всем модулям.",
        recommended: true,
      },
      {
        id: "compact-status-line",
        title: "Компактная status line",
        summary: "В таблицах и toolbar оставить одну строку «Статус · причина · действие», расширенное объяснение — в disclosure.",
        tradeoff: "Сохраняет плотность, но важные последствия могут быть менее заметны без строгого severity policy.",
      },
    ],
  },
  {
    id: "icon-motion-language",
    stage: "foundation",
    severity: "LOW",
    domain: "UI",
    status: "open",
    title: "Один язык иконок и сдержанное движение",
    reassessment: "Без изменения: согласованная реализация не затрагивала общий icon/motion language.",
    source: "src/app/page.tsx:17756,18050,18148,18168,19645,19809,27940; src/app/_components/WeeklyReportPanel.tsx:886",
    current: "Lucide смешан с glyph/emoji (▶, ⋯, ↦, ↻, ✅); есть transition-all и локальные 300 ms transitions без общего motion/reduced-motion policy.",
    why: "Разный вес иконок и неодинаковая реакция controls создают мелкий, но постоянный визуальный шум.",
    evidence: "Повторный scan подтверждает Lucide рядом с ▶, ⋯, ↦, ↻, ✅ и 3 transition-all; motion library в dependencies отсутствует.",
    options: [
      {
        id: "lucide-static-motion",
        title: "Lucide + 100–150 ms",
        summary: "Lucide/currentColor, stroke 1.5–2; high-frequency actions — только color/opacity 100–150 ms, motion-safe; без новой библиотеки.",
        tradeoff: "Цельно и дёшево; выразительного motion почти не будет, что уместно для рабочего инструмента.",
        recommended: true,
      },
      {
        id: "fully-static-controls",
        title: "Полностью статичные controls",
        summary: "Убрать custom transitions, оставить мгновенные hover/focus/pressed states и spinner только для loading.",
        tradeoff: "Максимальная предсказуемость и reduced-motion by default, но интерфейс может ощущаться немного резче.",
      },
    ],
  },
];

export const createDefaultSystemReviewSelection = (): InterfaceReviewSelection => ({
  enabledItemIds: [],
  optionByItemId: Object.fromEntries(
    systemReviewItems.map((item) => [
      item.id,
      item.options.find((option) => option.recommended)?.id ?? item.options[0]?.id ?? "",
    ]),
  ),
});

export const normalizeSystemReviewSelection = (value: unknown): InterfaceReviewSelection => {
  const defaults = createDefaultSystemReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<InterfaceReviewSelection>;
  const validItemIds = new Set(systemReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(candidate.enabledItemIds)
    ? [...new Set(candidate.enabledItemIds.filter((id): id is string => typeof id === "string" && validItemIds.has(id)))]
    : [];

  const optionByItemId = { ...defaults.optionByItemId };
  if (candidate.optionByItemId && typeof candidate.optionByItemId === "object") {
    for (const item of systemReviewItems) {
      const optionId = candidate.optionByItemId[item.id];
      if (typeof optionId === "string" && item.options.some((option) => option.id === optionId)) {
        optionByItemId[item.id] = optionId;
      }
    }
  }

  return { enabledItemIds, optionByItemId };
};

export const buildSystemReviewBrief = (selection: InterfaceReviewSelection): string => {
  const normalized = normalizeSystemReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = systemReviewItems.filter((item) => enabled.has(item.id));

  if (selectedItems.length === 0) {
    return "По системному design-review пока не выбрано ни одного изменения.";
  }

  const decisions = selectedItems.map((item) => {
    const option = item.options.find((candidate) => candidate.id === normalized.optionByItemId[item.id]);
    return {
      title: item.title,
      optionTitle: option?.title ?? "вариант не выбран",
      summary: option?.summary ?? "",
      source: item.source,
    };
  });

  return buildDesignReviewImplementationPrompt({
    goal: "Реализовать выбранное системное дизайн-направление GanttBB без скрытого расширения в несогласованный refactor.",
    reviewRoute: "/gant/design-review/system/",
    decisions,
    additionalBoundary: "Сохрани плотный spreadsheet/Gantt-инструмент и не подменяй согласованное направление полной сменой продуктового shell.",
  });
};

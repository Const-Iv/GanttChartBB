import { buildDesignReviewImplementationPrompt } from "./implementationPrompt";

export type InterfaceReviewSeverity = "HIGH" | "MEDIUM" | "LOW";

export type InterfaceReviewDomain =
  | "Accessibility"
  | "Layout"
  | "Writing"
  | "Typography"
  | "Colors"
  | "UI";

export type InterfaceReviewOption = {
  id: string;
  title: string;
  summary: string;
  tradeoff: string;
  recommended?: boolean;
};

export type InterfaceReviewItem = {
  id: string;
  stage: "details" | "clarity" | "behavior";
  severity: InterfaceReviewSeverity;
  domain: InterfaceReviewDomain;
  title: string;
  source: string;
  current: string;
  why: string;
  evidence: string;
  options: InterfaceReviewOption[];
};

export type InterfaceReviewSelection = {
  enabledItemIds: string[];
  optionByItemId: Record<string, string>;
};

export const INTERFACE_REVIEW_STORAGE_KEY = "gantt-bb:interface-review:v1";

export const interfaceReviewItems: InterfaceReviewItem[] = [
  {
    id: "surface-language",
    stage: "details",
    severity: "LOW",
    domain: "UI",
    title: "Радиусы и глубина поверхностей",
    source: "src/app/globals.css:80, 86, 101; src/app/_components/ProjectsList.tsx:535",
    current: "Панели, toolbar и KPI используют общий радиус 6 px; модалка добавляет рамку и стандартную тень.",
    why: "Можно чуть яснее отделить рабочую сетку от поднятых поверхностей, не превращая продукт в набор крупных SaaS-карточек.",
    evidence: "Канонический UI Design Code требует плотный spreadsheet-like инструмент и радиус 6 px для segmented controls.",
    options: [
      {
        id: "compact-depth",
        title: "Компактная глубина",
        summary: "Оставить controls 6 px, панели 8 px, модалки 10 px; тень — только у поднятых поверхностей.",
        tradeoff: "Минимальный визуальный сдвиг и хорошая совместимость с текущей плотностью.",
        recommended: true,
      },
      {
        id: "soft-surfaces",
        title: "Более мягкие поверхности",
        summary: "Controls 8 px, панели 12 px, модалки 16 px и более заметная многослойная тень.",
        tradeoff: "Современнее, но выше риск потерять характер плотного рабочего инструмента.",
      },
    ],
  },
  {
    id: "focus-ring",
    stage: "details",
    severity: "MEDIUM",
    domain: "Accessibility",
    title: "Видимый клавиатурный фокус",
    source: "src/app/globals.css:125-135",
    current: "Системный outline отключён; остаётся 1 px жёлтое кольцо на белом фоне.",
    why: "Жёлтый брендовый цвет хорошо показывает active state, но слишком слаб как единственный focus indicator на светлой поверхности.",
    evidence: "Source review: outline none + 1 px box-shadow. Runtime: фокус доступен, но периметр визуально малоконтрастен.",
    options: [
      {
        id: "ink-outline",
        title: "Чёрный outline",
        summary: "2 px чёрный focus-visible outline с offset 2 px; жёлтая рамка поля остаётся как брендовый state.",
        tradeoff: "Самый простой и контрастный вариант, чуть более утилитарный визуально.",
        recommended: true,
      },
      {
        id: "dual-ring",
        title: "Двойное кольцо",
        summary: "Белое внутреннее кольцо и чёрное внешнее, чтобы фокус читался на белых, жёлтых и цветных поверхностях.",
        tradeoff: "Надёжнее на разных фонах, но визуально заметнее и требует общего token.",
      },
      {
        id: "brand-ink-ring",
        title: "Жёлтый + чёрный",
        summary: "Жёлтая внутренняя рамка 2 px и тонкий чёрный внешний периметр.",
        tradeoff: "Лучше сохраняет бренд, но сложнее и требует проверки каждого adjacent background.",
      },
    ],
  },
  {
    id: "mobile-input-type",
    stage: "details",
    severity: "MEDIUM",
    domain: "Typography",
    title: "Размер текста в полях на мобильном",
    source: "src/app/_components/ProjectsList.tsx:325, 343, 546-552",
    current: "Фильтры и поле новой формы остаются 10–12 px на узком viewport.",
    why: "iOS Safari увеличивает страницу при фокусе на input меньше 16 px, а мелкий текст сложнее читать при вводе.",
    evidence: "Computed runtime size: 12 px в форме; skill floor для mobile inputs — 16 px без запрета zoom.",
    options: [
      {
        id: "responsive-dense",
        title: "16 px → 12 px",
        summary: "На мобильном 16 px, начиная со sm вернуть компактные 12 px: text-base sm:text-xs.",
        tradeoff: "Убирает iOS zoom и полностью сохраняет desktop density.",
        recommended: true,
      },
      {
        id: "responsive-comfort",
        title: "16 px → 14 px",
        summary: "На мобильном 16 px, на desktop 14 px для форм и меню.",
        tradeoff: "Комфортнее, но таблицы и toolbars станут заметно выше.",
      },
    ],
  },
  {
    id: "interface-language",
    stage: "clarity",
    severity: "MEDIUM",
    domain: "Writing",
    title: "Единый язык действий",
    source: "src/app/page.tsx:25246, 25318, 28019, 28030, 28038",
    current: "Русский shell смешан с Budget, Save, Load, Scenarios и Connect Time Doctor.",
    why: "Смешанная терминология замедляет сканирование и создаёт ощущение нескольких несвязанных интерфейсов.",
    evidence: "Wide и narrow runtime показывают английские labels рядом с русскими tabs, KPI и пояснениями.",
    options: [
      {
        id: "russian-actions",
        title: "Русские действия",
        summary: "Бюджет, Сохранить, Загрузить, Сценарии, Подключить Time Doctor; имя сервиса не переводить.",
        tradeoff: "Самая цельная терминология без изменения привычных сущностей.",
        recommended: true,
      },
      {
        id: "transition-labels",
        title: "Переходные labels",
        summary: "На один релиз: Сохранить (Save), Загрузить (Load), затем убрать английские уточнения.",
        tradeoff: "Мягче для привычки, но временно добавляет шум и ширину.",
      },
    ],
  },
  {
    id: "empty-states",
    stage: "clarity",
    severity: "MEDIUM",
    domain: "Writing",
    title: "Пустые состояния с понятным следующим шагом",
    source: "src/app/_components/ProjectsList.tsx:230-233; src/app/page.tsx:25720, 25775",
    current: "«Нет проектов», «Ничего не найдено», «Пока нет данных…» без причины и ближайшего действия.",
    why: "Сообщение подтверждает отсутствие данных, но не помогает продолжить задачу или снять фильтр.",
    evidence: "Runtime Budget показывает две пустые таблицы; source copy не содержит recovery action.",
    options: [
      {
        id: "guided-empty",
        title: "Ориентация + CTA",
        summary: "Короткий заголовок, одно объяснение и один контекстный action: импортировать, создать или очистить фильтры.",
        tradeoff: "Максимально понятно, но добавляет отдельную строку и кнопку.",
        recommended: true,
      },
      {
        id: "compact-empty-link",
        title: "Компактная ссылка",
        summary: "Одна строка: «Нет начислений. Импортировать Time Doctor» с inline link/action.",
        tradeoff: "Лучше сохраняет плотность, но слабее объясняет контекст.",
      },
    ],
  },
  {
    id: "navigation-semantics",
    stage: "clarity",
    severity: "MEDIUM",
    domain: "Accessibility",
    title: "Ссылки для переходов, кнопки для действий",
    source: "src/app/_components/ProjectsList.tsx:261, 372-380; src/app/page.tsx:27720-27731",
    current: "«Открыть», «Все проекты» и workload-переходы реализованы кнопками, хотя меняют URL.",
    why: "Кнопка не даёт привычные link-возможности: открыть в новой вкладке, скопировать адрес или использовать Cmd/Ctrl-click.",
    evidence: "Source показывает router.push/window.location внутри button; runtime accessibility tree объявляет переходы кнопками.",
    options: [
      {
        id: "styled-links",
        title: "Визуально те же ссылки",
        summary: "Заменить только semantic element на Next Link/a href, сохранив текущий компактный вид.",
        tradeoff: "Минимальный визуальный diff и правильное browser behavior.",
        recommended: true,
      },
      {
        id: "linked-project-name",
        title: "Кликабельное имя проекта",
        summary: "Название проекта становится основной ссылкой, отдельная жёлтая кнопка «Открыть» исчезает.",
        tradeoff: "Строка спокойнее, но меняется выученный action pattern таблицы.",
      },
    ],
  },
  {
    id: "budget-mobile-toolbar",
    stage: "behavior",
    severity: "HIGH",
    domain: "Layout",
    title: "Budget toolbar без обрезанного текста",
    source: "src/app/page.tsx:25244-25324",
    current: "Desktop flex-row сохраняется на 390 px; helper text уезжает за правую границу и читается узкой вертикальной колонкой.",
    why: "Обычный текст и часть контекста скрыты; это не допустимый горизонтальный scroll двумерной таблицы.",
    evidence: "Runtime 390 px: helper rect right=448.23 при clientWidth=390; screenshot подтверждает clipping.",
    options: [
      {
        id: "stacked-toolbar",
        title: "Адаптивные строки",
        summary: "Заголовок/дата, затем actions, затем helper на полной ширине; на xl вернуть одну строку.",
        tradeoff: "Сохраняет весь текст и actions, но увеличивает высоту narrow view.",
        recommended: true,
      },
      {
        id: "help-disclosure",
        title: "Короткая справка",
        summary: "На narrow заменить длинный helper на «Как считается?» с раскрываемым пояснением.",
        tradeoff: "Компактнее, но прячет важное объяснение на один шаг глубже.",
      },
    ],
  },
  {
    id: "dialog-behavior",
    stage: "behavior",
    severity: "HIGH",
    domain: "Accessibility",
    title: "Предсказуемая модалка и управление фокусом",
    source: "src/app/_components/ProjectsList.tsx:533-574",
    current: "Custom overlay без dialog semantics, inert/focus trap, Escape-close и гарантированного возврата фокуса.",
    why: "Клавиатурный пользователь визуально остаётся в модалке, но фактический focus уже ходит по скрытому фону.",
    evidence: "Runtime: dialogCount=0; второй Shift+Tab попал на фоновую кнопку удаления; Escape не закрыл окно.",
    options: [
      {
        id: "native-dialog",
        title: "Нативный dialog",
        summary: "<dialog>.showModal(), встроенные trap/inert/Escape, initial focus и возврат к trigger.",
        tradeoff: "Меньше кода и платформенное поведение; потребуется общий wrapper для визуального стиля.",
        recommended: true,
      },
      {
        id: "shared-modal",
        title: "Shared accessible modal",
        summary: "Общий React-компонент с aria-modal, inert, focus loop, Escape и restore focus.",
        tradeoff: "Больше контроля и кода; выше стоимость поддержки и тестирования.",
      },
    ],
  },
];

export const createDefaultInterfaceReviewSelection = (): InterfaceReviewSelection => ({
  enabledItemIds: [],
  optionByItemId: Object.fromEntries(
    interfaceReviewItems.map((item) => [
      item.id,
      item.options.find((option) => option.recommended)?.id ?? item.options[0]?.id ?? "",
    ]),
  ),
});

export const normalizeInterfaceReviewSelection = (value: unknown): InterfaceReviewSelection => {
  const defaults = createDefaultInterfaceReviewSelection();
  if (!value || typeof value !== "object") return defaults;

  const candidate = value as Partial<InterfaceReviewSelection>;
  const validItemIds = new Set(interfaceReviewItems.map((item) => item.id));
  const enabledItemIds = Array.isArray(candidate.enabledItemIds)
    ? [...new Set(candidate.enabledItemIds.filter((id): id is string => typeof id === "string" && validItemIds.has(id)))]
    : [];

  const optionByItemId = { ...defaults.optionByItemId };
  if (candidate.optionByItemId && typeof candidate.optionByItemId === "object") {
    for (const item of interfaceReviewItems) {
      const optionId = candidate.optionByItemId[item.id];
      if (typeof optionId === "string" && item.options.some((option) => option.id === optionId)) {
        optionByItemId[item.id] = optionId;
      }
    }
  }

  return { enabledItemIds, optionByItemId };
};

export const buildInterfaceReviewBrief = (selection: InterfaceReviewSelection): string => {
  const normalized = normalizeInterfaceReviewSelection(selection);
  const enabled = new Set(normalized.enabledItemIds);
  const selectedItems = interfaceReviewItems.filter((item) => enabled.has(item.id));

  if (selectedItems.length === 0) {
    return "По design-review пока не выбрано ни одного изменения.";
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
    goal: "Реализовать выбранные улучшения интерфейса, кнопок и поведения без расширения согласованного scope.",
    reviewRoute: "/gant/design-review/",
    decisions,
  });
};

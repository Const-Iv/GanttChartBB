import { normalizeImportLookupKey } from "@/lib/import/columnResolver";

export type TimeDoctorTaskFamily =
  | "theses"
  | "slides-brief"
  | "slides"
  | "slides-review"
  | "slides-rework"
  | "video-edit"
  | "video-rework-methodist"
  | "video-rework-expert"
  | "video-review"
  | "generic";

export type TimeDoctorTitleRuleMatch = {
  courseNumber: string;
  lessonNumber: string;
  localTaskNumber: string | null;
  taskFamily: TimeDoctorTaskFamily;
  canonicalTaskName: string;
  canonicalGroupName: string;
  canonicalTaskKey: string;
  taskTailKey: string;
  legacyAliasKeys: string[];
  matchConfidence: "high" | "medium";
};

type TimeDoctorRuleDefinition = {
  taskFamily: TimeDoctorTaskFamily;
  matchers: string[];
  canonicalTaskName: (
    courseNumber: string,
    lessonNumber: string,
    localTaskNumber: string | null
  ) => string;
  legacyTaskNames: (
    courseNumber: string,
    lessonNumber: string,
    localTaskNumber: string | null
  ) => string[];
};

export const normalizeTimeDoctorTitleMatchKey = (value: string) =>
  normalizeImportLookupKey(value)
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

const buildLessonKey = (courseNumber: string, lessonNumber: string) => `${courseNumber}.${lessonNumber}`;

const buildStructuredLessonKey = (courseNumber: string, lessonNumber: string, localTaskNumber: string | null) =>
  localTaskNumber
    ? `${buildLessonKey(courseNumber, lessonNumber)}.${localTaskNumber}`
    : buildLessonKey(courseNumber, lessonNumber);

const buildLegacyTaskPrefix = (courseNumber: string, lessonNumber: string) =>
  `Ст. 1 К${buildLessonKey(courseNumber, lessonNumber)}`;

const buildCanonicalGroupName = (courseNumber: string, lessonNumber: string, localTaskNumber: string | null) =>
  localTaskNumber ? `Курс ${buildLessonKey(courseNumber, lessonNumber)}` : `Курс ${courseNumber}`;

const normalizeDisplayTaskTail = (value: string) =>
  value
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();

const buildCanonicalTaskName = (
  courseNumber: string,
  lessonNumber: string,
  localTaskNumber: string | null,
  taskTail: string
) => normalizeDisplayTaskTail(`${buildStructuredLessonKey(courseNumber, lessonNumber, localTaskNumber)} ${taskTail}`);

const RULE_DEFINITIONS: TimeDoctorRuleDefinition[] = [
  {
    taskFamily: "video-rework-expert",
    matchers: [
      "доработка видео эксперт",
      "правки эксперта",
      "доработка эксперт",
      "доработка монтаж эксп",
      "доработка монтаж эксперт",
    ],
    canonicalTaskName: (courseNumber, lessonNumber, localTaskNumber) =>
      buildCanonicalTaskName(courseNumber, lessonNumber, localTaskNumber, "Доработка монтаж Эксп."),
    legacyTaskNames: (courseNumber, lessonNumber) => [
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} Доработка монтаж Эксп.`,
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} Доработка видео Эксперт`,
    ],
  },
  {
    taskFamily: "video-rework-methodist",
    matchers: [
      "доработка видео методист",
      "доработка видео",
      "правки методиста",
      "доработка монтаж мет",
      "доработка монтаж методист",
    ],
    canonicalTaskName: (courseNumber, lessonNumber, localTaskNumber) =>
      buildCanonicalTaskName(courseNumber, lessonNumber, localTaskNumber, "Доработка монтаж Мет."),
    legacyTaskNames: (courseNumber, lessonNumber) => [
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} Доработка монтаж Мет.`,
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} Доработка видео Методист`,
    ],
  },
  {
    taskFamily: "slides-review",
    matchers: ["просмотр слайды", "проверка слайдов", "проверка слайды"],
    canonicalTaskName: (courseNumber, lessonNumber, localTaskNumber) =>
      buildCanonicalTaskName(courseNumber, lessonNumber, localTaskNumber, "Проверка слайды"),
    legacyTaskNames: (courseNumber, lessonNumber) => [
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} Проверка слайды`,
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} Просмотр слайды`,
    ],
  },
  {
    taskFamily: "slides-rework",
    matchers: ["доработка слайдов", "правки по слайдам", "доработка слайды"],
    canonicalTaskName: (courseNumber, lessonNumber, localTaskNumber) =>
      buildCanonicalTaskName(courseNumber, lessonNumber, localTaskNumber, "Доработка слайды"),
    legacyTaskNames: (courseNumber, lessonNumber) => [
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} Доработка слайды`,
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} Доработка слайдов`,
    ],
  },
  {
    taskFamily: "video-review",
    matchers: [
      "посмотреть видео",
      "проверка видео",
      "контроль монтажа",
      "готовое видео",
      "просмотр гот видео",
      "просмотр готового видео",
    ],
    canonicalTaskName: (courseNumber, lessonNumber, localTaskNumber) =>
      buildCanonicalTaskName(courseNumber, lessonNumber, localTaskNumber, "Проверка видео"),
    legacyTaskNames: (courseNumber, lessonNumber) => [
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} Проверка видео`,
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} Просмотр гот. видео`,
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} готовое видео`,
    ],
  },
  {
    taskFamily: "slides-brief",
    matchers: ["тз на слайды", "готовые сл", "тз слайды"],
    canonicalTaskName: (courseNumber, lessonNumber, localTaskNumber) =>
      buildCanonicalTaskName(courseNumber, lessonNumber, localTaskNumber, "ТЗ слайды"),
    legacyTaskNames: (courseNumber, lessonNumber) => [
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} ТЗ слайды`,
      `${buildLegacyTaskPrefix(courseNumber, lessonNumber)} ТЗ на слайды`,
    ],
  },
  {
    taskFamily: "video-edit",
    matchers: ["монтаж видео", "монтаж финальное видео", "черновой монтаж", "монтаж"],
    canonicalTaskName: (courseNumber, lessonNumber, localTaskNumber) =>
      buildCanonicalTaskName(courseNumber, lessonNumber, localTaskNumber, "Монтаж"),
    legacyTaskNames: (courseNumber, lessonNumber) => [`${buildLegacyTaskPrefix(courseNumber, lessonNumber)} Монтаж`],
  },
  {
    taskFamily: "theses",
    matchers: ["написание тезисов", "тезисы", "составление тезисов"],
    canonicalTaskName: (courseNumber, lessonNumber, localTaskNumber) =>
      buildCanonicalTaskName(courseNumber, lessonNumber, localTaskNumber, "тезисы"),
    legacyTaskNames: (courseNumber, lessonNumber) => [`${buildLegacyTaskPrefix(courseNumber, lessonNumber)} ТЕЗИСЫ`],
  },
  {
    taskFamily: "slides",
    matchers: ["создание слайдов", "слайды"],
    canonicalTaskName: (courseNumber, lessonNumber, localTaskNumber) =>
      buildCanonicalTaskName(courseNumber, lessonNumber, localTaskNumber, "Слайды"),
    legacyTaskNames: (courseNumber, lessonNumber) => [`${buildLegacyTaskPrefix(courseNumber, lessonNumber)} Слайды`],
  },
];

const extractTimeDoctorTitleParts = (value: string) => {
  const normalized = normalizeTimeDoctorTitleMatchKey(value);
  if (!normalized) return null;

  const triplePatterns = [
    /^ст\s+\d+\s+к\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/iu,
    /^к\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/iu,
    /^курс\s+(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/iu,
    /^(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/iu,
  ];

  for (const pattern of triplePatterns) {
    const match = normalized.match(pattern);
    if (!match) continue;
    const [, courseNumber, lessonNumber, localTaskNumber, taskTail] = match;
    if (!courseNumber || !lessonNumber || !localTaskNumber || !taskTail) continue;
    return {
      courseNumber,
      lessonNumber,
      localTaskNumber,
      taskTail: taskTail.trim(),
      normalized,
    };
  }

  const pairPatterns = [
    /^ст\s+\d+\s+к\s*(\d+)\s+(\d+)\s+(.+)$/iu,
    /^к\s*(\d+)\s+(\d+)\s+(.+)$/iu,
    /^курс\s+(\d+)\s+(\d+)\s+(.+)$/iu,
    /^(\d+)\s+(\d+)\s+(.+)$/iu,
  ];

  for (const pattern of pairPatterns) {
    const match = normalized.match(pattern);
    if (!match) continue;
    const [, courseNumber, lessonNumber, taskTail] = match;
    if (!courseNumber || !lessonNumber || !taskTail) continue;
    return {
      courseNumber,
      lessonNumber,
      localTaskNumber: null,
      taskTail: taskTail.trim(),
      normalized,
    };
  }

  return null;
};

const extractDisplayTaskTail = (value: string) => {
  const normalized = value.replace(/ё/g, "е").replace(/\s+/g, " ").trim();
  if (!normalized) return null;

  const triplePatterns = [
    /^(?:ст\.?\s*\d+\s+)?(?:к(?:урс)?\.?\s*)?(\d+)\s*\.\s*(\d+)\s*\.\s*(\d+)\s+(.+)$/iu,
    /^(?:ст\.?\s*\d+\s+)?(?:к(?:урс)?\.?\s*)?(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/iu,
  ];

  for (const pattern of triplePatterns) {
    const match = normalized.match(pattern);
    if (!match) continue;
    const [, , , , taskTail] = match;
    if (!taskTail) continue;
    return normalizeDisplayTaskTail(taskTail);
  }

  const patterns = [
    /^(?:ст\.?\s*\d+\s+)?(?:к(?:урс)?\.?\s*)?(\d+)\s*\.\s*(\d+)\s+(.+)$/iu,
    /^(?:ст\.?\s*\d+\s+)?(?:к(?:урс)?\.?\s*)?(\d+)\s+(\d+)\s+(.+)$/iu,
  ];

  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    if (!match) continue;
    const [, courseNumber, lessonNumber, taskTail] = match;
    if (!courseNumber || !lessonNumber || !taskTail) continue;
    return normalizeDisplayTaskTail(taskTail);
  }

  return null;
};

const buildStructuredTaskTail = ({
  lessonNumber,
  localTaskNumber,
  taskTail,
}: {
  lessonNumber: string;
  localTaskNumber: string | null;
  taskTail: string;
}) =>
  localTaskNumber
    ? normalizeDisplayTaskTail(`${lessonNumber}.${localTaskNumber} ${taskTail}`)
    : normalizeDisplayTaskTail(taskTail);

const buildReviewEquivalentKeys = (key: string) => {
  const keys = new Set<string>([key]);
  const add = (value: string) => {
    const normalized = normalizeTimeDoctorTitleMatchKey(value);
    if (normalized) keys.add(normalized);
  };

  Array.from(keys).forEach(current => {
    add(current.replace(/\bтз\s+на\s+слайды\b/giu, "тз слайды"));
    add(current.replace(/\bтз\s+слайды\b/giu, "тз на слайды"));
    add(current.replace(/\bактуализация\s+слайды\b/giu, "актуализация слайдов"));
    add(current.replace(/\bактуализация\s+слайдов\b/giu, "актуализация слайды"));
  });

  return Array.from(keys);
};

const addReviewEquivalentKeys = (keys: Set<string>, key: string) => {
  buildReviewEquivalentKeys(key).forEach(reviewKey => keys.add(reviewKey));
};

export const matchTimeDoctorTitleRule = (value: string): TimeDoctorTitleRuleMatch | null => {
  const extracted = extractTimeDoctorTitleParts(value);
  if (!extracted) return null;
  const displayTaskTail = extractDisplayTaskTail(value) || extracted.taskTail;
  const structuredTaskTail = buildStructuredTaskTail({
    lessonNumber: extracted.lessonNumber,
    localTaskNumber: extracted.localTaskNumber,
    taskTail: displayTaskTail,
  });

  const definition = RULE_DEFINITIONS.find((rule) => rule.matchers.includes(extracted.taskTail));
  if (!definition) {
    const structuredLessonKey = buildStructuredLessonKey(
      extracted.courseNumber,
      extracted.lessonNumber,
      extracted.localTaskNumber
    );
    const canonicalTaskName = buildCanonicalTaskName(
      extracted.courseNumber,
      extracted.lessonNumber,
      extracted.localTaskNumber,
      displayTaskTail
    );
    const canonicalGroupName = extracted.localTaskNumber
      ? `Курс ${buildLessonKey(extracted.courseNumber, extracted.lessonNumber)}`
      : `Курс ${extracted.courseNumber}`;
    const canonicalTaskKey = normalizeTimeDoctorTitleMatchKey(
      canonicalTaskName
    );
    const legacyAliasNames = extracted.localTaskNumber
      ? [
          `Курс ${canonicalTaskName}`,
          `Ст. 1 К${structuredLessonKey} ${displayTaskTail}`,
          `К${structuredLessonKey} ${displayTaskTail}`,
          `${structuredLessonKey} ${displayTaskTail}`,
        ]
      : [
          `Курс ${canonicalTaskName}`,
          `${buildLegacyTaskPrefix(extracted.courseNumber, extracted.lessonNumber)} ${displayTaskTail}`,
          `К${buildLessonKey(extracted.courseNumber, extracted.lessonNumber)} ${displayTaskTail}`,
          `${buildLessonKey(extracted.courseNumber, extracted.lessonNumber)} ${displayTaskTail}`,
        ];
    const legacyAliasKeys = legacyAliasNames.map((taskName) => normalizeTimeDoctorTitleMatchKey(taskName));

    return {
      courseNumber: extracted.courseNumber,
      lessonNumber: extracted.lessonNumber,
      localTaskNumber: extracted.localTaskNumber,
      taskFamily: "generic",
      canonicalTaskName,
      canonicalGroupName,
      canonicalTaskKey,
      taskTailKey: normalizeTimeDoctorTitleMatchKey(structuredTaskTail),
      legacyAliasKeys: Array.from(new Set(legacyAliasKeys)),
      matchConfidence: "medium",
    };
  }

  const canonicalTaskName = definition.canonicalTaskName(
    extracted.courseNumber,
    extracted.lessonNumber,
    extracted.localTaskNumber
  );
  const structuredLessonKey = buildStructuredLessonKey(
    extracted.courseNumber,
    extracted.lessonNumber,
    extracted.localTaskNumber
  );
  const legacyAliasNames = extracted.localTaskNumber
    ? [
        `Курс ${canonicalTaskName}`,
        `Ст. 1 К${structuredLessonKey} ${displayTaskTail}`,
        `К${structuredLessonKey} ${displayTaskTail}`,
        `${structuredLessonKey} ${displayTaskTail}`,
      ]
    : [
        `Курс ${canonicalTaskName}`,
        ...definition.legacyTaskNames(extracted.courseNumber, extracted.lessonNumber, extracted.localTaskNumber),
      ];
  const legacyAliasKeys = legacyAliasNames.map((taskName) => normalizeTimeDoctorTitleMatchKey(taskName));

  return {
    courseNumber: extracted.courseNumber,
    lessonNumber: extracted.lessonNumber,
    localTaskNumber: extracted.localTaskNumber,
    taskFamily: definition.taskFamily,
    canonicalTaskName,
    canonicalGroupName: buildCanonicalGroupName(
      extracted.courseNumber,
      extracted.lessonNumber,
      extracted.localTaskNumber
    ),
    canonicalTaskKey: normalizeTimeDoctorTitleMatchKey(canonicalTaskName),
    taskTailKey: normalizeTimeDoctorTitleMatchKey(structuredTaskTail),
    legacyAliasKeys: Array.from(new Set(legacyAliasKeys)),
    matchConfidence: "high",
  };
};

export const buildTimeDoctorTitleMatchKeys = (value: string) => {
  const normalized = normalizeTimeDoctorTitleMatchKey(value);
  if (!normalized) return [];

  const keys = new Set<string>([normalized]);
  const ruleMatch = matchTimeDoctorTitleRule(value);
  if (!ruleMatch) {
    addReviewEquivalentKeys(keys, normalized);
    return Array.from(keys);
  }

  addReviewEquivalentKeys(keys, normalized);
  addReviewEquivalentKeys(keys, ruleMatch.canonicalTaskKey);
  ruleMatch.legacyAliasKeys.forEach((key) => addReviewEquivalentKeys(keys, key));

  return Array.from(keys);
};

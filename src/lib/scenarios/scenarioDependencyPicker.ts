import type { ScenarioLine } from "@/lib/types";

export type ScenarioDependencyPickerOption = {
  id: string;
  taskLabel: string;
  epicLabel: string;
  courseLabel: string;
  fullLabel: string;
  isExternal: boolean;
  sourceIndex: number;
};

export type ScenarioDependencyPickerEpic = {
  id: string;
  label: string;
  order: number;
  sourceIndex: number;
  options: ScenarioDependencyPickerOption[];
};

export type ScenarioDependencyPickerCourse = {
  id: string;
  label: string;
  order: number;
  sourceIndex: number;
  isCurrent: boolean;
  epics: ScenarioDependencyPickerEpic[];
};

export type ScenarioDependencyPickerModel = {
  currentCourse: ScenarioDependencyPickerCourse | null;
  otherCourses: ScenarioDependencyPickerCourse[];
  selected: ScenarioDependencyPickerOption | null;
  hasMatches: boolean;
};

type BuildScenarioDependencyPickerModelInput = {
  lines: readonly ScenarioLine[];
  currentLineId: string;
  selectedLineId: string | null;
  query?: string;
  taskTypeNameById?: ReadonlyMap<string, string>;
  epicNameById?: ReadonlyMap<string, string>;
  courseNameById?: ReadonlyMap<string, string>;
};

const normalizedText = (value: string | undefined | null) => value?.trim() ?? "";

const resolveTaskLabel = (
  line: ScenarioLine,
  sourceIndex: number,
  taskTypeNameById: ReadonlyMap<string, string> | undefined
) =>
  normalizedText(line.title) ||
  normalizedText(taskTypeNameById?.get(line.taskTypeId)) ||
  normalizedText(line.taskTypeId) ||
  `Строка ${sourceIndex + 1}`;

const resolveCourseLabel = (
  line: ScenarioLine,
  courseNameById: ReadonlyMap<string, string> | undefined
) =>
  normalizedText(line.epicGroupName) ||
  (line.epicGroupId ? normalizedText(courseNameById?.get(line.epicGroupId)) : "") ||
  "Без курса";

const resolveEpicLabel = (
  line: ScenarioLine,
  epicNameById: ReadonlyMap<string, string> | undefined
) =>
  normalizedText(line.epicName) ||
  (line.epicId ? normalizedText(epicNameById?.get(line.epicId)) : "") ||
  "Без эпика";

const createGroupKey = (scope: "course" | "epic", id: string | undefined, label: string) =>
  id ? `${scope}:id:${id}` : `${scope}:label:${label.toLocaleLowerCase("ru")}`;

const compareStructuredOrder = <T extends { order: number; sourceIndex: number; label: string }>(left: T, right: T) => {
  const byOrder = left.order - right.order;
  if (byOrder !== 0) return byOrder;
  const bySource = left.sourceIndex - right.sourceIndex;
  if (bySource !== 0) return bySource;
  return left.label.localeCompare(right.label, "ru", { sensitivity: "base" });
};

const createCycleGuard = (lines: readonly ScenarioLine[]) => {
  const predecessorsByLineId = new Map(
    lines.map(line => [
      line.id,
      (line.dependencies ?? []).map(dependency => dependency.predecessorLineId),
    ])
  );

  return (dependentLineId: string, predecessorLineId: string) => {
    if (dependentLineId === predecessorLineId) return true;

    const visited = new Set<string>();
    const stack = [predecessorLineId];

    while (stack.length > 0) {
      const currentId = stack.pop();
      if (!currentId) continue;
      if (currentId === dependentLineId) return true;
      if (visited.has(currentId)) continue;
      visited.add(currentId);
      stack.push(...(predecessorsByLineId.get(currentId) ?? []));
    }

    return false;
  };
};

const collectCycleCandidateIds = (lines: readonly ScenarioLine[], dependentLineId: string) => {
  const dependentsByPredecessorId = new Map<string, string[]>();

  lines.forEach(line => {
    (line.dependencies ?? []).forEach(dependency => {
      const dependents = dependentsByPredecessorId.get(dependency.predecessorLineId) ?? [];
      dependents.push(line.id);
      dependentsByPredecessorId.set(dependency.predecessorLineId, dependents);
    });
  });

  const cycleCandidateIds = new Set<string>([dependentLineId]);
  const stack = [dependentLineId];

  while (stack.length > 0) {
    const currentId = stack.pop();
    if (!currentId) continue;

    (dependentsByPredecessorId.get(currentId) ?? []).forEach(dependentId => {
      if (cycleCandidateIds.has(dependentId)) return;
      cycleCandidateIds.add(dependentId);
      stack.push(dependentId);
    });
  }

  return cycleCandidateIds;
};

export const wouldCreateScenarioDependencyCycle = (
  lines: readonly ScenarioLine[],
  dependentLineId: string,
  predecessorLineId: string
) => createCycleGuard(lines)(dependentLineId, predecessorLineId);

export const buildScenarioDependencyPickerModel = ({
  lines,
  currentLineId,
  selectedLineId,
  query = "",
  taskTypeNameById,
  epicNameById,
  courseNameById,
}: BuildScenarioDependencyPickerModelInput): ScenarioDependencyPickerModel => {
  const currentLine = lines.find(line => line.id === currentLineId) ?? null;
  const searchValue = query.trim().toLocaleLowerCase("ru");
  const cycleCandidateIds = collectCycleCandidateIds(lines, currentLineId);
  const currentCourseLabel = currentLine
    ? resolveCourseLabel(currentLine, courseNameById)
    : "Без курса";
  const currentCourseId = createGroupKey(
    "course",
    currentLine?.epicGroupId,
    currentCourseLabel
  );

  const optionByLineId = new Map<string, ScenarioDependencyPickerOption>();
  lines.forEach((line, sourceIndex) => {
    const courseLabel = resolveCourseLabel(line, courseNameById);
    const epicLabel = resolveEpicLabel(line, epicNameById);
    const taskLabel = resolveTaskLabel(line, sourceIndex, taskTypeNameById);
    optionByLineId.set(line.id, {
      id: line.id,
      taskLabel,
      epicLabel,
      courseLabel,
      fullLabel: `${courseLabel} → ${epicLabel} → ${taskLabel}`,
      isExternal: createGroupKey("course", line.epicGroupId, courseLabel) !== currentCourseId,
      sourceIndex,
    });
  });

  const courses = new Map<string, ScenarioDependencyPickerCourse>();
  const epicsByCourseId = new Map<string, Map<string, ScenarioDependencyPickerEpic>>();

  lines.forEach((line, sourceIndex) => {
    if (cycleCandidateIds.has(line.id)) return;

    const option = optionByLineId.get(line.id);
    if (!option || (searchValue && !option.fullLabel.toLocaleLowerCase("ru").includes(searchValue))) return;

    const courseId = createGroupKey("course", line.epicGroupId, option.courseLabel);
    const course = courses.get(courseId) ?? {
      id: courseId,
      label: option.courseLabel,
      order: line.epicGroupOrder ?? Number.MAX_SAFE_INTEGER,
      sourceIndex,
      isCurrent: courseId === currentCourseId,
      epics: [],
    };
    if (!courses.has(courseId)) {
      courses.set(courseId, course);
      epicsByCourseId.set(courseId, new Map());
    }

    const epicId = createGroupKey("epic", line.epicId, option.epicLabel);
    const epicsById = epicsByCourseId.get(courseId);
    let epic = epicsById?.get(epicId);
    if (!epic) {
      epic = {
        id: epicId,
        label: option.epicLabel,
        order: line.epicTypeOrder ?? Number.MAX_SAFE_INTEGER,
        sourceIndex,
        options: [],
      };
      course.epics.push(epic);
      epicsById?.set(epicId, epic);
    }
    epic.options.push(option);
  });

  courses.forEach(course => course.epics.sort(compareStructuredOrder));

  const currentCourse = courses.get(currentCourseId) ?? null;
  const otherCourses = [...courses.values()]
    .filter(course => !course.isCurrent)
    .sort(compareStructuredOrder);

  return {
    currentCourse,
    otherCourses,
    selected: selectedLineId ? optionByLineId.get(selectedLineId) ?? null : null,
    hasMatches: Boolean(currentCourse || otherCourses.length > 0),
  };
};

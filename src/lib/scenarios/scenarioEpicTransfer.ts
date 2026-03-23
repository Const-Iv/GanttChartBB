import type { EpicTemplate, ScenarioEpic, ScenarioLine } from "@/lib/types";

const LEGACY_DEFAULT_GROUP_ID = "scenario-group-1";
const LEGACY_DEFAULT_GROUP_NAME = "Группа 1";
const LEGACY_DEFAULT_EPIC_NAME = "Эпик";
const LEGACY_DEFAULT_TASK_NAME = "Задача";

const normalizeText = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

const normalizeOrder = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const normalizeUnits = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value));
};

const resolveLegacyEpicTemplate = (
  lines: ScenarioLine[],
  templates: EpicTemplate[]
): EpicTemplate | null => {
  if (lines.length === 0 || templates.length === 0) return null;

  const matched = templates.find(template => {
    if (!Array.isArray(template.tasks) || template.tasks.length !== lines.length) return false;
    return template.tasks.every((task, index) => {
      const line = lines[index];
      if (!line) return false;
      const templateTaskTypeId = normalizeText(task.taskTypeId);
      if (!templateTaskTypeId) return true;
      return templateTaskTypeId === normalizeText(line.taskTypeId);
    });
  });

  return matched ?? null;
};

type ScenarioEpicAccumulator = {
  id: string;
  lines: ScenarioLine[];
  firstLineIndex: number;
};

export type ScenarioEpicGroupMeta = {
  id: string;
  name: string;
  order: number;
};

export type ScenarioTransferEpicMeta = {
  id: string;
  name: string;
  groupId: string;
  groupName: string;
  groupOrder: number;
  typeOrder: number;
  lineIds: string[];
  maxUnitCount: number;
};

export type ScenarioTransferGroupMeta = {
  id: string;
  name: string;
  order: number;
  transferNumber: number;
  epics: ScenarioTransferEpicMeta[];
};

export type ScenarioTransferStructure = {
  groups: ScenarioTransferGroupMeta[];
  orphanLineIds: string[];
};

const formatTransferredOrdinal = (groupNumber: number, epicIndex: number): string => {
  const safeGroup = Number.isFinite(groupNumber) && groupNumber > 0 ? Math.floor(groupNumber) : 1;
  const safeEpic = Number.isFinite(epicIndex) && epicIndex > 0 ? Math.floor(epicIndex) : 1;
  return `${safeGroup}.${safeEpic}`;
};

const extractTransferNumberFromGroupName = (groupName: string): number | null => {
  const match = normalizeText(groupName).match(/(\d+)(?!.*\d)/);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const resolveScenarioTransferGroupNumber = (groupName: string, groupOrder: number): number => {
  const explicitNumber = extractTransferNumberFromGroupName(groupName);
  if (explicitNumber) return explicitNumber;
  return Number.isFinite(groupOrder) && groupOrder >= 0 ? Math.floor(groupOrder) + 1 : 1;
};

export const formatTransferredEpicName = (
  epicName: string,
  groupNumber: number,
  epicIndex: number
): string => {
  const safeName = normalizeText(epicName) || LEGACY_DEFAULT_EPIC_NAME;
  const numberMarker = safeName.endsWith("№") ? "" : " №";
  return `${safeName}${numberMarker} ${formatTransferredOrdinal(groupNumber, epicIndex)}`;
};

export const formatTransferredTaskName = (
  taskName: string,
  groupNumber: number,
  epicIndex: number
): string => {
  const safeName = normalizeText(taskName) || LEGACY_DEFAULT_TASK_NAME;
  return `${formatTransferredOrdinal(groupNumber, epicIndex)} ${safeName}`;
};

export const createScenarioGroupBatch = (params: {
  baseName: string;
  count: number;
  startOrder: number;
}): ScenarioEpicGroupMeta[] => {
  const baseName = normalizeText(params.baseName);
  const safeBaseName = baseName || "Курс №";
  const safeCount = Math.max(0, Math.min(100, Math.floor(params.count)));
  const safeStartOrder = Math.max(0, Math.floor(params.startOrder));

  return Array.from({ length: safeCount }, (_, index) => {
    const groupNumber = safeStartOrder + index + 1;
    return {
      id: `scenario-group-${Date.now()}-${safeStartOrder}-${index}`,
      name: `${safeBaseName} ${groupNumber}`,
      order: safeStartOrder + index,
    };
  });
};

export const buildScenarioEpicsFromLines = (
  lines: ScenarioLine[],
  epicTemplates: EpicTemplate[]
): ScenarioEpic[] => {
  const epicAccumulators = new Map<string, ScenarioEpicAccumulator>();
  lines.forEach((line, index) => {
    const epicId = normalizeText(line.epicId);
    if (!epicId) return;
    const existing = epicAccumulators.get(epicId);
    if (existing) {
      existing.lines.push(line);
      return;
    }
    epicAccumulators.set(epicId, {
      id: epicId,
      lines: [line],
      firstLineIndex: index,
    });
  });

  const sortedAccumulators = Array.from(epicAccumulators.values()).sort(
    (left, right) => left.firstLineIndex - right.firstLineIndex
  );

  const nextTypeOrderByGroupId = new Map<string, number>();
  const reconstructed: ScenarioEpic[] = sortedAccumulators.map(accumulator => {
    const lineWithMeta = accumulator.lines.find(line => normalizeText(line.epicName) || normalizeText(line.epicGroupId));
    const firstLine = lineWithMeta ?? accumulator.lines[0];

    const groupId = normalizeText(firstLine?.epicGroupId) || LEGACY_DEFAULT_GROUP_ID;
    const groupName = normalizeText(firstLine?.epicGroupName) || LEGACY_DEFAULT_GROUP_NAME;
    const groupOrder = normalizeOrder(firstLine?.epicGroupOrder, 0);
    const explicitTypeOrder = firstLine?.epicTypeOrder;
    const fallbackTypeOrder = nextTypeOrderByGroupId.get(groupId) ?? 0;
    const typeOrder = normalizeOrder(explicitTypeOrder, fallbackTypeOrder);
    nextTypeOrderByGroupId.set(groupId, Math.max(fallbackTypeOrder, typeOrder) + 1);

    const explicitName = normalizeText(firstLine?.epicName);
    const matchedTemplate = resolveLegacyEpicTemplate(accumulator.lines, epicTemplates);
    const resolvedName = explicitName || normalizeText(matchedTemplate?.name) || LEGACY_DEFAULT_EPIC_NAME;

    return {
      id: accumulator.id,
      name: resolvedName,
      templateId: matchedTemplate?.id,
      isCollapsed: false,
      groupId,
      groupName,
      groupOrder,
      typeOrder,
    };
  });

  return reconstructed.sort((left, right) => {
    const byGroupOrder = normalizeOrder(left.groupOrder, 0) - normalizeOrder(right.groupOrder, 0);
    if (byGroupOrder !== 0) return byGroupOrder;
    const byGroupName = normalizeText(left.groupName).localeCompare(normalizeText(right.groupName), "ru", {
      sensitivity: "base",
    });
    if (byGroupName !== 0) return byGroupName;
    const byTypeOrder = normalizeOrder(left.typeOrder, 0) - normalizeOrder(right.typeOrder, 0);
    if (byTypeOrder !== 0) return byTypeOrder;
    return normalizeText(left.name).localeCompare(normalizeText(right.name), "ru", { sensitivity: "base" });
  });
};

export const buildScenarioEpicGroupsFromEpics = (epics: ScenarioEpic[]): ScenarioEpicGroupMeta[] => {
  const groupsById = new Map<string, ScenarioEpicGroupMeta>();
  epics.forEach((epic, index) => {
    const groupId = normalizeText(epic.groupId) || LEGACY_DEFAULT_GROUP_ID;
    const groupName = normalizeText(epic.groupName) || LEGACY_DEFAULT_GROUP_NAME;
    const groupOrder = normalizeOrder(epic.groupOrder, index);
    const existing = groupsById.get(groupId);
    if (!existing) {
      groupsById.set(groupId, {
        id: groupId,
        name: groupName,
        order: groupOrder,
      });
      return;
    }
    if (!normalizeText(existing.name) && groupName) {
      existing.name = groupName;
    }
    existing.order = Math.min(existing.order, groupOrder);
  });

  return Array.from(groupsById.values()).sort((left, right) => left.order - right.order);
};

export const buildScenarioTransferStructure = (
  lines: ScenarioLine[],
  epics: ScenarioEpic[]
): ScenarioTransferStructure => {
  const linesByEpicId = new Map<string, ScenarioLine[]>();
  const orphanLineIds: string[] = [];

  lines.forEach(line => {
    const lineId = normalizeText(line.id);
    if (!lineId) return;
    const epicId = normalizeText(line.epicId);
    if (!epicId) {
      orphanLineIds.push(lineId);
      return;
    }
    const list = linesByEpicId.get(epicId) ?? [];
    list.push(line);
    linesByEpicId.set(epicId, list);
  });

  const sortedEpics = [...epics].sort((left, right) => {
    const byGroup = normalizeOrder(left.groupOrder, 0) - normalizeOrder(right.groupOrder, 0);
    if (byGroup !== 0) return byGroup;
    const byType = normalizeOrder(left.typeOrder, 0) - normalizeOrder(right.typeOrder, 0);
    if (byType !== 0) return byType;
    return normalizeText(left.name).localeCompare(normalizeText(right.name), "ru", { sensitivity: "base" });
  });

  const groupsById = new Map<string, ScenarioTransferGroupMeta>();

  sortedEpics.forEach((epic, epicIndex) => {
    const epicId = normalizeText(epic.id);
    if (!epicId) return;
    const epicLines = linesByEpicId.get(epicId) ?? [];
    if (epicLines.length === 0) return;

    const groupId = normalizeText(epic.groupId) || normalizeText(epicLines[0]?.epicGroupId) || LEGACY_DEFAULT_GROUP_ID;
    const groupName =
      normalizeText(epic.groupName) || normalizeText(epicLines[0]?.epicGroupName) || LEGACY_DEFAULT_GROUP_NAME;
    const groupOrder = normalizeOrder(epic.groupOrder, epicIndex);

    const group = groupsById.get(groupId) ?? {
      id: groupId,
      name: groupName,
      order: groupOrder,
      transferNumber: resolveScenarioTransferGroupNumber(groupName, groupOrder),
      epics: [],
    };

    if (!groupsById.has(groupId)) {
      groupsById.set(groupId, group);
    }

    const epicName = normalizeText(epic.name) || normalizeText(epicLines[0]?.epicName) || LEGACY_DEFAULT_EPIC_NAME;
    const lineIds = epicLines.map(line => normalizeText(line.id)).filter(Boolean);
    const maxUnitCount = epicLines.reduce((maxValue, line) => Math.max(maxValue, normalizeUnits(line.units)), 0);

    group.epics.push({
      id: epicId,
      name: epicName,
      groupId,
      groupName: group.name,
      groupOrder: group.order,
      typeOrder: normalizeOrder(epic.typeOrder, 0),
      lineIds,
      maxUnitCount,
    });
  });

  const groups = Array.from(groupsById.values())
    .sort((left, right) => left.order - right.order)
    .map(group => ({
      ...group,
      epics: [...group.epics].sort((left, right) => {
        const byTypeOrder = left.typeOrder - right.typeOrder;
        if (byTypeOrder !== 0) return byTypeOrder;
        return left.name.localeCompare(right.name, "ru", { sensitivity: "base" });
      }),
    }));

  return {
    groups,
    orphanLineIds,
  };
};

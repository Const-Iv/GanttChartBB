import type { ScenarioLine } from "@/lib/types";

export const getScenarioUnitKey = (lineId: string, unitIndex: number): string =>
  `${lineId}-${unitIndex}`;

export const SCENARIO_ACTIVE_BLOCK_LIMIT_PER_RESOURCE = 5;
export const SCENARIO_MIN_ACTIVE_BLOCK_LIMIT_PER_RESOURCE = 1;
export const SCENARIO_MAX_ACTIVE_BLOCK_LIMIT_PER_RESOURCE = 50;

export type ScenarioSchedulingPolicy = {
  activeBlockLimitPerResource?: number | null;
  interchangeableRoleIds?: string[] | null;
};

export const normalizeScenarioActiveBlockLimit = (value: unknown): number => {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return SCENARIO_ACTIVE_BLOCK_LIMIT_PER_RESOURCE;
  return Math.min(
    SCENARIO_MAX_ACTIVE_BLOCK_LIMIT_PER_RESOURCE,
    Math.max(SCENARIO_MIN_ACTIVE_BLOCK_LIMIT_PER_RESOURCE, Math.round(parsed))
  );
};

export const normalizeScenarioInterchangeableRoleIds = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return [...new Set(
    value
      .filter((roleId): roleId is string => typeof roleId === "string")
      .map((roleId) => roleId.trim())
      .filter(Boolean)
  )].sort();
};

export type ScenarioUnitOrderMetadata = {
  blockKey: string | null;
  blockOrder: number | null;
  sequenceOrder: number | null;
  lineOrder: number;
};

export type ScenarioUnitOrderPlan = {
  orderByUnitKey: Map<string, number>;
  metadataByUnitKey: Map<string, ScenarioUnitOrderMetadata>;
};

type ScenarioLineOrderItem = {
  line: ScenarioLine;
  lineIndex: number;
  unitCount: number;
};

type ScenarioEpicOrderGroup = {
  id: string;
  groupName: string;
  groupOrder: number;
  typeOrder: number;
  epicName: string;
  firstLineIndex: number;
  lines: ScenarioLineOrderItem[];
  maxUnitCount: number;
};

type ScenarioUnitOrderBlock = {
  blockKey: string;
  units: Array<{ key: string; lineIndex: number }>;
};

const normalizeText = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

const normalizeOrder = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

export const buildScenarioUnitOrderPlan = (
  lines: ScenarioLine[],
  getUnitCount: (line: ScenarioLine) => number
): ScenarioUnitOrderPlan => {
  const orderByUnitKey = new Map<string, number>();
  const metadataByUnitKey = new Map<string, ScenarioUnitOrderMetadata>();
  const epicGroupsById = new Map<string, ScenarioEpicOrderGroup>();

  lines.forEach((line, lineIndex) => {
    const unitCount = getUnitCount(line);
    for (let unitIndex = 0; unitIndex < unitCount; unitIndex += 1) {
      metadataByUnitKey.set(getScenarioUnitKey(line.id, unitIndex), {
        blockKey: null,
        blockOrder: null,
        sequenceOrder: null,
        lineOrder: lineIndex,
      });
    }
  });

  lines.forEach((line, lineIndex) => {
    const epicId = normalizeText(line.epicId);
    if (!epicId) return;

    const unitCount = getUnitCount(line);
    if (unitCount <= 0) return;

    const existing = epicGroupsById.get(epicId);
    if (existing) {
      existing.lines.push({ line, lineIndex, unitCount });
      existing.maxUnitCount = Math.max(existing.maxUnitCount, unitCount);
      existing.firstLineIndex = Math.min(existing.firstLineIndex, lineIndex);
      existing.groupOrder = Math.min(existing.groupOrder, normalizeOrder(line.epicGroupOrder, existing.groupOrder));
      existing.typeOrder = Math.min(existing.typeOrder, normalizeOrder(line.epicTypeOrder, existing.typeOrder));
      return;
    }

    epicGroupsById.set(epicId, {
      id: epicId,
      groupName: normalizeText(line.epicGroupName),
      groupOrder: normalizeOrder(line.epicGroupOrder, lineIndex),
      typeOrder: normalizeOrder(line.epicTypeOrder, lineIndex),
      epicName: normalizeText(line.epicName),
      firstLineIndex: lineIndex,
      lines: [{ line, lineIndex, unitCount }],
      maxUnitCount: unitCount,
    });
  });

  const orderedEpicGroups = [...epicGroupsById.values()].sort((left, right) => {
    const byGroupOrder = left.groupOrder - right.groupOrder;
    if (byGroupOrder !== 0) return byGroupOrder;
    const byGroupName = left.groupName.localeCompare(right.groupName, "ru", { sensitivity: "base" });
    if (byGroupName !== 0) return byGroupName;
    const byTypeOrder = left.typeOrder - right.typeOrder;
    if (byTypeOrder !== 0) return byTypeOrder;
    const byEpicName = left.epicName.localeCompare(right.epicName, "ru", { sensitivity: "base" });
    if (byEpicName !== 0) return byEpicName;
    return left.firstLineIndex - right.firstLineIndex;
  });

  const blocks: ScenarioUnitOrderBlock[] = [];
  orderedEpicGroups.forEach((epicGroup) => {
    const orderedLines = [...epicGroup.lines].sort((left, right) => left.lineIndex - right.lineIndex);
    for (let unitIndex = 0; unitIndex < epicGroup.maxUnitCount; unitIndex += 1) {
      const units = orderedLines
        .filter((item) => unitIndex < item.unitCount)
        .map((item) => ({
          key: getScenarioUnitKey(item.line.id, unitIndex),
          lineIndex: item.lineIndex,
      }));
      if (units.length > 0) {
        blocks.push({
          blockKey: `${epicGroup.id}:${unitIndex}`,
          units,
        });
      }
    }
  });

  blocks.forEach((block, blockIndex) => {
    block.units.forEach((unit, unitIndex) => {
      const sequenceOrder = blockIndex * 100_000 + unitIndex;
      orderByUnitKey.set(unit.key, sequenceOrder);
      metadataByUnitKey.set(unit.key, {
        blockKey: block.blockKey,
        blockOrder: blockIndex,
        sequenceOrder,
        lineOrder: unit.lineIndex,
      });
    });
  });

  return {
    orderByUnitKey,
    metadataByUnitKey,
  };
};

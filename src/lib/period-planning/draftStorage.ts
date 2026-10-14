import type { PeriodPlanApprovalPreview } from "@/lib/api";
import type { PeriodPlanningBudgetSource } from "@/lib/period-planning/budgetBreakdown";
import type { PeriodPlanningDecisionGroupId } from "@/lib/period-planning/decisionCockpit";
import type {
  PeriodPlanningAvailabilityDraft,
  PeriodPlanningAvailabilityType,
  PeriodPlanningBudgetRow,
  PeriodPlanningFreezeMode,
  PeriodPlanningKind,
  PeriodPlanningPreview,
  PeriodPlanningRequest,
} from "@/lib/period-planning/types";

export const PERIOD_PLANNING_DRAFT_STORAGE_SCHEMA_VERSION = 2 as const;

export type PeriodPlanningDraftInput = {
  kind: PeriodPlanningKind;
  activeBlockLimitPerResource?: number;
  selectedPeriodId: string;
  customStartDate: string | null;
  customEndDate: string | null;
  budgetTotal: number;
  budgetRows: PeriodPlanningBudgetRow[];
  budgetSource: PeriodPlanningBudgetSource;
  freezeMode: PeriodPlanningFreezeMode;
  availabilityDrafts: PeriodPlanningAvailabilityDraft[];
  draftResourceId: string;
  draftStartDate: string | null;
  draftEndDate: string | null;
  draftType: PeriodPlanningAvailabilityType;
};

export type PeriodPlanningDraftPreviewSession = {
  request: PeriodPlanningRequest;
  previewHash: string;
  inputHash: string | null;
  sourceProjectRevision: number;
  sourceStateHash: string | null;
  candidateStateHash: string | null;
  comparisonHash: string | null;
  idempotencyKey: string;
  previewFingerprint: string;
};

export type PeriodPlanningDraftUi = {
  dataList?: import("./dataIssueNavigation").PlanningDataListState;
  dialogOpen: boolean;
  comparisonOpen: boolean;
  versionName: string;
  approvalReason: string;
  selectedGroupId: PeriodPlanningDecisionGroupId | null;
  selectedTaskId: string | null;
  visibleRowLimits: Partial<Record<PeriodPlanningDecisionGroupId, number>>;
  bodyScrollTop: number | null;
  registryScrollTop: number | null;
  detailScrollTop: number | null;
};

export type PeriodPlanningDraftV1 = {
  schemaVersion: typeof PERIOD_PLANNING_DRAFT_STORAGE_SCHEMA_VERSION;
  projectId: string;
  savedAt: string;
  input: PeriodPlanningDraftInput;
  previewSession: PeriodPlanningDraftPreviewSession | null;
  ui: PeriodPlanningDraftUi;
};

type DraftCreateInput = Omit<PeriodPlanningDraftV1, "schemaVersion" | "savedAt"> & {
  savedAt?: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isFiniteNonNegative = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const isActiveBlockLimit = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 50;

const isNullableString = (value: unknown): value is string | null =>
  value === null || typeof value === "string";

const isDateKey = (value: unknown): value is string | null => {
  if (value === null) return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
};

const isKind = (value: unknown): value is PeriodPlanningKind =>
  value === "week" || value === "cycle" || value === "quarter" || value === "custom";

const isFreezeMode = (value: unknown): value is PeriodPlanningFreezeMode =>
  value === "boundary" || value === "status";

const isBudgetSource = (value: unknown): value is PeriodPlanningBudgetSource =>
  value === "planned" || value === "manual";

const isAvailabilityType = (value: unknown): value is PeriodPlanningAvailabilityType =>
  value === "vacation" || value === "sick" || value === "dayoff";

const isGroupId = (value: unknown): value is PeriodPlanningDecisionGroupId =>
  value === "inside_period" || value === "after_period";

const normalizeVisibleRowLimits = (
  value: unknown,
): Partial<Record<PeriodPlanningDecisionGroupId, number>> | null => {
  if (!isRecord(value)) return null;
  const normalized: Partial<Record<PeriodPlanningDecisionGroupId, number>> = {};
  for (const groupId of ["inside_period", "after_period"] as const) {
    const limit = value[groupId];
    if (limit === undefined) continue;
    if (!Number.isFinite(limit) || typeof limit !== "number" || limit < 1) return null;
    normalized[groupId] = Math.floor(limit);
  }
  return normalized;
};

const normalizeScrollTop = (value: unknown): number | null | undefined => {
  if (value === null) return null;
  if (!isFiniteNonNegative(value)) return undefined;
  return value;
};

const isBudgetRow = (value: unknown): value is PeriodPlanningBudgetRow =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.label === "string" &&
  isDateKey(value.startDate) && value.startDate !== null &&
  isDateKey(value.endDate) && value.endDate !== null &&
  isFiniteNonNegative(value.budget);

const isAvailabilityDraft = (value: unknown): value is PeriodPlanningAvailabilityDraft =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.resourceId === "string" &&
  isDateKey(value.startDate) && value.startDate !== null &&
  isDateKey(value.endDate) && value.endDate !== null &&
  isAvailabilityType(value.type) &&
  (value.description === undefined || typeof value.description === "string");

const isRequest = (value: unknown): value is PeriodPlanningRequest => {
  if (!isRecord(value) || !isKind(value.kind) || !isFreezeMode(value.freezeMode)) return false;
  if (value.activeBlockLimitPerResource !== undefined && !isActiveBlockLimit(value.activeBlockLimitPerResource)) return false;
  if (!isRecord(value.range) || !isKind(value.range.kind)) return false;
  if (
    typeof value.range.id !== "string" ||
    typeof value.range.label !== "string" ||
    !isDateKey(value.range.startDate) || value.range.startDate === null ||
    !isDateKey(value.range.endDate) || value.range.endDate === null ||
    !isDateKey(value.freezeBoundary) || value.freezeBoundary === null
  ) return false;
  return Array.isArray(value.budgetRows) && value.budgetRows.every(isBudgetRow) &&
    Array.isArray(value.availabilityDrafts) && value.availabilityDrafts.every(isAvailabilityDraft);
};

const normalizeInput = (value: unknown): PeriodPlanningDraftInput | null => {
  if (!isRecord(value)) return null;
  if (
    !isKind(value.kind) ||
    (value.activeBlockLimitPerResource !== undefined && !isActiveBlockLimit(value.activeBlockLimitPerResource)) ||
    typeof value.selectedPeriodId !== "string" ||
    !isDateKey(value.customStartDate) ||
    !isDateKey(value.customEndDate) ||
    !isFiniteNonNegative(value.budgetTotal) ||
    !Array.isArray(value.budgetRows) ||
    !value.budgetRows.every(isBudgetRow) ||
    !isBudgetSource(value.budgetSource) ||
    !isFreezeMode(value.freezeMode) ||
    !Array.isArray(value.availabilityDrafts) ||
    !value.availabilityDrafts.every(isAvailabilityDraft) ||
    typeof value.draftResourceId !== "string" ||
    !isDateKey(value.draftStartDate) ||
    !isDateKey(value.draftEndDate) ||
    !isAvailabilityType(value.draftType)
  ) return null;
  const input = { ...value };
  delete input.noAbsencesConfirmed;
  delete input.noAbsencesConfirmedRangeKey;
  return input as unknown as PeriodPlanningDraftInput;
};

const normalizeUi = (value: unknown): PeriodPlanningDraftUi | null => {
  if (!isRecord(value)) return null;
  const visibleRowLimits = normalizeVisibleRowLimits(value.visibleRowLimits);
  const bodyScrollTop = normalizeScrollTop(value.bodyScrollTop);
  const registryScrollTop = normalizeScrollTop(value.registryScrollTop);
  const detailScrollTop = normalizeScrollTop(value.detailScrollTop);
  const list = value.dataList;
  const dataList = isRecord(list) && typeof list.search === "string" &&
    typeof list.limit === "number" && Number.isInteger(list.limit) && list.limit > 0 &&
    Array.isArray(list.collapsed) && list.collapsed.every((id: unknown) => typeof id === "string") &&
    typeof list.scrollTop === "number" && Number.isFinite(list.scrollTop) && list.scrollTop >= 0
    ? { search: list.search, limit: list.limit, collapsed: list.collapsed as string[], scrollTop: list.scrollTop,
      ...(typeof list.historyExpanded === "boolean" ? { historyExpanded: list.historyExpanded } : {}) } : undefined;
  if (
    typeof value.dialogOpen !== "boolean" ||
    typeof value.comparisonOpen !== "boolean" ||
    typeof value.versionName !== "string" ||
    typeof value.approvalReason !== "string" ||
    !(value.selectedGroupId === null || isGroupId(value.selectedGroupId)) ||
    !isNullableString(value.selectedTaskId) ||
    !visibleRowLimits ||
    bodyScrollTop === undefined ||
    registryScrollTop === undefined ||
    detailScrollTop === undefined
  ) return null;
  return {
    dialogOpen: value.dialogOpen,
    ...(dataList ? { dataList } : {}),
    comparisonOpen: value.comparisonOpen,
    versionName: value.versionName,
    approvalReason: value.approvalReason,
    selectedGroupId: value.selectedGroupId,
    selectedTaskId: value.selectedTaskId,
    visibleRowLimits,
    bodyScrollTop,
    registryScrollTop,
    detailScrollTop,
  };
};

const normalizePreviewSession = (value: unknown): PeriodPlanningDraftPreviewSession | null | undefined => {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  if (
    !isRequest(value.request) ||
    typeof value.previewHash !== "string" ||
    !isNullableString(value.inputHash) ||
    !Number.isInteger(value.sourceProjectRevision) ||
    !isNullableString(value.sourceStateHash) ||
    !isNullableString(value.candidateStateHash) ||
    !isNullableString(value.comparisonHash) ||
    typeof value.idempotencyKey !== "string" ||
    typeof value.previewFingerprint !== "string"
  ) return undefined;
  return value as PeriodPlanningDraftPreviewSession;
};

export const getPeriodPlanningDraftStorageKey = (projectId: string): string | null => {
  const normalized = projectId.trim();
  if (!normalized) return null;
  return `ganttbb:period-planning:draft:${encodeURIComponent(normalized)}:v${PERIOD_PLANNING_DRAFT_STORAGE_SCHEMA_VERSION}`;
};

export const createDefaultPeriodPlanningDraft = (input: DraftCreateInput): PeriodPlanningDraftV1 => ({
  ...input,
  projectId: input.projectId.trim(),
  schemaVersion: PERIOD_PLANNING_DRAFT_STORAGE_SCHEMA_VERSION,
  savedAt: input.savedAt ?? new Date().toISOString(),
});

export const normalizePeriodPlanningDraft = (
  value: unknown,
  expectedProjectId: string,
): PeriodPlanningDraftV1 | null => {
  if (!isRecord(value)) return null;
  const projectId = expectedProjectId.trim();
  if (
    value.schemaVersion !== PERIOD_PLANNING_DRAFT_STORAGE_SCHEMA_VERSION ||
    !projectId ||
    value.projectId !== projectId ||
    typeof value.savedAt !== "string"
  ) return null;
  const input = normalizeInput(value.input);
  const previewSession = normalizePreviewSession(value.previewSession);
  const ui = normalizeUi(value.ui);
  if (!input || previewSession === undefined || !ui) return null;
  return {
    schemaVersion: PERIOD_PLANNING_DRAFT_STORAGE_SCHEMA_VERSION,
    projectId,
    savedAt: value.savedAt,
    input,
    previewSession,
    ui,
  };
};

const getLocalStorage = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

export const readPeriodPlanningDraft = (projectId: string): PeriodPlanningDraftV1 | null => {
  const key = getPeriodPlanningDraftStorageKey(projectId);
  const storage = getLocalStorage();
  if (!key || !storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return normalizePeriodPlanningDraft(JSON.parse(raw), projectId);
  } catch {
    return null;
  }
};

export const readPeriodPlanningComparisonDraftSession = (
  projectId: string,
): { projectId: string; rangeLabel: string } | null => {
  const draft = readPeriodPlanningDraft(projectId);
  if (!draft?.ui.comparisonOpen || !draft.previewSession) return null;
  return { projectId: draft.projectId, rangeLabel: draft.previewSession.request.range.label };
};

export const writePeriodPlanningDraft = (draft: PeriodPlanningDraftV1): boolean => {
  const normalized = normalizePeriodPlanningDraft(draft, draft.projectId);
  const key = getPeriodPlanningDraftStorageKey(draft.projectId);
  const storage = getLocalStorage();
  if (!normalized || !key || !storage) return false;
  try {
    storage.setItem(key, JSON.stringify({ ...normalized, savedAt: new Date().toISOString() }));
    return true;
  } catch {
    return false;
  }
};

export const removePeriodPlanningDraft = (projectId: string): boolean => {
  const key = getPeriodPlanningDraftStorageKey(projectId);
  const storage = getLocalStorage();
  if (!key || !storage) return false;
  try {
    storage.removeItem(key);
    storage.removeItem(`${key}:source`);
    return true;
  } catch {
    return false;
  }
};

export const isRestoredPeriodPlanningPreviewFresh = ({
  session,
  preview,
  requestFingerprint,
  projectRevision,
  validatedApproval,
}: {
  session: PeriodPlanningDraftPreviewSession;
  preview: PeriodPlanningPreview;
  requestFingerprint: string;
  projectRevision: number;
  validatedApproval: PeriodPlanApprovalPreview;
}): boolean => {
  const application = preview.application;
  if (!application || !session.sourceStateHash || !session.candidateStateHash || !session.comparisonHash) return false;
  return session.previewFingerprint === requestFingerprint &&
    session.sourceProjectRevision === projectRevision &&
    session.previewHash === preview.previewHash &&
    application.manifest.previewHash === session.previewHash &&
    application.manifest.inputHash === session.inputHash &&
    validatedApproval.previewHash === session.previewHash &&
    validatedApproval.sourceProjectRevision === session.sourceProjectRevision &&
    validatedApproval.sourceStateHash === session.sourceStateHash &&
    validatedApproval.candidateStateHash === session.candidateStateHash &&
    validatedApproval.comparisonHash === session.comparisonHash;
};

export const patchPeriodPlanningDraftUi = (
  draft: PeriodPlanningDraftV1,
  patch: Partial<PeriodPlanningDraftUi>,
): PeriodPlanningDraftV1 => {
  const visibleRowLimits = patch.visibleRowLimits
    ? Object.fromEntries(
        Object.entries(patch.visibleRowLimits).filter(([, value]) =>
          typeof value === "number" && Number.isFinite(value) && value >= 1
        ).map(([key, value]) => [key, Math.floor(value!)]),
      ) as Partial<Record<PeriodPlanningDecisionGroupId, number>>
    : draft.ui.visibleRowLimits;
  const sanitizePatchedScroll = (value: number | null | undefined, current: number | null) =>
    value === undefined ? current : isFiniteNonNegative(value) ? value : null;
  return {
    ...draft,
    savedAt: new Date().toISOString(),
    ui: {
      ...draft.ui,
      ...patch,
      visibleRowLimits,
      bodyScrollTop: sanitizePatchedScroll(patch.bodyScrollTop, draft.ui.bodyScrollTop),
      registryScrollTop: sanitizePatchedScroll(patch.registryScrollTop, draft.ui.registryScrollTop),
      detailScrollTop: sanitizePatchedScroll(patch.detailScrollTop, draft.ui.detailScrollTop),
    },
  };
};

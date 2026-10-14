import { afterEach, describe, expect, it, vi } from "vitest";
import type { PeriodPlanApprovalPreview } from "@/lib/api";
import type {
  PeriodPlanningAvailabilityDraft,
  PeriodPlanningBudgetRow,
  PeriodPlanningFreezeMode,
  PeriodPlanningPreview,
  PeriodPlanningRequest,
} from "@/lib/period-planning/types";
import type { ProjectSnapshot } from "@/lib/types";

import {
  createDefaultPeriodPlanningDraft,
  getPeriodPlanningDraftStorageKey,
  isRestoredPeriodPlanningPreviewFresh,
  normalizePeriodPlanningDraft,
  patchPeriodPlanningDraftUi,
  PERIOD_PLANNING_DRAFT_STORAGE_SCHEMA_VERSION,
  readPeriodPlanningComparisonDraftSession,
  readPeriodPlanningDraft,
  removePeriodPlanningDraft,
  writePeriodPlanningDraft,
} from "@/lib/period-planning/draftStorage";

const createSnapshot = (): ProjectSnapshot => ({
  tasksData: [],
  groups: [],
  roles: [],
  taskTypes: [],
  workNorms: [],
  epicTemplates: [],
  resources: [],
  resourceRates: [],
  resourceLoads: [],
  resourcePayments: [],
  importHistory: [],
  serviceExpenses: [],
  assignments: [],
  resourceCalendars: [],
  reportingPeriods: [],
  weeklyProfile: null,
  weeklyReportHistory: [],
  weeklyReportLineConfig: [],
  projectStartDate: new Date("2026-08-11T00:00:00.000Z"),
  projectName: "MBA Rus",
});

const createRequest = (): PeriodPlanningRequest => ({
  kind: "cycle",
  range: {
    kind: "cycle",
    id: "cycle-1",
    label: "ОГ 26/27 · 1.1",
    startDate: "2026-08-11",
    endDate: "2026-08-17",
  },
  freezeMode: "boundary",
  freezeBoundary: "2026-08-11",
  budgetRows: [
    {
      id: "budget-1",
      label: "План",
      startDate: "2026-08-11",
      endDate: "2026-08-17",
      budget: 838.77,
    },
  ],
  availabilityDrafts: [
    {
      id: "draft-1",
      resourceId: "res-1",
      startDate: "2026-08-11",
      endDate: "2026-08-12",
      type: "vacation",
      description: "Отпуск: Ekaterina Krugliak",
    },
  ],
});

const createPreview = (): PeriodPlanningPreview => ({
  previewHash: "preview-hash",
  oldDeadline: "2026-09-16",
  newDeadline: "2026-09-18",
  calculationMode: "standard",
  calculationLineCount: 12,
  calculationIterationCount: 3,
  deadlineExplanation: {
    status: "extended",
    oldDeadline: "2026-09-16",
    newDeadline: "2026-09-18",
    deltaCalendarDays: 2,
    savedCalendarDays: 0,
    delayedCalendarDays: 2,
    recalculatedTaskCount: 4,
    movedEarlierCount: 0,
    movedLaterCount: 2,
    unchangedCount: 1,
    topEarlierTasks: [],
    topDelayedTasks: [],
    deadlineHolderTasks: [],
  },
  decisionReview: {
    agreementText: "Проверить риски перед утверждением",
    items: [
      { id: "deadline", label: "Срок", status: "warning", detail: "Сдвиг на 2 дня" },
      { id: "budget", label: "Бюджет", status: "ok", detail: "Без изменения" },
      { id: "scope", label: "Состав", status: "info", detail: "2 задачи изменены" },
    ],
  },
  budgetDiagnostics: [],
  bottleneck: null,
  recommendations: [],
  warnings: [],
  taskChanges: [],
  application: null,
  applyAllowed: true,
  applyBlockedReason: null,
  blockingErrors: [],
});

const createApprovalPreview = (): PeriodPlanApprovalPreview => ({
  formulaVersion: "period-plan-comparison/v1",
  previewHash: "preview-hash",
  sourceProjectRevision: 17,
  baseline: {
    source: "correct_version",
    versionId: "plan-1",
    versionName: "План 26/27",
    baselineId: "baseline-1",
    approvedAt: "2026-08-10T12:00:00.000Z",
    effectiveFrom: "2026-08-11T00:00:00.000Z",
  },
  sourceStateHash: "source-hash",
  candidateStateHash: "candidate-hash",
  comparisonHash: "comparison-hash",
  comparison: {
    formulaVersion: "period-plan-comparison/v1",
    range: {
      id: "cycle-1",
      kind: "cycle",
      label: "ОГ 26/27 · 1.1",
      startDate: "2026-08-11",
      endDate: "2026-08-17",
    },
    baselineDeadline: "2026-09-16",
    candidateDeadline: "2026-09-18",
    deadlineDeltaDays: 2,
    baselineTaskCount: 10,
    candidateTaskCount: 12,
    changedTaskCount: 2,
    addedTaskCount: 1,
    removedTaskCount: 0,
    movedEarlierCount: 0,
    movedLaterCount: 2,
    unchangedTaskCount: 8,
    baselinePlannedCost: 838.77,
    candidatePlannedCost: 838.77,
    plannedCostDelta: 0,
    baselineResourceCount: 8,
    candidateResourceCount: 8,
    affectedResourceCount: 2,
    taskDeltas: [],
  },
});

const createDraft = () =>
  createDefaultPeriodPlanningDraft({
    projectId: "project-1786000342062-hqh9h",
    input: {
      kind: "cycle",
      activeBlockLimitPerResource: 6,
      selectedPeriodId: "og-26-27-1-1",
      customStartDate: "2026-08-11",
      customEndDate: "2026-08-17",
      budgetTotal: 838.77,
      budgetRows: [
        {
          id: "budget-1",
          label: "План",
          startDate: "2026-08-11",
          endDate: "2026-08-17",
          budget: 838.77,
        },
      ] satisfies PeriodPlanningBudgetRow[],
      budgetSource: "planned",
      freezeMode: "boundary" satisfies PeriodPlanningFreezeMode,
      availabilityDrafts: [
        {
          id: "draft-1",
          resourceId: "res-1",
          startDate: "2026-08-11",
          endDate: "2026-08-12",
          type: "vacation",
          description: "Отпуск: Ekaterina Krugliak",
        } satisfies PeriodPlanningAvailabilityDraft,
      ],
      draftResourceId: "res-1",
      draftStartDate: "2026-08-11",
      draftEndDate: "2026-08-12",
      draftType: "vacation",
    },
    previewSession: {
      request: createRequest(),
      previewHash: "preview-hash",
      inputHash: "input-hash",
      sourceProjectRevision: 17,
      sourceStateHash: "source-hash",
      candidateStateHash: "candidate-hash",
      comparisonHash: "comparison-hash",
      idempotencyKey: "idempotency-key",
      previewFingerprint: "fingerprint-1",
    },
    ui: {
      dialogOpen: true,
      comparisonOpen: true,
      versionName: "План: ОГ 26/27 · 1.1",
      approvalReason: "Проверено с командой",
      selectedGroupId: "inside_period",
      selectedTaskId: "task-1",
      visibleRowLimits: {
        inside_period: 15,
        after_period: 7,
      },
      bodyScrollTop: 12,
      registryScrollTop: 8,
      detailScrollTop: 4,
    },
  });

describe("period planning draft storage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("exports a versioned project-scoped key and skips empty project ids", () => {
    expect(PERIOD_PLANNING_DRAFT_STORAGE_SCHEMA_VERSION).toBe(2);
    expect(getPeriodPlanningDraftStorageKey("project-1")).toBe(
      "ganttbb:period-planning:draft:project-1:v2",
    );
    expect(getPeriodPlanningDraftStorageKey("   ")).toBeNull();
  });

  it("preserves issue list position and rejects malformed optional list state without losing the draft", () => {
    const draft = createDraft();
    draft.ui.dataList = { search: "Остаток", limit: 60, collapsed: ["task:one"], scrollTop: 120, historyExpanded: true };
    expect(normalizePeriodPlanningDraft(JSON.parse(JSON.stringify(draft)), draft.projectId)?.ui.dataList).toEqual(draft.ui.dataList);
    const invalid = { ...draft, ui: { ...draft.ui, dataList: { ...draft.ui.dataList, limit: -1 } } };
    const restored = normalizePeriodPlanningDraft(invalid, draft.projectId);
    expect(restored).not.toBeNull();
    expect(restored?.ui.dataList).toBeUndefined();
  });

  it("roundtrips one compact project-local capsule and UI patching", () => {
    const draft = createDraft();
    const storage = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, value);
        },
        removeItem: (key: string) => {
          storage.delete(key);
        },
      },
    });

    expect(writePeriodPlanningDraft(draft)).toBe(true);
    const stored = readPeriodPlanningDraft("project-1786000342062-hqh9h");
    expect(stored).not.toBeNull();
    expect(stored?.projectId).toBe(draft.projectId);
    expect(stored?.input.activeBlockLimitPerResource).toBe(6);
    expect(stored?.previewSession?.previewHash).toBe(draft.previewSession?.previewHash);
    const draftKey = getPeriodPlanningDraftStorageKey(draft.projectId)!;
    expect(storage.get(draftKey)?.length).toBeLessThan(10_000);
    expect(storage.get(draftKey)).not.toContain("tasksData");
    expect(storage.get(draftKey)).not.toContain("importHistory");
    expect(storage.has(`${draftKey}:source`)).toBe(false);
    expect(readPeriodPlanningComparisonDraftSession(draft.projectId)).toEqual({
      projectId: draft.projectId,
      rangeLabel: "ОГ 26/27 · 1.1",
    });

    const patched = patchPeriodPlanningDraftUi(stored!, {
      dialogOpen: false,
      comparisonOpen: false,
      versionName: "План: обновлён",
      approvalReason: "Обновлённый комментарий",
      selectedGroupId: "after_period",
      selectedTaskId: null,
      visibleRowLimits: {
        inside_period: 23,
        after_period: Number.NaN,
      },
      bodyScrollTop: 100,
      registryScrollTop: -5,
      detailScrollTop: Number.POSITIVE_INFINITY,
    });

    expect(patched.ui.dialogOpen).toBe(false);
    expect(patched.ui.comparisonOpen).toBe(false);
    expect(patched.ui.versionName).toBe("План: обновлён");
    expect(patched.ui.approvalReason).toBe("Обновлённый комментарий");
    expect(patched.ui.selectedGroupId).toBe("after_period");
    expect(patched.ui.selectedTaskId).toBeNull();
    expect(patched.ui.visibleRowLimits).toEqual({ inside_period: 23 });
    expect(patched.ui.bodyScrollTop).toBe(100);
    expect(patched.ui.registryScrollTop).toBeNull();
    expect(patched.ui.detailScrollTop).toBeNull();
    expect(readPeriodPlanningComparisonDraftSession(draft.projectId)).toEqual({
      projectId: draft.projectId,
      rangeLabel: "ОГ 26/27 · 1.1",
    });

    expect(writePeriodPlanningDraft(patched)).toBe(true);
    expect(readPeriodPlanningComparisonDraftSession(draft.projectId)).toBeNull();

    expect(removePeriodPlanningDraft("project-1786000342062-hqh9h")).toBe(true);
    expect(readPeriodPlanningDraft("project-1786000342062-hqh9h")).toBeNull();
  });

  it("fails closed on malformed or mismatched stored payloads", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, value);
        },
        removeItem: (key: string) => {
          storage.delete(key);
        },
      },
    });

    storage.set(
      "ganttbb:period-planning:draft:project-a:v1",
      JSON.stringify({
        schemaVersion: 1,
        projectId: "project-b",
        input: { kind: "cycle" },
        previewSession: null,
        ui: { dialogOpen: true },
      }),
    );
    expect(readPeriodPlanningDraft("project-a")).toBeNull();

    storage.set("ganttbb:period-planning:draft:project-a:v1", "{not json");
    expect(readPeriodPlanningDraft("project-a")).toBeNull();

    expect(normalizePeriodPlanningDraft(null, "project-a")).toBeNull();
    expect(normalizePeriodPlanningDraft({
      ...createDraft(),
      input: { ...createDraft().input, activeBlockLimitPerResource: 0 },
    }, "project-1786000342062-hqh9h")).toBeNull();
  });

  it("is SSR-safe and fails closed when browser storage is unavailable", () => {
    vi.stubGlobal("window", undefined);

    expect(readPeriodPlanningDraft("project-a")).toBeNull();
    expect(writePeriodPlanningDraft(createDraft())).toBe(false);
    expect(removePeriodPlanningDraft("project-a")).toBe(false);

    vi.stubGlobal("window", Object.defineProperty({}, "localStorage", {
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    }));

    expect(readPeriodPlanningDraft("project-a")).toBeNull();
    expect(writePeriodPlanningDraft(createDraft())).toBe(false);
    expect(removePeriodPlanningDraft("project-a")).toBe(false);
  });

  it("does not break the live session when localStorage quota is exhausted", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => null,
        setItem: () => {
          throw new DOMException("full", "QuotaExceededError");
        },
        removeItem: () => undefined,
      },
    });

    expect(writePeriodPlanningDraft(createDraft())).toBe(false);
  });

  it("keeps the previous readable draft when a compact update fails", () => {
    const draft = createDraft();
    const storage = new Map<string, string>();
    let failWrites = false;
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          if (failWrites) throw new DOMException("full", "QuotaExceededError");
          storage.set(key, value);
        },
        removeItem: (key: string) => storage.delete(key),
      },
    });

    expect(writePeriodPlanningDraft(draft)).toBe(true);
    failWrites = true;
    expect(writePeriodPlanningDraft(patchPeriodPlanningDraftUi(draft, {
      versionName: "Не должно сохраниться",
      registryScrollTop: 240,
    }))).toBe(false);
    expect(readPeriodPlanningDraft(draft.projectId)?.ui.versionName).toBe(draft.ui.versionName);
  });

  it("rejects unknown schemas and invalid core input or UI values", () => {
    const draft = createDraft();

    expect(normalizePeriodPlanningDraft({ ...draft, schemaVersion: 999 }, draft.projectId)).toBeNull();
    expect(normalizePeriodPlanningDraft({ ...draft, input: { ...draft.input, kind: "year" } }, draft.projectId)).toBeNull();
    expect(normalizePeriodPlanningDraft({
      ...draft,
      previewSession: {
        ...draft.previewSession,
        request: { ...draft.previewSession!.request, freezeBoundary: "not-a-date" },
      },
    }, draft.projectId)).toBeNull();
    expect(normalizePeriodPlanningDraft({
      ...draft,
      input: {
        ...draft.input,
        availabilityDrafts: [{ ...draft.input.availabilityDrafts[0], startDate: "not-a-date" }],
      },
    }, draft.projectId)).toBeNull();
    expect(normalizePeriodPlanningDraft({
      ...draft,
      ui: { ...draft.ui, dialogOpen: "yes", registryScrollTop: -1 },
    }, draft.projectId)).toBeNull();
  });

  it("drops legacy no-absence declaration fields while preserving the draft", () => {
    const draft = createDraft();
    const normalized = normalizePeriodPlanningDraft({
      ...draft,
      input: {
        ...draft.input,
        noAbsencesConfirmed: true,
        noAbsencesConfirmedRangeKey: "cycle:cycle-1:2026-08-11:2026-08-17",
      },
    }, draft.projectId);

    expect(normalized).not.toBeNull();
    expect(normalized?.input).not.toHaveProperty("noAbsencesConfirmed");
    expect(normalized?.input).not.toHaveProperty("noAbsencesConfirmedRangeKey");
  });

  it("accepts restored Preview only when revision and every canonical hash still match", () => {
    const session = createDraft().previewSession!;
    const preview = {
      ...createPreview(),
      application: {
        afterProjectState: createSnapshot(),
        changedTaskIds: [],
        manifest: {
          previewHash: session.previewHash,
          request: session.request,
          inputHash: session.inputHash!,
          scheduleHash: "runtime-only-schedule-hash",
          budgetConstraints: [],
          generatedAt: "2026-08-11T10:00:00.000Z",
        },
      },
    };
    const validatedApproval = createApprovalPreview();
    const matches = (overrides: Partial<Parameters<typeof isRestoredPeriodPlanningPreviewFresh>[0]> = {}) =>
      isRestoredPeriodPlanningPreviewFresh({
        session,
        preview,
        requestFingerprint: session.previewFingerprint,
        projectRevision: validatedApproval.sourceProjectRevision,
        validatedApproval,
        ...overrides,
      });

    expect(matches()).toBe(true);
    expect(matches({ projectRevision: 18 })).toBe(false);
    expect(matches({ requestFingerprint: "changed-request" })).toBe(false);
    expect(matches({ validatedApproval: { ...validatedApproval, sourceStateHash: "changed-source" } })).toBe(false);
    expect(matches({ validatedApproval: { ...validatedApproval, candidateStateHash: "changed-candidate" } })).toBe(false);
    expect(matches({ validatedApproval: { ...validatedApproval, comparisonHash: "changed-comparison" } })).toBe(false);
    expect(matches({ validatedApproval: { ...validatedApproval, previewHash: "changed-preview" } })).toBe(false);
    expect(matches({ preview: { ...preview, previewHash: "changed-preview" } })).toBe(false);
    expect(matches({ session: { ...session, inputHash: "changed-input" } })).toBe(false);
  });
});

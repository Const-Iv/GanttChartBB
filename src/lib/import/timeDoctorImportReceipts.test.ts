import { describe, expect, it } from "vitest";

import type { AdministrativeWorkloadFact, TaskAssignment } from "@/lib/types";
import {
  buildTimeDoctorImportRowReceipts,
  summarizeTimeDoctorImportReceipts,
} from "@/lib/import/timeDoctorImportReceipts";

const assignment = (overrides: Partial<TaskAssignment> = {}): TaskAssignment => ({
  taskId: overrides.taskId ?? "task-1",
  resourceId: overrides.resourceId ?? "resource-1",
  units: 100,
  actualHours: overrides.actualHours ?? 1,
  actualDaily: overrides.actualDaily ?? { "2026-08-01": 1 },
  actualProvenance: overrides.actualProvenance,
});

describe("Time Doctor import receipts", () => {
  it("accounts for invalid rows without inventing source time",()=>{
    const receipts=buildTimeDoctorImportRowReceipts({preview:{decisions:[],sourceHash:"file",
      blocked:[{id:"bad",rowNumber:8,taskName:"Task",resourceName:"Person",date:"invalid",hours:"invalid",reason:"Missing hours",skipKind:"invalid-time"}]},
      assignmentsBefore:[],assignmentsAfter:[]});
    expect(receipts).toMatchObject([{sourceRowId:"file:row-8",status:"blocked",seconds:0,operation:"skip"}]);
    expect(summarizeTimeDoctorImportReceipts(receipts)).toMatchObject({sourceRowCount:1,blockedRowCount:1,appliedSeconds:0});
  });
  it("keeps 28 row decisions as 28 ordered provenance receipts", () => {
    const sourceRows = Array.from({ length: 28 }, (_, index) => ({
      sourceRowId: `hash:row-${index + 2}`,
      rowNumber: index + 2,
      dateKey: `2026-08-${String(index + 1).padStart(2, "0")}`,
      hours: 0.5,
    }));
    const preview = {
      decisions: sourceRows.map(row => ({
        include: true,
        resourceId: "resource-1",
        collisionPolicy: null,
        sourceRows: [row],
      })),
    } as never;
    const actualDaily = Object.fromEntries(sourceRows.map(row => [row.dateKey, row.hours]));
    const actualProvenance = Object.fromEntries(sourceRows.map(row => [
      row.dateKey,
      [{
        source: "time-doctor" as const,
        sourceFileName: "td-28.csv",
        sourceHash: "hash",
        batchId: "time-doctor:hash",
        sourceRowId: row.sourceRowId,
        importedAt: "2026-08-29T00:00:00.000Z",
        operation: "append" as const,
        seconds: 1800,
      }],
    ]));

    const receipts = buildTimeDoctorImportRowReceipts({
      preview,
      assignmentsBefore: [],
      assignmentsAfter: [assignment({ actualHours: 14, actualDaily, actualProvenance })],
    });

    expect(receipts).toHaveLength(28);
    expect(receipts.map(receipt => receipt.rowNumber)).toEqual(sourceRows.map(row => row.rowNumber));
    expect(summarizeTimeDoctorImportReceipts(receipts)).toMatchObject({
      sourceRowCount: 28,
      appliedRowCount: 28,
      conflictRowCount: 0,
      sourceSeconds: 50_400,
      appliedSeconds: 50_400,
    });
  });

  it("links new and repeated source rows to canonical provenance", () => {
    const preview = {
      decisions: [
        {
          include: true,
          resourceId: "resource-1",
          collisionPolicy: null,
          sourceRows: [
            { sourceRowId: "hash:row-2", rowNumber: 2, dateKey: "2026-08-01", hours: 1 },
            { sourceRowId: "hash:row-3", rowNumber: 3, dateKey: "2026-08-02", hours: 0.5 },
          ],
        },
      ],
    } as never;
    const before = [assignment({
      actualProvenance: {
        "2026-08-01": [{
          source: "time-doctor",
          sourceFileName: "td.csv",
          sourceHash: "hash",
          batchId: "time-doctor:hash",
          sourceRowId: "hash:row-2",
          importedAt: "2026-08-01T00:00:00.000Z",
          operation: "append",
          seconds: 3600,
        }],
      },
    })];
    const after = [
      before[0],
      assignment({
        actualDaily: { "2026-08-02": 0.5 },
        actualHours: 0.5,
        actualProvenance: {
          "2026-08-02": [{
            source: "time-doctor",
            sourceFileName: "td.csv",
            sourceHash: "hash",
            batchId: "time-doctor:hash",
            sourceRowId: "hash:row-3",
            importedAt: "2026-08-02T00:00:00.000Z",
            operation: "append",
            seconds: 1800,
          }],
        },
      }),
    ];

    const receipts = buildTimeDoctorImportRowReceipts({ preview, assignmentsBefore: before, assignmentsAfter: after });
    expect(receipts.map((item) => item.status)).toEqual(["duplicate", "applied"]);
    expect(receipts.map((item) => item.seconds)).toEqual([3600, 1800]);
    expect(summarizeTimeDoctorImportReceipts(receipts)).toMatchObject({
      sourceRowCount: 2,
      appliedRowCount: 1,
      duplicateRowCount: 1,
      appliedSeconds: 1800,
    });
  });

  it("records excluded rows without inventing a target task", () => {
    const receipts = buildTimeDoctorImportRowReceipts({
      preview: {
        decisions: [{
          include: false,
          resourceId: "resource-1",
          autoSkipReason: "Другой проект",
          sourceRows: [{ sourceRowId: "hash:row-4", rowNumber: 4, dateKey: "2026-08-03", hours: 0.25 }],
        }],
      } as never,
      assignmentsBefore: [],
      assignmentsAfter: [],
    });
    expect(receipts[0]).toMatchObject({
      status: "excluded",
      taskId: null,
      resourceId: "resource-1",
      seconds: 900,
      reason: "Другой проект",
    });
  });

  it("подтверждает административный факт provenance без target task", () => {
    const fact: AdministrativeWorkloadFact = {
      id: "admin-fact:resource-1:2026-08-04:daily",
      resourceId: "resource-1",
      date: new Date("2026-08-04T00:00:00.000Z"),
      category: "daily",
      hours: 0.5,
      provenance: [{
        source: "time-doctor",
        sourceFileName: "td.csv",
        sourceHash: "admin-hash",
        batchId: "time-doctor:admin-hash",
        sourceRowId: "admin-hash:row-2",
        importedAt: "2026-08-04T12:00:00.000Z",
        operation: "append",
        seconds: 1800,
      }],
    };
    const receipts = buildTimeDoctorImportRowReceipts({
      preview: {
        decisions: [{
          include: true,
          resourceId: "resource-1",
          administrativeCategory: "daily",
          collisionPolicy: null,
          sourceRows: [{
            sourceRowId: "admin-hash:row-2",
            rowNumber: 2,
            dateKey: "2026-08-04",
            hours: 0.5,
          }],
        }],
      } as never,
      assignmentsBefore: [],
      assignmentsAfter: [],
      administrativeWorkloadFactsBefore: [],
      administrativeWorkloadFactsAfter: [fact],
    });

    expect(receipts[0]).toMatchObject({
      status: "applied",
      taskId: null,
      resourceId: "resource-1",
      dateKey: "2026-08-04",
      seconds: 1800,
    });
  });
});

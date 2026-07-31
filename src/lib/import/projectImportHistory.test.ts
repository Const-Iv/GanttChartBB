import { describe, expect, it } from "vitest";

import {
  createPaymentImportHistoryEntry,
  createTimeDoctorImportHistoryEntry,
  getVisibleHoursDiscrepancy,
  getVisibleMoneyDiscrepancy,
  selectLatestImportHistoryEntries,
} from "@/lib/import/projectImportHistory";

const importedAt = new Date("2026-07-29T12:00:00.000Z");

describe("project import history", () => {
  it("stores Time Doctor preview and canonical actual deltas", () => {
    const entry = createTimeDoctorImportHistoryEntry({
      id: "td-1",
      importedAt,
      previewHours: 31,
      actualHours: 30,
      previewAccruedAmount: 310,
      actualAccruedAmount: 300,
    });

    expect(entry).toMatchObject({
      kind: "time-doctor",
      previewHours: 31,
      actualHours: 30,
      previewAccruedAmount: 310,
      actualAccruedAmount: 300,
      previewPaidAmount: null,
      actualPaidAmount: null,
    });
    expect(getVisibleHoursDiscrepancy(31, 30)).toBe(-1);
  });

  it("hides sub-visible discrepancies", () => {
    expect(getVisibleHoursDiscrepancy(1, 1 + 1 / 3600)).toBeNull();
    expect(getVisibleMoneyDiscrepancy(100, 100.04)).toBeNull();
    expect(getVisibleHoursDiscrepancy(1, 1)).toBeNull();
  });

  it("keeps zero and negative payment net deltas", () => {
    expect(createPaymentImportHistoryEntry({
      id: "payment-repeat",
      importedAt,
      previewPaidAmount: 100,
      actualPaidAmount: 0,
    }).actualPaidAmount).toBe(0);
    expect(createPaymentImportHistoryEntry({
      id: "payment-replace",
      importedAt,
      previewPaidAmount: 100,
      actualPaidAmount: -25,
    }).actualPaidAmount).toBe(-25);
  });

  it("selects two newest entries with stable id tie-break", () => {
    const entries = ["a", "c", "b"].map(id => createPaymentImportHistoryEntry({
      id,
      importedAt,
      previewPaidAmount: 1,
      actualPaidAmount: 1,
    }));
    expect(selectLatestImportHistoryEntries(entries, "paid").map(entry => entry.id)).toEqual(["c", "b"]);
  });

  it("renders the same server-revision order used by the rollback target", () => {
    const clientNewer = {
      ...createPaymentImportHistoryEntry({
        id: "client-newer",
        importedAt: new Date("2026-07-31T11:00:00.000Z"),
        previewPaidAmount: 1,
        actualPaidAmount: 1,
      }),
      appliedRevision: 7,
      rollbackAvailable: true,
    };
    const serverNewer = {
      ...createPaymentImportHistoryEntry({
        id: "server-newer",
        importedAt: new Date("2026-07-31T10:00:00.000Z"),
        previewPaidAmount: 1,
        actualPaidAmount: 1,
      }),
      appliedRevision: 8,
      rollbackAvailable: true,
    };
    expect(selectLatestImportHistoryEntries([clientNewer, serverNewer], "paid").map(entry => entry.id))
      .toEqual(["server-newer", "client-newer"]);
  });
});

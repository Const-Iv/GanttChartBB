import { describe, expect, it } from "vitest";

import { inspectWorkspaceResourceRateNormalization } from "@/lib/resourceRateNormalization";

describe("inspectWorkspaceResourceRateNormalization", () => {
  it("prepares an employee-facing notice before named-state restore", () => {
    const result = inspectWorkspaceResourceRateNormalization({
      version: 3,
      state: {
        resources: [{ id: "resource-1", firstName: "Анна", lastName: "Иванова" }],
        resourceRates: [
          { id: "early", resourceId: "resource-1", effectiveDate: "2026-08-18T07:00:00.000Z", hourlyRate: 1000 },
          { id: "latest", resourceId: "resource-1", effectiveDate: "2026-08-18T17:00:00.000Z", hourlyRate: 1250 },
        ],
      },
    });

    expect(result.notices).toEqual([
      expect.objectContaining({
        resourceId: "resource-1",
        resourceName: "Анна Иванова",
        dateKey: "2026-08-18",
        keptEntryId: "latest",
        keptRate: 1250,
      }),
    ]);
  });
});
